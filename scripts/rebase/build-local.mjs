import { spawn } from "node:child_process";
import path from "node:path";
import os from "node:os";
import { statfsSync } from "node:fs";
import { loadProfile, localEnvironment, root } from "../dev/profile.mjs";

const env = localEnvironment(loadProfile("qa"));
env.NODE_ENV = "production";
env.LORSAIN_ISOLATED_BUILD = "1";
const freeGiB = os.freemem() / 2 ** 30;
const storage = statfsSync(root);
const freeDiskGiB = (storage.bavail * storage.bsize) / 2 ** 30;
if (freeDiskGiB < 2) throw new Error("Local build needs at least 2 GiB free workspace storage");
// Leave room for the operating system and the existing development services.
const args = process.argv.slice(2);
const requestedHeap =
  args.length === 1 && /^--heap-mib=\d+$/.test(args[0])
    ? Number(args[0].slice("--heap-mib=".length))
    : undefined;
if (args.length && (requestedHeap == null || requestedHeap < 4096 || requestedHeap > 8192))
  throw new Error("Use an optional --heap-mib between 4096 and 8192");
if (requestedHeap != null && freeGiB < requestedHeap / 1024 + 3)
  throw new Error("Requested heap must leave at least 3 GiB free for existing services");
const heapMiB = requestedHeap ?? Math.min(6144, Math.floor((freeGiB - 2) * 1024));
if (heapMiB < 4096) throw new Error("Local build needs at least 6 GiB free memory");
env.NODE_OPTIONS = `--max-old-space-size=${heapMiB}`;
console.log(`Build heap ${heapMiB} MiB; observed free memory ${freeGiB.toFixed(1)} GiB.`);
console.log(
  "Building with Webpack in .cache/lorsain-build; the live development output is retained."
);
const child = spawn(
  process.execPath,
  [path.join(root, "node_modules/next/dist/bin/next"), "build", "--webpack"],
  {
    cwd: root,
    env,
    stdio: "inherit",
    windowsHide: true,
  }
);
child.once("error", (error) => {
  console.error(error.message);
  process.exitCode = 1;
});
child.once("exit", (code) => {
  process.exitCode = code ?? 1;
});
