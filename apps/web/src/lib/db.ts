import { createDb, type Database } from "@lorsain/db";

let cached: Database | null = null;

export function getDb(): Database {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not set");
  }
  if (!cached) {
    cached = createDb(url);
  }
  return cached;
}
