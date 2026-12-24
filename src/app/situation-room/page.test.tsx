import { describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { ObjectId } from "mongodb";

const gate = vi.hoisted(() => ({
  user: null as null | { hasCharacter: boolean; character: { _id: string } },
  viewer: vi.fn(async () => ({ characterId: new ObjectId() })),
  board: vi.fn(),
}));

vi.mock("@/lib/mongodb", () => ({ getDb: async () => ({}) }));
vi.mock("@/lib/auth", () => ({ getAuthUserWithCharacter: async () => gate.user }));
vi.mock("@/lib/crises/queries/crisisBoard", () => ({
  viewerFromCharacter: gate.viewer,
  loadCrisisBoard: gate.board,
}));
vi.mock("./SituationRoomActions", () => ({
  SituationRoomActions: ({ hasCharacter }: { hasCharacter: boolean }) => (
    <div data-testid="actions" data-has-character={String(hasCharacter)}>
      actions
    </div>
  ),
}));

import SituationRoomPage from "./page";

function boardFixture() {
  const base = {
    description: "Public warning.",
    countryIds: ["TER"],
    regionIds: ["TER_VAL"],
    startTurn: 10,
    durationTurns: 6,
    severity: "high" as const,
    severityScore: 82,
    templateKey: null,
    kind: "flood" as const,
    group: "respondable" as const,
    whoCanAct: "Governor",
    decisionDeadline: null,
    decisionOpen: true,
    responseClosed: false,
    bulletin: false,
    chainFamily: null,
    campaignKey: null,
    v2: null,
    effects: [],
  };
  return {
    currentTurn: 12,
    startingYear: 2028,
    preIterationTurns: 0,
    preIterationActive: false,
    regionNames: { TER_VAL: "Valen" },
    crises: [
      {
        ...base,
        id: "c1",
        name: "Valen Flooding",
        scope: "region" as const,
        status: "active" as const,
        turnsLeft: 4,
        section: "ongoing" as const,
        viewerCanAct: true,
        exposure: ["state" as const],
        href: "/situation-room?crisis=c1",
      },
      {
        ...base,
        id: "c2",
        name: "Port Strike",
        description: "Dock workers stopped work.",
        scope: "country" as const,
        status: "resolved" as const,
        turnsLeft: 0,
        section: "aftermath" as const,
        viewerCanAct: false,
        exposure: [],
        href: "/situation-room?crisis=c2",
      },
    ],
    links: [],
    actionCount: 1,
    authenticated: false,
  };
}

describe("SituationRoomPage", () => {
  it("renders active and resolved crises and the signed-out actions prompt", async () => {
    gate.user = null;
    gate.board.mockResolvedValue(boardFixture());
    const html = renderToString(await SituationRoomPage());
    expect(html).toContain("Situation Room");
    expect(html).toContain("Valen Flooding");
    expect(html).toContain("Valen");
    expect(html).toContain("Port Strike");
    expect(html).toContain("Ongoing");
    expect(html).toContain("Resolved");
    expect(html).toContain("Open response");
    expect(html).toContain('data-has-character="false"');
    expect(html).not.toContain("/world/crises");
  });

  it("passes the signed-in character flag to the response loader", async () => {
    gate.user = { hasCharacter: true, character: { _id: "char-1" } };
    gate.board.mockResolvedValue({ ...boardFixture(), authenticated: true });
    const html = renderToString(await SituationRoomPage());
    expect(html).toContain('data-has-character="true"');
    expect(gate.viewer).toHaveBeenCalled();
  });

  it("marks the crisis named by the query parameter", async () => {
    gate.user = null;
    gate.board.mockResolvedValue(boardFixture());
    const html = renderToString(
      await SituationRoomPage({ searchParams: Promise.resolve({ crisis: "c1" }) })
    );
    expect(html).toContain('data-focused="true"');
    expect(html).toContain("Linked crisis");
  });
});
