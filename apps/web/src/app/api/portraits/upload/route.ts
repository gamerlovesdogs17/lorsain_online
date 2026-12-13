import { NextResponse } from "next/server";
import { and, eq } from "@lorsain/db/drizzle";
import { fileTypeFromBuffer } from "file-type";
import { portraitVariants, politicians, worldState } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";
import { getObjectStorage } from "@/lib/storage";
import { encodePortraitVariants, type CropRect } from "@/lib/portraits/encode";
import { requireOwnedPolitician } from "@/lib/portraits/ownership";

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"]);

// Simple in-memory rate limit: 3 uploads / politician / hour
const rateBucket = new Map<string, number[]>();

function checkRate(politicianId: string): boolean {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const stamps = (rateBucket.get(politicianId) ?? []).filter((t) => now - t < windowMs);
  if (stamps.length >= 3) {
    rateBucket.set(politicianId, stamps);
    return false;
  }
  stamps.push(now);
  rateBucket.set(politicianId, stamps);
  return true;
}

export async function POST(request: Request) {
  let account;
  try {
    account = await getCurrentAccount();
  } catch {
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const __suspended = rejectIfSuspended(account);
  if (__suspended) return __suspended;
  if (!account.emailVerified) {
    return NextResponse.json({ error: "Email verification required" }, { status: 403 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart body" }, { status: 400 });
  }

  const politicianId = String(form.get("politicianId") ?? "");
  const cropRaw = String(form.get("crop") ?? "");
  const file = form.get("file");
  if (!politicianId || !(file instanceof File)) {
    return NextResponse.json({ error: "politicianId and file are required" }, { status: 400 });
  }

  let crop: CropRect;
  try {
    crop = JSON.parse(cropRaw) as CropRect;
    if (![crop.x, crop.y, crop.width, crop.height].every((n) => typeof n === "number" && Number.isFinite(n))) {
      throw new Error("bad crop");
    }
  } catch {
    return NextResponse.json({ error: "Invalid crop JSON" }, { status: 400 });
  }

  const owned = await requireOwnedPolitician(account.id, politicianId);
  if (!owned) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "File exceeds 10 MB limit" }, { status: 400 });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const detected = await fileTypeFromBuffer(buf);
  if (!detected || !ALLOWED.has(detected.mime)) {
    return NextResponse.json({ error: "Unsupported or invalid image type" }, { status: 400 });
  }
  if (detected.mime === "image/svg+xml") {
    return NextResponse.json({ error: "SVG uploads are not allowed" }, { status: 400 });
  }

  // Count only after the payload is a valid image (malformed must not burn the budget).
  if (!checkRate(politicianId)) {
    return NextResponse.json({ error: "Upload rate limit exceeded (3/hour)" }, { status: 429 });
  }

  let encoded;
  try {
    encoded = await encodePortraitVariants(buf, crop);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Encode failed" }, { status: 400 });
  }

  const storage = getObjectStorage();
  const uploadedKeys: string[] = [];

  // Local/dev convenience, or admin "publish immediate" world setting.
  const envAuto =
    process.env.NODE_ENV !== "production" && process.env.PORTRAIT_AUTO_APPROVE === "true";

  try {
    const db = getDb();
    const ws = await db.select({ metadata: worldState.metadata }).from(worldState).limit(1);
    const meta =
      ws[0]?.metadata && typeof ws[0].metadata === "object"
        ? (ws[0].metadata as Record<string, unknown>)
        : {};
    const autoApprove = envAuto || meta.portraitPublishMode === "publish_immediate";

    // Pending replacements must not hide the last approved public portrait.
    // Auto-approve: deactivate everything. Otherwise: only deactivate prior pending.
    if (autoApprove) {
      await db
        .update(portraitVariants)
        .set({ isActive: false })
        .where(and(eq(portraitVariants.politicianId, politicianId), eq(portraitVariants.isActive, true)));
    } else {
      await db
        .update(portraitVariants)
        .set({ isActive: false })
        .where(
          and(
            eq(portraitVariants.politicianId, politicianId),
            eq(portraitVariants.isActive, true),
            eq(portraitVariants.moderationStatus, "pending"),
          ),
        );
    }

    const portraitKey = `portraits/${politicianId}/${encoded.hash}`;

    for (const v of encoded.variants) {
      const storageKey = `${portraitKey}/${v.name}.webp`;
      await storage.put(storageKey, v.bytes, v.contentType);
      uploadedKeys.push(storageKey);
      await db.insert(portraitVariants).values({
        politicianId,
        variant: v.name,
        storageKey,
        contentType: v.contentType,
        widthPx: v.width,
        heightPx: v.height,
        fileSizeBytes: v.bytes.length,
        uploadedBy: account.id,
        moderationStatus: autoApprove ? "approved" : "pending",
        isActive: true,
      });
    }

    await db
      .update(politicians)
      .set({ portraitKey, updatedAt: new Date() })
      .where(eq(politicians.id, politicianId));

    return NextResponse.json(
      {
        portraitKey,
        variants: encoded.variants.map((v) => ({
          name: v.name,
          bytes: v.bytes.length,
          url: `/api/portraits/asset/${politicianId}/${encoded.hash}/${v.name}.webp`,
        })),
        moderationStatus: autoApprove ? "approved" : "pending",
      },
      { status: 202 },
    );
  } catch (err) {
    await storage.deleteMany(uploadedKeys).catch(() => undefined);
    console.error("portrait upload failed", err);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
