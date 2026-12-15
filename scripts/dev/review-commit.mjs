import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import readline from "node:readline/promises";
import { root, localDirectory, readJson } from "./profile.mjs";

const branch = "rebase/ahd-integration";
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
const manifest = readJson(path.join(localDirectory, "review-manifest.json"));
if (git("rev-parse", "--abbrev-ref", "HEAD") !== branch)
  throw new Error("Switch to the reviewed development branch first");
if (git("rev-parse", "HEAD") !== manifest.base)
  throw new Error("The branch advanced; regenerate and review the manifest before staging");
if (git("diff", "--cached", "--name-only"))
  throw new Error("The index already contains work. Review it separately; nothing was unstaged");
if (!manifest.files?.length) throw new Error("No reviewed files in the local manifest");
for (const entry of manifest.files) {
  const file = path.resolve(root, entry.path);
  if (
    !file.startsWith(root + path.sep) ||
    /(^|[\\/])(\.env[^\\/]*|\.git|node_modules|\.cache)([\\/]|$)/i.test(entry.path)
  )
    throw new Error("Unsafe file in review manifest");
  if (crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex") !== entry.sha256)
    throw new Error("A reviewed file changed: " + entry.path);
  if (
    spawnSync("git", ["check-ignore", "-q", "--", entry.path], { cwd: root, stdio: "ignore" })
      .status === 0
  )
    throw new Error("Ignored file cannot be staged: " + entry.path);
}
const remote = git("remote", "get-url", "origin");
if (!remote.replace(/\.git$/, "").endsWith("gamerlovesdogs17/lorsain_online"))
  throw new Error("Origin does not match the reviewed repository");
console.log("Reviewed base: " + manifest.base + "\nBranch: " + branch);
console.log(manifest.files.map((entry) => entry.path).join("\n"));
const review = readline.createInterface({ input: process.stdin, output: process.stdout });
try {
  const choice = await review.question("Type review to inspect contents, or cancel: ");
  if (choice.toLowerCase() !== "review")
    throw new Error("Review cancelled; no Git writes performed");
  console.log(git("diff", "--", ...manifest.files.map((entry) => entry.path)));
  for (const entry of manifest.files) {
    if (
      spawnSync("git", ["ls-files", "--error-unmatch", "--", entry.path], {
        cwd: root,
        stdio: "ignore",
      }).status !== 0
    )
      console.log(
        "\nNew file: " + entry.path + "\n" + fs.readFileSync(path.join(root, entry.path), "utf8")
      );
  }
  const approved = await review.question("Commit exactly these reviewed files? Type yes: ");
  if (approved !== "yes") throw new Error("Commit cancelled; no Git writes performed");
  if (git("rev-parse", "HEAD") !== manifest.base || git("diff", "--cached", "--name-only"))
    throw new Error("Git state changed during review; staging refused");
  for (const entry of manifest.files) {
    if (
      crypto
        .createHash("sha256")
        .update(fs.readFileSync(path.join(root, entry.path)))
        .digest("hex") !== entry.sha256
    )
      throw new Error("A file changed during review: " + entry.path);
  }
  git("add", "--", ...manifest.files.map((entry) => entry.path));
  const staged = git("diff", "--cached", "--name-only").split("\n").sort();
  if (JSON.stringify(staged) !== JSON.stringify(manifest.files.map((entry) => entry.path).sort()))
    throw new Error("Staged inventory changed; inspect the index before continuing");
  git("diff", "--cached", "--check");
  execFileSync("git", ["commit", "-m", manifest.message], { cwd: root, stdio: "inherit" });
  const revision = git("rev-parse", "HEAD");
  const committed = git("diff-tree", "--no-commit-id", "--name-only", "-r", revision)
    .split("\n")
    .sort();
  if (JSON.stringify(committed) !== JSON.stringify(staged))
    throw new Error("A commit hook changed the inventory; review the local commit before pushing");
  if ((await review.question("Push this commit only to " + branch + "? Type yes: ")) !== "yes")
    throw new Error("Local commit retained; push skipped");
  if (git("rev-parse", "--abbrev-ref", "HEAD") !== branch)
    throw new Error("Branch changed; push refused");
  execFileSync("git", ["push", "origin", "HEAD:refs/heads/" + branch], {
    cwd: root,
    stdio: "inherit",
  });
  const pushed = git("ls-remote", "origin", "refs/heads/" + branch).split(/\s+/)[0];
  if (pushed !== revision) throw new Error("Remote revision differs; inspect before retrying");
  console.log("Verified remote development revision: " + pushed);
} finally {
  review.close();
}
