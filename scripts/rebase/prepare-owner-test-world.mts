import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { MongoClient, ObjectId } from "mongodb";
import bcrypt from "bcryptjs";

const args = new Map(
  process.argv
    .slice(2)
    .filter((arg) => arg.startsWith("--"))
    .map((arg) => {
      const [key, ...value] = arg.replace(/^--/, "").split("=");
      return [key, value.join("=") || "true"] as const;
    })
);

const SOURCE = args.get("source") ?? "lorsain-2-dev-terena-processing-internal-alpha-20261223-p1";
const DATABASE =
  args.get("database") ??
  `lorsain-2-dev-terena-owner-test-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}`;
const MONGO_BASE = process.env.OWNER_TEST_MONGO_BASE ?? "mongodb://127.0.0.1:27018";
const HANDOFF = path.resolve(args.get("handoff") ?? ".cache/owner-test-handoff.json");

if (!/^lorsain-2-dev-terena-owner-test-[a-z0-9-]+$/.test(DATABASE)) {
  throw new Error(
    "Owner test world must be named lorsain-2-dev-terena-owner-test-<suffix> (lowercase letters, digits and hyphens)."
  );
}
if (SOURCE === DATABASE) throw new Error("Source and target databases must differ.");
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(MONGO_BASE)) {
  throw new Error("Owner test preparation only connects to a local MongoDB.");
}

const client = new MongoClient(`${MONGO_BASE}/?replicaSet=rs0`, {
  serverSelectionTimeoutMS: 6000,
});

type Row = Record<string, unknown>;

