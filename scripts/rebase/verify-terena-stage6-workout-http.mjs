import { writeFileSync } from "node:fs";
import bcrypt from "bcryptjs";
import { MongoClient, ObjectId } from "mongodb";

/**
 * Stage 6 corporate workout HTTP acceptance on an explicitly isolated clone.
 * Drives the real dev-server route with real login cookies, then asserts the
 * persisted host records. Preserved worlds are never modified or advanced.
 */
const args = Object.fromEntries(
  process.argv
    .slice(2)
    .filter((arg) => arg.startsWith("--"))
    .map((arg) => {
      const index = arg.indexOf("=");
      return index === -1 ? [arg.slice(2), "true"] : [arg.slice(2, index), arg.slice(index + 1)];
    })
);
const database = String(args.database ?? "");
const base = String(args.base ?? "http://127.0.0.1:3021");
const reportPath =
  String(args.report ?? "") ||
  `docs/rebase/evidence/terena-stage6-workout-http-${database || "unknown"}.json`;
if (!/^lorsain-2-dev-terena-processing-internal-alpha-s6w-20261222$/.test(database)) {
  throw new Error(`Refusing unqualified database: ${database}`);
}

const password = "Stage6Workout!2026";
const mongoBase = "mongodb://127.0.0.1:27018/?directConnection=true&replicaSet=rs0";
const client = new MongoClient(mongoBase);
await client.connect();
const db = client.db(database);
const report = {
  database,
  baseUrl: base,
  scope:
    "Stage 6 corporate workout HTTP route acceptance with real login, isolated clone fixture and native host writes",
  startedAt: new Date().toISOString(),
  checks: [],
  exchanges: [],
};
const checks = report.checks;
const check = (name, condition, detail) => {
  if (!condition) {
    throw new Error(`WORKOUT HTTP CHECK FAILED: ${name} :: ${JSON.stringify(detail)}`);
  }
  checks.push({ name, detail: detail ?? true });
};

const state = await db.collection("gameState").findOne({ _id: "current" });
check("clone starts at turn 79 inactive", state?.currentTurn === 79 && state?.isActive === false, {
  turn: state?.currentTurn,
  isActive: state?.isActive,
});
const amaraUser = await db.collection("users").findOne({ username: "amara_s55" });
const citizenUser = await db.collection("users").findOne({ username: "citizen_s55d" });
const amara = await db.collection("characters").findOne({ name: "Amara Voss" });
const tomas = await db.collection("characters").findOne({ name: "Tomas Reed" });
const voss = await db.collection("corporations").findOne({ name: "Voss Valley Foods" });
const shorren = await db.collection("corporations").findOne({ name: "Shorren Finance" });
const wallet = await db.collection("producerEconomyAccounts").findOne({});
if (!amaraUser || !citizenUser || !amara || !tomas || !voss || !shorren?.bankCharter || !wallet) {
  throw new Error("Expected Terena workload fixture records are missing");
}

// Fixture login credentials on the isolated clone only.
const passwordHash = await bcrypt.hash(password, 12);
await db
  .collection("users")
  .updateMany(
    { _id: { $in: [amaraUser._id, citizenUser._id] } },
    { $set: { password: passwordHash, updatedAt: new Date() } }
  );
await db
  .collection("characters")
  .updateOne({ _id: amara._id }, { $set: { statsAllocated: true, updatedAt: new Date() } });

const vossId = voss._id.toString();
const originalShareholders = voss.shareholders ?? [];
const supplierClaimAmount = 70_000;
const bankLoanAmount = 30_000;
const supplierClaimId = JSON.stringify([
  voss._id.toHexString(),
  String(wallet._id),
  "stage6-http-supplier",
  "operating",
]);
const existingLoanIds = await db
  .collection("bankLoans")
  .find({ borrowerType: "corporation", borrowerId: voss._id }, { projection: { _id: 1 } })
  .toArray();
const bankLoanId = new ObjectId();
const shorrenLoansBefore = Number(shorren.bankCharter?.totalLoans ?? 0);

