import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { optimizeImage, IMAGE_PRESETS, MAX_INPUT_EDGE } from "./imageOptimize";
import { ApiError } from "@/lib/api/errors";

const solid = (width: number, height: number) =>
  sharp({
    create: { width, height, channels: 3, background: { r: 10, g: 20, b: 30 } },
  });

describe("optimizeImage", () => {
  it("converts a valid image to webp and strips metadata", async () => {
    const png = await solid(40, 40).png().toBuffer();

    const { buffer, ext } = await optimizeImage(png, "image/png", IMAGE_PRESETS.avatar);
    expect(ext).toBe("webp");
    expect((await sharp(buffer).metadata()).format).toBe("webp");
    expect((await sharp(buffer).metadata()).exif).toBeUndefined();
  });

  it("applies EXIF orientation and removes the metadata after resizing", async () => {
    const jpeg = await solid(40, 20).jpeg().withMetadata({ orientation: 6 }).toBuffer();

    const { buffer } = await optimizeImage(jpeg, "image/jpeg", IMAGE_PRESETS.avatar);
    const metadata = await sharp(buffer).metadata();
    expect(metadata.width).toBe(20);
    expect(metadata.height).toBe(40);
    expect(metadata.orientation).toBeUndefined();
  });

  it("turns a truncated image into a 400 instead of an unhandled decode error", async () => {
    const jpeg = await solid(64, 64).jpeg().toBuffer();
    // Chop the tail: libvips throws "VipsJpeg: premature end of JPEG image".
    const truncated = jpeg.subarray(0, Math.floor(jpeg.length / 2));

    await expect(
      optimizeImage(truncated, "image/jpeg", IMAGE_PRESETS.avatar)
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      optimizeImage(truncated, "image/jpeg", IMAGE_PRESETS.avatar)
    ).rejects.toBeInstanceOf(ApiError);
  });

  it("rejects a declared MIME type that differs from the real file content", async () => {
    const png = await solid(16, 16).png().toBuffer();
    await expect(optimizeImage(png, "image/jpeg", IMAGE_PRESETS.avatar)).rejects.toMatchObject({
      status: 400,
    });
  });

  it("rejects SVG uploads instead of passing them through", async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    );
    await expect(optimizeImage(svg, "image/svg+xml", IMAGE_PRESETS.avatar)).rejects.toMatchObject({
      status: 400,
    });
  });

  it("rejects images over the per-side dimension limit", async () => {
    const wide = await solid(MAX_INPUT_EDGE + 1, 1)
      .png()
      .toBuffer();
    await expect(optimizeImage(wide, "image/png", IMAGE_PRESETS.avatar)).rejects.toMatchObject({
      status: 400,
    });
  });

  it("preserves a valid GIF and rejects content that is not a GIF", async () => {
    const gif = await solid(4, 4).gif().toBuffer();
    await expect(optimizeImage(gif, "image/gif", IMAGE_PRESETS.avatar)).resolves.toEqual({
      buffer: gif,
      ext: "gif",
    });

    const png = await solid(4, 4).png().toBuffer();
    await expect(optimizeImage(png, "image/gif", IMAGE_PRESETS.avatar)).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      optimizeImage(Buffer.from("not really an image"), "image/gif", IMAGE_PRESETS.avatar)
    ).rejects.toMatchObject({ status: 400 });
  });
});
