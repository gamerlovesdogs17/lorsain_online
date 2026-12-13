import { describe, expect, it } from "vitest";
import { BOOKMARK_KINDS, isBookmarkKind } from "./political-bookmarks";

describe("political bookmarks kinds", () => {
  it("accepts only known kinds", () => {
    expect(isBookmarkKind("party")).toBe(true);
    expect(isBookmarkKind("politician")).toBe(true);
    expect(isBookmarkKind("bill")).toBe(true);
    expect(isBookmarkKind("constituency")).toBe(true);
    expect(isBookmarkKind("account")).toBe(false);
    expect(BOOKMARK_KINDS).toHaveLength(4);
  });
});