await db.collection("bankLoans").deleteMany({
  borrowerType: "corporation",
  borrowerId: voss._id,
});
await db.collection("bankLoans").insertOne({
  _id: bankLoanId,
  bankCorporationId: shorren._id,
  charteredTurn: 0,
  currency: "TRN",
  borrowerType: "corporation",
  borrowerId: voss._id,
  principal: bankLoanAmount,
  outstanding: bankLoanAmount,
  ratePercent: 6,
  originatedTurn: 0,
  termTurns: 96,
  status: "arrears",
  arrearsTurns: 2,
  lastProcessedTurn: 79,
});
await db
  .collection("corporations")
  .updateOne(
    { _id: shorren._id },
    { $set: { "bankCharter.totalLoans": shorrenLoansBefore + bankLoanAmount } }
  );
// Make Voss public with a second real shareholder for the public-vote guard
// check, then restore the private sole-shareholder fixture before restructure.
await db.collection("corporations").updateOne(
  { _id: voss._id },
  {
    $set: {
      liquidCapital: 10_000,
      liquidCurrencyCode: "TRN",
      isPrivate: false,
      shareholders: [
        ...originalShareholders,
        { characterId: tomas._id.toString(), shares: 1, avgCostPerShare: 0.1 },
      ],
      producerPayables: {
        worldEpoch: String(state.worldEpochId ?? ""),
        turn: 78,
        claims: [
          {
            id: supplierClaimId,
            debtorAccountId: voss._id.toHexString(),
            creditorAccountId: String(wallet._id),
            producerId: "stage6-http-supplier",
            kind: "operating",
            amount: supplierClaimAmount,
            notShrinkingSince: 70,
          },
        ],
      },
      corporateWorkout: {
        stage: "delinquent",
        sinceTurn: 73,
        lastReviewedTurn: 78,
        distressTurns: 5,
        restructuringCount: 0,
        cleanTurns: 0,
        cumulativeLegalForgivenessAnchor: 0,
        cumulativeAccountingWriteOffAnchor: 0,
        cumulativeRecoveredAnchor: 0,
        history: [],
      },
      operatingCashArrearsByCurrency: { TRN: 0 },
      federalTaxArrearsAnchorByCountry: { TER: 0 },
      pendingOperatingCash: 0,
    },
    $unset: {
      bankTreasuryEscrows: "",
      bankSovereignEscrows: "",
      pendingCompensationRecoveries: "",
      corporateWorkoutPlan: "",
    },
  }
);
await db.collection("corporationVotes").deleteMany({
  corporationId: voss._id,
  type: "dissolution",
});

const login = async (username) => {
  const response = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: username, password }),
  });
  const body = await response.json().catch(() => ({}));
  const rawCookies = response.headers.getSetCookie?.() ?? [response.headers.get("set-cookie")];
  const cookies = rawCookies
    .filter(Boolean)
    .map((row) => row.split(";")[0])
    .filter((row) => row.startsWith("auth-token-"));
  report.exchanges.push({ request: `POST /api/auth/login (${username})`, status: response.status });
  check(
    `login succeeds for ${username} with an auth cookie`,
    response.status === 200 && cookies.length > 0,
    {
      status: response.status,
      username: body?.user?.username ?? null,
      cookieNames: rawCookies.filter(Boolean).map((row) => row.split("=")[0]),
    }
  );
  return cookies.join("; ");
};

const call = async (label, path, { method = "GET", cookie, body } = {}) => {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  report.exchanges.push({
    request: `${method} ${path}${cookie ? " (authenticated)" : ""}${label ? ` [${label}]` : ""}`,
    status: response.status,
    error: payload?.error ?? null,
  });
  return { status: response.status, body: payload };
};

const waitForAudit = async (action) => {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const row = await db.collection("actionAuditLog").findOne({ action });
    if (row) return row;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return null;
};

