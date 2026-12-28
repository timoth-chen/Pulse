import { createAuthLifecycle } from "../../features/settings/auth-lifecycle";
import {
  type ConnectionProblem,
  mountConnectionStatus,
} from "./connection-status";
import { resolveRoute } from "./routes";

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
let reportConnection: ((problem: ConnectionProblem) => void) | undefined;
let checkSession: (() => void) | undefined;

class ConnectionError extends Error {
  readonly problem = navigator.onLine ? "network" : "offline";

  constructor(readOnly: boolean, cause: unknown) {
    super(
      readOnly
        ? "Pulse couldn’t reach the server. Check your connection and try again."
        : "Pulse lost the connection before confirming this change. Check the saved record after reconnecting before you try again.",
      { cause },
    );
  }
}

class RequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function request<T>(path: string, init: RequestInit = {}) {
  const method = (init.method ?? "GET").toUpperCase();
  const readOnly =
    method === "GET" ||
    (method === "POST" &&
      (path === "/api/funds-check" ||
        /^\/api\/import-mapping-preview(?:\?|$)/.test(path) ||
        loanPreview.test(path)));
  const isScopedRead =
    path.startsWith("/api/") && !globalRead.test(path) && readOnly;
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
    const disconnected = (cause: unknown) => {
      const error = new ConnectionError(readOnly, cause);
      if (path.startsWith("/api/")) reportConnection?.(error.problem);
      return error;
    };
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { "Content-Type": "application/json" },
        ...init,
        cache: "no-store",
      });
    } catch (reason) {
      init.signal?.throwIfAborted();
      throw disconnected(reason);
    }
    let body: unknown;
    try {
      body = await response.json();
    } catch (reason) {
      init.signal?.throwIfAborted();
      if (isScopedRead && version !== ownerScope.version) continue;
      if (reason instanceof TypeError || !navigator.onLine)
        throw disconnected(reason);
      if (response.ok)
        throw new Error(
          readOnly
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
      if (
        response.status === 401 &&
        path !== "/api/me" &&
        ownerScope.profile &&
        version === ownerScope.version
      )
        checkSession?.();
      throw new RequestError(
        response.status,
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
  resumeWorkspace,
}: {
  connectShell: () => Promise<void>;
  leaveWorkspaces: () => void;
  enterWorkspace: () => Promise<void>;
  resumeWorkspace: () => Promise<void>;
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
  const connectionHost = document.getElementById("connectionStatus");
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
    !initial ||
    !connectionHost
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
  window.addEventListener(
    "pagehide",
    (event) => {
      if (!event.persisted) startup.abort();
    },
    { signal: startup.signal },
  );
  let problem: ConnectionProblem | undefined;
  let pending: Promise<void> | undefined;
  let connectionFailures = 0;
  let entered = false;
  let autoSelected = false;
  let requiresSignIn = false;
  const showConnection = mountConnectionStatus(connectionHost, () => {
    void recover();
  });
  function setProblem(next?: ConnectionProblem) {
    problem = next;
    showConnection(problem, !!pending);
  }
  reportConnection = (next) => {
    connectionFailures++;
    setProblem(next);
  };

  function paintSession(user: Profile | null) {
    ownerScope.profile = user;
    const signedIn = user !== null;
    const route = resolveRoute(location.pathname);
    document.body.classList.toggle(
      "dashboard-starting",
      signedIn && route.kind === "page" && route.id === "dashboard",
    );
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
    requiresSignIn = false;
    paintSession(user);
    controls.logout.classList.toggle("hidden", household.length < 2);
    try {
      await connectShell();
      if (startup.signal.aborted) return;
      await enterWorkspace();
      document.body.classList.remove("dashboard-starting");
      entered = true;
    } catch (error) {
      paintSession(null);
      throw error;
    }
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
    const [profiles, configuration] = await Promise.all([
      request<{ profiles: Profile[] }>("/api/profiles", {
        signal: startup.signal,
      }),
      request<{ enabled: boolean }>("/api/auth/status", {
        signal: startup.signal,
      }),
    ]);
    if (startup.signal.aborted) return;
    if (
      profiles.profiles.length === 1 &&
      !configuration.enabled &&
      !invitation &&
      !requiresSignIn &&
      !autoSelected
    ) {
      autoSelected = true;
      const result = await send<{ user: Profile }>("/api/profiles/select", {
        userId: profiles.profiles[0].id,
      });
      if (!startup.signal.aborted) await auth.complete(result);
    } else {
      await auth.render(profiles.profiles, configuration.enabled);
      controls.authView.hidden = false;
      controls.status.textContent = requiresSignIn
        ? "Your session expired. Sign in to continue."
        : "";
    }
  }
  async function showAuth() {
    if (ownerScope.profile) {
      ownerScope.version++;
      leaveWorkspaces();
      entered = false;
    }
    paintSession(null);
    await connectShell();
    await loadProfiles();
  }
  async function restoreSession() {
    if (invitation) return showAuth();
    let me: SessionResponse;
    try {
      me = await request<SessionResponse>("/api/me", {
        signal: startup.signal,
      });
    } catch (error) {
      if (!(error instanceof RequestError) || error.status !== 401) throw error;
      requiresSignIn ||= !!ownerScope.profile;
      return showAuth();
    }
    if (startup.signal.aborted) return;
    if (entered && ownerScope.profile?.id === me.user.id) {
      if (problem) await resumeWorkspace();
      return;
    }
    if (ownerScope.profile && ownerScope.profile.id !== me.user.id) {
      ownerScope.version++;
      leaveWorkspaces();
      entered = false;
    }
    await showApp(me.user, me.householdUsers);
  }

  function recover() {
    if (pending || startup.signal.aborted) return pending;
    if (!navigator.onLine) {
      setProblem("offline");
      return;
    }
    const failures = connectionFailures;
    pending = restoreSession()
      .then(() => {
        if (
          !startup.signal.aborted &&
          navigator.onLine &&
          failures === connectionFailures
        )
          setProblem();
      })
      .catch((error) => {
        if (startup.signal.aborted) return;
        setProblem(error instanceof ConnectionError ? error.problem : "server");
      })
      .finally(() => {
        pending = undefined;
        if (!startup.signal.aborted) showConnection(problem);
      });
    if (problem) showConnection(problem, true);
    return pending;
  }
  checkSession = () => {
    void recover();
  };
  window.addEventListener("offline", () => setProblem("offline"), {
    signal: startup.signal,
  });
  window.addEventListener(
    "online",
    () => {
      if (problem && problem !== "server") void recover();
    },
    { signal: startup.signal },
  );
  logout.onclick = async () => {
    try {
      await send("/api/logout");
      location.reload();
    } catch (error) {
      if (!(error instanceof ConnectionError)) setProblem("server");
    }
  };
  return recover();
}
