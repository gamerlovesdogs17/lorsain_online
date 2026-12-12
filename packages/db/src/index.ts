import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema/index";

export * from "./schema/index";
export type Database = ReturnType<typeof createDb>;

export function createDb(connectionString: string) {
  const max = Math.max(1, Number(process.env.DB_POOL_MAX ?? 10) || 10);
  const client = postgres(connectionString, { max });
  return drizzle(client, { schema });
}