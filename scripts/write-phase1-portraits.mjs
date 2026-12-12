import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const w = (rel, body) => {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, body);
  console.log("W", rel);
};

w("apps/web/.env", `DATABASE_URL=postgres://lorsain:lorsain@127.0.0.1:54329/lorsain
SESSION_SECRET=dev-session-secret-change-in-production-32c
AUTH_DEV_AUTO_VERIFY=true
PORTRAIT_STORAGE_ROOT=../../.data/portraits
`);

w("apps/web/src/lib/storage/types.ts", `export type StoredObject = {
  key: string;
  bytes: Buffer;
  contentType: string;
};

export interface ObjectStorage {
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<StoredObject | null>;
  delete(key: string): Promise<void>;
  deleteMany(keys: string[]): Promise<void>;
}
`);

w("apps/web/src/lib/storage/local-fs.ts", `import fs from "node:fs/promises";
import path from "node:path";
import type { ObjectStorage, StoredObject } from "./types";

/** Local filesystem storage for development. Swap for S3/R2 in production without changing callers. */
export class LocalFsStorage implements ObjectStorage {
  constructor(private readonly root: string) {}

  private resolve(key: string): string {
    const safe = key.replace(/\\\\/g, "/").replace(/^\\/+/, "");
    if (safe.includes("..")) throw new Error("Invalid storage key");
    return path.join(this.root, ...safe.split("/"));
  }

  async put(key: string, bytes: Buffer, contentType: string): Promise<void> {
    const full = this.resolve(key);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, bytes);
    await fs.writeFile(\`\${full}.meta.json\`, JSON.stringify({ contentType, size: bytes.length }));
  }

  async get(key: string): Promise<StoredObject | null> {
    const full = this.resolve(key);
    try {
      const bytes = await fs.readFile(full);
      let contentType = "application/octet-stream";
      try {
        const meta = JSON.parse(await fs.readFile(\`\${full}.meta.json\`, "utf8")) as { contentType?: string };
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
    await fs.unlink(\`\${full}.meta.json\`).catch(() => undefined);
  }

  async deleteMany(keys: string[]): Promise<void> {
    await Promise.all(keys.map((k) => this.delete(k)));
  }
}
`);

w("apps/web/src/lib/storage/index.ts", `import path from "node:path";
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
`);

w("apps/web/src/lib/portraits/encode.ts", `import { createHash } from "node:crypto";
import sharp from "sharp";

export const PORTRAIT_VARIANTS = [
  { name: "400w", size: 400, quality: 78, maxBytes: 40_960 },
  { name: "200w", size: 200, quality: 80, maxBytes: 15_360 },
  { name: "80w", size: 80, quality: 82, maxBytes: 5_120 },
] as const;

export type CropRect = { x: number; y: number; width: number; height: number };

export type EncodedVariant = {
  name: string;
  width: number;
  height: number;
  bytes: Buffer;
  contentType: "image/webp";
};

export function contentHash(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex").slice(0, 16);
}

export async function encodePortraitVariants(
  input: Buffer,
  crop: CropRect,
): Promise<{ hash: string; variants: EncodedVariant[] }> {
  const meta = await sharp(input, { animated: false }).metadata();
  const imgW = meta.width ?? 0;
  const imgH = meta.height ?? 0;
  if (imgW < 200 || imgH < 200) {
    throw new Error("Image too small (minimum 200×200)");
  }
  if (imgW > 20_000 || imgH > 20_000) {
    throw new Error("Image too large (maximum 20000×20000)");
  }

  const x = Math.max(0, Math.floor(crop.x));
  const y = Math.max(0, Math.floor(crop.y));
  const width = Math.floor(crop.width);
  const height = Math.floor(crop.height);
  if (width < 200 || height < 200) {
    throw new Error("Crop region too small (minimum 200×200)");
  }
  if (x + width > imgW || y + height > imgH) {
    throw new Error("Crop region out of bounds");
  }

  // Strip EXIF/metadata via sharp pipeline (no withMetadata)
  const cropped = await sharp(input, { animated: false })
    .extract({ left: x, top: y, width, height })
    .rotate() // apply orientation then drop EXIF
    .toBuffer();

  const hash = contentHash(cropped);
  const variants: EncodedVariant[] = [];

  for (const v of PORTRAIT_VARIANTS) {
    let quality = v.quality;
    let bytes = await sharp(cropped)
      .resize(v.size, v.size, { fit: "cover" })
      .webp({ quality, effort: 4 })
      .toBuffer();

    // Tighten quality if over budget
    while (bytes.length > v.maxBytes && quality > 40) {
      quality -= 6;
      bytes = await sharp(cropped)
        .resize(v.size, v.size, { fit: "cover" })
        .webp({ quality, effort: 4 })
        .toBuffer();
    }

    variants.push({
      name: v.name,
      width: v.size,
      height: v.size,
      bytes,
      contentType: "image/webp",
    });
  }

  return { hash, variants };
}
`);

