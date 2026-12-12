import { createHash } from "node:crypto";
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
