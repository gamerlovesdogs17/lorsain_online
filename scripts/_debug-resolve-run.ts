import { createDb } from "../packages/db/src/index.ts";
import { resolveElectionAuthoritative } from "../packages/db/src/services/resolve-election.ts";

const db = createDb(process.env.DATABASE_URL!);
const id = process.argv[2] ?? "dd3e2ac2-d9c3-4791-8549-a55094e643b5";
const r = await resolveElectionAuthoritative(db, id, "debug-script");
console.log(JSON.stringify(r, null, 2));
process.exit(r.ok ? 0 : 1);
