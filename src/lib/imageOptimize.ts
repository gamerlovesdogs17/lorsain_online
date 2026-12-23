import sharp, { type Metadata } from "sharp";

import { badRequest } from "@/lib/api/errors";

interface OptimizeOptions {
  /** Max width in pixels — image is resized to fit within this bound */
  maxWidth: number;
  /** Max height in pixels — image is resized to fit within this bound */
  maxHeight: number;
  /** WebP quality (1-100). Default 80 */
  quality?: number;
}

/** Maximum decoded pixels accepted from any upload (decompression-bomb guard). */
export const MAX_INPUT_PIXELS = 32 * 1024 * 1024;
/** Maximum width or height accepted from any upload. */
export const MAX_INPUT_EDGE = 8192;

const MIME_FORMAT: Readonly<Record<string, string>> = {
  "image/jpeg": "jpeg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

function invalidImage(message: string): never {
  throw badRequest(message);
}

/**
 * Optimize an uploaded image: validate the real raster content against its
 * declared MIME type and source dimensions, resize to fit within max
 * dimensions, strip metadata and convert to WebP. Animated GIFs are validated
 * and returned unchanged to preserve animation.
 *
 * SVG is intentionally rejected: untrusted SVG can carry scripts and must only
 * come from trusted, authored assets, never a user upload pipeline.
 *
 * Returns { buffer, ext } where ext is the file extension to use.
 */
export async function optimizeImage(
  inputBuffer: Buffer,
  mimeType: string,
  options: OptimizeOptions
): Promise<{ buffer: Buffer; ext: string }> {
  const expectedFormat = MIME_FORMAT[mimeType];
  if (!expectedFormat) {
    invalidImage("Only JPEG, PNG, WebP, and GIF images are allowed.");
  }

  let metadata: Metadata;
  try {
    metadata = await sharp(inputBuffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      animated: false,
      failOn: "error",
    }).metadata();
  } catch {
    invalidImage("That image file is corrupt, incomplete, or too large to process.");
  }

  if (!metadata || metadata.format !== expectedFormat) {
    invalidImage("The file content does not match the declared image type.");
  }
  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > MAX_INPUT_EDGE ||
    height > MAX_INPUT_EDGE ||
    width * height > MAX_INPUT_PIXELS
  ) {
    invalidImage(
      `Image dimensions are too large. Use an image up to ${MAX_INPUT_EDGE} pixels per side and ${Math.round(
        MAX_INPUT_PIXELS / 1_000_000
      )} megapixels.`
    );
  }

  if (expectedFormat === "gif") {
    // Validate the first frame fully so a truncated or malformed GIF is not
    // stored as-is. `pages: 1` bounds decoding while the original animated
    // buffer is preserved for storage.
    try {
      await sharp(inputBuffer, {
        limitInputPixels: MAX_INPUT_PIXELS,
        pages: 1,
        failOn: "error",
      })
        .raw()
        .toBuffer();
    } catch {
      invalidImage(
        "That image file is corrupt or incomplete. Try re-saving it and uploading again."
      );
    }
    return { buffer: inputBuffer, ext: "gif" };
  }

  const { maxWidth, maxHeight, quality = 80 } = options;

  // A truncated or malformed upload makes libvips throw (e.g. "VipsJpeg:
  // premature end of JPEG image"). That is a bad request from the client, not
  // a server fault, so it becomes a 400 the user can act on instead of a 500
  // captured as an error. `.rotate()` applies EXIF orientation before the
  // resize, and sharp drops EXIF/XMP/IPTC metadata unless explicitly retained.
  let optimized: Buffer;
  try {
    optimized = await sharp(inputBuffer, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: "error",
    })
      .rotate()
      .resize(maxWidth, maxHeight, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality, effort: 4 })
      .toBuffer();
  } catch {
    invalidImage("That image file is corrupt or incomplete. Try re-saving it and uploading again.");
  }

  return { buffer: optimized, ext: "webp" };
}

/** Preset configs for each upload type */
export const IMAGE_PRESETS = {
  avatar: { maxWidth: 256, maxHeight: 256, quality: 85 },
  corporationLogo: { maxWidth: 256, maxHeight: 256, quality: 85 },
  corporationHeader: { maxWidth: 1400, maxHeight: 400, quality: 80 },
  profileHeader: { maxWidth: 1400, maxHeight: 400, quality: 80 },
  partyLogo: { maxWidth: 256, maxHeight: 256, quality: 85 },
  coatOfArms: { maxWidth: 512, maxHeight: 512, quality: 85 },
  /** Wide hero for optional news post images (16:9-ish cap). */
  newsHero: { maxWidth: 1200, maxHeight: 675, quality: 82 },
  /** Horizontal player-submitted banner ad. */
  bannerAd: { maxWidth: 970, maxHeight: 250, quality: 82 },
  /** Inline images embedded inside wiki markdown content. */
  wikiImage: { maxWidth: 1600, maxHeight: 1600, quality: 82 },
} as const;
