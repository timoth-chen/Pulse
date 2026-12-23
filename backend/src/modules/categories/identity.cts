const emojiOptions: Record<
  string,
  [string, string]
> = require("../../../../shared/category-emoji.json");

type SavedIdentity = {
  id?: string;
  group?: string;
  isParent?: boolean;
  groupColor?: string;
  identityColor?: string;
  emoji?: unknown;
  icon?: string;
  lucideIcon?: string;
  previousNames?: string[];
};

const parents: Record<string, [string, string]> = {
  "Food & drink": ["Utensils", "#047857"],
  Home: ["House", "#6d28d9"],
  Transport: ["Car", "#1d4ed8"],
  Shopping: ["ShoppingBag", "#f97316"],
  "Health & wellbeing": ["HeartPulse", "#b91c1c"],
  Lifestyle: ["Ticket", "#eab308"],
  Financial: ["Landmark", "#4338ca"],
  "Learning & work": ["BookOpen", "#0f766e"],
  Income: ["Wallet", "#047857"],
  Transfers: ["ArrowLeftRight", "#0e7490"],
  Other: ["Tag", "#687487"],
};

const children = {
  Groceries: "ShoppingBasket",
  "Restaurants & Eating out": "Utensils",
  "Coffee Shops": "Coffee",
  Drinks: "Wine",
  Desserts: "CakeSlice",
  Rent: "House",
  Utilities: "Zap",
  "Home Improvement": "Hammer",
  "Furniture & Housewares": "Armchair",
  "Internet & Streaming": "Wifi",
  Phone: "Smartphone",
  "Auto Payment": "Car",
  "Auto Maintenance": "Wrench",
  Gas: "Fuel",
  "Parking & Tolls": "SquareParking",
  "Public Transit": "Bus",
  "Taxi & Ride Shares": "CarTaxiFront",
  Biking: "Bike",
  Shopping: "ShoppingBag",
  Clothing: "Shirt",
  Electronics: "Laptop",
  Healthcare: "HeartPulse",
  Medical: "Pill",
  Fitness: "Dumbbell",
  "Personal Care": "Droplets",
  "Entertainment & Recreation": "Gamepad2",
  Subscriptions: "Repeat2",
  "Travel & Vacation": "Plane",
  Activaties: "Puzzle",
  Personal: "UserRound",
  Pets: "PawPrint",
  Gifts: "Gift",
  Lottery: "Ticket",
  "Financial Fees": "Receipt",
  "Financial & Legal Services": "Landmark",
  Insurance: "ShieldCheck",
  Taxes: "ReceiptText",
  "Government & Legal": "Scale",
  "Loan Repayment": "HandCoins",
  "Student Loans": "GraduationCap",
  Education: "BookOpen",
  "Personal Development": "Lightbulb",
  "Work Expenses": "BriefcaseBusiness",
  Uncategorized: "Tag",
  Miscellaneous: "Boxes",
  "Cash & ATM": "Banknote",
  Paychecks: "Banknote",
  Salary: "BriefcaseBusiness",
  Income: "Wallet",
  "Other Income": "CircleDollarSign",
  "Tax Return": "ReceiptText",
  Interest: "Percent",
  Cashback: "Coins",
  "Credit Card Payment": "CreditCard",
  Payment: "CreditCard",
  Transfer: "ArrowLeftRight",
  Reimbursement: "Handshake",
  "Partner Repayment": "Handshake",
  "Balance Adjustments": "Scale",
  Investments: "ChartNoAxesCombined",
  Savings: "PiggyBank",
};
const fallback = [
  "#1d4ed8",
  "#ca8a04",
  "#0f766e",
  "#b91c1c",
  "#6d28d9",
  "#c2410c",
  "#047857",
  "#4338ca",
];
const identityKey = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/\band\b/g, "&");
const byName = <Entry,>(entries: Record<string, Entry>) =>
  new Map(
    Object.entries(entries).map(([name, entry]) => [identityKey(name), entry]),
  );
const defaultParents = byName(parents);
const defaultChildren = byName(children);
const aliases = new Map([
  ["restaurants", "Restaurants & Eating out"],
  ["dining", "Restaurants & Eating out"],
  ["coffee", "Coffee Shops"],
  ["parking", "Parking & Tolls"],
  ["health care", "Healthcare"],
  ["entertainment", "Entertainment & Recreation"],
  ["activities", "Activaties"],
  ["card payment", "Credit Card Payment"],
  ["credit card payments", "Credit Card Payment"],
  ["bank fees", "Financial Fees"],
]);
function defaultCategoryKey(name: string) {
  const key = identityKey(name);
  return identityKey(aliases.get(key) || name);
}
function childDefault(name: string) {
  return defaultChildren.get(defaultCategoryKey(name));
}
function stableHash(name: string) {
  return (
    [...identityKey(name)].reduce(
      (value, char) => Math.imul(value ^ (char.codePointAt(0) ?? 0), 16777619),
      2166136261,
    ) >>> 0
  );
}
function fallbackColor(name: string) {
  return fallback[stableHash(name) % fallback.length];
}