w("apps/web/src/lib/portraits/ownership.ts", `import { and, eq, isNull } from "drizzle-orm";
import { accountOwnership, politicians } from "@lorsain/db/schema";
import { getDb } from "@/lib/db";

export async function requireOwnedPolitician(accountId: string, politicianId: string) {
  const db = getDb();
  const rows = await db
    .select({
      politicianId: politicians.id,
      isNpc: politicians.isNpc,
      portraitKey: politicians.portraitKey,
      slug: politicians.slug,
      fullName: politicians.fullName,
    })
    .from(accountOwnership)
    .innerJoin(politicians, eq(accountOwnership.politicianId, politicians.id))
    .where(
      and(
        eq(accountOwnership.accountId, accountId),
        eq(accountOwnership.politicianId, politicianId),
        isNull(accountOwnership.releasedAt),
      ),
    )
    .limit(1);

  const row = rows[0];
  if (!row || row.isNpc) return null;
  return row;
}
`);

w("apps/web/src/app/api/portraits/upload/route.ts", `import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { fileTypeFromBuffer } from "file-type";
import { portraitVariants, politicians } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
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

  if (!checkRate(politicianId)) {
    return NextResponse.json({ error: "Upload rate limit exceeded (3/hour)" }, { status: 429 });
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

  let encoded;
  try {
    encoded = await encodePortraitVariants(buf, crop);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Encode failed" }, { status: 400 });
  }

  const storage = getObjectStorage();
  const uploadedKeys: string[] = [];

  try {
    const db = getDb();

    // Deactivate prior active variants
    await db
      .update(portraitVariants)
      .set({ isActive: false })
      .where(and(eq(portraitVariants.politicianId, politicianId), eq(portraitVariants.isActive, true)));

    const portraitKey = \`portraits/\${politicianId}/\${encoded.hash}\`;

    for (const v of encoded.variants) {
      const storageKey = \`\${portraitKey}/\${v.name}.webp\`;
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
        moderationStatus: "approved", // Phase 1 local: auto-approve; queue UI later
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
          url: \`/api/portraits/asset/\${politicianId}/\${encoded.hash}/\${v.name}.webp\`,
        })),
        moderationStatus: "approved",
      },
      { status: 202 },
    );
  } catch (err) {
    await storage.deleteMany(uploadedKeys).catch(() => undefined);
    console.error("portrait upload failed", err);
    return NextResponse.json({ error: "Upload failed" }, { status: 500 });
  }
}
`);

w("apps/web/src/app/api/portraits/asset/[politicianId]/[hash]/[file]/route.ts", `import { NextResponse } from "next/server";
import { getObjectStorage } from "@/lib/storage";

type Params = { params: Promise<{ politicianId: string; hash: string; file: string }> };

export async function GET(_req: Request, { params }: Params) {
  const { politicianId, hash, file } = await params;
  if (!/^\\d+w\\.webp$/.test(file) && !/^(400w|200w|80w)\\.webp$/.test(file)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const key = \`portraits/\${politicianId}/\${hash}/\${file}\`;
  const obj = await getObjectStorage().get(key);
  if (!obj) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return new NextResponse(new Uint8Array(obj.bytes), {
    status: 200,
    headers: {
      "Content-Type": obj.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
`);

w("apps/web/src/app/api/portraits/remove/route.ts", `import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { portraitVariants, politicians } from "@lorsain/db/schema";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import { requireOwnedPolitician } from "@/lib/portraits/ownership";

export async function POST(request: Request) {
  let account;
  try {
    account = await getCurrentAccount();
  } catch {
    return NextResponse.json({ error: "Database unavailable" }, { status: 503 });
  }
  if (!account) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { politicianId?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const politicianId = body.politicianId ?? "";
  const owned = await requireOwnedPolitician(account.id, politicianId);
  if (!owned) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const db = getDb();
  await db
    .update(portraitVariants)
    .set({ isActive: false })
    .where(and(eq(portraitVariants.politicianId, politicianId), eq(portraitVariants.isActive, true)));
  await db
    .update(politicians)
    .set({ portraitKey: null, updatedAt: new Date() })
    .where(eq(politicians.id, politicianId));

  return NextResponse.json({ ok: true });
}
`);

