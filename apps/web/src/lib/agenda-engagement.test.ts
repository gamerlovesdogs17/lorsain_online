import { describe, expect, it } from "vitest";
import {
  engagementOpportunities,
  resolveAgendaRole,
  roleLabel,
} from "./agenda-engagement";

describe("agenda engagement", () => {
  it("resolves roles in seniority order", () => {
    expect(
      resolveAgendaRole({
        hasPolitician: true,
        hasSeat: true,
        isPresident: true,
        isMinister: true,
        hasActiveCandidacy: true,
      }),
    ).toBe("president");
    expect(
      resolveAgendaRole({
        hasPolitician: true,
        hasSeat: false,
        isPresident: false,
        isMinister: false,
        hasActiveCandidacy: false,
      }),
    ).toBe("unelected");
  });

  it("gives unelected players concrete next steps", () => {
    const ops = engagementOpportunities({
      role: "unelected",
      actionsRemaining: 3,
      profileHref: "/politicians/demo",
    });
    expect(ops.some((o) => o.id === "spend-actions")).toBe(true);
    expect(ops.some((o) => o.id === "file-or-scout")).toBe(true);
    expect(roleLabel("unelected")).toMatch(/Unelected/);
  });
});
