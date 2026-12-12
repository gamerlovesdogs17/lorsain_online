import { describe, expect, it } from "vitest";
import { POST } from "./route";

describe("POST /api/elections/[id]/resolve", () => {
  it("refuses admin/HTTP force-resolve (worker-owned counting)", async () => {
    const res = await POST(new Request("http://localhost/api/elections/x/resolve", { method: "POST" }), {
      params: Promise.resolve({ id: "00000000-0000-0000-0000-000000000001" }),
    });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(String(body.error)).toMatch(/worker-owned|cannot resolve|invent/i);
  });
});