// Keep the family hue while moving the RGB channels together through a bounded
// range of HSL lightness and saturation. Rendering uses perceptual OKLCH tints.
function inheritedColor(parent: string, key: string) {
  const hash = stableHash(key);
  const channels = [1, 3, 5].map(
    (start) => parseInt(parent.slice(start, start + 2), 16) / 255,
  );
  const min = Math.min(...channels);
  const max = Math.max(...channels);
  const lightness = (min + max) / 2;
  const range = 1 - Math.abs(2 * lightness - 1);
  const saturation = range ? (max - min) / range : 0;
  const nextLightness =
    Math.max(0.22, Math.min(0.69, lightness)) +
    [-0.065, -0.037, -0.012, 0.014, 0.04, 0.065, 0.09][hash % 7];
  const nextRange = 1 - Math.abs(2 * nextLightness - 1);
  const nextSaturation = Math.min(
    0.96,
    saturation * [0.79, 0.88, 0.97][(hash >>> 8) % 3],
  );
  const scale = range ? (nextRange * nextSaturation) / (max - min || range) : 0;
  return (
    "#" +
    channels
      .map((channel) =>
        Math.round(255 * (nextLightness + (channel - lightness) * scale))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
const oldIcons = {
  Groceries: "ShoppingBasket",
  Dining: "Utensils",
  Health: "HeartPulse",
  Fitness: "Dumbbell",
  Bank: "Landmark",
  Card: "CreditCard",
  Home: "House",
  Travel: "Plane",
  Pets: "PawPrint",
  Study: "BookOpen",
  Shop: "ShoppingBag",
  Transfer: "ArrowLeftRight",
  ReceiptText: "Receipt",
};
const iconKey = (name: string) =>
  name
    .trim()
    .replace(/^lucide[-:]\s*/i, "")
    .replace(/[-_\s]/g, "")
    .replace(/icon$/i, "")
    .toLowerCase();
const emojiByIcon = new Map<string, string>([
  ...Object.entries(emojiOptions).map(
    ([key, [, emoji]]) => [iconKey(key), emoji] as const,
  ),
  ...Object.entries(oldIcons).map(
    ([key, icon]) => [iconKey(key), emojiOptions[icon][1]] as const,
  ),
]);
const defaultEmojiOverrides = new Map([
  ["restaurants & eating out", "🍔"],
  ["education", "🎓"],
  ["salary", "💰"],
  ["entertainment & recreation", "🎬"],
]);
const emojiPattern = /^\p{RGI_Emoji}$/v;
function colourEmoji(value: unknown) {
  if (typeof value !== "string" || value.length > 32) return "";
  const candidate = value.trim().replace(/\uFE0E/g, "");
  if (emojiPattern.test(candidate)) return candidate;
  const qualified = `${candidate}\uFE0F`;
  return emojiPattern.test(qualified) ? qualified : "";
}
function configuredEmoji(
  saved: SavedIdentity | undefined,
  legacyEmoji: unknown,
) {
  if (!saved) return "";
  if (saved.emoji !== undefined) return colourEmoji(saved.emoji);
  return (
    emojiByIcon.get(iconKey(saved.lucideIcon || "")) || colourEmoji(legacyEmoji)
  );
}
function parentIdentity(group: string, settings: SavedIdentity[]) {
  const parent = settings.find(
    (category) => category.isParent && category.group === group,
  );
  const validColor = (color: unknown): color is string =>
    typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color);
  const legacy = settings.find(
    (category) => category.group === group && validColor(category.groupColor),
  );
  const [icon, color] = defaultParents.get(identityKey(group)) || [
    "Tag",
    fallbackColor(group),
  ];
  const defaultGroupEmoji = emojiOptions[icon][1];
  const customGroupEmoji = configuredEmoji(parent, parent?.icon);
  const groupColor = validColor(parent?.groupColor)
    ? parent.groupColor
    : legacy?.groupColor || color;
  return {
    groupId: parent?.id,
    defaultGroupEmoji,
    customGroupEmoji,
    groupEmoji: customGroupEmoji || defaultGroupEmoji,
    groupColor,
    defaultGroupColor: color,
    customGroupColor: validColor(parent?.groupColor)
      ? parent.groupColor
      : legacy?.groupColor || "",
    groupIcon: parent?.lucideIcon || icon,
    defaultGroupIcon: icon,
    customGroupIcon: parent?.lucideIcon || "",
  };
}
function categoryIdentity(
  name: string,
  group: string,
  settings: SavedIdentity[],
  saved?: SavedIdentity,
  legacyEmoji?: string,
) {
  const parent = parentIdentity(group, settings);
  const names = [name, ...(saved?.previousNames || [])];
  const defaultName = names.find((label) => childDefault(label));
  const icon = defaultName ? childDefault(defaultName) : "";
  const color = inheritedColor(
    parent.groupColor,
    saved?.previousNames?.[0] || name,
  );
  const defaultEmoji =
    (defaultName &&
      defaultEmojiOverrides.get(defaultCategoryKey(defaultName))) ||
    (icon && emojiByIcon.get(iconKey(icon))) ||
    parent.groupEmoji;
  const customEmoji = configuredEmoji(saved, legacyEmoji);
  return {
    ...parent,
    defaultEmoji,
    customEmoji,
    resolvedEmoji: customEmoji || defaultEmoji,
    defaultColor: color,
    identityColor: saved?.identityColor || color,
    iconName: saved?.lucideIcon || icon || parent.groupIcon,
    defaultIconName: icon || parent.groupIcon,
    customIdentityColor: saved?.identityColor || "",
  };
}

module.exports = {
  categoryIdentity,
  parentIdentity,
  defaultCategoryKey,
  colourEmoji,
};
