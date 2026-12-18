import { type FormEvent, useId, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";

type Profile = { id: string; name: string; pinEnabled?: boolean };
type Credentials = { email: string; password: string };
type Invitation = { name: string } | { error: string };
type Entry = {
  profiles: Profile[];
  enabled: boolean;
  invitation?: Invitation;
  choose: (button: HTMLButtonElement, profile: Profile) => void;
  login: (credentials: Credentials) => Promise<void>;
  accept: (credentials: Credentials) => Promise<void>;
  add: (name: string) => Promise<void>;
};
const message = (error: unknown) =>
  error instanceof Error ? error.message : "Sign-in could not be completed.";

function CredentialForm({
  action,
  invitation,
}: {
  action: (credentials: Credentials) => Promise<void>;
  invitation?: boolean;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setError("");
    try {
      await action({
        email: String(fields.get("email") || ""),
        password: String(fields.get("password") || ""),
      });
      form.reset();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="pulse-financial-form tw:text-left"
      onSubmit={(event) => void submit(event)}
    >
      <div className="pulse-financial-field">
        <label htmlFor={`${id}-email`}>Email</label>
        <input
          id={`${id}-email`}
          name="email"
          type="email"
          autoComplete="username"
          required
          disabled={busy}
        />
      </div>
      <div className="pulse-financial-field">
        <label htmlFor={`${id}-password`}>
          {invitation ? "Create a password" : "Password"}
        </label>
        <input
          id={`${id}-password`}
          name="password"
          type="password"
          autoComplete={invitation ? "new-password" : "current-password"}
          minLength={invitation ? 15 : 1}
          maxLength={256}
          required
          disabled={busy}
        />
      </div>
      {invitation && (
        <p className="tw:m-0 tw:text-sm tw:text-subtle">
          Use a unique passphrase of at least 15 characters.
        </p>
      )}
      <Button type="submit" disabled={busy}>
        {invitation ? "Create sign-in" : "Sign in"}
      </Button>
      {error && (
        <p role="alert" className="tw:m-0 tw:text-sm tw:text-negative">
          {error}
        </p>
      )}
    </form>
  );
}

function AddProfile({ add }: { add: Entry["add"] }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get("name") || "").trim();
    if (!name) {
      setError("Enter a name first.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await add(name);
      form.reset();
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="pulse-financial-form tw:mx-auto tw:max-w-md tw:text-left"
      onSubmit={(event) => void submit(event)}
    >
      <div className="pulse-financial-field">
        <label htmlFor={id}>Add a profile</label>
        <input
          id={id}
          name="name"
          autoComplete="name"
          required
          disabled={busy}
        />
      </div>
      <Button type="submit" disabled={busy}>
        Add profile
      </Button>
      {error && (
        <p role="alert" className="tw:text-negative">
          {error}
        </p>
      )}
    </form>
  );
}

function AuthEntry(props: Entry) {
  if (props.invitation)
    return (
      <div className="tw:mx-auto tw:grid tw:max-w-md tw:gap-4 tw:py-4">
        {"error" in props.invitation ? (
          <p role="alert" className="tw:text-negative">
            {props.invitation.error}
          </p>
        ) : (
          <>
            <p className="tw:m-0">For {props.invitation.name}</p>
            <CredentialForm invitation action={props.accept} />
          </>
        )}
      </div>
    );
  return (
    <>
      <div id="profileList" className="profiles">
        {props.profiles.length ? (
          props.profiles.map((profile) => (
            <button
              key={profile.id}
              type="button"
              className="profile"
              data-profile={profile.id}
              onClick={(event) => props.choose(event.currentTarget, profile)}
            >
              <span className="profile-avatar" aria-hidden="true">
                {profile.name.trim().charAt(0).toUpperCase() || "?"}
              </span>
              <span className="profile-name">{profile.name}</span>
            </button>
          ))
        ) : (
          <p className="tw:text-subtle">Add your first household profile.</p>
        )}
      </div>
      {!props.profiles.length && <AddProfile add={props.add} />}
      {props.enabled && (
        <details className="tw:mx-auto tw:grid tw:max-w-md tw:text-left">
          <summary className="tw:cursor-pointer tw:font-medium">
            Sign in with email
          </summary>
          <div className="tw:pt-4">
            <CredentialForm action={props.login} />
          </div>
        </details>
      )}
    </>
  );
}

type Method = "password" | "pin";
type Choice = {
  profile: Profile;
  method: Method;
  error: string;
  authenticate: (value: string, method: Method) => void;
};
function ProfileCredential({
  profile,
  method: initial,
  error: initialError,
  authenticate,
  close,
}: Choice & { close: () => void }) {
  const id = useId();
  const [method, setMethod] = useState(initial);
  const [error, setError] = useState(initialError);
  const [open, setOpen] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  const complete = useRef<(() => void) | undefined>(undefined);
  function select(next: Method) {
    if (input.current) input.current.value = "";
    setMethod(next);
    setError("");
    input.current?.focus();
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(
      new FormData(event.currentTarget).get("credential") || "",
    );
    event.currentTarget.reset();
    complete.current = () => authenticate(value, method);
    setOpen(false);
  }
  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(next) => {
        if (!next) {
          const action = complete.current;
          complete.current = undefined;
          close();
          action?.();
        }
      }}
    >
      <DialogContent initialFocus={input}>
        <div className="tw:pr-8">
          <DialogTitle>Welcome back, {profile.name}</DialogTitle>
          <DialogDescription>
            Enter your {method === "pin" ? "PIN" : "password"} to sign in.
          </DialogDescription>
        </div>
        <form id={id} className="pulse-financial-form" onSubmit={submit}>
          {profile.pinEnabled && (
            <fieldset
              aria-label="Sign-in method"
              className="tw:m-0 tw:flex tw:gap-2 tw:border-0 tw:p-0"
            >
              <Button
                type="button"
                variant={method === "password" ? "default" : "outline"}
                aria-pressed={method === "password"}
                onClick={() => select("password")}
              >
                Password
              </Button>
              <Button
                type="button"
                variant={method === "pin" ? "default" : "outline"}
                aria-pressed={method === "pin"}
                onClick={() => select("pin")}
              >
                PIN
              </Button>
            </fieldset>
          )}
          <div className="pulse-financial-field">
            <label htmlFor={`${id}-credential`}>
              {method === "pin" ? "PIN" : "Password"}
            </label>
            <input
              ref={input}
              id={`${id}-credential`}
              name="credential"
              type="password"
              required
              minLength={method === "pin" ? 6 : 1}
              maxLength={method === "pin" ? 12 : 256}
              inputMode={method === "pin" ? "numeric" : "text"}
              pattern={method === "pin" ? "[0-9]{6,12}" : undefined}
              autoComplete={method === "pin" ? "off" : "current-password"}
            />
          </div>
          {error && (
            <p role="alert" className="tw:m-0 tw:text-negative">
              {error}
            </p>
          )}
        </form>
        <div className="tw:flex tw:justify-end tw:gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form={id}>
            Sign in
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function mountAuthEntry(host: HTMLElement) {
  const root = createRoot(host);
  return (props: Entry) => root.render(<AuthEntry {...props} />);
}

export function openProfileCredential(props: Choice) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  function close() {
    root.unmount();
    host.remove();
  }
  root.render(<ProfileCredential {...props} close={close} />);
}
