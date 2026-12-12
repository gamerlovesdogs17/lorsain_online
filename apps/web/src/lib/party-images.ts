import { createHash } from "node:crypto";
import sharp from "sharp";

export function contentHash(buf: Buffer): string {
  return createHash("sha256").update(buf).digest("hex").slice(0, 16);
}

export async function encodePartyLogo(input: Buffer): Promise<{ hash: string; bytes: Buffer }> {
  const meta = await sharp(input, { animated: false }).metadata();
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  if (w < 64 || h < 64) throw new Error("Logo too small (minimum 64×64)");
  if (w > 4000 || h > 4000) throw new Error("Logo too large");
  const bytes = await sharp(input, { animated: false })
    .rotate()
    .resize(256, 256, { fit: "cover" })
    .webp({ quality: 82 })
    .toBuffer();
  return { hash: contentHash(bytes), bytes };
}

export async function encodePartyBanner(input: Buffer): Promise<{ hash: string; bytes: Buffer }> {
  const meta = await sharp(input, { animated: false }).metadata();
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  if (w < 400 || h < 80) throw new Error("Banner too small (minimum 400×80)");
  if (w > 8000 || h > 4000) throw new Error("Banner too large");
  const bytes = await sharp(input, { animated: false })
    .rotate()
    .resize(1200, 320, { fit: "cover" })
    .webp({ quality: 80 })
    .toBuffer();
  return { hash: contentHash(bytes), bytes };
}

/** Reject washed-out / near-white party colours that fail basic contrast. */
export function isUsablePartyColor(hex: string): boolean {
  const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!m) return false;
  const n = Number.parseInt(m[1]!, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminance >= 0.08 && luminance <= 0.92;
}

export function partyAssetUrl(storageKey: string | null | undefined): string | null {
  if (!storageKey) return null;
  return `/api/party-assets/${storageKey
    .split("/")
    .map((p) => encodeURIComponent(p))
    .join("/")}`;
}
