import path from "node:path";
import { LocalFsStorage } from "./local-fs";
import type { ObjectStorage } from "./types";

export type { ObjectStorage } from "./types";

let cached: ObjectStorage | null = null;

export function getObjectStorage(): ObjectStorage {
  if (cached) return cached;
  const root = process.env.PORTRAIT_STORAGE_ROOT
    ? path.resolve(process.cwd(), process.env.PORTRAIT_STORAGE_ROOT)
    : path.resolve(process.cwd(), "../../.data/portraits");
  cached = new LocalFsStorage(root);
  return cached;
}
