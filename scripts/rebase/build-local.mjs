import { spawn } from "node:child_process";
import path from "node:path";
import { loadProfile, localEnvironment, root } from "../dev/profile.mjs";

const env = localEnvironment(loadProfile("qa"));
env.NODE_ENV = "production";
env.LORSAIN_ISOLATED_BUILD = "1";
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
