"use strict";

const assert = require("node:assert/strict");
const { execFileSync, spawnSync } = require("node:child_process");
const { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, dirname, resolve } = require("node:path");
const test = require("node:test");

test("release preflight excludes local canaries and refuses committed private files and symlinks", (t) => {
  const repo = resolve(__dirname, "..");
  const work = mkdtempSync(join(tmpdir(), "pulse-build-canaries-"));
  t.after(() => rmSync(work, { recursive: true, force: true }));
  function write(relative, text, options) {
    const path = join(work, relative);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text, options);
  }
  const git = (...args) => execFileSync("git", args, { cwd: work, encoding: "utf8" }).trim();
  const base = execFileSync("git", ["archive", "HEAD"], { cwd: repo, maxBuffer: 16 * 1024 * 1024 });
  execFileSync("tar", ["-xf", "-", "-C", work], { input: base });
  git("init", "--quiet");
  git("config", "user.email", "fixture@example.invalid");
  git("config", "user.name", "Synthetic Fixture");
  git("add", ".");
  git("commit", "--quiet", "-m", "Synthetic release tree");
  const approved = git("rev-parse", "HEAD");
  const command = join(work, "scripts/build-release-image.mjs");
  copyFileSync(join(repo, "scripts/build-release-image.mjs"), command);

  const canaries = [
    "data/pulse.sqlite",
    "private-recovery-canary/store.sqlite-wal",
    "restore-canary/old.sqlite-shm",
    "outputs/Pulse-archive.zip",
    "frontend/public/receipt.pdf",
    "frontend/src/private-recovery-canary/credentials.ts",
    "backend/src/investment-documents/report.xml",
    "backend/src/.env.local",
    "public/ibkr-flex.json",
    "public/private.log",
    "tax-documents/2026/sample.pdf",
    "pulse.env",
    ".env",
  ];
  for (const path of canaries) write(path, "SYNTHETIC PULSE CANARY");

  // Capture the actual stdin sent to the builder, independently of its manifest.
  write("fake-tools/docker", "#!/bin/sh\ncat > \"$PULSE_CANARY_CAPTURE\"\n", { mode: 0o700 });
  const captured = join(work, "received.tar");
  execFileSync(process.execPath, [command, approved, "--build"], {
    cwd: work,
    env: { ...process.env, PATH: join(work, "fake-tools") + ":" + process.env.PATH, PULSE_CANARY_CAPTURE: captured },
  });
  const contents = execFileSync("tar", ["-tf", captured], { encoding: "utf8" });
  assert.match(contents, /frontend\/src\//);
  for (const path of canaries) assert.ok(!contents.includes(path));
  assert.ok(!readFileSync(captured).includes(Buffer.from("SYNTHETIC PULSE CANARY")));

  git("add", "-f", "--", ...canaries);
  git("commit", "--quiet", "-m", "Synthetic prohibited material");
  const blocked = spawnSync(process.execPath, [command, git("rev-parse", "HEAD"), "--check"], { encoding: "utf8" });
  assert.equal(blocked.status, 1);
  assert.match(blocked.stderr, /preflight rejected/);

  git("checkout", "--quiet", approved);
  write("frontend/src/document-canary.ts", "%PDF-1.4\nSynthetic mislabeled document");
  git("add", "frontend/src/document-canary.ts");
  git("commit", "--quiet", "-m", "Synthetic protected content in an allowed path");
  const content = spawnSync(process.execPath, [command, git("rev-parse", "HEAD"), "--check"], { encoding: "utf8" });
  assert.equal(content.status, 1);
  assert.match(content.stderr, /protected content/);

  git("checkout", "--quiet", approved);
  symlinkSync("../../package.json", join(work, "frontend/src/canary.ts"));
  git("add", "frontend/src/canary.ts");
  git("commit", "--quiet", "-m", "Synthetic symbolic link");
  const symlink = spawnSync(process.execPath, [command, git("rev-parse", "HEAD"), "--check"], { encoding: "utf8" });
  assert.equal(symlink.status, 1);
  assert.match(symlink.stderr, /preflight rejected/);
});
