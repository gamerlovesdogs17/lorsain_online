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
 * Stage 1 of the native Terena legislative lifecycle: a human Assembly member
 * proposes a substantive bill, the committee amends it, a second human
 * co-sponsors, NPCs vote in a native turn and the human President signs it.
 */
const handoff = loadHandoff();
const state = loadState();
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

const title = "Debt Ceiling and Budget Discipline Act";
let r = await call(
  cookies["assembly-member-and-committee-chair"],
  "POST",
  "/api/country/TER/legislature/bills",
  {
    title,
    summary: "Sets a debt ceiling for budget planning, finance oversight and public borrowing.",
    chamber: "terAssembly",
    category: "economy",
    provisions: [
      {
        legislationTypeId: "ter.economy.fiscal.primary",
        policyOptionId: "l1",
        effectDirection: -1,
      },
    ],
    fullText:
      "The Republic adopts a stabilising fiscal rule. The Finance Ministry reports budget compliance each fiscal year and adjusts borrowing plans when the rule is breached.",
    confirmElectionRisk: true,
  }
);
console.log("PROPOSE", r.status, (r.json ? JSON.stringify(r.json) : r.text).slice(0, 400));
check("proposal accepted", r.status === 200 || r.status === 201, r.status);
let bill = await db
  .collection("bills")
  .findOne({ countryId: "TER", title }, { sort: { createdAt: -1 } });
check(
  "bill persisted as proposed",
  bill &&
    bill.status === "proposed" &&
    bill.sponsorId?.toString() ===
      handoff.accounts.find((entry) => entry.role === "assembly-member-and-committee-chair")
        .characterId,
  bill && { status: bill.status, sponsor: bill.sponsorName }
);
const billId = String(bill._id);
state.billId = billId;
saveState(state);

r = await call(
  cookies["assembly-member-and-committee-chair"],
  "POST",
  "/api/country/ter/assembly/committees",
  {
    action: "review",
    committeeId: "finance-budget",
    billId,
    recommendation: "recommend_amend",
    note: "The committee supports the rule and asks for annual public reporting.",
    amendmentTitle: "Annual compliance report",
    amendmentText:
      "The Finance Ministry must publish a compliance report within 60 days of each fiscal year end.",
  }
);
console.log("COMMITTEE", r.status, (r.json ? JSON.stringify(r.json) : r.text).slice(0, 300));
check("committee amendment recorded", r.status === 200, r.status);
const committee = await db
  .collection("terenaAssemblyCommittees")
  .findOne({ _id: "finance-budget" });
const review = committee?.reviews?.find((entry) => entry.billId === billId);
check(
  "committee review persisted with amendment",
  review?.recommendation === "recommend_amend" &&
    /compliance report/i.test(review?.amendment?.text ?? ""),
  review
);

r = await call(cookies["party-leader"], "POST", "/api/congress/bills/" + billId, {
  action: "cosponsor",
});
console.log("COSPONSOR", r.status, (r.json ? JSON.stringify(r.json) : r.text).slice(0, 300));
bill = await db.collection("bills").findOne({ _id: bill._id });
check(
  "human co-sponsor added",
  r.status === 200 && (bill.coSponsors ?? []).length >= 1,
  bill.coSponsors
);

r = await call(cookies.administrator, "POST", "/api/admin/turn/process", {});
console.log("TURN1", r.status, (r.json ? JSON.stringify(r.json) : r.text).slice(0, 500));
check("native turn processed", r.status === 200 && r.json?.success === true, r.status);
bill = await db.collection("bills").findOne({ _id: bill._id });
console.log(
  "BILL_AFTER_TURN1",
  JSON.stringify({
    status: bill.status,
    gate: bill.floorLeadershipGate,
    votingEndsOnTurn: bill.votingEndsOnTurn,
    votesFor: bill.votesFor,
  })
);
check(
  "bill advanced out of waiting docket",
  bill.status !== "proposed" && bill.floorLeadershipGate === true,
  bill.status
);

if (["active", "active_other"].includes(bill.status)) {
  for (const role of ["assembly-member-and-committee-chair", "party-leader"]) {
    const vote = await call(cookies[role], "POST", "/api/congress/bills/" + billId, {
      action: "vote",
      vote: "for",
    });
    console.log(
      "VOTE",
      role,
      vote.status,
      (vote.json ? JSON.stringify(vote.json) : vote.text).slice(0, 240)
    );
    check("human vote " + role, vote.status === 200, vote.status);
  }
  bill = await db.collection("bills").findOne({ _id: bill._id });
  console.log(
    "BILL_VOTES_HUMAN",
    JSON.stringify({
      status: bill.status,
      votesFor: bill.votesFor,
      votesAgainst: bill.votesAgainst,
      votes: Object.keys(bill.votes ?? {}).length,
    })
  );
  // Expire the floor window in the isolated world so the next native turn resolves the ballot.
  await db
    .collection("bills")
    .updateOne(
      { _id: bill._id },
      { $set: { votingEndsOnTurn: 0, votingEndsAt: new Date(Date.now() - 1000) } }
    );
  r = await call(cookies.administrator, "POST", "/api/admin/turn/process", {});
  console.log("TURN2", r.status, (r.json ? JSON.stringify(r.json) : r.text).slice(0, 400));
  check("resolution turn processed", r.status === 200 && r.json?.success === true, r.status);
  bill = await db.collection("bills").findOne({ _id: bill._id });
  console.log(
    "BILL_AFTER_TURN2",
    JSON.stringify({
      status: bill.status,
      votesFor: bill.votesFor,
      votesAgainst: bill.votesAgainst,
      presidentAction: bill.presidentAction,
    })
  );
}
check("bill enrolled for presidential action", bill.status === "enrolled", bill.status);

const beforeLaws = await db
  .collection("enactedLaws")
  .countDocuments({ legislationTypeId: "ter.economy.fiscal.primary" });
r = await call(cookies.minister, "POST", "/api/whitehouse/bills/" + billId + "/action", {
  decision: "sign",
});
console.log("PRESIDENT_SIGN", r.status, (r.json ? JSON.stringify(r.json) : r.text).slice(0, 400));
check("presidential signature accepted", r.status === 200, r.status);
bill = await db.collection("bills").findOne({ _id: bill._id });
check("bill signed into law", bill.status === "signed" && bill.presidentAction === "signed", {
  status: bill.status,
  presidentAction: bill.presidentAction,
});
const latestLaw = await db
  .collection("enactedLaws")
  .findOne({ legislationTypeId: "ter.economy.fiscal.primary", billId: bill._id });
check(
  "enacted law record written",
  latestLaw && latestLaw.policyOptionIndex === 1,
  latestLaw && {
    id: latestLaw._id,
    idx: latestLaw.policyOptionIndex,
  }
);
const afterLaws = await db
  .collection("enactedLaws")
  .countDocuments({ legislationTypeId: "ter.economy.fiscal.primary" });
console.log(
  "LAW_EFFECT",
  JSON.stringify({
    beforeLaws,
    afterLaws,
    enacted: { id: latestLaw._id, idx: latestLaw.policyOptionIndex, title: latestLaw.title },
  })
);
state.signedBillId = billId;
saveState(state);
console.log(
  JSON.stringify({ ok: true, checks: checks.map((entry) => entry.name), billId }, null, 2)
);
await client.close();
