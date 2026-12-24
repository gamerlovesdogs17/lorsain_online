import { writeFileSync } from "node:fs";
import { MongoClient } from "mongodb";
import {
  BASE,
  DB,
  MONGO_URI,
  RESULT_PATH,
  call,
  createChecks,
  loadHandoff,
  loadState,
  login,
} from "./shared.mjs";

/**
 * Verifies the central HTTP write fence during a reset admission claim.
 * Run against the isolated E2E server and database after the legislation
 * harness has completed.
 */
const handoff = loadHandoff();
const state = loadState();
const client = new MongoClient(MONGO_URI);
await client.connect();
const db = client.db(DB);
const { checks, check } = createChecks();

const assembly = await login(handoff, "assembly-member-and-committee-chair");
const admin = await login(handoff, "administrator");
check(
  "logins before fence",
  assembly.status === 200 && admin.status === 200 && assembly.cookie && admin.cookie,
  {
    a: assembly.status,
    b: admin.status,
  }
);

const assemblyChar = await db.collection("characters").findOne({ name: "Owner Assembly Member" });
if (!assemblyChar) throw new Error("Missing fixture Assembly character");
const before = {
  turn: (await db.collection("gameState").findOne({ _id: "current" })).currentTurn,
  bills: await db.collection("bills").countDocuments({}),
  users: await db.collection("users").countDocuments({}),
  actions: assemblyChar.actions,
};

let fenceSet = false;
try {
  await db
    .collection("gameState")
    .updateOne({ _id: "current" }, { $set: { resetAdmissionId: "fence-e2e-20261224" } });
  fenceSet = true;
  const writes = [
    [
      "legislative bill action",
      assembly.cookie,
      "/api/congress/bills/" + (state.replacedBillId ?? state.billId),
      { action: "cosponsor" },
    ],
    ["player political action", assembly.cookie, "/api/actions/execute", { action: "test" }],
    ["financial/admin economy write", admin.cookie, "/api/admin/economy/budgets", {}],
    [
      "account password change",
      assembly.cookie,
      "/api/auth/change-password",
      { currentPassword: "x", newPassword: "y" },
    ],
    ["admin turn process", admin.cookie, "/api/admin/turn/process", {}],
  ];
  for (const [name, cookie, path, body] of writes) {
    const result = await call(cookie, "POST", path, body);
    check(
      "fence blocks " + name,
      result.status === 409 && result.json?.code === "world_reset_in_progress",
      {
        status: result.status,
        code: result.json?.code ?? result.text.slice(0, 200),
      }
    );
  }
  const ordinary = handoff.accounts.find((entry) => entry.role === "ordinary-player");
  const authWrite = await fetch(BASE + "/api/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE },
    body: JSON.stringify({ email: ordinary.email, password: handoff.password }),
  });
  const authCookies = authWrite.headers.getSetCookie?.() ?? [];
  check("fence blocks login during reset", authWrite.status === 409 && authCookies.length === 0, {
    status: authWrite.status,
    cookies: authCookies.length,
  });
  const getBill = await call(
    assembly.cookie,
    "GET",
    "/api/congress/bills/" + (state.replacedBillId ?? state.billId)
  );
  check("GET bill works during fence", getBill.status === 200, getBill.status);
  const getHome = await call("", "GET", "/");
  check("GET home works during fence", getHome.status === 200, getHome.status);
  const during = {
    turn: (await db.collection("gameState").findOne({ _id: "current" })).currentTurn,
    bills: await db.collection("bills").countDocuments({}),
    users: await db.collection("users").countDocuments({}),
    actions: (await db.collection("characters").findOne({ _id: assemblyChar._id })).actions,
  };
  check(
    "no state mutation during fence",
    during.turn === before.turn &&
      during.bills === before.bills &&
      during.users === before.users &&
      during.actions === before.actions,
    { before, during }
  );
} finally {
  if (fenceSet) {
    await db
      .collection("gameState")
      .updateOne({ _id: "current" }, { $set: { resetAdmissionId: null } });
  }
}

const afterLogin = await login(handoff, "ordinary-player");
check(
  "login works after fence clears",
  afterLogin.status === 200 && afterLogin.setCookie.length > 0,
  afterLogin.status
);
const badAfter = await call(assembly.cookie, "POST", "/api/auth/change-password", {
  currentPassword: "x",
  newPassword: "y",
});
check(
  "write passes gate after fence clears",
  badAfter.status !== 409 && badAfter.status !== 503,
  badAfter.status
);

const result = {
  ok: true,
  checks: checks.map((entry) => entry.name),
  blockedWrites: 6,
  readsAllowed: 2,
  cleared: true,
};
writeFileSync(RESULT_PATH, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
await client.close();
