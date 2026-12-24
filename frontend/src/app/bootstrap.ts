import "./theme.css";
import "@fontsource-variable/inter/wght.css";
import { startBrowserSession } from "./shell/browser-session";
import type { createWorkspaceRuntime } from "./shell/workspace-runtime";

let workspace: ReturnType<typeof createWorkspaceRuntime> | undefined;

if ("serviceWorker" in navigator) {
  void navigator.serviceWorker
    .register("/sw.js", { updateViaCache: "none" })
    .then((registration) => registration.update())
    .catch(() => {});
}

void startBrowserSession({
  async connectShell() {
    if (workspace) {
      workspace.renderApplicationShell();
      return;
    }
    const { createWorkspaceRuntime } = await import(
      "./shell/workspace-runtime"
    );
    workspace = createWorkspaceRuntime();
  },
  leaveWorkspaces() {
    workspace?.leave();
  },
  async enterWorkspace() {
    await workspace?.enter();
  },
  async resumeWorkspace() {
    await workspace?.resume();
  },
});