try {
  await client.connect();
  const hello = await client.db("admin").command({ hello: 1 });
  if (hello.setName !== "rs0" || hello.isWritablePrimary !== true) {
    throw new Error("Owner test preparation requires the local writable rs0 replica set primary.");
  }
  const src = client.db(SOURCE);
  const dst = client.db(DATABASE);
  const sourceCollections = (await src.listCollections().toArray()).filter(
    (entry) => entry.type === "collection" && !entry.name.startsWith("system.")
  );
  if (sourceCollections.length === 0) {
    throw new Error(`Source world ${SOURCE} does not exist or is empty.`);
  }
  const existing = await dst.listCollections().toArray();
  if (existing.length > 0) {
    const counts = await Promise.all(
      existing.map((entry) =>
        dst
          .collection(entry.name)
          .countDocuments({})
          .catch(() => 0)
      )
    );
    if (counts.some((count) => count > 0)) {
      throw new Error(`Target ${DATABASE} is not empty. Choose another --database name.`);
    }
  }

  // Clone the qualified source world without writing to it, including indexes.
  const INDEX_OPTIONS = [
    "name",
    "unique",
    "sparse",
    "expireAfterSeconds",
    "partialFilterExpression",
    "collation",
    "hidden",
    "wildcardProjection",
    "weights",
    "default_language",
    "language_override",
    "textIndexVersion",
    "2dsphereIndexVersion",
    "bits",
    "min",
    "max",
  ] as const;
  let copiedIndexes = 0;
  for (const entry of sourceCollections) {
    const rows = await src.collection(entry.name).find({}).toArray();
    if (rows.length > 0) await dst.collection(entry.name).insertMany(rows);
    else await dst.createCollection(entry.name).catch(() => {});
    let sourceIndexes: Row[] = [];
    try {
      sourceIndexes = (await src.collection(entry.name).listIndexes().toArray()) as Row[];
    } catch {
      sourceIndexes = [];
    }
    const specs: Row[] = [];
    for (const index of sourceIndexes) {
      if (index.name === "_id_" || !index.key || typeof index.key !== "object") continue;
      const spec: Row = { key: index.key };
      for (const key of INDEX_OPTIONS) {
        if (index[key] !== undefined) spec[key] = index[key];
      }
      specs.push(spec);
    }
    if (specs.length > 0) {
      await dst.collection(entry.name).createIndexes(specs as never);
      copiedIndexes += specs.length;
    }
  }

  const now = new Date();
  const state = (await dst
    .collection("gameState")
    .findOne({ _id: "current" as never })) as Row | null;
  const turn = typeof state?.currentTurn === "number" ? state.currentTurn : 1;
  await dst
    .collection("gameState")
    .updateOne(
      { _id: "current" as never },
      { $set: { isActive: false, isProcessing: false, nextScheduledTurn: null, updatedAt: now } }
    );
  const password = `Owner-${randomBytes(6).toString("hex")}!`;
  const passwordHash = await bcrypt.hash(password, 10);

  const baseUser = ((await src
    .collection("users")
    .findOne({ email: "s21.player@lorsain.local" })) ??
    (await src.collection("users").findOne({}))) as Row | null;
  const baseChar = ((await src.collection("characters").findOne({ name: "Alina Voss" })) ??
    (await src.collection("characters").findOne({}))) as Row | null;
  if (!baseUser || !baseChar) {
    throw new Error(`Source world ${SOURCE} needs at least one user and one character template.`);
  }

  const strippedUserKeys = new Set([
    "_id",
    "email",
    "username",
    "displayName",
    "password",
    "role",
    "isAdmin",
    "activeCharacterId",
    "activeCharacterCount",
    "accountCountryId",
    "hasCompletedSetup",
    "createdAt",
    "updatedAt",
    "lastAuthToken",
    "lastLogin",
    "lastSeenAt",
    "lastActivity",
    "deviceKey",
    "deviceKeyAt",
    "lastDevice",
    "trackingId",
    "trackingIdAt",
    "registrationIp",
    "lastKnownIp",
    "lastKnownIpAt",
    "registrationFingerprint",
    "registrationFingerprintAt",
    "registrationFingerprintComponents",
    "lastFingerprint",
    "lastFingerprintAt",
    "lastFingerprintComponents",
    "fingerprintHistory",
    "referralCount",
    "referredBy",
    "authRevokedAt",
  ]);
  const strippedCharKeys = new Set([
    "_id",
    "userId",
    "name",
    "party",
    "homeState",
    "countryId",
    "startingCountryId",
    "currentOffice",
    "sequentialId",
    "createdAt",
    "updatedAt",
    "createdTurn",
  ]);
  const userTemplate: Row = {};
  for (const [key, value] of Object.entries(baseUser)) {
    if (!strippedUserKeys.has(key)) userTemplate[key] = value;
  }
  const charTemplate: Row = {};
  for (const [key, value] of Object.entries(baseChar)) {
    if (!strippedCharKeys.has(key)) charTemplate[key] = value;
  }

  async function nextCharacterId(): Promise<number> {
    const counter = (await dst
      .collection("counters")
      .findOneAndUpdate(
        { _id: "character" as never },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: "after" }
      )) as { seq?: number } | null;
    return typeof counter?.seq === "number" ? counter.seq : 1;
  }

  interface AccountSpec {
    key: string;
    email: string;
    username: string;
    name: string;
    role: "player" | "moderator" | "admin";
    isAdmin: boolean;
    party: string;
    homeState: string;
  }

  const specs: AccountSpec[] = [
    {
      key: "administrator",
      email: "owner.admin@lorsain.test",
      username: "owneradmin",
      name: "Owner Admin",
      role: "admin",
      isAdmin: true,
      party: "independent",
      homeState: "P01",
    },
    {
      key: "moderator",
      email: "owner.mod@lorsain.test",
      username: "ownermod",
      name: "Owner Moderator",
      role: "moderator",
      isAdmin: false,
      party: "independent",
      homeState: "P01",
    },
    {
      key: "ordinary-player",
      email: "owner.player@lorsain.test",
      username: "ownerplayer",
      name: "Owner Player",
      role: "player",
      isAdmin: false,
      party: "independent",
      homeState: "P01",
    },
    {
      key: "assembly-member-and-committee-chair",
      email: "owner.assembly@lorsain.test",
      username: "ownerassembly",
      name: "Owner Assembly Member",
      role: "player",
      isAdmin: false,
      party: "2",
      homeState: "P12",
    },
    {
      key: "party-leader",
      email: "owner.leader@lorsain.test",
      username: "ownerleader",
      name: "Owner Party Leader",
      role: "player",
      isAdmin: false,
      party: "2",
      homeState: "P12",
    },
    {
      key: "minister",
      email: "owner.minister@lorsain.test",
      username: "ownerminister",
      name: "Owner Minister",
      role: "player",
      isAdmin: false,
      party: "2",
      homeState: "P09",
    },
    {
      key: "governor",
      email: "owner.governor@lorsain.test",
      username: "ownergovernor",
      name: "Owner Governor",
      role: "player",
      isAdmin: false,
      party: "2",
      homeState: "P01",
    },
  ];

  interface Account extends AccountSpec {
    userId: ObjectId;
    characterId: ObjectId;
  }
  const accounts: Account[] = [];
  for (const spec of specs) {
    const userId = new ObjectId();
    const characterId = new ObjectId();
    await dst.collection("users").insertOne({
      ...userTemplate,
      _id: userId,
      email: spec.email,
      username: spec.username,
      displayName: spec.username,
      password: passwordHash,
      role: spec.role,
      isAdmin: spec.isAdmin,
      hasCompletedSetup: true,
      activeCharacterId: characterId,
      activeCharacterCount: 1,
      accountCountryId: "TER",
      createdAt: now,
      updatedAt: now,
      theme: "default",
    });
    await dst.collection("characters").insertOne({
      ...charTemplate,
      _id: characterId,
      userId,
      name: spec.name,
      party: spec.party,
      homeState: spec.homeState,
      countryId: "TER",
      startingCountryId: "TER",
      currentOffice: null,
      sequentialId: await nextCharacterId(),
      createdAt: now,
      updatedAt: now,
      createdTurn: turn,
    });
    accounts.push({ ...spec, userId, characterId });
  }
  const byKey = new Map(accounts.map((account) => [account.key, account] as const));
  const assembly = byKey.get("assembly-member-and-committee-chair")!;
  const leader = byKey.get("party-leader")!;
  const minister = byKey.get("minister")!;
  const governor = byKey.get("governor")!;

  const party = (await dst.collection("politicalParties").findOne({
    countryId: "TER",
    sequentialId: 2,
  })) as Row | null;
  const partyColor =
    (typeof party?.color === "string" && party.color) ||
    (typeof party?.colorHex === "string" && party.colorHex) ||
    "#1f4e79";

  // Assembly seat: replace one NPC-held mandate without changing the seat total.
  const assemblyRow = (await dst.collection("electedOfficials").findOne({
    countryId: "TER",
    officeType: "terAssembly",
    nppId: { $ne: null },
    seatsHeld: 1,
  })) as Row | null;
  if (!assemblyRow) throw new Error("Source world has no NPC-held Assembly seat to assign.");
  await dst.collection("electedOfficials").updateOne(
    { _id: assemblyRow._id as ObjectId },
    {
      $set: {
        characterId: assembly.characterId,
        nppId: null,
        isNPP: false,
        characterName: assembly.name,
        name: assembly.name,
        party: "2",
        seatsHeld: 1,
        updatedAt: now,
      },
    }
  );
  if (assemblyRow.nppId) {
    await dst
      .collection("npps")
      .updateOne(
        { _id: assemblyRow.nppId as ObjectId, currentOffice: { $ne: null } },
        { $set: { currentOffice: null, updatedAt: now } }
      );
  }
  await dst
    .collection("characters")
    .updateOne(
      { _id: assembly.characterId },
      { $set: { currentOffice: { type: "terAssembly" }, updatedAt: now } }
    );

  // Committee seat and chair for the Assembly member.
  const memberId = `player:${assembly.characterId.toHexString()}`;
  const chairTerm = {
    memberId,
    name: assembly.name,
    party: "2",
    partyName: typeof party?.name === "string" ? party.name : "National Union",
    electionId: "owner-test-opening",
    sinceTurn: turn,
  };
  await dst.collection("terenaAssemblyCommittees").replaceOne(
    { _id: "finance-budget" as never },
    {
      _id: "finance-budget",
      committeeId: "finance-budget",
      name: "Finance and Budget",
      termCycle: 0,
      members: [
        {
          memberId,
          name: assembly.name,
          party: "2",
          partyName: chairTerm.partyName,
          partyColor,
          isNPP: false,
          characterId: assembly.characterId.toHexString(),
          constituencyId: assemblyRow.constituencyId ?? null,
          sequentialId: null,
          source: "member_request",
          appointedAtTurn: turn,
        },
      ],
      chair: chairTerm,
      chairElection: null,
      chairHistory: [chairTerm],
      reviews: [],
      oversight: [],
      createdAt: now,
      updatedAt: now,
    },
    { upsert: true }
  );

  // Party leadership: chair of the National Union.
  if (!party) throw new Error("Source world has no National Union party record.");
  await dst
    .collection("politicalParties")
    .updateOne(
      { _id: party._id as ObjectId },
      { $set: { chairId: leader.characterId, chairNppId: null, viceChairId: null, updatedAt: now } }
    );

  // Ministerial office: Finance.
  const ministerRow = (await dst.collection("cabinetMembers").findOne({
    countryId: "TER",
    positionId: "minister_of_finance",
  })) as Row | null;
  if (!ministerRow) throw new Error("Source world has no Finance Minister record.");
  await dst.collection("cabinetMembers").updateOne(
    { _id: ministerRow._id as ObjectId },
    {
      $set: {
        characterId: minister.characterId,
        nppId: null,
        isNPP: false,
        characterName: minister.name,
        name: minister.name,
        party: "2",
        updatedAt: now,
      },
    }
  );
  if (ministerRow.nppId) {
    await dst
      .collection("npps")
      .updateOne(
        { _id: ministerRow.nppId as ObjectId, currentOffice: { $ne: null } },
        { $set: { currentOffice: null, updatedAt: now } }
      );
  }
  await dst.collection("characters").updateOne(
    { _id: minister.characterId },
    {
      $set: {
        currentOffice: { type: "parliamentaryCabinet", positionId: "minister_of_finance" },
        updatedAt: now,
      },
    }
  );

  // Provincial governorship: P01.
  const governorRow = (await dst.collection("electedOfficials").findOne({
    countryId: "TER",
    officeType: "governor",
    state: "P01",
  })) as Row | null;
  if (!governorRow) throw new Error("Source world has no P01 governor record.");
  await dst.collection("electedOfficials").updateOne(
    { _id: governorRow._id as ObjectId },
    {
      $set: {
        characterId: governor.characterId,
        nppId: null,
        isNPP: false,
        characterName: governor.name,
        name: governor.name,
        party: "2",
        updatedAt: now,
      },
    }
  );
  if (governorRow.nppId) {
    await dst
      .collection("npps")
      .updateOne(
        { _id: governorRow.nppId as ObjectId, currentOffice: { $ne: null } },
        { $set: { currentOffice: null, updatedAt: now } }
      );
  }
  await dst.collection("countryGameStates").updateOne(
    { _id: "TER" as never },
    {
      $set: {
        "terenaGovernors.current.P01.status": "sitting",
        "terenaGovernors.current.P01.holderIdentity": `player:${governor.characterId.toHexString()}`,
        "terenaGovernors.current.P01.holderName": governor.name,
        "terenaGovernors.current.P01.party": "2",
        "terenaGovernors.current.P01.isNPP": false,
        "terenaGovernors.current.P01.nppId": null,
        "terenaGovernors.current.P01.characterId": governor.characterId,
        updatedAt: now,
      },
    }
  );
  await dst
    .collection("characters")
    .updateOne(
      { _id: governor.characterId },
      { $set: { currentOffice: { type: "governor", state: "P01" }, updatedAt: now } }
    );

  // Verify the accounts can authenticate with the recorded password.
  for (const account of accounts) {
    const stored = (await dst.collection("users").findOne({ _id: account.userId })) as Row | null;
    if (!stored || !(await bcrypt.compare(password, String(stored.password)))) {
      throw new Error(`Password verification failed for ${account.email}.`);
    }
  }

  const handoff = {
    database: DATABASE,
    sourceDatabase: SOURCE,
    turn,
    url: "http://127.0.0.1:3019",
    startCommand: `LORSAIN_ISOLATED_BUILD=1 MONGODB_URI="${MONGO_BASE}/${DATABASE}?replicaSet=rs0" npx next start -p 3019`,
    mongodbUri: `${MONGO_BASE}/${DATABASE}?replicaSet=rs0`,
    copiedIndexes,
    password,
    accounts: accounts.map((account) => ({
      role: account.key,
      email: account.email,
      username: account.username,
      name: account.name,
      userRole: account.role,
      isAdmin: account.isAdmin,
      party: account.party,
      homeState: account.homeState,
      characterId: account.characterId.toHexString(),
    })),
    roles: {
      assemblySeat: "One NPC-held National Assembly mandate (total unchanged)",
      committee: "Finance and Budget committee member and chair",
      partyLeader: "Chair of the National Union",
      minister: "Minister of Finance",
      governor: "Governor of P01",
    },
    notes: [
      "Disposable owner-testing world. Do not use it as a production or preserved world.",
      "Credentials are stored only in this ignored local file.",
      "The cloned world is paused so the owner starts turns when ready.",
      "Start the app against this database with startCommand on isolated port 3019; do not repoint .env.local for the owner's normal world.",
    ],
  };
  await mkdir(path.dirname(HANDOFF), { recursive: true });
  await writeFile(HANDOFF, `${JSON.stringify(handoff, null, 2)}\n`, "utf8");
  console.log(
    `Prepared disposable owner test world ${DATABASE} from ${SOURCE}. Handoff: ${HANDOFF}`
  );
  for (const account of accounts) console.log(`- ${account.key}: ${account.email}`);
} finally {
  await client.close();
}
