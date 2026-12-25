import { execFileSync, spawnSync } from "node:child_process";
import { closeSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const entryFiles = new Set([
  ".dockerignore",
  "Dockerfile",
  "package.json",
  "package-lock.json",
  "server.js",
  "tsconfig.json",
  "vite.config.mts",
  "backend/tsconfig.json",
  "backend/src/modules/authentication/credentials.cts",
  "shared/category-emoji.json",
  "public/index.html",
  "public/manifest.webmanifest",
  "public/sw.js",
  "scripts/check-import-tools.js",
  "scripts/payroll-extract.swift",
  "frontend/public/pulse-chatgpt-transaction-review.txt",
]);

const sourcePath =
  /^(?:backend\/src|frontend\/src|shared)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:[cm]?[jt]s|tsx|css)$/;
const assetPath =
  /^frontend\/public\/(?:assets\/(?:merchants\/)?[a-z0-9-]+\.svg|fonts\/ibm-plex-sans-latin-[46]00-normal\.woff2)$/;
const privateDirectory =
  /(?:^|[\/._-])(?:data|backups?|restore|recovery|rehearsal|receipts?|credentials?|private|secrets?|logs?|outputs|attachments|(?:tax|payroll|investment)-documents)(?=$|[\/._-])/i;
const privateFile =
  /(?:^|\/)(?:\.env[^/]*|\.npmrc|\.netrc|pulse\.env|ibkr-flex\.json|(?:secrets?|credentials?)\.json|db(?:\.pre-sqlite[^/]*)?\.json)$|\.(?:db|sqlite3?|pdf|csv|ofx|qfx|xlsx?|zip|gz|log|pem|key|p12|pfx)(?:-(?:wal|shm)|\.(?:bak|old))?$/i;

function git(...args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" });
}

function build(revision, mode, image) {
  if (!/^[a-f0-9]{40}$/.test(revision) || git("cat-file", "-t", revision).trim() !== "commit") {
    throw new Error("Supply the full approved Git commit ID.");
  }
  const paths = [];
  let rejected = 0;
  for (const record of git("ls-tree", "-rz", revision).split("\0").filter(Boolean)) {
    const separator = record.indexOf("\t");
    const [permissions, type] = record.slice(0, separator).split(" ");
    const path = record.slice(separator + 1);
    const application = /^(backend|frontend|shared|public)\//.test(path);
    const approved = entryFiles.has(path) || sourcePath.test(path) || assetPath.test(path);
    const regular = type === "blob" && ["100644", "100755"].includes(permissions);
    const knownNonBuildFixture = path === ".env.example" || path === "sample-monarch-export.csv";
    const prohibited = (privateFile.test(path) && !knownNonBuildFixture) ||
      /(?:^|\/)(?:\.ssh|\.aws)\//i.test(path) ||
      (!entryFiles.has(path) && privateDirectory.test(path.split("/").slice(0, -1).join("/"))) ||
      (application && !entryFiles.has(path) && /(?:^|\/)(?:private|secrets?|credentials?)[_.-]/i.test(path));
    if (prohibited || application && !approved || approved && !regular) {
      rejected++;
    } else if (approved) {
      paths.push(path);
    }
  }
  if (rejected) throw new Error(`Release preflight rejected ${rejected} unapproved source or asset path(s).`);
  if ([...entryFiles].some((path) => !paths.includes(path)))
    throw new Error("Required release files are missing from the revision.");

  const work = mkdtempSync(join(tmpdir(), "pulse-build-"));
  const archive = join(work, "context.tar");
  try {
    execFileSync("git", ["archive", "--format=tar", `--output=${archive}`, revision, "--", ...paths], { cwd: root });
    const actual = execFileSync("tar", ["-tf", archive], { encoding: "utf8" })
      .split("\n").filter((path) => path && !path.endsWith("/")).sort();
    if (JSON.stringify(actual) !== JSON.stringify(paths.sort()))
      throw new Error("Release archive differs from the approved file manifest.");
    const inspected = join(work, "inspect");
    mkdirSync(inspected, { mode: 0o700 });
    execFileSync("tar", ["-xf", archive, "-C", inspected]);
    const protectedContent = /^(?:SQLite format 3\0|%PDF-)|-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-(?:proj|svcacct)-[A-Za-z0-9_-]{30,}/;
    if (paths.some((path) => protectedContent.test(readFileSync(join(inspected, path), "utf8"))))
      throw new Error("Release preflight rejected protected content in an approved path.");
    console.log(`Release preflight passed for ${revision} (${paths.length} files).`);
    if (mode === "--check") return;
    if (mode === "--manifest") {
      console.log(paths.join("\n"));
      return;
    }
    const input = openSync(archive, "r");
    try {
      const built = spawnSync("docker", [
      "build", "--tag", image, "--build-arg", `PULSE_BUILD_REVISION=${revision}`, "-",
    ], {
      stdio: [input, "inherit", "inherit"],
      });
      if (built.error) throw built.error;
      if (built.status !== 0) throw new Error("Docker build failed.");
    } finally {
      closeSync(input);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

try {
  const [revision, mode = "--check", image = "pulse:local", extra] = process.argv.slice(2);
  if (!revision || extra || !["--check", "--manifest", "--build"].includes(mode) ||
      !/^[a-z0-9][a-z0-9./:_-]*$/.test(image)) {
    throw new Error("Usage: node scripts/build-release-image.mjs <commit> [--check | --manifest | --build [image]]");
  }
  build(revision, mode, image);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
