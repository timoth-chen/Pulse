type User = {
  id?: string;
  email?: string;
  passwordHash?: string;
  pinHash?: string;
  pinSalt?: string;
  pinFailedAttempts?: number;
  pinLockedUntil?: string | null;
};
type Household = { users: User[] };
type HashPassword = (value: string) => { salt: string; hash: string };
type VerifyPassword = (
  value: string,
  salt: string | undefined,
  hash: string,
) => boolean;

const enabled = (db: Household) => db.users.some((user) => !!user.passwordHash);

function credentials(
  db: Household,
  user: User,
  input: { email?: unknown; password?: unknown },
  hashPassword: HashPassword,
) {
  const email = String(input.email || "")
    .trim()
    .toLowerCase();
  const password = String(input.password || "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    throw Error("Enter a valid email address.");
  if (password.length < 15 || password.length > 256)
    throw Error("Use a password or passphrase of 15–256 characters.");
  if (
    db.users.some(
      (other) =>
        other.id !== user.id &&
        String(other.email || "").toLowerCase() === email,
    )
  )
    throw Error("That email is already in use.");
  const { salt, hash } = hashPassword(password);
  return { email, salt, passwordHash: hash };
}

function pinCredentials(user: User, pin: unknown, hashPassword: HashPassword) {
  if (!user.passwordHash)
    throw Error("Set up password sign-in before adding a PIN.");
  if (typeof pin !== "string" || !/^\d{6,12}$/.test(pin))
    throw Error("Use a PIN of 6–12 digits.");
  if (
    /^(\d)\1+$/.test(pin) ||
    "01234567890123456789".includes(pin) ||
    "98765432109876543210".includes(pin)
  )
    throw Error("Choose a less predictable PIN.");
  const { salt, hash } = hashPassword(`pulse-pin:${pin}`);
  return {
    pinSalt: salt,
    pinHash: hash,
    pinFailedAttempts: 0,
    pinLockedUntil: null,
  };
}

function checkPin(
  user: User | undefined,
  pin: unknown,
  verifyPassword: VerifyPassword,
  now = Date.now(),
) {
  if (!user?.passwordHash || !user.pinHash) return { ok: false };
  if (Date.parse(user.pinLockedUntil || "") > now)
    return { ok: false, locked: true };
  if (user.pinLockedUntil) {
    user.pinLockedUntil = null;
    user.pinFailedAttempts = 0;
  }
  const ok =
    typeof pin === "string" &&
    /^\d{6,12}$/.test(pin) &&
    verifyPassword(`pulse-pin:${pin}`, user.pinSalt, user.pinHash);
  if (ok) {
    user.pinFailedAttempts = 0;
    user.pinLockedUntil = null;
    return { ok: true };
  }
  user.pinFailedAttempts = (user.pinFailedAttempts || 0) + 1;
  if (user.pinFailedAttempts >= 5) {
    user.pinLockedUntil = new Date(now + 15 * 60000).toISOString();
    return { ok: false, locked: true };
  }
  return { ok: false };
}

module.exports = { enabled, credentials, pinCredentials, checkPin };
