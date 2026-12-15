import net from "node:net";
import path from "node:path";
import fs from "node:fs";
import crypto from "node:crypto";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { root, localDirectory } from "./profile.mjs";
import { assertSupervisorIdentity } from "./rules.mjs";

const execute = promisify(execFile);
export const repoId = crypto
  .createHash("sha256")
  .update(root.toLowerCase())
  .digest("hex")
  .slice(0, 16);
export const serviceKey = (service, profile) =>
  service === "mongo" ? "mongo-27018" : "web-" + profile.appPort;
export const stateFile = (key) => path.join(localDirectory, "services", key + ".json");
export const pipeName = (key) =>
  process.platform === "win32"
    ? "\\\\.\\pipe\\lorsain-" + repoId + "-" + key
    : path.join(localDirectory, key + ".sock");

export function requestService(key, action = "status") {
  return new Promise((resolve, reject) => {
    const socket = net.connect(pipeName(key));
    let body = "";
    socket.setEncoding("utf8");
    socket.once("connect", () => socket.write(JSON.stringify({ action, repoId }) + "\n"));
    socket.on("data", (chunk) => {
      body += chunk;
      if (body.length > 65536) socket.destroy(new Error("Oversized local supervisor response"));
      if (body.includes("\n")) {
        socket.end();
        try {
          const status = JSON.parse(body.trim());
          assertSupervisorIdentity(status, repoId, key);
          resolve(status);
        } catch (error) {
          reject(error);
        }
      }
    });
    socket.once("error", reject);
    socket.setTimeout(4000, () => socket.destroy(new Error("Supervisor did not respond")));
  });
}

export function launchSupervisor(service, profile, executable, fresh = false) {
  const child = spawn(
    process.execPath,
    [
      path.join(root, "scripts/dev/supervisor.mjs"),
      service,
      profile.id,
      executable,
      fresh ? "fresh" : "existing",
    ],
    { cwd: root, detached: true, windowsHide: true, stdio: "ignore" }
  );
  child.unref();
  return child.pid;
}

export async function listenerPids(port) {
  if (process.platform !== "win32") return [];
  const { stdout } = await execute("netstat.exe", ["-ano", "-p", "tcp"], {
    windowsHide: true,
    timeout: 10000,
  });
  return [
    ...new Set(
      stdout.split(/\r?\n/).flatMap((line) => {
        const parts = line.trim().split(/\s+/);
        return parts[0] === "TCP" && parts[1]?.endsWith(":" + port) && parts[3] === "LISTENING"
          ? [Number(parts[4])]
          : [];
      })
    ),
  ];
}

export function locateMongo() {
  const folder = path.join(process.env.ProgramFiles || "C:/Program Files", "MongoDB/Server");
  if (fs.existsSync(folder)) {
    const versions = fs
      .readdirSync(folder)
      .filter((v) => /^\d+\.\d+$/.test(v))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    for (const version of versions) {
      const file = path.join(folder, version, "bin/mongod.exe");
      if (fs.existsSync(file)) return file;
    }
  }
  for (const directory of (process.env.PATH || "").split(path.delimiter)) {
    const file = path.join(directory, process.platform === "win32" ? "mongod.exe" : "mongod");
    if (fs.existsSync(file)) return file;
  }
  throw new Error(
    "MongoDB executable missing. Install MongoDB locally; no service or storage was changed"
  );
}
