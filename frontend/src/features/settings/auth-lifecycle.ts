import type { mountAuthEntry, openProfileCredential } from "./auth-entry";

type Entry = Parameters<ReturnType<typeof mountAuthEntry>>[0];
type Profile = Entry["profiles"][number];
type CredentialMethod = Parameters<typeof openProfileCredential>[0]["method"];
type Result = { user: Profile };
type Read = <T>(url: string) => Promise<T>;
type Post = <T>(url: string, body: unknown) => Promise<T>;

const message = (error: unknown) =>
  error instanceof Error ? error.message : "Sign-in could not be completed.";

function beginProfileArrival(
  button: HTMLButtonElement,
  name: string,
  status: HTMLElement,
) {
  const avatar = button.querySelector(".profile-avatar");
  if (!avatar) throw Error("The profile choice is unavailable. Try again.");
  const rect = avatar.getBoundingClientRect();
  status.textContent = `Opening ${name}’s finances…`;
  document.body.classList.add("profile-entering");
  button.classList.add("profile-chosen");
  const overlay = document.createElement("div");
  overlay.className = "profile-arrival";
  overlay.setAttribute("role", "status");
  overlay.setAttribute("aria-label", `Opening ${name}’s finances`);
  const backdrop = document.createElement("div");
  backdrop.className = "profile-arrival-backdrop";
  const arrival = document.createElement("div");
  arrival.className = "profile-arrival-avatar";
  arrival.setAttribute("aria-hidden", "true");
  arrival.textContent = name.charAt(0).toUpperCase();
  const words = document.createElement("div");
  words.className = "profile-arrival-words";
  const identity = document.createElement("strong");
  identity.textContent = name;
  const detail = document.createElement("span");
  detail.textContent = "Opening your workspace";
  words.append(identity, detail);
  overlay.append(backdrop, arrival, words);
  const targetX = innerWidth / 2 - (rect.left + rect.width / 2);
  const targetY =
    Math.min(innerHeight * 0.38, 280) - (rect.top + rect.height / 2);
  arrival.style.left = `${rect.left}px`;
  arrival.style.top = `${rect.top}px`;
  arrival.style.width = `${rect.width}px`;
  arrival.style.height = `${rect.height}px`;
  arrival.style.setProperty("--profile-arrival-x", `${targetX}px`);
  arrival.style.setProperty("--profile-arrival-y", `${targetY}px`);
  document.body.append(overlay);
  requestAnimationFrame(() => overlay.classList.add("is-active"));
  const remove = () => {
    if (!overlay.isConnected) return;
    overlay.remove();
    document.body.classList.remove("profile-entering");
    button.classList.remove("profile-chosen");
    status.textContent = "";
  };
  return {
    finish() {
      overlay.classList.add("is-leaving");
      overlay.addEventListener("transitionend", remove, { once: true });
      setTimeout(remove, 450);
    },
    cancel: remove,
  };
}

export function createAuthLifecycle({
  host,
  heading,
  status,
  token,
  clearToken,
  read,
  post,
  showApp,
  reloadProfiles,
}: {
  host: HTMLElement;
  heading: HTMLElement;
  status: HTMLElement;
  token: () => string | null;
  clearToken: () => void;
  read: Read;
  post: Post;
  showApp: (user: Profile, household: Profile[]) => Promise<void>;
  reloadProfiles: () => Promise<void>;
}) {
  let pending: Promise<typeof import("./auth-entry")> | undefined;
  let paint: ReturnType<typeof mountAuthEntry> | undefined;
  let revision = 0;
  let busy = false;
  function loadModule() {
    pending ??= import("./auth-entry").catch((error) => {
      pending = undefined;
      throw error;
    });
    return pending;
  }
  async function complete(result: Result) {
    const me = await read<{ householdUsers: Profile[] }>("/api/me");
    await showApp(result.user, me.householdUsers);
  }
  async function choose(
    button: HTMLButtonElement,
    profile: Profile,
    credential?: string,
    method: CredentialMethod = "password",
  ) {
    if (busy) return;
    busy = true;
    status.textContent = "";
    const list = host.querySelector("#profileList");
    const buttons = list?.querySelectorAll<HTMLButtonElement>("button") || [];
    for (const choice of buttons) choice.disabled = true;
    list?.setAttribute("aria-busy", "true");
    let transition: ReturnType<typeof beginProfileArrival> | undefined;
    try {
      transition = beginProfileArrival(button, profile.name, status);
      const selected = await post<Result>("/api/profiles/select", {
        userId: profile.id,
        ...(credential !== undefined ? { [method]: credential } : {}),
      });
      await complete(selected);
      transition.finish();
      return true;
    } catch (reason) {
      transition?.cancel();
      status.textContent = message(reason);
      return false;
    } finally {
      for (const choice of buttons) choice.disabled = false;
      list?.removeAttribute("aria-busy");
      busy = false;
    }
  }
  async function credential(
    button: HTMLButtonElement,
    profile: Profile,
    error = "",
    method: CredentialMethod = "password",
  ) {
    const request = revision;
    try {
      const { openProfileCredential } = await loadModule();
      if (revision !== request) return;
      openProfileCredential({
        profile,
        error,
        method,
        async authenticate(value, next) {
          const ok = await choose(button, profile, value, next);
          if (ok === false && revision === request)
            void credential(button, profile, status.textContent || "", next);
        },
      });
    } catch (reason) {
      if (revision === request) status.textContent = message(reason);
    }
  }
  async function render(profiles: Profile[], enabled: boolean) {
    const request = ++revision;
    const invitationToken = token();
    let invitation: Entry["invitation"];
    if (invitationToken) {
      heading.textContent = "Set up your sign-in";
      try {
        invitation = await read<NonNullable<Entry["invitation"]>>(
          `/api/auth/invitation?token=${encodeURIComponent(invitationToken)}`,
        );
      } catch (reason) {
        invitation = { error: message(reason) };
      }
    }
    const { mountAuthEntry } = await loadModule();
    if (revision !== request) return;
    paint ??= mountAuthEntry(host);
    paint({
      profiles,
      enabled,
      invitation,
      choose: (button, profile) => {
        if (enabled) void credential(button, profile);
        else void choose(button, profile);
      },
      async login(body) {
        await complete(await post<Result>("/api/login", body));
      },
      async accept(body) {
        const result = await post<Result>("/api/auth/invitation", {
          token: invitationToken,
          ...body,
        });
        clearToken();
        history.replaceState({}, "", "/dashboard");
        await complete(result);
      },
      async add(name) {
        await post("/api/profiles", { name });
        await reloadProfiles();
      },
    });
  }
  return { render, complete };
}
