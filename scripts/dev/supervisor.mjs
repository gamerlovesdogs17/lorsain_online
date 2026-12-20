import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { spawn, execFile } from "node:child_process";
import { promisify } from "node:util";
import { MongoClient } from "mongodb";
import { localMongoTarget } from "../rebase/check-local-runtime.mjs";
import { loadProfile, root, localDirectory, localEnvironment, writeJson } from "./profile.mjs";
import { canRestart, latestSourceChange } from "./rules.mjs";
import { repoId, serviceKey, pipeName, stateFile } from "./services.mjs";

const [service, profileId, executable, storageState] = process.argv.slice(2);
if (!["mongo", "web"].includes(service)) throw new Error("Unknown service");
const profile = loadProfile(profileId);
const key = serviceKey(service, profile);
const state = {
  version: 1,
  key,
  repoId,
  profile: profile.id,
  supervisorPid: process.pid,
  startedAt: new Date().toISOString(),
  desired: "running",
  restarts: 0,
  maxRestarts: profile.maxRestarts,
  freshStorage: storageState === "fresh",
  childPid: null,
  childStartedAt: null,
  lastExitCode: null,
  lastExitAt: null,
};
const logDirectory = path.join(localDirectory, "logs");
fs.mkdirSync(logDirectory, { recursive: true });
const output = fs.openSync(path.join(logDirectory, key + ".log"), "a");
let child;
let restarting;

const server = net.createServer((socket) => {
  let body = "";
  socket.setEncoding("utf8");
  socket.on("data", (chunk) => {
    body += chunk;
    if (body.length > 1024) {
      socket.destroy();
      return;
    }
    if (!body.includes("\n")) return;
    let command;
    try {
      command = JSON.parse(body.trim());
    } catch {
      socket.destroy();
      return;
    }
    if (command.repoId !== repoId || !["status", "stop"].includes(command.action)) {
      socket.destroy();
      return;
    }
    if (command.action === "stop") {
      state.desired = "stopped";
      clearTimeout(restarting);
      writeJson(stateFile(key), state);
      socket.end(JSON.stringify(state) + "\n", () => void stopOwnedChild());
    } else socket.end(JSON.stringify(state) + "\n");
  });
});
server.on("error", () => {
  fs.closeSync(output);
  process.exitCode = 1;
});

async function stopOwnedChild() {
  if (child && child.exitCode === null && child.signalCode === null) {
    if (service === "mongo") {
      const client = new MongoClient(localMongoTarget(profile.database), {
        serverSelectionTimeoutMS: 3000,
      });
      try {
        await client.connect();
        const identity = await client.db("admin").command({ serverStatus: 1 });
        if (identity.pid !== child.pid)
          throw new Error("The listening MongoDB process is not the owned child");
        await client.db("admin").command({ shutdown: 1, timeoutSecs: 10 });
      } catch (error) {
        if (error.name !== "MongoNetworkError") {
          state.shutdownError =
            "Graceful shutdown was not confirmed; storage and process were retained";
          writeJson(stateFile(key), state);
          return;
        }
      } finally {
        await client.close();
      }
    } else if (process.platform === "win32") {
      // The live child handle and private supervisor channel establish ownership.
      await promisify(execFile)("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
        windowsHide: true,
      }).catch(() => {});
    } else child.kill("SIGTERM");
  }
  server.close();
}

function startChild() {
  if (state.desired !== "running") return;
  const args =
    service === "mongo"
      ? [
          "--bind_ip",
          "127.0.0.1",
          "--port",
          "27018",
          "--replSet",
          "rs0",
          "--dbpath",
          path.resolve(root, profile.dataDirectory),
        ]
      : [
          path.join(root, "node_modules/next/dist/bin/next"),
          "dev",
          "--webpack",
          "--hostname",
          "127.0.0.1",
          "--port",
          String(profile.appPort),
        ];
  child = spawn(service === "mongo" ? executable : process.execPath, args, {
    cwd: root,
    env: localEnvironment(profile),
    windowsHide: true,
    stdio: ["ignore", output, output],
  });
  state.childPid = child.pid;
  state.childStartedAt = new Date().toISOString();
  state.sourceChangedAt = latestSourceChange(root);
  writeJson(stateFile(key), state);
  let spawnFailed = false;
  child.once("error", () => {
    spawnFailed = true;
  });
  child.once("close", (code) => {
    state.lastExitCode = spawnFailed ? 1 : code;
    state.lastExitAt = new Date().toISOString();
    state.childPid = null;
    if (canRestart(state, state.lastExitCode)) {
      state.restarts++;
      restarting = setTimeout(startChild, 1000 * state.restarts);
    } else {
      state.desired = "stopped";
      server.close();
    }
    writeJson(stateFile(key), state);
  });
}

server.listen(pipeName(key), () => {
  writeJson(stateFile(key), state);
  startChild();
});
process.once("SIGINT", () => {
  state.desired = "stopped";
  void stopOwnedChild();
});
process.once("SIGTERM", () => {
  state.desired = "stopped";
  void stopOwnedChild();
});