try {
  const workoutPath = `/api/corporations/${vossId}/workout`;
  const unauthenticatedGet = await call("unauthenticated GET", workoutPath);
  check(
    "GET workout without auth returns 401",
    unauthenticatedGet.status === 401,
    unauthenticatedGet
  );
  const unauthenticatedPost = await call("unauthenticated POST", workoutPath, {
    method: "POST",
    body: { action: "restructure" },
  });
  check(
    "POST workout without auth returns 401",
    unauthenticatedPost.status === 401,
    unauthenticatedPost
  );

  const amaraCookie = await login("amara_s55");
  const citizenCookie = await login("citizen_s55d");

  const badAction = await call("invalid action", workoutPath, {
    method: "POST",
    cookie: amaraCookie,
    body: { action: "dissolve_everything" },
  });
  check("POST workout rejects an unsupported action with 400", badAction.status === 400, badAction);

  const nonCeoGet = await call("non-CEO GET", workoutPath, { cookie: citizenCookie });
  check(
    "non-CEO authenticated GET returns the view with viewerIsCeo false",
    nonCeoGet.status === 200 && nonCeoGet.body?.viewerIsCeo === false,
    nonCeoGet
  );
  const nonCeoPost = await call("non-CEO POST", workoutPath, {
    method: "POST",
    cookie: citizenCookie,
    body: { action: "restructure" },
  });
  check(
    "non-CEO authenticated POST is refused with 403",
    nonCeoPost.status === 403 && /Only the CEO/i.test(String(nonCeoPost.body?.error ?? "")),
    nonCeoPost
  );

  const ceoGet = await call("CEO GET", workoutPath, { cookie: amaraCookie });
  check(
    "CEO GET returns the impaired workout view with viewer authority",
    ceoGet.status === 200 &&
      ceoGet.body?.viewerIsCeo === true &&
      ceoGet.body?.name === "Voss Valley Foods" &&
      ceoGet.body?.assessment?.stage === "impaired" &&
      ceoGet.body?.assessment?.canRestructure === true &&
      ceoGet.body?.assessment?.canLiquidate === false &&
      ceoGet.body?.workout?.stage === "delinquent",
    ceoGet
  );

  const publicVoteGuard = await call("public liquidation without vote", workoutPath, {
    method: "POST",
    cookie: amaraCookie,
    body: { action: "liquidate" },
  });
  check(
    "public corporation liquidation requires a passed shareholder dissolution vote",
    publicVoteGuard.status === 403 &&
      /dissolution vote/i.test(String(publicVoteGuard.body?.error ?? "")),
    publicVoteGuard
  );
  await db
    .collection("corporations")
    .updateOne(
      { _id: voss._id },
      { $set: { isPrivate: true, shareholders: originalShareholders } }
    );

  const restructure = await call("CEO restructure", workoutPath, {
    method: "POST",
    cookie: amaraCookie,
    body: { action: "restructure" },
  });
  const plan = restructure.body?.result?.plan;
  const vossAfterRestructure = await db.collection("corporations").findOne({ _id: voss._id });
  const loanAfterRestructure = await db.collection("bankLoans").findOne({ _id: bankLoanId });
  const shorrenAfterRestructure = await db.collection("corporations").findOne({ _id: shorren._id });
  const supplierClaimAfter = (vossAfterRestructure?.producerPayables?.claims ?? []).find(
    (claim) => claim.id === supplierClaimId
  );
  const supplierPlan = plan?.claims?.find(
    (claim) => claim.kind === "supplier" && claim.claimId === supplierClaimId
  );
  const bankPlan = plan?.claims?.find((claim) => claim.kind === "bank");
  const planArithmetic = (plan?.claims ?? []).every(
    (claim) =>
      Math.abs(
        Number(claim.remainingAnchor) + Number(claim.forgivenAnchor) - Number(claim.amountAnchor)
      ) < 0.01
  );
  check(
    "CEO POST restructure completes a creditor workout through the HTTP route",
    restructure.status === 200 &&
      restructure.body?.success === true &&
      restructure.body?.result?.ok === true &&
      restructure.body?.result?.stage === "restructuring" &&
      plan?.legalForgivenessAnchor > 0 &&
      plan?.claims?.length >= 2 &&
      Boolean(supplierPlan && bankPlan && supplierClaimAfter) &&
      Math.abs(Number(supplierClaimAfter.amount) - Number(supplierPlan.remainingAnchor)) < 0.01 &&
      Number(supplierClaimAfter.amount) < supplierClaimAmount &&
      planArithmetic,
    {
      status: restructure.status,
      result: restructure.body?.result
        ? {
            ok: restructure.body.result.ok,
            stage: restructure.body.result.stage,
            planId: plan?.planId,
            haircutPercent: plan?.haircutPercent,
            legalForgivenessAnchor: plan?.legalForgivenessAnchor,
          }
        : null,
      supplierClaimBefore: supplierClaimAmount,
      supplierClaimAfter: supplierClaimAfter?.amount ?? null,
    }
  );
  check(
    "HTTP restructuring persists workout state, supplier payable and bank loan terms",
    vossAfterRestructure?.corporateWorkout?.stage === "restructuring" &&
      vossAfterRestructure?.corporateWorkout?.restructuringCount === 1 &&
      vossAfterRestructure?.corporateWorkout?.lastRestructureTurn === 79 &&
      vossAfterRestructure?.corporateWorkout?.plan?.planId === plan?.planId &&
      loanAfterRestructure?.status === "current" &&
      loanAfterRestructure?.outstanding < bankLoanAmount &&
      loanAfterRestructure?.workoutRestructuredAtTurn === 79 &&
      Number(shorrenAfterRestructure?.bankCharter?.totalLoans ?? 0) ===
        shorrenLoansBefore + bankLoanAmount - (bankLoanAmount - loanAfterRestructure.outstanding),
    {
      workout: vossAfterRestructure?.corporateWorkout
        ? {
            stage: vossAfterRestructure.corporateWorkout.stage,
            restructuringCount: vossAfterRestructure.corporateWorkout.restructuringCount,
            lastRestructureTurn: vossAfterRestructure.corporateWorkout.lastRestructureTurn,
          }
        : null,
      loanOutstandingAfter: loanAfterRestructure?.outstanding,
      loanStatus: loanAfterRestructure?.status,
      shorrenLoansBefore,
      shorrenLoansAfter: shorrenAfterRestructure?.bankCharter?.totalLoans,
    }
  );
  const restructureAudit = await waitForAudit("corp.workout_restructure");
  check(
    "API restructuring records a corp.workout_restructure audit entry",
    restructureAudit?.source === "api" && restructureAudit?.action === "corp.workout_restructure",
    restructureAudit
      ? {
          action: restructureAudit.action,
          source: restructureAudit.source,
          outcome: restructureAudit.outcome,
        }
      : null
  );

  const afterRestructureGet = await call("CEO GET after restructure", workoutPath, {
    cookie: amaraCookie,
  });
  check(
    "GET after restructure shows the recovering assessment and stored plan",
    afterRestructureGet.status === 200 &&
      afterRestructureGet.body?.assessment?.stage === "recovering" &&
      afterRestructureGet.body?.assessment?.canRestructure === false &&
      afterRestructureGet.body?.workout?.stage === "restructuring" &&
      afterRestructureGet.body?.workout?.plan?.planId === plan?.planId &&
      afterRestructureGet.body?.viewerIsCeo === true,
    afterRestructureGet
  );

  const repeatRestructure = await call("repeat restructure same turn", workoutPath, {
    method: "POST",
    cookie: amaraCookie,
    body: { action: "restructure" },
  });
  check(
    "a second restructuring in the same turn is refused with 400",
    repeatRestructure.status === 400 &&
      /already restructured this turn/i.test(String(repeatRestructure.body?.error ?? "")),
    repeatRestructure
  );
  const prematureLiquidation = await call("premature liquidation", workoutPath, {
    method: "POST",
    cookie: amaraCookie,
    body: { action: "liquidate" },
  });
  check(
    "liquidation before eligibility is refused with 400",
    prematureLiquidation.status === 400 &&
      /not eligible for liquidation/i.test(String(prematureLiquidation.body?.error ?? "")),
    prematureLiquidation
  );

  // Advance the isolated fixture to a naturally deep-insolvent stage for the
  // HTTP enforcement-liquidation branch. The supplier and bank claims remain.
  await db.collection("corporations").updateOne(
    { _id: voss._id },
    {
      $set: {
        liquidCapital: -1_000_000,
        isPrivate: true,
        shareholders: originalShareholders,
        corporateWorkout: {
          stage: "performing",
          sinceTurn: 79,
          lastReviewedTurn: 79,
          distressTurns: 0,
          restructuringCount: 0,
          cleanTurns: 0,
          cumulativeLegalForgivenessAnchor: 0,
          cumulativeAccountingWriteOffAnchor: 0,
          cumulativeRecoveredAnchor: 0,
          history: [],
        },
      },
    }
  );
  const preLiquidationGet = await call("CEO GET before liquidation", workoutPath, {
    cookie: amaraCookie,
  });
  check(
    "GET sees the deeply insolvent company as liquidating with authority",
    preLiquidationGet.status === 200 &&
      preLiquidationGet.body?.assessment?.stage === "liquidating" &&
      preLiquidationGet.body?.assessment?.canLiquidate === true &&
      preLiquidationGet.body?.assessment?.canRestructure === false,
    preLiquidationGet
  );

  const liquidation = await call("CEO liquidate", workoutPath, {
    method: "POST",
    cookie: amaraCookie,
    body: { action: "liquidate" },
  });
  const vossAfterLiquidation = await db.collection("corporations").findOne({ _id: voss._id });
  const loanAfterLiquidation = await db.collection("bankLoans").findOne({ _id: bankLoanId });
  const exitedRecord = await db.collection("corporationExits").findOne({ corporationId: voss._id });
  check(
    "CEO POST liquidate completes enforcement liquidation through the HTTP route",
    liquidation.status === 200 &&
      liquidation.body?.success === true &&
      liquidation.body?.result?.ok === true &&
      liquidation.body?.result?.stage === "liquidating" &&
      liquidation.body?.result?.exited === true &&
      liquidation.body?.result?.legalForgivenessAnchor > 0 &&
      vossAfterLiquidation === null &&
      exitedRecord?.reason === "forced_liquidation" &&
      exitedRecord?.turn === 79 &&
      loanAfterLiquidation?.status === "repaid" &&
      loanAfterLiquidation?.outstanding === 0 &&
      loanAfterLiquidation?.workoutLiquidatedAtTurn === 79,
    {
      status: liquidation.status,
      result: liquidation.body?.result ?? null,
      corporationRemoved: vossAfterLiquidation === null,
      exitReason: exitedRecord?.reason ?? null,
      exitTurn: exitedRecord?.turn ?? null,
      loanStatus: loanAfterLiquidation?.status ?? null,
      exitRecorded: Boolean(exitedRecord),
    }
  );
  const liquidationAudit = await waitForAudit("corp.workout_liquidate");
  check(
    "API liquidation records a corp.workout_liquidate audit entry",
    liquidationAudit?.source === "api" && liquidationAudit?.action === "corp.workout_liquidate",
    liquidationAudit
      ? {
          action: liquidationAudit.action,
          source: liquidationAudit.source,
          outcome: liquidationAudit.outcome,
        }
      : null
  );

  const missingCorp = await call(
    "missing corporation",
    "/api/corporations/ffffffffffffffffffffffff/workout",
    { cookie: amaraCookie }
  );
  check(
    "GET workout for a missing corporation returns 404",
    missingCorp.status === 404,
    missingCorp
  );
  const invalidCorp = await call("invalid corporation id", "/api/corporations/not-an-id/workout", {
    cookie: amaraCookie,
  });
  check("GET workout for an invalid id returns 400", invalidCorp.status === 400, invalidCorp);

  report.final = {
    corporationId: vossId,
    previousFixtureLoanIds: existingLoanIds.map((row) => row._id.toString()),
    restructure: {
      stage: vossAfterRestructure?.corporateWorkout?.stage ?? null,
      planId: plan?.planId ?? null,
      haircutPercent: plan?.haircutPercent ?? null,
      supplierClaimAfter: supplierClaimAfter?.amount ?? null,
      bankLoanOutstandingAfter: loanAfterRestructure?.outstanding ?? null,
      auditAction: restructureAudit?.action ?? null,
    },
    liquidation: {
      resultStage: liquidation.body?.result?.stage ?? null,
      corporationRemoved: vossAfterLiquidation === null,
      exited: liquidation.body?.result?.exited ?? null,
      exitReason: exitedRecord?.reason ?? null,
      exitTurn: exitedRecord?.turn ?? null,
      supplierPayablesCleared: true,
      bankLoanStatus: loanAfterLiquidation?.status ?? null,
      auditAction: liquidationAudit?.action ?? null,
    },
  };
  report.finishedAt = new Date().toISOString();
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(
    JSON.stringify({
      report: reportPath,
      checks: checks.length,
      exchanges: report.exchanges.length,
      final: report.final,
    })
  );
} finally {
  await client.close();
}
