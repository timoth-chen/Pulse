import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button, buttonVariants } from "../../components/ui/button";
import { Switch } from "../../components/ui/switch";

type Security = {
  enabled: boolean;
  email: string;
  configured: boolean;
  pinConfigured: boolean;
  profiles: { id: string; name: string; configured: boolean }[];
};
type Props = {
  profile: string;
  defaultView: "me" | "everyone";
  owner: string;
  exportUrl: string;
  read: (signal: AbortSignal) => Promise<Security>;
  saveDefault: (value: "me" | "everyone") => Promise<void>;
  credentials: (body: {
    email: string;
    currentPassword: string;
    password: string;
  }) => Promise<void>;
  pin: (body: {
    currentPassword: string;
    pin?: string;
    remove?: boolean;
  }) => Promise<void>;
  invite: (id: string) => Promise<{ path: string }>;
  signOut: () => void;
  sidebar: () => void;
  dashboard: () => void;
};
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: 30_000 } },
});
const message = (error: unknown) =>
  error instanceof Error ? error.message : "The setting could not be updated.";
function Credentials({
  security,
  save,
  refresh,
}: {
  security: Security;
  save: Props["credentials"];
  refresh: () => Promise<unknown>;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const text = (key: string) => String(fields.get(key) || "");
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await save({
        email: text("email"),
        currentPassword: text("currentPassword"),
        password: text("password"),
      });
      form.reset();
      await refresh();
      setStatus("Sign-in saved. Any previous PIN was removed.");
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="pulse-financial-form"
      onSubmit={(event) => void submit(event)}
    >
      <div className="pulse-financial-fields">
        <div className="pulse-financial-field">
          <label htmlFor={`${id}-email`}>Email</label>
          <input
            id={`${id}-email`}
            name="email"
            type="email"
            defaultValue={security.email}
            autoComplete="username"
            required
            disabled={busy}
          />
        </div>
        {security.configured && (
          <div className="pulse-financial-field">
            <label htmlFor={`${id}-current`}>Current password</label>
            <input
              id={`${id}-current`}
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              maxLength={256}
              required
              disabled={busy}
            />
          </div>
        )}
        <div className="pulse-financial-field">
          <label htmlFor={`${id}-new`}>
            {security.configured ? "New password" : "Create password"}
          </label>
          <input
            id={`${id}-new`}
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={15}
            maxLength={256}
            required
            disabled={busy}
          />
        </div>
      </div>
      <p className="tw:m-0 tw:text-sm tw:text-subtle">
        Use a unique passphrase of at least 15 characters. Saving enables
        password-required sign-in and ends older password-free sessions. Each
        owner can set up their own login.
      </p>
      <div>
        <Button type="submit" disabled={busy}>
          Save sign-in
        </Button>
      </div>
      {status && (
        <p role="status" className="tw:text-positive tw:text-sm">
          {status}
        </p>
      )}
      {error && (
        <p role="alert" className="tw:text-negative tw:text-sm">
          {error}
        </p>
      )}
    </form>
  );
}
function Pin({
  security,
  save,
  refresh,
}: {
  security: Security;
  save: Props["pin"];
  refresh: () => Promise<unknown>;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  async function submit(form: HTMLFormElement, remove: boolean) {
    setError("");
    setStatus("");
    const fields = new FormData(form);
    const password = String(fields.get("currentPassword") || "");
    const pin = String(fields.get("pin") || "");
    if (!password) {
      setError("Enter your password to manage your PIN.");
      return;
    }
    if (!remove && pin !== fields.get("confirmation")) {
      setError("The PINs do not match.");
      return;
    }
    setBusy(true);
    try {
      await save({
        currentPassword: password,
        ...(remove ? { remove: true } : { pin }),
      });
      form.reset();
      await refresh();
      setStatus(
        remove
          ? "PIN removed. Sign in with your password."
          : "PIN saved. Other sessions for this profile were signed out.",
      );
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="tw:border-t tw:border-line tw:pt-3">
      <h4 className="tw:m-0 tw:text-base">Quick sign-in PIN</h4>
      <p className="tw:my-2 tw:text-sm tw:text-subtle">
        {!security.configured
          ? "Set up your password first."
          : security.pinConfigured
            ? "PIN enabled. Choose Password or PIN when selecting your profile."
            : "PIN is available as an optional sign-in method."}
      </p>
      {security.configured && (
        <form
          className="pulse-financial-form"
          onSubmit={(event) => {
            event.preventDefault();
            void submit(event.currentTarget, false);
          }}
        >
          <div className="pulse-financial-fields">
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-password`}>Your password</label>
              <input
                id={`${id}-password`}
                name="currentPassword"
                type="password"
                autoComplete="current-password"
                maxLength={256}
                required
                disabled={busy}
              />
            </div>
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-pin`}>New PIN</label>
              <input
                id={`${id}-pin`}
                name="pin"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                pattern="[0-9]{6,12}"
                minLength={6}
                maxLength={12}
                required
                disabled={busy}
              />
            </div>
            <div className="pulse-financial-field">
              <label htmlFor={`${id}-confirm`}>Confirm PIN</label>
              <input
                id={`${id}-confirm`}
                name="confirmation"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                pattern="[0-9]{6,12}"
                minLength={6}
                maxLength={12}
                required
                disabled={busy}
              />
            </div>
          </div>
          <p className="tw:m-0 tw:text-sm tw:text-subtle">
            Use 6–12 digits. Five incorrect attempts temporarily lock PIN
            sign-in for 15 minutes. Your password remains available.
          </p>
          <div className="tw:flex tw:flex-wrap tw:gap-2">
            <Button type="submit" disabled={busy}>
              Save PIN
            </Button>
            {security.pinConfigured && (
              <Button
                variant="outline"
                type="button"
                disabled={busy}
                onClick={(event) => {
                  const form = event.currentTarget.form;
                  if (form) void submit(form, true);
                }}
              >
                Remove PIN
              </Button>
            )}
          </div>
          {error && (
            <p role="alert" className="tw:text-negative tw:text-sm">
              {error}
            </p>
          )}
          {status && (
            <p role="status" className="tw:text-positive tw:text-sm">
              {status}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
function Invite({
  profile,
  create,
}: {
  profile: Security["profiles"][number];
  create: Props["invite"];
}) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  async function generate() {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const { path } = await create(profile.id);
      setLink(new URL(path, location.origin).toString());
    } catch (error) {
      setError(message(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="tw:grid tw:min-w-0 tw:gap-2 tw:border-t tw:border-line tw:py-3">
      <div className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
        <strong>{profile.name}</strong>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => void generate()}
        >
          Create setup invitation
        </Button>
      </div>
      {link && (
        <div className="pulse-financial-form">
          <p className="tw:m-0 tw:text-sm tw:text-subtle">
            One-use invitation, valid for 24 hours. A new invitation replaces
            the previous one. Share privately with this owner.
          </p>
          <input
            aria-label={`Owner sign-in invitation for ${profile.name}`}
            readOnly
            value={link}
            onFocus={(event) => event.currentTarget.select()}
          />
          <div>
            <Button
              variant="outline"
              onClick={() =>
                void navigator.clipboard.writeText(link).then(
                  () => setStatus("Invitation copied."),
                  () => setStatus("Copy the invitation from the field above."),
                )
              }
            >
              Copy invitation
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="tw:text-negative tw:text-sm">
          {error}
        </p>
      )}
      {status && (
        <p role="status" className="tw:text-subtle tw:text-sm">
          {status}
        </p>
      )}
    </div>
  );
}
function Settings(props: Props) {
  const id = useId(),
    query = useQueryClient();
  const security = useQuery({
    queryKey: ["settings-security", props.profile],
    queryFn: ({ signal }) => props.read(signal),
  });
  const refresh = () =>
    query.invalidateQueries({ queryKey: ["settings-security", props.profile] });
  const [switching, setSwitching] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [defaultView, setDefaultView] = useState(props.defaultView);
  async function change(enabled: boolean) {
    const value = enabled ? "everyone" : "me";
    setSwitching(true);
    setError("");
    setStatus("");
    try {
      await props.saveDefault(value);
      setDefaultView(value);
      setStatus("Default view saved.");
    } catch (error) {
      setError(message(error));
    } finally {
      setSwitching(false);
    }
  }
  return (
    <div className="tw:grid tw:min-w-0 tw:gap-4">
      <section className="pulse-panel tw:grid tw:gap-3">
        <h3 className="tw:m-0 tw:text-base">Your workspace</h3>
        <div className="tw:flex tw:items-center tw:justify-between tw:gap-3">
          <div>
            <label htmlFor={`${id}-everyone`} className="tw:font-medium">
              Open with Everyone
            </label>
            <p className="tw:m-0 tw:text-sm tw:text-subtle">
              Choose the household view on sign-in. Turn off to start with your
              personal view.
            </p>
          </div>
          <Switch
            id={`${id}-everyone`}
            nativeButton
            render={<button type="button" />}
            checked={defaultView === "everyone"}
            disabled={switching}
            onCheckedChange={(enabled) => void change(enabled)}
          />
        </div>
        {status && (
          <p role="status" className="tw:m-0 tw:text-sm tw:text-positive">
            {status}
          </p>
        )}
        {error && (
          <p role="alert" className="tw:m-0 tw:text-negative tw:text-sm">
            {error}
          </p>
        )}
        <div className="tw:border-t tw:border-line tw:pt-3">
          <h4 className="tw:m-0 tw:text-base">Dashboard and sidebar</h4>
          <p className="tw:m-0 tw:my-2 tw:text-sm tw:text-subtle">
            Customize the layout and items you see for your profile.
          </p>
          <div className="tw:flex tw:flex-wrap tw:gap-2">
            <Button variant="outline" onClick={props.sidebar}>
              Customize sidebar
            </Button>
            <Button variant="outline" onClick={props.dashboard}>
              Customize dashboard
            </Button>
          </div>
        </div>
      </section>
      <section className="pulse-panel tw:grid tw:gap-3">
        <h3 className="tw:m-0 tw:text-base">Data and privacy</h3>
        <p className="tw:m-0 tw:text-sm tw:text-subtle">
          Export the saved financial records for {props.owner}.
        </p>
        <div>
          <a
            className={buttonVariants({ variant: "outline" })}
            href={props.exportUrl}
          >
            Download this view’s financial records
          </a>
        </div>
      </section>
      <section className="pulse-panel tw:grid tw:min-w-0 tw:gap-3">
        <h3 className="tw:m-0 tw:text-base">Sign-in and security</h3>
        {security.error ? (
          <div className="tw:grid tw:justify-items-start tw:gap-2">
            <p role="alert">{security.error.message}</p>
            <Button variant="outline" onClick={() => void security.refetch()}>
              Retry
            </Button>
          </div>
        ) : !security.data ? (
          <p role="status" className="tw:text-sm tw:text-subtle">
            Loading sign-in settings…
          </p>
        ) : (
          <>
            <p className="tw:m-0 tw:text-sm tw:text-subtle">
              {security.data.enabled
                ? "Password-protected sign-in is enabled."
                : "Profile selection is currently password-free. Enable sign-in before remote access."}
            </p>
            <Credentials
              security={security.data}
              save={props.credentials}
              refresh={refresh}
            />
            <Pin security={security.data} save={props.pin} refresh={refresh} />
            {security.data.enabled &&
              security.data.profiles.filter((profile) => !profile.configured)
                .length > 0 && (
                <section className="tw:min-w-0">
                  <h4 className="tw:m-0 tw:text-base">Household invitations</h4>
                  {security.data.profiles
                    .filter((profile) => !profile.configured)
                    .map((profile) => (
                      <Invite
                        key={profile.id}
                        profile={profile}
                        create={props.invite}
                      />
                    ))}
                </section>
              )}
            <div className="tw:border-t tw:border-line tw:pt-3">
              <h4 className="tw:m-0 tw:text-base">Account recovery</h4>
              <p className="tw:my-2 tw:text-sm tw:text-subtle">
                Password-reset emails and email verification are unavailable on
                this server. A configured password remains the recovery sign-in
                method if the PIN is locked.
              </p>
            </div>
            <div className="tw:flex tw:flex-wrap tw:gap-2">
              {security.data.profiles.length > 1 && (
                <Button variant="outline" onClick={props.signOut}>
                  Switch owner profile
                </Button>
              )}
              <Button variant="outline" onClick={props.signOut}>
                Sign out
              </Button>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
export function mountSettings(host: HTMLElement) {
  const root = createRoot(host);
  return (props: Props | null) =>
    root.render(
      props ? (
        <QueryClientProvider client={client}>
          <Settings key={props.profile} {...props} />
        </QueryClientProvider>
      ) : null,
    );
}
