/**
 * P8-X14 — account-scoped bookmark isolation against running QA web (:3011).
 */
const BASE = process.env.BASE_URL ?? "http://127.0.0.1:3011";
const PASS = process.env.QA_PASSWORD ?? "QaPhase62-pass-32chars!!";

async function login(email) {
  const jar = new Map();
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PASS }),
    redirect: "manual",
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  for (const c of setCookie) {
    const [pair] = c.split(";");
    const eq = pair.indexOf("=");
    jar.set(pair.slice(0, eq), pair.slice(eq + 1));
  }
  const single = res.headers.get("set-cookie");
  if (single && jar.size === 0) {
    const [pair] = single.split(";");
    const eq = pair.indexOf("=");
    jar.set(pair.slice(0, eq), pair.slice(eq + 1));
  }
  const cookie = [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  if (!res.ok && res.status !== 302) {
    const body = await res.text();
    throw new Error(`login failed ${email}: ${res.status} ${body}`);
  }
  if (!cookie) throw new Error(`login produced no cookie for ${email} (${res.status})`);
  return cookie;
}

async function api(cookie, path, init = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init.headers ?? {}),
      Cookie: cookie,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* ignore */
  }
  return { status: res.status, json, text };
}

async function clearBookmarks(cookie) {
  const list = await api(cookie, "/api/bookmarks");
  for (const b of list.json?.bookmarks ?? []) {
    await api(cookie, "/api/bookmarks", {
      method: "POST",
      body: JSON.stringify({ kind: b.kind, id: b.id, action: "remove" }),
    });
  }
}

const emailA = "qa61_a_phase62_fixed@example.test";
const emailB = "qa61_b_phase62_fixed@example.test";

const cookieA = await login(emailA);
const cookieB = await login(emailB);

await clearBookmarks(cookieA);
await clearBookmarks(cookieB);

const followA = await api(cookieA, "/api/bookmarks", {
  method: "POST",
  body: JSON.stringify({
    kind: "party",
    id: "PARTY_CR",
    label: "Civic Reform Party",
    href: "/parties/PARTY_CR",
    meta: "CR",
  }),
});
const followA2 = await api(cookieA, "/api/bookmarks", {
  method: "POST",
  body: JSON.stringify({
    kind: "party",
    id: "PARTY_LAB",
    label: "Labour",
    href: "/parties/PARTY_LAB",
    meta: "LAB",
  }),
});

const listA = await api(cookieA, "/api/bookmarks");
const listB = await api(cookieB, "/api/bookmarks");
const unauth = await api("", "/api/bookmarks");
const unauthWrite = await api("", "/api/bookmarks", {
  method: "POST",
  body: JSON.stringify({
    kind: "party",
    id: "PARTY_LAB",
    label: "Labour",
    href: "/parties/PARTY_LAB",
  }),
});

const aIds = new Set((listA.json?.bookmarks ?? []).map((b) => b.id));
const bIds = new Set((listB.json?.bookmarks ?? []).map((b) => b.id));
const aHasCr = aIds.has("PARTY_CR");
const aHasLab = aIds.has("PARTY_LAB");
const bHasCr = bIds.has("PARTY_CR");
const bHasLab = bIds.has("PARTY_LAB");

const followB = await api(cookieB, "/api/bookmarks", {
  method: "POST",
  body: JSON.stringify({
    kind: "party",
    id: "PARTY_NU",
    label: "National Union",
    href: "/parties/PARTY_NU",
    meta: "NU",
  }),
});
const listA2 = await api(cookieA, "/api/bookmarks");
const listB2 = await api(cookieB, "/api/bookmarks");
const aStillCr = (listA2.json?.bookmarks ?? []).some((b) => b.id === "PARTY_CR");
const aHasNu = (listA2.json?.bookmarks ?? []).some((b) => b.id === "PARTY_NU");
const bHasNu = (listB2.json?.bookmarks ?? []).some((b) => b.id === "PARTY_NU");

// Cross-account remove attempt: B cannot remove A's bookmark by entity id (scoped delete).
const crossRemove = await api(cookieB, "/api/bookmarks", {
  method: "POST",
  body: JSON.stringify({ kind: "party", id: "PARTY_CR", action: "remove" }),
});
const listA3 = await api(cookieA, "/api/bookmarks");
const aSurvivesCrossRemove = (listA3.json?.bookmarks ?? []).some((b) => b.id === "PARTY_CR");

const report = {
  followA: followA.status,
  followABookmarked: followA.json?.bookmarked,
  followA2: followA2.status,
  aHasCr,
  aHasLab,
  bHasCr,
  bHasLab,
  followB: followB.status,
  aStillCr,
  aHasNu,
  bHasNu,
  crossRemove: crossRemove.status,
  aSurvivesCrossRemove,
  unauthStatus: unauth.status,
  unauthWriteStatus: unauthWrite.status,
  aCount: (listA.json?.bookmarks ?? []).length,
  bCountAfter: (listB2.json?.bookmarks ?? []).length,
};
console.log(JSON.stringify(report, null, 2));
const ok =
  followA.status === 200 &&
  followA.json?.bookmarked === true &&
  aHasCr &&
  aHasLab &&
  !bHasCr &&
  !bHasLab &&
  followB.status === 200 &&
  aStillCr &&
  !aHasNu &&
  bHasNu &&
  aSurvivesCrossRemove &&
  unauth.status === 401 &&
  unauthWrite.status === 401;
console.log(ok ? "PASS bookmark isolation" : "FAIL bookmark isolation");
process.exit(ok ? 0 : 1);
