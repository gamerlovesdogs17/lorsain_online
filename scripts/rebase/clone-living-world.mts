import { MongoClient, type CreateCollectionOptions, type Document } from "mongodb";
import { localMongoTarget, assertLocalReplicaPrimary } from "./check-local-runtime.mjs";

/**
 * Clones an isolated Terena world into a new Living World processing target.
 * The source is read only; preserved worlds are never modified or reset.
 */
const NAMES =
  /^lorsain-2-dev-terena-processing-(internal-alpha|living-world)-[a-z0-9-]+$/;
const LIVING_TARGET = /^lorsain-2-dev-terena-processing-living-world-[a-z0-9-]+$/;
const PROTECTED = new Set([
  "lorsain-2-dev-terena-processing-internal-alpha-20261220-s21",
  "lorsain-2-dev-terena-processing-internal-alpha-s53b-20261221",
  "lorsain-2-dev-terena-processing-internal-alpha-s55-20261222",
  "lorsain-2-dev-terena-processing-internal-alpha-s55d-20261222",
]);

async function main() {
  const args = process.argv.slice(2);
  const source = args.find((value) => value.startsWith("--source="))?.slice("--source=".length);
  const target = args.find((value) => value.startsWith("--target="))?.slice("--target=".length);
  if (
    !source ||
    !target ||
    !NAMES.test(source) ||
    !LIVING_TARGET.test(target) ||
    source === target ||
    PROTECTED.has(target) ||
    args.some((value) => !value.startsWith("--source=") && !value.startsWith("--target="))
  )
    throw new Error(
      "Supply --source=lorsain-2-dev-terena-processing-<internal-alpha|living-world>-<id> --target=lorsain-2-dev-terena-processing-living-world-<new-id>; target must be new and not a preserved world"
    );

  const client = new MongoClient(localMongoTarget(target), { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    assertLocalReplicaPrimary(await client.db("admin").command({ hello: 1 }));
    const sourceDb = client.db(source);
    const existingSource = (await sourceDb.listCollections().toArray()).filter(
      (row) => !row.name.startsWith("system.")
    );
    if (existingSource.length === 0) throw new Error(`Source world ${source} does not exist`);
    const targetDb = client.db(target);
    const existingTarget = (await targetDb.listCollections().toArray()).filter(
      (row) => !row.name.startsWith("system.")
    );
    if (existingTarget.length > 0)
      throw new Error("Refusing to copy into an existing world; the target must be empty");

    let documents = 0;
    for (const info of existingSource) {
      const name = info.name;
      const options =
        (
          info as {
            options?: {
              capped?: boolean;
              size?: number;
              validator?: Document;
              validationLevel?: "off" | "strict" | "moderate";
              validationAction?: "error" | "warn";
              collation?: CreateCollectionOptions["collation"];
            };
          }
        ).options ?? {};
      const createOptions: CreateCollectionOptions = {};
      if (options.capped) {
        createOptions.capped = true;
        if (typeof options.size === "number") createOptions.size = options.size;
      }
      if (options.validator) createOptions.validator = options.validator;
      if (options.validationLevel) createOptions.validationLevel = options.validationLevel;
      if (options.validationAction) createOptions.validationAction = options.validationAction;
      if (options.collation) createOptions.collation = options.collation;
      await targetDb.createCollection(name, createOptions);
      const indexes = await sourceDb
        .collection(name)
        .listIndexes()
        .toArray()
        .catch(() => []);
      for (const index of indexes) {
        if (index.name === "_id_") continue;
        const { key, name: indexName, v: _version, ns: _ns, ...rest } = index as Document;
        await targetDb.collection(name).createIndex(key, { name: indexName, ...rest });
      }
      const rows = sourceDb.collection(name).find({});
      let batch: Document[] = [];
      let copied = 0;
      for await (const row of rows) {
        batch.push(row);
        if (batch.length >= 500) {
          const result = await targetDb.collection(name).insertMany(batch, { ordered: false });
          copied += result.insertedCount;
          batch = [];
        }
      }
      if (batch.length > 0) {
        const result = await targetDb.collection(name).insertMany(batch, { ordered: false });
        copied += result.insertedCount;
      }
      const sourceCount = await sourceDb.collection(name).countDocuments();
      if (copied !== sourceCount)
        throw new Error(`Collection ${name} copied ${copied} of ${sourceCount} documents`);
      documents += copied;
    }
    const verified = (await targetDb.listCollections().toArray()).filter(
      (row) => !row.name.startsWith("system.")
    );
    if (verified.length !== existingSource.length)
      throw new Error("Cloned collection count differs from source");
    for (const info of existingSource) {
      const sourceCount = await sourceDb.collection(info.name).countDocuments();
      const targetCount = await targetDb.collection(info.name).countDocuments();
      if (sourceCount !== targetCount)
        throw new Error(`Collection ${info.name} count differs after copy`);
    }
    console.log(
      JSON.stringify({
        status: "cloned",
        source,
        target,
        collections: existingSource.length,
        documents,
      })
    );
  } finally {
    await client.close();
  }
}

await main();
process.exit(0);
