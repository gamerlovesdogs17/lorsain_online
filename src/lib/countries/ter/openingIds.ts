import { createHash } from "node:crypto";
import { ObjectId } from "mongodb";

export function terenaOpeningId(kind: string, canonicalId: string): ObjectId {
  return new ObjectId(
    createHash("sha256")
      .update(`lorsain:TER:2028:${kind}:${canonicalId}`)
      .digest("hex")
      .slice(0, 24)
  );
}
