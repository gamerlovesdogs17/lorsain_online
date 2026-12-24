import { MongoClient } from "mongodb";

const [dbName, ttlMsRaw] = process.argv.slice(2);
if (!dbName) {
  console.error("usage: node custody-crash-holder.mjs <database> [ttlMs]");
  process.exit(2);
}
const ttlMs = Number(ttlMsRaw) || 1200;
const client = new MongoClient(
  `mongodb://127.0.0.1:27018/${dbName}?replicaSet=rs0&directConnection=true`,
  { serverSelectionTimeoutMS: 6000 }
);
await client.connect();
const now = Date.now();
await client
  .db(dbName)
  .collection("counters")
  .insertOne({
    _id: "worldMaintenanceLease",
    kind: "worldMaintenanceLease",
    leaseId: `child-${process.pid}-${now}`,
    custodyKind: "reset",
    owner: "custody-crash-holder",
    acquiredAt: new Date(now),
    expiresAt: new Date(now + ttlMs),
  });
console.log(`HOLDER_READY ${process.pid}`);
setInterval(() => {}, 1000);
