import { createAuthLifecycle } from "../../features/settings/auth-lifecycle";

export type Profile = {
  id: string;
  name: string;
  email?: string;
  pinEnabled?: boolean;
};
export type OwnerChoice = { value: string; label: string };
export type OwnerScope = {
  owner: string;
  version: number;
  owners: OwnerChoice[];
  profile: Profile | null;
  defaultView: "me" | "everyone";
};

export const ownerScope: OwnerScope = {
  owner: "",
  version: 0,
  owners: [],
  profile: null,
  defaultView: "me",
};
export const activeOwnerName = () =>
  ownerScope.owner === "__joint__"
    ? "Joint"
    : ownerScope.owner === "__unassigned__"
      ? ""
      : ownerScope.owner;
export const ownerScopeLabel = () =>
  ownerScope.owners.find((choice) => choice.value === ownerScope.owner)
    ?.label ?? "Everyone";

const globalRead = /^\/api\/(me|owners|profiles|preferences)(?:[/?]|$)/;
const loanPreview = /^\/api\/loans\/[^/]+\/preview$/;
const ledgerWrite = /^\/api\/transactions\/[^/?]+(?:\/splits)?(?:\?|$)/;
const ledgerReview = /^\/api\/transactions\/review(?:\?|$)/;
const movementWrite = /^\/api\/(?:reimbursements|transfer-links)(?:[/?]|$)/;

export async function request<T>(path: string, init: RequestInit = {}) {
  const method = init.method ?? "GET";
  const isScopedRead =
    path.startsWith("/api/") &&
    !globalRead.test(path) &&
    (method === "GET" ||
      path.startsWith("/api/funds-check") ||
      loanPreview.test(path));
  const isScopedWrite =
    ((method === "PUT" || method === "DELETE") && ledgerWrite.test(path)) ||
    (method === "POST" && ledgerReview.test(path)) ||
    (method !== "GET" && movementWrite.test(path));
  while (true) {
    const { owner, version } = ownerScope;
    let url = path;
    if (isScopedRead || (isScopedWrite && owner)) {
      const scoped = new URL(path, location.origin);
      if (isScopedRead && scoped.searchParams.has("importOwner")) {
        const importer = scoped.searchParams.get("importOwner");
        scoped.searchParams.set(
          "scopeOwner",
          importer === "__everyone__" ? "" : (importer ?? ""),
        );
      } else if (
        owner &&
        (isScopedRead || !scoped.searchParams.has("scopeOwner"))
      ) {
        scoped.searchParams.set("scopeOwner", owner);
      }
      url = scoped.pathname + scoped.search;
    }
    const response = await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...init,
    });
    let body: unknown;
    try {
      body = await response.json();
    } catch (reason) {
      init.signal?.throwIfAborted();
      if (isScopedRead && version !== ownerScope.version) continue;
      if (response.ok)
        throw new Error(
          method === "GET"
            ? "Pulse could not read the server response. Try again."
            : "Pulse could not read the confirmation. Reload and check the change before trying again.",
          { cause: reason },
        );
    }
    init.signal?.throwIfAborted();
    if (isScopedRead && version !== ownerScope.version) continue;
    if (!response.ok) {
      const missingRoute =
        response.status === 404 &&
        !response.headers.get("content-type")?.includes("application/json");
      const message =
        body &&
        typeof body === "object" &&
        "error" in body &&
        typeof body.error === "string"
          ? body.error
          : "";
      throw new Error(
        message ||
          (missingRoute
            ? "This feature needs the updated Pulse server. Restart Pulse and reload."
            : `Request failed (${response.status}).`),
      );
    }
    return body as T;
  }
}

type SessionResponse = { user: Profile; householdUsers: Profile[] };
const send = <T>(path: string, body?: unknown) =>
  request<T>(path, { method: "POST", body: JSON.stringify(body ?? {}) });

export function startBrowserSession({
  connectShell,
  leaveWorkspaces,
  enterWorkspace,
}: {
  connectShell: () => Promise<void>;
  leaveWorkspaces: () => void;
  enterWorkspace: () => Promise<void>;
}) {
  const authView = document.getElementById("authView");
  const heading = authView?.querySelector("h2");
  const host = document.getElementById("authEntry");
  const status = document.getElementById("authMsg");
  const app = document.getElementById("appView");
  const logout = document.getElementById("logoutBtn");
  const ownerControl = document.getElementById("ownerSwitcher");
  const userBar = document.getElementById("userBar");
  const who = document.getElementById("who");
  const initial = document.getElementById("signedInInitial");
  if (
    !authView ||
    !heading ||
    !host ||
    !status ||
    !app ||
    !logout ||
    !ownerControl ||
    !userBar ||
    !who ||
    !initial
  )
    throw new Error("Pulse’s session controls could not load.");
  const controls = {
    authView,
    status,
    app,
    logout,
    ownerControl,
    userBar,
    who,
    initial,
  };
  let invitation = new URLSearchParams(location.search).get("invite");
  const startup = new AbortController();
  window.addEventListener("pagehide", () => startup.abort(), { once: true });
  const message = (error: unknown) =>
    error instanceof Error ? error.message : "Sign-in could not be loaded.";

  function paintSession(user: Profile | null) {
    ownerScope.profile = user;
    const signedIn = user !== null;
    document.body.classList.toggle("signed-in", signedIn);
    controls.authView.classList.toggle("hidden", signedIn);
    for (const element of [
      controls.app,
      controls.userBar,
      controls.ownerControl,
    ])
      element.classList.toggle("hidden", !signedIn);
    controls.who.textContent = user?.name ?? "";
    controls.initial.textContent =
      user?.name.trim().charAt(0).toUpperCase() ?? "";
  }
  async function showApp(user: Profile, household: Profile[]) {
    if (invitation) return showAuth();
    paintSession(user);
    controls.logout.classList.toggle("hidden", household.length < 2);
    await connectShell();
    if (!startup.signal.aborted) await enterWorkspace();
  }
  const auth = createAuthLifecycle({
    host,
    heading,
    status,
    token: () => invitation,
    clearToken: () => {
      invitation = null;
    },
    read: request,
    post: send,
    showApp,
    reloadProfiles: loadProfiles,
  });
  async function loadProfiles() {
    try {
      const [profiles, configuration] = await Promise.all([
        request<{ profiles: Profile[] }>("/api/profiles", {
          signal: startup.signal,
        }),
        request<{ enabled: boolean }>("/api/auth/status", {
          signal: startup.signal,
        }),
      ]);
      if (!startup.signal.aborted) {
        if (
          profiles.profiles.length === 1 &&
          !configuration.enabled &&
          !invitation
        ) {
          const result = await send<{ user: Profile }>("/api/profiles/select", {
            userId: profiles.profiles[0].id,
          });
          if (!startup.signal.aborted) await auth.complete(result);
        } else await auth.render(profiles.profiles, configuration.enabled);
      }
    } catch (error) {
      if (!startup.signal.aborted) controls.status.textContent = message(error);
    }
  }
  async function showAuth() {
    ownerScope.version++;
    leaveWorkspaces();
    paintSession(null);
    await connectShell();
    await loadProfiles();
  }
  logout.onclick = async () => {
    await send("/api/logout");
    location.reload();
  };
  return (async () => {
    try {
      if (invitation) return await showAuth();
      const me = await request<SessionResponse>("/api/me", {
        signal: startup.signal,
      });
      if (!startup.signal.aborted) await showApp(me.user, me.householdUsers);
    } catch {
      if (!startup.signal.aborted) await showAuth();
    }
  })().catch((error) => {
    controls.status.textContent = message(error);
  });
}
