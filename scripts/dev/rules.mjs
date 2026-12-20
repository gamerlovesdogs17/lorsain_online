import fs from "node:fs";
import path from "node:path";

export const DEFAULT_PROFILES = {
  qa: { database: "lorsain-2-vacant-rc-20261214", appPort: 3010 },
  fallback: { database: "lorsain-2-vacant-dev", appPort: 3010 },
  terena: {
    database: "lorsain-2-dev-terena-processing-internal-alpha-20261220-s21",
    appPort: 3010,
  },
};

export const PLAYABLE_TERENA_DATABASE =
  /^lorsain-2-dev-terena-processing-internal-alpha-[a-z0-9-]+$/;

export function validateProfile(value, id) {
  if (!/^[a-z][a-z0-9-]{0,31}$/.test(id)) throw new Error("Invalid local profile name");
  if (
    !value ||
    value.version !== 1 ||
    !/^lorsain-2-(dev|vacant)(-[a-z0-9-]+)?$/.test(value.database) ||
    !Number.isInteger(value.appPort) ||
    value.appPort < 1024 ||
    value.appPort > 65535 ||
    value.mongoPort !== 27018 ||
    value.replicaSet !== "rs0" ||
    value.bindHost !== "127.0.0.1" ||
    !/^\.cache\/[a-zA-Z0-9/_-]+$/.test(value.dataDirectory) ||
    typeof value.freshStorage !== "boolean" ||
    !Number.isInteger(value.maxRestarts) ||
    value.maxRestarts < 0 ||
    value.maxRestarts > 2
  )
    throw new Error("Profile must select isolated loopback rs0 storage and a dev/vacant database");
  if (id === "terena" && !PLAYABLE_TERENA_DATABASE.test(value.database))
    throw new Error(
      "The terena profile must select a qualified internal-alpha Terena processing database"
    );
  const allowed = new Set([
    "version",
    "database",
    "appPort",
    "mongoPort",
    "replicaSet",
    "bindHost",
    "dataDirectory",
    "freshStorage",
    "maxRestarts",
  ]);
  if (Object.keys(value).some((key) => !allowed.has(key)))
    throw new Error("Unknown profile setting; secrets belong in ignored .env.local");
  return { ...value, id };
}

export function buildLocalEnvironment(inherited, localValues, profile) {
  const env = Object.fromEntries(
    [...new Set([...Object.keys(inherited), ...Object.keys(localValues)])].map((key) => [key, ""])
  );
  for (const key of [
    "SystemRoot",
    "SYSTEMROOT",
    "WINDIR",
    "PATH",
    "Path",
    "PATHEXT",
    "COMSPEC",
    "TEMP",
    "TMP",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "HOMEDRIVE",
    "HOMEPATH",
    "OS",
    "NUMBER_OF_PROCESSORS",
    "PROCESSOR_ARCHITECTURE",
    "PSModulePath",
  ])
    if (inherited[key]) env[key] = inherited[key];
  for (const key of ["AUTH_SECRET", "ADMIN_REGISTRATION_KEY", "CRON_SECRET"])
    env[key] = localValues[key] ?? inherited[key] ?? "";
  return {
    ...env,
    MONGODB_URI: "mongodb://127.0.0.1:27018/" + profile.database + "?replicaSet=rs0",
    MONGODB_DB: profile.database,
    MONGO_DB_NAME: profile.database,
    NEXT_PUBLIC_BASE_URL: "http://127.0.0.1:" + profile.appPort,
    DISABLE_DEV_BACKGROUND: "1",
    CRON_OWNER: "none",
    NEXT_TELEMETRY_DISABLED: "1",
    SENTRY_TELEMETRY_DISABLED: "1",
    AHD_BROWSER_JOURNEY: "1",
    LORSAIN_DEV_PROFILE: profile.id,
  };
}

export function assertSupervisorIdentity(status, repository, key) {
  if (
    status?.repoId !== repository ||
    status?.key !== key ||
    !Number.isSafeInteger(status?.supervisorPid) ||
    status.supervisorPid <= 0
  )
    throw new Error("Supervisor identity mismatch");
}

export function canRestart(state, exitCode) {
  return state.desired === "running" && exitCode !== 0 && state.restarts < state.maxRestarts;
}

export function assertApplicationIdentity(status, profile) {
  if (
    status?.database !== profile.database ||
    status?.backgroundDisabled !== true ||
    status?.cronOwner !== "none" ||
    status?.replicaSet !== "rs0" ||
    status?.writablePrimary !== true
  )
    throw new Error(
      "Port belongs to an unqualified app or a different database; nothing was stopped"
    );
}

export function assertPlayableTerenaWorld(profile, mongo) {
  if (!PLAYABLE_TERENA_DATABASE.test(profile.database))
    throw new Error("The selected database is not a qualified internal-alpha Terena target");
  if (!mongo?.initialized || !mongo.world)
    throw new Error("The intended playable Terena development world is not initialized");
  if (mongo.world.preset !== "2028-default")
    throw new Error("The selected Terena development world does not use the 2028-default preset");
  if (mongo.world.developmentInitialization?.version !== 1)
    throw new Error("The selected world has not completed isolated development initialization");
  if (mongo.terena?.status !== "active" || mongo.terena?.enabledForPlayers !== true)
    throw new Error(
      "Terena player admission is closed on the selected world; open it through the qualified Internal Alpha path before startup"
    );
}

export function latestSourceChange(root) {
  let latest = 0;
  const visit = (target) => {
    let stat;
    try {
      stat = fs.statSync(target);
    } catch {
      return;
    }
    if (stat.isDirectory()) {
      let entries;
      try {
        entries = fs.readdirSync(target);
      } catch {
        return;
      }
      for (const entry of entries) visit(path.join(target, entry));
    } else if (stat.isFile()) latest = Math.max(latest, stat.mtimeMs);
  };
  for (const item of [
    "src",
    "public",
    "messages",
    ".env.local",
    "next.config.ts",
    "next.config.mjs",
    "next.config.js",
    "package.json",
    "tsconfig.json",
  ])
    visit(path.join(root, item));
  return latest;
}

export function needsWebRestart(status, profile, sourceChange) {
  if (!status?.owned) return null;
  if (status.profile !== profile.id)
    return "profile changed from " + String(status.profile) + " to " + profile.id;
  if (typeof status.sourceChangedAt !== "number" || status.sourceChangedAt !== sourceChange)
    return "local source code changed since the running app started";
  if (!status.childPid) return "owned application process is not running";
  return null;
}

export function nodeVersionSupported(version) {
  const [major, minor] = version.replace(/^v/, "").split(".").map(Number);
  return (
    (major === 20 && minor >= 19) ||
    major === 21 ||
    (major === 22 && minor >= 12) ||
    (major === 23 && minor >= 2) ||
    major > 23
  );
}
