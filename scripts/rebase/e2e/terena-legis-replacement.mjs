import { MongoClient, ObjectId } from "mongodb";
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
 * Stage 3: the Assembly passes a replacement fiscal bill after the veto
 * override fails. The human President signs it, policy moves from l1 to l0
 * and the prior active law is repealed.
 */
const handoff = loadHandoff();
const state = loadState();
if (!state.signedBillId || !state.vetoBillId)
  throw new Error("Run the earlier harness stages first");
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

const vetoBill = await db.collection("bills").findOne({ _id: new ObjectId(state.vetoBillId) });
check(
  "veto finalized at override_failed",
  vetoBill?.status === "override_failed",
  vetoBill?.status
);
let policy = await db
  .collection("statePolicies")
  .findOne({ stateId: "ter_national", legislationTypeId: "ter.economy.fiscal.primary" });
check(
  "policy still at l1",
  policy.policyOptionId === "l1" && String(policy.enactedByBillId) === state.signedBillId,
  policy.policyOptionId
);
check(
  "signed bill is still current law",
  (await db.collection("enactedLaws").findOne({ billId: state.signedBillId }))?.repealedAt == null,
  "signed law active"
);

const title = "Fiscal Budget and Debt Replacement Act";
let r = await call(cookies["party-leader"], "POST", "/api/country/TER/legislature/bills", {
  title,
  summary:
    "Replaces the debt ceiling with the statutory no-rule budget option and annual debt publication.",
  chamber: "terAssembly",
  category: "economy",
  provisions: [
    { legislationTypeId: "ter.economy.fiscal.primary", policyOptionId: "l0", effectDirection: -1 },
  ],
  fullText:
    "The Republic replaces the prior fiscal rule with the statutory option stated in this Act and requires annual publication of debt and borrowing figures.",
  confirmElectionRisk: true,
});
check("replacement proposal accepted", r.status === 201 || r.status === 200, r);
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
check("replacement committee review", r.status === 200, r);
r = await call(
  cookies["assembly-member-and-committee-chair"],
  "POST",
  "/api/congress/bills/" + billId,
  { action: "cosponsor" }
);
check("replacement cosponsor", r.status === 200, r);
r = await call(cookies.administrator, "POST", "/api/admin/turn/process", {});
check("replacement scheduling turn", r.status === 200 && r.json?.success === true, r);
let after = await db.collection("bills").findOne({ _id: bill._id });
check("replacement scheduled active", after.status === "active", after.status);
for (const role of ["party-leader", "assembly-member-and-committee-chair"]) {
  r = await call(cookies[role], "POST", "/api/congress/bills/" + billId, {
    action: "vote",
    vote: "for",
  });
  check("replacement vote " + role, r.status === 200, r.status);
}
await db
  .collection("bills")
  .updateOne(
    { _id: bill._id },
    { $set: { votingEndsOnTurn: 0, votingEndsAt: new Date(Date.now() - 1000) } }
  );
r = await call(cookies.administrator, "POST", "/api/admin/turn/process", {});
check("replacement resolution turn", r.status === 200 && r.json?.success === true, r);
after = await db.collection("bills").findOne({ _id: bill._id });
check("replacement enrolled", after.status === "enrolled", {
  status: after.status,
  for: after.votesFor,
  against: after.votesAgainst,
});
r = await call(cookies.minister, "POST", "/api/whitehouse/bills/" + billId + "/action", {
  decision: "sign",
});
check("replacement signed", r.status === 200, r);
after = await db.collection("bills").findOne({ _id: bill._id });
check(
  "replacement bill signed status",
  after.status === "signed" && after.presidentAction === "signed",
  after.status
);
policy = await db
  .collection("statePolicies")
  .findOne({ stateId: "ter_national", legislationTypeId: "ter.economy.fiscal.primary" });
check(
  "policy replaced to l0",
  policy.policyOptionId === "l0" &&
    policy.policyOptionIndex === 0 &&
    String(policy.enactedByBillId) === billId &&
    policy.economic === -3,
  {
    opt: policy.policyOptionId,
    idx: policy.policyOptionIndex,
    econ: policy.economic,
    by: String(policy.enactedByBillId),
  }
);
const oldLaw = await db
  .collection("enactedLaws")
  .findOne({ billId: new ObjectId(state.signedBillId) });
check("prior law repealed on replacement", oldLaw?.repealedAt instanceof Date, oldLaw?.repealedAt);
const newLaw = await db.collection("enactedLaws").findOne({ billId: new ObjectId(billId) });
check(
  "replacement law active with option index 0",
  newLaw && newLaw.policyOptionIndex === 0 && newLaw.repealedAt == null,
  newLaw && {
    idx: newLaw.policyOptionIndex,
    repealed: newLaw.repealedAt,
  }
);
const activeLaws = await db
  .collection("enactedLaws")
  .find({ legislationTypeId: "ter.economy.fiscal.primary", repealedAt: { $exists: false } })
  .toArray();
check(
  "exactly one active law for policy type",
  activeLaws.length === 1 && String(activeLaws[0].billId) === billId,
  activeLaws.map((law) => String(law.billId))
);

state.replacedBillId = billId;
saveState(state);
console.log(
  JSON.stringify(
    {
      ok: true,
      checks: checks.map((entry) => entry.name),
      replacement: {
        billId,
        status: after.status,
        votesFor: after.votesFor,
        votesAgainst: after.votesAgainst,
      },
      policy: {
        optionId: policy.policyOptionId,
        index: policy.policyOptionIndex,
        economic: policy.economic,
        enactedTurn: policy.enactedTurn,
      },
    },
    null,
    2
  )
);
await client.close();
