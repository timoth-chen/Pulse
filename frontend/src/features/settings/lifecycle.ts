import type { mountSettings } from "./workspace";

type Mounted = ReturnType<typeof mountSettings>;
type Context = NonNullable<Parameters<Mounted>[0]>;
type Scope = Pick<Context, "profile" | "defaultView" | "owner" | "exportUrl">;
type Read = <T>(path: string, options?: { signal: AbortSignal }) => Promise<T>;
type Write = <T>(path: string, body: unknown) => Promise<T>;

export function createSettingsLifecycle({
  element,
  error,
  scope,
  active,
  read,
  put,
  post,
  applyDefault,
  signOut,
  sidebar,
  dashboard,
}: {
  element: HTMLElement;
  error: HTMLElement;
  scope: () => Scope | undefined;
  active: () => boolean;
  read: Read;
  put: Write;
  post: Write;
  applyDefault: (value: Context["defaultView"]) => Promise<void>;
  signOut: Context["signOut"];
  sidebar: Context["sidebar"];
  dashboard: Context["dashboard"];
}) {
  let pending: Promise<typeof import("./workspace")> | undefined;
  let workspace: Mounted | undefined;
  let revision = 0;
  let latestRender = 0;

  return {
    async enter() {
      const context = scope();
      if (!context || !active()) return;
      const request = revision;
      const renderRequest = ++latestRender;
      const current = () =>
        request === revision &&
        active() &&
        scope()?.profile === context.profile;
      const check = () => {
        if (!current())
          throw new Error("The signed-in profile or Settings view changed.");
      };
      try {
        pending ??= import("./workspace").catch((reason) => {
          pending = undefined;
          throw reason;
        });
        const { mountSettings } = await pending;
        if (!current() || renderRequest !== latestRender) return;
        workspace ??= mountSettings(element);
        workspace({
          ...context,
          async read(signal) {
            check();
            const data = await read<Awaited<ReturnType<Context["read"]>>>(
              "/api/auth/security",
              { signal },
            );
            check();
            return data;
          },
          async saveDefault(value) {
            check();
            const saved = await put<{ defaultView: Context["defaultView"] }>(
              "/api/preferences",
              { defaultView: value },
            );
            if (current()) await applyDefault(saved.defaultView);
          },
          async credentials(body) {
            check();
            await put("/api/auth/credentials", body);
          },
          async pin(body) {
            check();
            await put("/api/auth/pin", body);
          },
          async invite(id) {
            check();
            const data = await post<Awaited<ReturnType<Context["invite"]>>>(
              "/api/auth/invitations",
              { userId: id },
            );
            check();
            return data;
          },
          signOut,
          sidebar,
          dashboard,
        });
        error.textContent = "";
      } catch (reason) {
        if (current())
          error.textContent =
            reason instanceof Error
              ? reason.message
              : "Settings could not load.";
      }
    },
    clear() {
      revision++;
      workspace?.(null);
      error.textContent = "";
    },
  };
}
