import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import verification from "../backend/src/database/verification-storage.js";

export const { createVerificationDirectory, removeVerificationDirectory } =
  verification;

export function startVerificationServer(directory, profileIds, nodeOptions = []) {
  const env = {
    ...verification.verificationEnvironment(directory),
    PULSE_VERIFY_PROFILES: JSON.stringify(profileIds),
  };
  return spawn(
    process.execPath,
    [...nodeOptions, fileURLToPath(new URL("./start-verification.js", import.meta.url))],
    { cwd: directory, env, stdio: ["ignore", "pipe", "inherit"] },
  );
}

export async function verificationServerURL(server) {
  const abort = new AbortController();
  const deadline = setTimeout(() => abort.abort(), 15_000);
  try {
    const [message] = await Promise.race([
      once(server.stdout, "data", { signal: abort.signal }),
      once(server, "exit", { signal: abort.signal }).then(([code]) => {
        throw new Error(`Verification server exited during startup (${code})`);
      }),
    ]);
    const url = String(message).match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (!url) throw new Error("Verification server did not report a loopback URL");
    return url;
  } finally {
    clearTimeout(deadline);
    abort.abort();
  }
}
