import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { worldState } from "@lorsain/db/schema";
import { readMeta } from "@lorsain/db/services/world-metadata";
import { ideologyPenaltyFlagsFromMeta } from "@lorsain/db/services/ideology-change-penalties";

/** Public read of non-sensitive UX flags (defaults disabled). */
export async function GET() {
  try {
    const row = (await getDb().select().from(worldState).limit(1))[0];
    const meta = readMeta(row?.metadata);
    const ideology = ideologyPenaltyFlagsFromMeta(meta);
    return NextResponse.json({
      portraitPublishMode:
        meta.portraitPublishMode === "publish_immediate" ? "publish_immediate" : "require_approval",
      relocationPenaltyEnabled: meta.relocationPenaltyEnabled === true,
      ...ideology,
    });
  } catch {
    return NextResponse.json({
      portraitPublishMode: "require_approval",
      relocationPenaltyEnabled: false,
      personalIdeologyChangePenaltyEnabled: false,
      partyPlatformChangePenaltyEnabled: false,
    });
  }
}
