import { MongoClient } from "mongodb";
import { DB, MONGO_URI } from "./shared.mjs";

/**
 * Prepares a disposable native legislative E2E clone from the owner-test world.
 * The source world is read only. The target must be an E2E database name.
 */
const SRC = process.env.TERENA_E2E_SOURCE_DB ?? "lorsain-2-dev-terena-owner-test-20261224-v2";
const TARGET = DB;
if (!/^lorsain-2-dev-terena-processing-internal-alpha-e2e[a-z0-9-]*$/.test(TARGET)) {
  throw new Error("Refusing to drop non-E2E database: " + TARGET);
}
if (SRC === TARGET) throw new Error("Source and target must differ");

const client = new MongoClient(MONGO_URI);
await client.connect();
const src = client.db(SRC);
const dst = client.db(TARGET);
await dst.dropDatabase();
const cols = await src.listCollections({}, { nameOnly: false }).toArray();
let docs = 0;
let indexes = 0;
for (const col of cols) {
  if (col.type !== "collection" || col.name.startsWith("system.")) continue;
  await dst.createCollection(col.name);
  const srcCol = src.collection(col.name);
  const rows = await srcCol.find({}).toArray();
  if (rows.length) {
    await dst.collection(col.name).insertMany(rows);
    docs += rows.length;
  }
  const idx = (await srcCol.indexes()).filter((index) => index.name !== "_id_");
  if (idx.length) {
    await dst.collection(col.name).createIndexes(idx);
    indexes += idx.length;
  }
}

// Fixture: seat the party leader as a human Assembly member and the minister as human President.
const users = await dst.collection("users").find({}).toArray();
const byUsername = (username) => users.find((user) => user.username === username);
const assemblyUser = byUsername("ownerassembly");
const leaderUser = byUsername("ownerleader");
const ministerUser = byUsername("ownerminister");
const adminUser = byUsername("owneradmin");
const assemblyChar = await dst.collection("characters").findOne({ userId: assemblyUser._id });
const leaderChar = await dst.collection("characters").findOne({ userId: leaderUser._id });
const ministerChar = await dst.collection("characters").findOne({ userId: ministerUser._id });
if (!assemblyChar || !leaderChar || !ministerChar) throw new Error("Missing fixture characters");
if (!adminUser) throw new Error("Missing fixture administrator");

const npcSeat = await dst.collection("electedOfficials").findOne({
  countryId: "TER",
  officeType: "terAssembly",
  isNPP: true,
  party: "2",
  characterId: null,
});
if (!npcSeat) throw new Error("No NPC seat available");
await dst.collection("electedOfficials").updateOne(
  { _id: npcSeat._id },
  {
    $set: {
      characterId: leaderChar._id,
      nppId: null,
      isNPP: false,
      characterName: leaderChar.name,
      updatedAt: new Date(),
    },
  }
);
const presidency = await dst
  .collection("electedOfficials")
  .findOne({ countryId: "TER", officeType: "president" });
if (!presidency) throw new Error("No president");
await dst.collection("electedOfficials").updateOne(
  { _id: presidency._id },
  {
    $set: {
      characterId: ministerChar._id,
      nppId: null,
      isNPP: false,
      characterName: ministerChar.name,
      updatedAt: new Date(),
    },
  }
);

// Fixture: the three human test characters need action points and national
// political influence to file bills in this disposable clone.
for (const character of [assemblyChar, leaderChar, ministerChar]) {
  await dst.collection("characters").updateOne(
    { _id: character._id },
    {
      $set: {
        actions: 200,
        nationalInfluence: 200,
        politicalInfluence: 200,
        updatedAt: new Date(),
      },
    }
  );
}

// Fixture: the source world predates Assembly term metadata. The first native
// turn backfills the 2026 sitting term, which would otherwise make committee
// sync treat the term as changed and rebuild committee seats. Align the term
// and committee cycle so the fixture committee membership stays in force.
const assemblyTerm = {
  pollDate: "2026-05-10",
  assumptionDate: "2026-06-01",
  termEnd: "2030-06-01",
  cycle: 2026,
  status: "sitting",
};
await dst
  .collection("electedOfficials")
  .updateMany(
    { countryId: "TER", officeType: "terAssembly", terenaAssemblyTerm: { $exists: false } },
    { $set: { terenaAssemblyTerm: assemblyTerm } }
  );
await dst
  .collection("terenaAssemblyCommittees")
  .updateMany({}, { $set: { termCycle: 2026, "assignmentWindow.termCycle": 2026 } });

// Allow the isolated clone to process turns.
await dst.collection("gameState").updateOne(
  { _id: "current" },
  {
    $set: {
      isActive: true,
      isProcessing: false,
      processingKind: null,
      processingHolderId: null,
      resetAdmissionId: null,
    },
  }
);
await dst
  .collection("gameConfig")
  .updateOne({ _id: "default" }, { $set: { maintenanceMode: "off", simSandbox: true } });
const state = await dst.collection("gameState").findOne({ _id: "current" });
console.log(
  JSON.stringify({
    src: SRC,
    dst: TARGET,
    collections: cols.filter((col) => col.type === "collection").length,
    docs,
    indexes,
    lastTurn: state?.currentTurn,
    seats: await dst
      .collection("electedOfficials")
      .countDocuments({ countryId: "TER", officeType: "terAssembly" }),
    committees: await dst.collection("terenaAssemblyCommittees").countDocuments({}),
  })
);
await client.close();
