import { describe, expect, it } from "vitest";

/** Mirrors query parsing used by /api/politicians/search. */
function parseSearchParams(raw: Record<string, string | undefined>) {
  const page = Math.max(1, Number(raw.page ?? "1") || 1);
  const pageSize = Math.min(50, Math.max(1, Number(raw.pageSize ?? "20") || 20));
  const q = (raw.q ?? "").trim();
  const control = raw.control === "human" || raw.control === "npc" ? raw.control : "all";
  return { page, pageSize, q, control };
}

describe("politicians search params", () => {
  it("defaults page and pageSize", () => {
    expect(parseSearchParams({})).toEqual({ page: 1, pageSize: 20, q: "", control: "all" });
  });

  it("clamps pageSize and accepts control filters", () => {
    expect(parseSearchParams({ page: "2", pageSize: "99", q: " Ada ", control: "human" })).toEqual({
      page: 2,
      pageSize: 50,
      q: "Ada",
      control: "human",
    });
  });
});
