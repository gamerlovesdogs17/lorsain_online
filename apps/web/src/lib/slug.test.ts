import { describe, expect, it } from "vitest";
import { initialsFromName, slugifyName } from "./slug";

describe("slugifyName", () => {
  it("produces stable slugs", () => {
    expect(slugifyName("Elena Marik")).toBe("elena-marik");
    expect(slugifyName("  Jean-Luc  Picard ")).toBe("jean-luc-picard");
  });
});

describe("initialsFromName", () => {
  it("uses first and last", () => {
    expect(initialsFromName("Elena Marik")).toBe("EM");
    expect(initialsFromName("Madonna")).toBe("MA");
  });
});
