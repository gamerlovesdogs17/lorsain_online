import { MongoClient } from "mongodb";
import {
  DB,
  MONGO_URI,
  call,
  createChecks,
  loadHandoff,
  loadState,
  login,
  saveState,
} from "./shared.mjs";

/**
 * Stage 2: a human-sponsored replacement bill is vetoed by the human President.
 * The following native turn closes the override stage; the override cannot
 * reach two thirds, so policy stays on the first law.
 */
const handoff = loadHandoff();
const state = loadState();
if (!state.signedBillId) throw new Error("Run terena-legis-lifecycle.mjs first");
const client = new MongoClient(MONGO_URI);
await client.connect();
const db = client.db(DB);
const { checks, check } = createChecks();

const cookies = {};
for (const role of [
  "assembly-member-and-committee-chair",
  "party-leader",
  "minister",
  "administrator",
]) {
  cookies[role] = (await login(handoff, role)).cookie;
}

async function passAndVeto({ title, optionId }) {
  let r = await call(cookies["party-leader"], "POST", "/api/country/TER/legislature/bills", {
    title,
    summary: "Replaces the current fiscal rule with a simpler statutory debt limit.",
    chamber: "terAssembly",
    category: "economy",
    provisions: [
      {
        legislationTypeId: "ter.economy.fiscal.primary",
        policyOptionId: optionId,
        effectDirection: -1,
      },
    ],
    fullText:
      "The Republic replaces the prior fiscal rule with the statutory option stated in this Act and requires annual publication of debt and borrowing figures.",
    confirmElectionRisk: true,
  });
  check(title + " proposal accepted", r.status === 201 || r.status === 200, r);
  const bill = await db
    .collection("bills")
    .findOne({ countryId: "TER", title }, { sort: { createdAt: -1 } });
  const billId = String(bill._id);
  r = await call(
    cookies["assembly-member-and-committee-chair"],
    "POST",
    "/api/country/ter/assembly/committees",
    {
      action: "review",
      committeeId: "finance-budget",
      billId,
      recommendation: "recommend_amend",
      note: "Committee reviewed the replacement and recommends adoption.",
      amendmentTitle: "Annual debt publication",
      amendmentText: "The Finance Ministry must publish debt and borrowing figures each year.",
    }
  );
  check(title + " committee review", r.status === 200, r.status);
  r = await call(
    cookies["assembly-member-and-committee-chair"],
    "POST",
    "/api/congress/bills/" + billId,
    {
      action: "cosponsor",
    }
  );
  check(title + " cosponsor", r.status === 200, r.status);
  r = await call(cookies.administrator, "POST", "/api/admin/turn/process", {});
  check(title + " scheduling turn", r.status === 200 && r.json?.success === true, r);
  let after = await db.collection("bills").findOne({ _id: bill._id });
  check(title + " scheduled active", after.status === "active", after.status);
  for (const role of ["party-leader", "assembly-member-and-committee-chair"]) {
    r = await call(cookies[role], "POST", "/api/congress/bills/" + billId, {
      action: "vote",
      vote: "for",
    });
    check(title + " vote " + role, r.status === 200, r.status);
  }
  await db
    .collection("bills")
    .updateOne(
      { _id: bill._id },
      { $set: { votingEndsOnTurn: 0, votingEndsAt: new Date(Date.now() - 1000) } }
    );
  r = await call(cookies.administrator, "POST", "/api/admin/turn/process", {});
  check(title + " resolution turn", r.status === 200 && r.json?.success === true, r);
  after = await db.collection("bills").findOne({ _id: bill._id });
  check(title + " enrolled", after.status === "enrolled", {
    status: after.status,
    for: after.votesFor,
    against: after.votesAgainst,
  });
  r = await call(cookies.minister, "POST", "/api/whitehouse/bills/" + billId + "/action", {
    decision: "veto",
    vetoMessage:
      "The Assembly should retain the existing budget framework while the fiscal outlook is reviewed.",
  });
  check(title + " president veto", r.status === 200, r);
  after = await db.collection("bills").findOne({ _id: bill._id });
  return { billId, bill: after };
}

const { billId: vetoBillId, bill: vetoBill } = await passAndVeto({
  title: "Fiscal Budget and Debt Repeal Act",
  optionId: "l0",
});
check(
  "vetoed bill recorded",
  vetoBill.presidentAction === "vetoed" && typeof vetoBill.vetoMessage === "string",
  {
    status: vetoBill.status,
    presidentAction: vetoBill.presidentAction,
  }
);
let policy = await db
  .collection("statePolicies")
  .findOne({ stateId: "ter_national", legislationTypeId: "ter.economy.fiscal.primary" });
check(
  "veto left policy at l1",
  policy.policyOptionId === "l1" &&
    policy.policyOptionIndex === 1 &&
    String(policy.enactedByBillId) === state.signedBillId,
  {
    opt: policy.policyOptionId,
    by: String(policy.enactedByBillId),
  }
);
check(
  "veto left signed bill as current law",
  (await db.collection("enactedLaws").findOne({ billId: state.signedBillId }))?.repealedAt == null,
  "signed law still active"
);

let r = { status: 200, json: { success: true } };
if (vetoBill.status === "veto_override") {
  await db
    .collection("bills")
    .updateOne(
      { _id: vetoBill._id },
      { $set: { overrideVotingEndsOnTurn: 0, overrideVotingEndsAt: new Date(Date.now() - 1000) } }
    );
  r = await call(cookies.administrator, "POST", "/api/admin/turn/process", {});
}
check("override closing turn processed", r.status === 200 && r.json?.success === true, r);
const closedVeto = await db.collection("bills").findOne({ _id: vetoBill._id });
check(
  "veto override failed",
  closedVeto.status === "override_failed" &&
    closedVeto.presidentAction === "vetoed" &&
    closedVeto.vetoMessage.length > 20,
  { status: closedVeto.status, action: closedVeto.presidentAction }
);
policy = await db
  .collection("statePolicies")
  .findOne({ stateId: "ter_national", legislationTypeId: "ter.economy.fiscal.primary" });
check(
  "override failure kept policy at l1",
  policy.policyOptionId === "l1" && String(policy.enactedByBillId) === state.signedBillId,
  policy.policyOptionId
);
check(
  "vetoed bill produced no enacted law",
  (await db.collection("enactedLaws").findOne({ billId: vetoBill._id })) == null,
  "no enacted law for vetoed bill"
);
state.vetoBillId = vetoBillId;
saveState(state);
console.log(
  JSON.stringify(
    {
      ok: true,
      checks: checks.map((entry) => entry.name),
      veto: { billId: vetoBillId, status: closedVeto.status, policy: policy.policyOptionId },
    },
    null,
    2
  )
);
await client.close();
