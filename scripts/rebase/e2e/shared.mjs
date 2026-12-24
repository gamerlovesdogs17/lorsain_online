import { readFileSync, writeFileSync } from "node:fs";

export const BASE = process.env.TERENA_E2E_BASE_URL ?? "http://127.0.0.1:3023";
export const DB =
  process.env.TERENA_E2E_DB ?? "lorsain-2-dev-terena-processing-internal-alpha-e2e20261224";
export const MONGO_URI =
  process.env.TERENA_E2E_MONGO_URI ?? "mongodb://127.0.0.1:27018/?replicaSet=rs0";
export const HANDOFF_PATH = process.env.TERENA_E2E_HANDOFF ?? ".cache/owner-test-handoff.json";
export const STATE_PATH = process.env.TERENA_E2E_STATE ?? ".cache/legis-e2e-state.json";
export const RESULT_PATH = process.env.TERENA_E2E_RESULT ?? ".cache/legis-fence-e2e-result.json";

export function loadHandoff() {
  return JSON.parse(readFileSync(HANDOFF_PATH, "utf8"));
}

export function loadState() {
  try {
    return JSON.parse(readFileSync(STATE_PATH, "utf8"));
  } catch {
    return {};
  }
}

export function saveState(state) {
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2));
}

export function createChecks() {
  const checks = [];
  const check = (name, ok, detail) => {
    checks.push({ name, ok, detail });
    if (!ok) throw new Error("CHECK FAILED " + name + ": " + JSON.stringify(detail));
  };
  return { checks, check };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function login(handoff, role) {
  const account = handoff.accounts.find((entry) => entry.role === role);
  if (!account) throw new Error("No handoff account for role " + role);
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(BASE + "/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE },
      body: JSON.stringify({ email: account.email, password: handoff.password }),
    });
    if (res.status === 429) {
      const body = await res.json().catch(() => ({}));
      await sleep(((body.retryAfterSeconds ?? 30) + 2) * 1000);
      continue;
    }
    if (!res.ok) throw new Error("login " + role + " " + res.status + " " + (await res.text()));
    const setCookie = res.headers.getSetCookie?.() ?? [];
    return {
      status: res.status,
      cookie: setCookie.map((cookie) => cookie.split(";")[0]).join("; "),
      setCookie,
    };
  }
  throw new Error("login " + role + " rate limited");
}

export async function call(cookie, method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: { cookie, origin: BASE, ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* Non-JSON responses are checked through status and text. */
  }
  return { status: res.status, json, text, setCookie: res.headers.getSetCookie?.() ?? [] };
}
