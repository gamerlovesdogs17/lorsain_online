import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { MongoClient } from "mongodb";
import { root, localDirectory, writeJson } from "./profile.mjs";
import { assertLocalReplicaPrimary, localMongoTarget } from "../rebase/check-local-runtime.mjs";
import { assertApplicationIdentity } from "./rules.mjs";

export async function portOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    const finish = (value) => {
      socket.destroy();
      resolve(value);
    };
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
    socket.setTimeout(1000, () => finish(false));
  });
}

export async function inspectMongo(profile, { allowUninitialized = false } = {}) {
  const client = new MongoClient(
    localMongoTarget(profile.database).replace("?replicaSet=rs0", "?directConnection=true"),
    { serverSelectionTimeoutMS: 2500, connectTimeoutMS: 2500 }
  );
  try {
    await client.connect();
    const db = client.db(profile.database);
    const hello = await db.admin().command({ hello: 1 });
    const options = await db.admin().command({ getCmdLineOpts: 1 });
    const expected = fs.realpathSync.native(path.resolve(root, profile.dataDirectory));
    const actual = options.parsed?.storage?.dbPath;
    if (!actual || fs.realpathSync.native(actual).toLowerCase() !== expected.toLowerCase())
      throw new Error("MongoDB storage does not match this profile; no process was changed");
    if (allowUninitialized && !hello.setName && hello.isreplicaset)
      return { initialized: false, storageMatches: true };
    assertLocalReplicaPrimary(hello);
    const session = client.startSession();
    try {
      session.startTransaction({ readConcern: { level: "snapshot" } });
      await db
        .collection("gameState")
        .findOne({ _id: "current" }, { session, projection: { _id: 1 } });
      await session.abortTransaction();
    } finally {
      await session.endSession();
    }
    const world = await db.collection("gameState").findOne(
      { _id: "current" },
      {
        projection: {
          preset: 1,
          currentTurn: 1,
          isActive: 1,
          isProcessing: 1,
          developmentInitialization: 1,
        },
      }
    );
    const terena = await db
      .collection("countryGameStates")
      .findOne({ _id: "TER" }, { projection: { status: 1, enabledForPlayers: 1 } });
    return {
      initialized: true,
      storageMatches: true,
      writablePrimary: true,
      replicaSet: hello.setName,
      transactions: true,
      database: profile.database,
      world,
      terena: terena
        ? { status: terena.status, enabledForPlayers: terena.enabledForPlayers }
        : null,
    };
  } finally {
    await client.close();
  }
}

export async function initializeFreshReplica(profile) {
  const client = new MongoClient(
    localMongoTarget(profile.database).replace("?replicaSet=rs0", "?directConnection=true"),
    { serverSelectionTimeoutMS: 2500 }
  );
  try {
    await client.connect();
    await client.db("admin").command({
      replSetInitiate: { _id: "rs0", members: [{ _id: 0, host: "127.0.0.1:27018" }] },
    });
  } finally {
    await client.close();
  }
}

export async function inspectApp(profile) {
  const base = "http://127.0.0.1:" + profile.appPort;
  const response = await fetch(base + "/api/health/ready?local=1", {
    signal: AbortSignal.timeout(90000),
    redirect: "manual",
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error(
      "Local identity endpoint returned HTTP " +
        response.status +
        "; verify the existing process and profile before restarting"
    );
  }
  const status = await response.json();
  assertApplicationIdentity(status, profile);
  const responses = {};
  for (const route of ["/", "/login"]) {
    const page = await fetch(base + route, {
      signal: AbortSignal.timeout(90000),
      redirect: "manual",
    });
    responses[route] = page.status;
    await page.body?.cancel();
    if (page.status !== 200) throw new Error(route + " returned HTTP " + page.status);
  }
  return { ...status, responses, checkedAt: new Date().toISOString() };
}

export async function saveQaCheckpoint(profile) {
  if (profile.id !== "qa") return;
  const client = new MongoClient(localMongoTarget(profile.database), {
    serverSelectionTimeoutMS: 2500,
  });
  try {
    await client.connect();
    const db = client.db(profile.database);
    const world = await db
      .collection("gameState")
      .findOne({ _id: "current" }, { projection: { preset: 1, currentTurn: 1, isActive: 1 } });
    const company = await db
      .collection("corporations")
      .findOne({ sequentialId: 103 }, { projection: { _id: 1, ceoId: 1, sequentialId: 1 } });
    const sectors = company
      ? await db
          .collection("corporateSectors")
          .find(
            { corporationId: company._id },
            { projection: { _id: 1, stateId: 1, sectorType: 1, buildQueue: 1 } }
          )
          .toArray()
      : [];
    writeJson(path.join(localDirectory, "qa-checkpoint.json"), {
      version: 1,
      database: profile.database,
      checkedAt: new Date().toISOString(),
      world,
      corporationId: company?._id,
      characterId: company?.ceoId,
      sectors: sectors.map((row) => ({
        id: row._id,
        stateId: row.stateId,
        sectorType: row.sectorType,
        construction: row.buildQueue?.map(({ startTurn, onlineTurn, unitsOrdered }) => ({
          startTurn,
          onlineTurn,
          unitsOrdered,
        })),
      })),
    });
  } finally {
    await client.close();
  }
}
