import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { encodePortraitVariants } from "./encode";

describe("encodePortraitVariants", () => {
  it("produces three WebP variants under size budgets", async () => {
    const input = await sharp({
      create: {
        width: 800,
        height: 600,
        channels: 3,
        background: { r: 40, g: 120, b: 160 },
      },
    })
      .jpeg()
      .toBuffer();

    const { hash, variants } = await encodePortraitVariants(input, {
      x: 100,
      y: 0,
      width: 600,
      height: 600,
    });

    expect(hash).toMatch(/^[a-f0-9]{16}$/);
    expect(variants).toHaveLength(3);
    expect(variants.map((v) => v.name)).toEqual(["400w", "200w", "80w"]);
    for (const v of variants) {
      expect(v.contentType).toBe("image/webp");
      expect(v.bytes.length).toBeGreaterThan(50);
      const meta = await sharp(v.bytes).metadata();
      expect(meta.format).toBe("webp");
      expect(meta.width).toBe(v.width);
    }
    expect(variants[0]!.bytes.length).toBeLessThanOrEqual(40_960);
    expect(variants[1]!.bytes.length).toBeLessThanOrEqual(15_360);
    expect(variants[2]!.bytes.length).toBeLessThanOrEqual(5_120);
  });

  it("rejects undersized crop", async () => {
    const input = await sharp({
      create: { width: 300, height: 300, channels: 3, background: "#333" },
    })
      .png()
      .toBuffer();

    await expect(
      encodePortraitVariants(input, { x: 0, y: 0, width: 100, height: 100 }),
    ).rejects.toThrow(/Crop region too small/);
  });
});
