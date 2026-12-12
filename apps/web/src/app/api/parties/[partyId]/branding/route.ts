import { NextResponse } from "next/server";
import { eq } from "@lorsain/db/drizzle";
import { fileTypeFromBuffer } from "file-type";
import { isAdminRole } from "@lorsain/db/services/admin";
import { parties } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { rejectIfSuspended } from "@/lib/account-gates";
import { getDb } from "@/lib/db";
import { getOwnedPolitician } from "@/lib/owned-politician";
import { requirePartyPermission } from "@/lib/party-authz";
import { getObjectStorage } from "@/lib/storage";
import {
  encodePartyBanner,
  encodePartyLogo,
  isUsablePartyColor,
} from "@/lib/party-images";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ partyId: string }> };

const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

async function authorizeBranding(accountId: string, role: string, partyId: string) {
  if (isAdminRole(role)) return { ok: true as const, via: "admin" as const };
  const me = await getOwnedPolitician(accountId);
  if (!me) return { ok: false as const, error: "Create a politician first", status: 403 };
  const gate = await requirePartyPermission(me.id, partyId, "manage_branding");
  if (!gate.ok) return { ok: false as const, error: "Party leadership required", status: 403 };
  return { ok: true as const, via: "leader" as const };
}

export async function PATCH(request: Request, { params }: Props) {
  const { partyId } = await params;
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const suspended = rejectIfSuspended(account);
  if (suspended) return suspended;

  const auth = await authorizeBranding(account.id, account.role, partyId);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let body: { colorHex?: string; description?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const patch: { colorHex?: string; description?: string | null } = {};
  if (typeof body.colorHex === "string") {
    const hex = body.colorHex.trim();
    if (!isUsablePartyColor(hex)) {
      return NextResponse.json(
        { error: "Colour must be #RRGGBB with usable contrast" },
        { status: 400 },
      );
    }
    patch.colorHex = hex.toLowerCase();
  }
  if (typeof body.description === "string") {
    const d = body.description.trim();
    if (d.length > 2000) {
      return NextResponse.json({ error: "Description too long" }, { status: 400 });
    }
    patch.description = d.length ? d : null;
  }
  if (!Object.keys(patch).length) {
    return NextResponse.json({ error: "No changes" }, { status: 400 });
  }

  const db = getDb();
  const updated = await db
    .update(parties)
    .set(patch)
    .where(eq(parties.id, partyId))
    .returning({
      id: parties.id,
      colorHex: parties.colorHex,
      description: parties.description,
      logoKey: parties.logoKey,
      bannerKey: parties.bannerKey,
    });
  if (!updated[0]) return NextResponse.json({ error: "Party not found" }, { status: 404 });
  return NextResponse.json({ party: updated[0], via: auth.via });
}

export async function POST(request: Request, { params }: Props) {
  const { partyId } = await params;
  const account = await getCurrentAccount().catch(() => null);
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const suspended = rejectIfSuspended(account);
  if (suspended) return suspended;

  const auth = await authorizeBranding(account.id, account.role, partyId);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart body" }, { status: 400 });
  }

  const kind = String(form.get("kind") ?? "");
  const file = form.get("file");
  if ((kind !== "logo" && kind !== "banner") || !(file instanceof File)) {
    return NextResponse.json({ error: "kind and file required" }, { status: 400 });
  }
  if (file.size > 8 * 1024 * 1024) {
    return NextResponse.json({ error: "File exceeds 8 MB limit" }, { status: 400 });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const detected = await fileTypeFromBuffer(buf);
  if (!detected || !ALLOWED.has(detected.mime)) {
    return NextResponse.json({ error: "Unsupported image type" }, { status: 400 });
  }

  const db = getDb();
  const [party] = await db.select({ id: parties.id }).from(parties).where(eq(parties.id, partyId)).limit(1);
  if (!party) return NextResponse.json({ error: "Party not found" }, { status: 404 });

  try {
    const storage = getObjectStorage();
    if (kind === "logo") {
      const encoded = await encodePartyLogo(buf);
      const key = `party-logos/${partyId}/${encoded.hash}.webp`;
      await storage.put(key, encoded.bytes, "image/webp");
      const [row] = await db
        .update(parties)
        .set({ logoKey: key })
        .where(eq(parties.id, partyId))
        .returning({ logoKey: parties.logoKey });
      return NextResponse.json({ logoKey: row?.logoKey ?? key, via: auth.via });
    }

    const encoded = await encodePartyBanner(buf);
    const key = `party-banners/${partyId}/${encoded.hash}.webp`;
    await storage.put(key, encoded.bytes, "image/webp");
    const [row] = await db
      .update(parties)
      .set({ bannerKey: key })
      .where(eq(parties.id, partyId))
      .returning({ bannerKey: parties.bannerKey });
    return NextResponse.json({ bannerKey: row?.bannerKey ?? key, via: auth.via });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 400 },
    );
  }
}
