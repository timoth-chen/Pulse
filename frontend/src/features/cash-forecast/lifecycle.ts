import type { mountForecast } from "./workspace";

type MountedForecast = ReturnType<typeof mountForecast>;
type ForecastContext = Parameters<MountedForecast["refresh"]>[0];
type Mode = Parameters<MountedForecast["refresh"]>[1];

export function createForecastLifecycle({
  outlook,
  dedicated,
  scope,
  activeMode,
}: {
  outlook: HTMLElement;
  dedicated: HTMLElement;
  scope: () => ForecastContext | undefined;
  activeMode: () => Mode | undefined;
}) {
  let module: Promise<typeof import("./workspace")> | undefined;
  let forecast: MountedForecast | undefined;
  let generation = 0;
  let refreshTask: ReturnType<typeof setTimeout> | undefined;

  async function refresh(mode = activeMode(), force = false) {
    const context = scope();
    if (!context || !mode || mode !== activeMode()) return;
    const request = generation;
    const current = () => request === generation && mode === activeMode();
    try {
      module ??= import("./workspace").catch((error) => {
        module = undefined;
        throw error;
      });
      const { mountForecast } = await module;
      if (!current()) return;
      forecast ??= mountForecast(outlook, dedicated);
      await forecast.refresh(context, mode, force);
    } catch (error) {
      if (!current() || forecast) return;
      const surface = mode === "dashboard" ? outlook : dedicated;
      const message = document.createElement("p");
      message.setAttribute("role", "alert");
      message.textContent = "Cash forecast controls could not load.";
      const retry = document.createElement("button");
      retry.type = "button";
      retry.textContent = "Retry forecast";
      retry.onclick = () => void refresh(mode, true);
      surface.replaceChildren(message, retry);
      console.error(error);
    }
  }

  document.addEventListener("pulse:financial-records-changed", () => {
    clearTimeout(refreshTask);
    refreshTask = setTimeout(() => {
      void refresh(activeMode(), true);
    }, 0);
  });
  window.addEventListener("focus", () => forecast?.rollDay());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) forecast?.rollDay();
  });
  setInterval(() => forecast?.rollDay(), 30_000);

  return {
    refresh,
    async previewDownPayment(
      preview: import("../savings/workspace").DownPaymentPreview,
    ) {
      const original = scope();
      await refresh("dedicated");
      const current = scope();
      if (
        activeMode() === "dedicated" &&
        original &&
        current &&
        original.profile === current.profile &&
        original.owner === current.owner
      )
        await forecast?.previewDownPayment(preview);
    },
    clear() {
      generation++;
      clearTimeout(refreshTask);
      forecast?.clear();
    },
  };
}