w("apps/web/src/components/portraits/PortraitUploader.tsx", `"use client";

import { useCallback, useRef, useState } from "react";

type Props = {
  politicianId: string;
  onDone?: () => void;
};

type Crop = { x: number; y: number; width: number; height: number };

export function PortraitUploader({ politicianId, onDone }: Props) {
  const [preview, setPreview] = useState<string | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const onFile = useCallback(async (f: File | null) => {
    setError(null);
    setFile(f);
    setPreview(null);
    setNatural(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) {
      setError("File exceeds 10 MB");
      return;
    }
    const url = URL.createObjectURL(f);
    setPreview(url);
  }, []);

  function computeCrop(): Crop | null {
    if (!natural) return null;
    const side = Math.min(natural.w, natural.h) / zoom;
    const cx = natural.w / 2 + offset.x;
    const cy = natural.h / 2 + offset.y;
    const x = Math.max(0, Math.min(natural.w - side, cx - side / 2));
    const y = Math.max(0, Math.min(natural.h - side, cy - side / 2));
    return { x, y, width: side, height: side };
  }

  async function upload() {
    if (!file) return;
    const crop = computeCrop();
    if (!crop) {
      setError("Image not ready");
      return;
    }
    setPending(true);
    setError(null);
    const fd = new FormData();
    fd.set("politicianId", politicianId);
    fd.set("crop", JSON.stringify(crop));
    fd.set("file", file);
    try {
      const res = await fetch("/api/portraits/upload", { method: "POST", body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Upload failed");
        setPending(false);
        return;
      }
      onDone?.();
    } catch {
      setError("Network error");
      setPending(false);
    }
  }

  return (
    <div className="lo-portrait-uploader">
      <label className="lo-field">
        <span>Choose image</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          onChange={(e) => onFile(e.target.files?.[0] ?? null)}
        />
      </label>

      {preview ? (
        <div className="lo-portrait-stage">
          <div className="lo-portrait-frame">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={preview}
              alt="Portrait preview"
              style={{
                transform: \`translate(\${offset.x / 4}px, \${offset.y / 4}px) scale(\${zoom})\`,
              }}
              onLoad={(e) => {
                const el = e.currentTarget;
                setNatural({ w: el.naturalWidth, h: el.naturalHeight });
              }}
            />
          </div>
          <label className="lo-field">
            <span>Zoom {zoom.toFixed(2)}×</span>
            <input
              type="range"
              min={1}
              max={3}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
            />
          </label>
          <label className="lo-field">
            <span>Pan X</span>
            <input
              type="range"
              min={-400}
              max={400}
              value={offset.x}
              onChange={(e) => setOffset((o) => ({ ...o, x: Number(e.target.value) }))}
            />
          </label>
          <label className="lo-field">
            <span>Pan Y</span>
            <input
              type="range"
              min={-400}
              max={400}
              value={offset.y}
              onChange={(e) => setOffset((o) => ({ ...o, y: Number(e.target.value) }))}
            />
          </label>
        </div>
      ) : null}

      {error ? <p className="lo-form-error" role="alert">{error}</p> : null}
      <button type="button" className="lo-btn lo-btn-primary" disabled={!file || pending} onClick={upload}>
        {pending ? "Uploading…" : "Save portrait"}
      </button>
    </div>
  );
}
`);

w("apps/web/src/app/politicians/[slug]/portrait/page.tsx", `import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { GameShell } from "@/components/shell/GameShell";
import { PortraitUploader } from "@/components/portraits/PortraitUploader";
import { getCurrentAccount } from "@/lib/auth-session";
import { getDb } from "@/lib/db";
import { accountOwnership, politicians } from "@lorsain/db/schema";
import { formatGameDate } from "@lorsain/sim-core";
import { SCENARIO_START_DATE } from "@lorsain/content/scenario";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export default async function PortraitPage({ params }: Props) {
  const { slug } = await params;
  const account = await getCurrentAccount().catch(() => null);
  if (!account) redirect("/login");

  const db = getDb();
  const rows = await db.select().from(politicians).where(eq(politicians.slug, slug)).limit(1);
  const politician = rows[0];
  if (!politician || politician.isNpc) notFound();

  const owned = await db
    .select({ id: accountOwnership.id })
    .from(accountOwnership)
    .where(
      and(
        eq(accountOwnership.accountId, account.id),
        eq(accountOwnership.politicianId, politician.id),
        isNull(accountOwnership.releasedAt),
      ),
    )
    .limit(1);
  if (!owned[0]) redirect(\`/politicians/\${slug}\`);

  return (
    <GameShell gameDateLabel={formatGameDate(SCENARIO_START_DATE)}>
      <div className="lo-page-title">
        <p className="lo-eyebrow">Portrait</p>
        <h1>Customize portrait</h1>
        <p className="lo-page-sub">
          Upload, crop, and zoom. Server re-encodes to WebP variants. NPCs never use uploaded images.
        </p>
      </div>
      <div className="lo-card" style={{ maxWidth: 520 }}>
        <PortraitUploader
          politicianId={politician.id}
        />
        <p style={{ marginTop: 16 }}>
          <Link href={\`/politicians/\${slug}\`} className="lo-btn lo-btn-ghost">← Back to profile</Link>
        </p>
      </div>
    </GameShell>
  );
}
`);

// CSS for portrait uploader
const shellPath = path.join(root, "apps/web/src/styles/shell.css");
let shell = fs.readFileSync(shellPath, "utf8");
if (!shell.includes(".lo-portrait-uploader")) {
  shell += `
.lo-portrait-uploader { display: flex; flex-direction: column; gap: 14px; }
.lo-portrait-stage { display: flex; flex-direction: column; gap: 10px; }
.lo-portrait-frame {
  width: min(320px, 100%); aspect-ratio: 1; overflow: hidden; border-radius: 50%;
  border: 2px solid var(--color-border); background: var(--color-bg-sunken);
  display: flex; align-items: center; justify-content: center; margin: 0 auto;
}
.lo-portrait-frame img { max-width: none; width: 100%; height: 100%; object-fit: cover; }
`;
  fs.writeFileSync(shellPath, shell);
  console.log("W shell.css portrait");
}

console.log("portrait pipeline files written");
