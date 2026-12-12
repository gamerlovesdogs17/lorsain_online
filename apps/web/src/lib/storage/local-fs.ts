import fs from "node:fs/promises";
import path from "node:path";
import type { ObjectStorage, StoredObject } from "./types";

/** Local filesystem storage for development. Swap for S3/R2 in production without changing callers. */
export class LocalFsStorage implements ObjectStorage {
  constructor(private readonly root: string) {}

  private resolve(key: string): string {
    const safe = key.replace(/\\/g, "/").replace(/^\/+/, "");
    if (safe.includes("..")) throw new Error("Invalid storage key");
    return path.join(this.root, ...safe.split("/"));
  }

  async put(key: string, bytes: Buffer, contentType: string): Promise<void> {
    const full = this.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, bytes);
    await fs.writeFile(`${full}.meta.json`, JSON.stringify({ contentType, size: bytes.length }));
  }

  async get(key: string): Promise<StoredObject | null> {
    const full = this.resolve(key);
    try {
      const bytes = await fs.readFile(full);
      let contentType = "application/octet-stream";
      try {
        const meta = JSON.parse(await fs.readFile(`${full}.meta.json`, "utf8")) as { contentType?: string };
        if (meta.contentType) contentType = meta.contentType;
      } catch {
        /* ignore */
      }
      return { key, bytes, contentType };
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    const full = this.resolve(key);
    await fs.unlink(full).catch(() => undefined);
    await fs.unlink(`${full}.meta.json`).catch(() => undefined);
  }

  async deleteMany(keys: string[]): Promise<void> {
    await Promise.all(keys.map((k) => this.delete(k)));
  }
}
