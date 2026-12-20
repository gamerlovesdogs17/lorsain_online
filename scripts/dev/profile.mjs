import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { DEFAULT_PROFILES, validateProfile, buildLocalEnvironment } from "./rules.mjs";

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const localDirectory = path.join(root, ".cache/lorsain-dev");

export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = file + "." + process.pid + ".tmp";
  fs.writeFileSync(temporary, JSON.stringify(value, null, 2) + "\n");
  fs.renameSync(temporary, file);
}

export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

export function loadProfile(id = "qa") {
  if (!/^[a-z][a-z0-9-]{0,31}$/.test(id)) throw new Error("Invalid profile name");
  for (const [name, defaults] of Object.entries(DEFAULT_PROFILES)) {
    const file = path.join(localDirectory, "profiles", name + ".json");
    if (!fs.existsSync(file))
      writeJson(file, {
        version: 1,
        ...defaults,
        mongoPort: 27018,
        replicaSet: "rs0",
        bindHost: "127.0.0.1",
        dataDirectory: ".cache/rebase-mongo",
        freshStorage: false,
        maxRestarts: 2,
      });
    else if (name === "terena") {
      const existing = readJson(file);
      if (existing.database === "lorsain-2-dev-terena")
        writeJson(file, { ...existing, database: defaults.database });
    }
  }
  return validateProfile(readJson(path.join(localDirectory, "profiles", id + ".json")), id);
}

export function localEnvironment(profile) {
  const file = path.join(root, ".env.local");
  const values = fs.existsSync(file) ? dotenv.parse(fs.readFileSync(file)) : {};
  const defaults = {};
  for (const name of [
    ".env",
    ".env.development",
    ".env.development.local",
    ".env.production",
    ".env.production.local",
  ]) {
    const candidate = path.join(root, name);
    if (fs.existsSync(candidate))
      for (const key of Object.keys(dotenv.parse(fs.readFileSync(candidate)))) defaults[key] = "";
  }
  const env = buildLocalEnvironment({ ...defaults, ...process.env }, values, profile);
  const dependencyDirectory = path.join(root, "node_modules");
  const resolvedDependencies = fs.realpathSync.native(dependencyDirectory);
  if (resolvedDependencies.toLowerCase() !== dependencyDirectory.toLowerCase())
    env.NODE_PATH = resolvedDependencies;
  for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET"])
    if (!env[key])
      throw new Error("Missing " + key + "; preserve or prepare ignored local secrets first");
  return env;
}
