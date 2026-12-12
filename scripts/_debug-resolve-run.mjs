import { pathToFileURL } from "node:url";
import path from "node:path";
import { createRequire } from "node:module";

// Use tsx to load TS packages
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
process.env.DATABASE_URL ??= "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain";

const { createDb } = await import(pathToFileURL(path.join(root, "packages/db/src/index.ts")).href);
const { resolveElectionAuthoritative } = await import(
  pathToFileURL(path.join(root, "packages/db/src/services/resolve-election.ts")).href
);

const db = createDb(process.env.DATABASE_URL);
const id = "dd3e2ac2-d9c3-4791-8549-a55094e643b5";
try {
  const r = await resolveElectionAuthoritative(db, id, "debug-script");
  console.log(JSON.stringify(r, null, 2));
} catch (e) {
  console.error("THREW", e);
  process.exitCode = 1;
}
