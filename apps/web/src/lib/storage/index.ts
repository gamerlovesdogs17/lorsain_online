import path from "node:path";
import { LocalFsStorage } from "./local-fs";
import type { ObjectStorage } from "./types";

export type { ObjectStorage } from "./types";

let cached: ObjectStorage | null = null;

export function getObjectStorage(): ObjectStorage {
  if (cached) return cached;
  const configured = process.env.PORTRAIT_STORAGE_ROOT;
  // Absolute paths (e.g. Render disk /var/data/portraits) must not be rebased on cwd.
  const root = configured
    ? path.isAbsolute(configured)
      ? configured
      : path.resolve(process.cwd(), configured)
    : path.resolve(process.cwd(), "../../.data/portraits");
  cached = new LocalFsStorage(root);
  return cached;
}
