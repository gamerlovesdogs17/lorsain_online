import { describe, expect, it } from "vitest";
import manifest from "./manifest";
import { CDN_LOGO_URL, SHELL_LOGO_URL } from "@/lib/images/cdnStaticUrls";

describe("Lorsain product identity", () => {
  it("uses the approved local mark across the shell, social cards and install manifest", () => {
    const app = manifest();
    expect(app.name).toBe("Lorsain");
    expect(app.short_name).toBe("Lorsain");
    expect(app.description).not.toMatch(/[\u2013\u2014]/);
    expect(app.icons?.map((icon) => icon.src)).toEqual([
      "/brand/lorsain-mark-192.png",
      "/brand/lorsain-mark-512.png",
    ]);
    expect(CDN_LOGO_URL).toBe("/brand/lorsain-mark-512.png");
    expect(SHELL_LOGO_URL).toBe("/brand/lorsain-mark.svg");
  });
});
