import { MongoClient, ObjectId } from "mongodb";
import { DB, MONGO_URI, createChecks, loadState } from "./shared.mjs";

/**
 * Read-only verification of the native legislative E2E world after the three
 * lifecycle stages have completed.
 */
const state = loadState();
const client = new MongoClient(MONGO_URI);
await client.connect();
const db = client.db(DB);
const { checks, check } = createChecks();

const policy = await db
  .collection("statePolicies")
  .findOne({ stateId: "ter_national", legislationTypeId: "ter.economy.fiscal.primary" });
check(
  "policy in force is replacement l0",
  policy.policyOptionId === "l0" &&
    policy.policyOptionIndex === 0 &&
    policy.economic === -3 &&
    String(policy.enactedByBillId) === state.replacedBillId,
  {
    opt: policy.policyOptionId,
    idx: policy.policyOptionIndex,
    econ: policy.economic,
    by: String(policy.enactedByBillId),
  }
);
const laws = await db
  .collection("enactedLaws")
  .find({ legislationTypeId: "ter.economy.fiscal.primary" })
  .toArray();
for (const id of [state.signedBillId, state.replacedBillId, state.vetoBillId]) {
  const law = laws.find((entry) => String(entry.billId) === id);
  console.log(
    "LAW_LINK",
    id,
    law && JSON.stringify({ idx: law.policyOptionIndex, repealedAt: law.repealedAt ?? null })
  );
}
const signedLaw = laws.find((entry) => String(entry.billId) === state.signedBillId);
const replaceLaw = laws.find((entry) => String(entry.billId) === state.replacedBillId);
const vetoLaw = laws.find((entry) => String(entry.billId) === state.vetoBillId);
check(
  "first signed law l1 was enacted then repealed",
  signedLaw && signedLaw.policyOptionIndex === 1 && signedLaw.repealedAt instanceof Date,
  signedLaw && {
    idx: signedLaw.policyOptionIndex,
    repealedAt: signedLaw.repealedAt,
  }
);
check("vetoed bill produced no enacted law", !vetoLaw, vetoLaw?._id?.toString());
check(
  "replacement law l0 active",
  replaceLaw && replaceLaw.policyOptionIndex === 0 && replaceLaw.repealedAt == null,
  replaceLaw && {
    idx: replaceLaw.policyOptionIndex,
    repealedAt: replaceLaw.repealedAt,
  }
);
const activeLaws = laws.filter((law) => law.repealedAt == null);
check(
  "exactly one active law for policy type",
  activeLaws.length === 1 && String(activeLaws[0].billId) === state.replacedBillId,
  activeLaws.map((law) => String(law.billId))
);

const signedBills = await db
  .collection("bills")
  .find({ countryId: "TER", status: "signed" })
  .project({
    title: 1,
    sponsorName: 1,
    cosponsors: 1,
    coSponsors: 1,
    votesFor: 1,
    votesAgainst: 1,
    votes: 1,
    presidentAction: 1,
    provisions: 1,
    sponsorId: 1,
  })
  .toArray();
const first = signedBills.find((bill) => bill.title === "Debt Ceiling and Budget Discipline Act");
const replacement = signedBills.find(
  (bill) => bill.title === "Fiscal Budget and Debt Replacement Act"
);
check(
  "two human-signed bills exist",
  first && replacement,
  signedBills.map((bill) => bill.title)
);
check(
  "first bill co-sponsored",
  (first.coSponsors ?? first.cosponsors ?? []).length >= 1,
  first.coSponsors ?? first.cosponsors
);
check(
  "replacement co-sponsored",
  (replacement.coSponsors ?? replacement.cosponsors ?? []).length >= 1,
  replacement.coSponsors ?? replacement.cosponsors
);
const veto =
  (state.vetoBillId &&
    (await db.collection("bills").findOne({ _id: new ObjectId(state.vetoBillId) }))) ||
  (await db.collection("bills").findOne({ countryId: "TER", presidentAction: "vetoed" }));
check(
  "veto message recorded and override failed",
  veto &&
    veto.status === "override_failed" &&
    typeof veto.vetoMessage === "string" &&
    veto.vetoMessage.length > 20,
  veto && {
    status: veto.status,
    msg: veto.vetoMessage,
  }
);
const committee = await db
  .collection("terenaAssemblyCommittees")
  .findOne({ _id: "finance-budget" });
const reviews = (committee.reviews ?? []).filter((review) =>
  [state.billId, state.replacedBillId].includes(review.billId)
);
check(
  "committee recorded reviews with amendments for both enacted bills",
  [state.billId, state.replacedBillId].every((id) =>
    reviews.some(
      (review) =>
        review.billId === id &&
        review.recommendation === "recommend_amend" &&
        review.amendment?.text
    )
  ),
  reviews.map((review) => ({ b: review.billId, rec: review.recommendation }))
);
const votes = first.votes ?? {};
const humanKeys = Object.keys(votes).filter((key) => !key.startsWith("npp_"));
check("human votes recorded in first ballot", humanKeys.length >= 2, humanKeys);
const nppVotes = Object.keys(votes).filter((key) => key.startsWith("npp_")).length;
check("autonomous NPC votes recorded in first ballot", nppVotes >= 300, nppVotes);

console.log(
  JSON.stringify(
    {
      ok: true,
      checks: checks.map((entry) => entry.name),
      first: { votesFor: first.votesFor, votesAgainst: first.votesAgainst, humanKeys, nppVotes },
      replacement: { votesFor: replacement.votesFor, votesAgainst: replacement.votesAgainst },
      policy: {
        opt: policy.policyOptionId,
        idx: policy.policyOptionIndex,
        econ: policy.economic,
        turn: policy.enactedTurn,
      },
      veto: { status: veto.status, action: veto.presidentAction },
      activeLaws: activeLaws.length,
    },
    null,
    2
  )
);
await client.close();
