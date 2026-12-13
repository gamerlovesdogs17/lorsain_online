import { NextResponse } from "next/server";
import { z } from "zod";
import {
  NPC_AUTONOMY_LEVELS,
  categoriesForLevel,
  npcAutonomyFromWorldMeta,
  type NpcAutonomyLevel,
} from "@lorsain/sim-core";
import { auditLog } from "@lorsain/db/schema";
import { isAdminRole } from "@lorsain/db/services/admin";
import { updateWorldMetadata } from "@lorsain/db/services/world-metadata";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";

const Body = z.object({
  level: z.enum(NPC_AUTONOMY_LEVELS as unknown as [NpcAutonomyLevel, ...NpcAutonomyLevel[]]),
});

export async function GET() {
  const account = await getCurrentAccount().catch(() => null);
  if (!account || !isAdminRole(account.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const db = getDb();
  const { worldState } = await import("@lorsain/db/schema");
  const [ws] = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
  const cfg = npcAutonomyFromWorldMeta(ws?.metadata);
  return NextResponse.json(cfg);
}

export async function POST(request: Request) {
  const account = await getCurrentAccount().catch(() => null);
  if (!account || !isAdminRole(account.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Validation failed" }, { status: 400 });

  const db = getDb();
  const level = parsed.data.level;
  const categories = categoriesForLevel(level);
  const updated = await updateWorldMetadata(db, (meta) => ({
    ...meta,
    npcAutonomy: { level, categories },
  }));
  if (!updated.ok) {
    return NextResponse.json({ error: updated.error }, { status: 500 });
  }

  await db.insert(auditLog).values({
    eventType: "admin.npc_autonomy",
    actorAccountId: account.id,
    targetEntity: "world",
    targetId: null,
    payload: { level, categories },
  });

  return NextResponse.json({ ok: true, level, categories });
}
