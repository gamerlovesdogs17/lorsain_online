export type NpcCommunicationKind =
  "campaign_statement" | "policy_statement" | "announcement" | "response";

export type NpcCommunicationCategory = "election" | "legislation" | "general" | "executive";

export interface NpcCommunicationInput {
  nppId: string;
  name: string;
  partyName: string;
  homeState: string;
  currentTurn: number;
  sequentialId?: number | null;
  currentOffice?: string | null;
  isCandidate?: boolean;
  electionTitle?: string | null;
  topPriority?: string | null;
  strategicPreference?: string | null;
  cadenceTurns?: number;
}

export interface NpcCommunicationPlan {
  eligible: boolean;
  kind: NpcCommunicationKind | null;
  period: number;
  title: string;
  content: string;
  category: NpcCommunicationCategory;
  eventRef: string;
  idSeed: string;
}

const PRIORITY_LABELS: Record<string, string> = {
  ISS_LABOR: "labour and bargaining",
  ISS_WELFARE: "public services and household support",
  ISS_OWNERSHIP: "public ownership",
  ISS_TRADE: "trade and industry",
  ISS_HOUSING: "housing supply",
  ISS_CLIMATE: "energy and climate",
  ISS_LIBERTY: "civil liberties",
  ISS_IMMIGRATION: "immigration",
  ISS_POLICING: "policing and justice",
  ISS_DECENT: "provincial powers",
  ISS_EXEC: "executive accountability",
  ISS_REFORM: "electoral reform",
  ISS_CONCORD: "the Democratic Concord",
  ISS_VASKARA: "relations with Vaskara",
  ISS_DEFENSE: "defence",
  ISS_COURTS: "the courts",
};

const OFFICE_LABELS: Record<string, string> = {
  president: "President",
  vicePresident: "Vice President",
  primeMinister: "Prime Minister",
  governor: "Governor",
  terAssembly: "Assembly member",
  speaker: "Speaker",
  minister: "minister",
  floorLeader: "Floor Leader",
  whip: "Whip",
};

function finite(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function stableHash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) {
    value ^= text.charCodeAt(i);
    value = Math.imul(value, 16777619) >>> 0;
  }
  return value;
}

export function npcCommunicationSlot(
  nppId: string,
  currentTurn: number,
  cadenceTurns = 24
): { eligible: boolean; period: number } {
  const cadence = Math.max(1, Math.floor(cadenceTurns));
  const turn = Math.max(0, Math.floor(currentTurn));
  const phase = stableHash(nppId) % cadence;
  return {
    eligible: turn % cadence === phase,
    period: Math.floor((turn - phase) / cadence),
  };
}

export function priorityLabel(priority: string | null | undefined): string {
  if (!priority) return "public policy";
  return PRIORITY_LABELS[priority] ?? "public policy";
}

function officeLabel(office: string | null | undefined): string {
  if (!office) return "party spokesperson";
  return OFFICE_LABELS[office] ?? "public official";
}

export function planNpcPoliticalCommunication(input: NpcCommunicationInput): NpcCommunicationPlan {
  const cadence = Math.max(1, Math.floor(input.cadenceTurns ?? 24));
  const slot = npcCommunicationSlot(input.nppId, input.currentTurn, cadence);
  const period = slot.period;
  if (!slot.eligible) {
    return {
      eligible: false,
      kind: null,
      period,
      title: "",
      content: "",
      category: "general",
      eventRef: `npc-comm:${input.nppId}:${period}`,
      idSeed: `npc-comm:${input.nppId}:${period}:none`,
    };
  }
  const name = input.name.trim() || "The representative";
  const partyName = input.partyName.trim() || "the party";
  const topic = priorityLabel(input.topPriority);
  const state = input.homeState.trim() || "the country";
  const kind: NpcCommunicationKind =
    input.isCandidate && input.electionTitle
      ? "campaign_statement"
      : input.currentOffice
        ? "announcement"
        : input.strategicPreference === "principled_campaigner" || input.topPriority
          ? "policy_statement"
          : "response";

  const content = (() => {
    switch (kind) {
      case "campaign_statement":
        return `${name} campaigned in ${state} for the ${input.electionTitle}, making ${topic} the central theme. The campaign said it will publish a costed plan before voting closes.`;
      case "announcement": {
        const office = officeLabel(input.currentOffice);
        return `${name}, ${partyName} ${office}, set out a work programme on ${topic} from ${state}. The office said it will report progress at the next public session.`;
      }
      case "policy_statement":
        return `${name} said the ${partyName} team will focus on ${topic} and invite public submissions before the next debate. The statement named ${state} as a priority area.`;
      case "response":
        return `${name} responded to a rival statement on ${topic}, saying the debate should focus on practical results in ${state}. The response called for a public committee review.`;
    }
  })();
  const title = (() => {
    switch (kind) {
      case "campaign_statement":
        return `${name} campaigns in ${state} on ${topic}`;
      case "announcement":
        return `${name} sets out work programme on ${topic}`;
      case "policy_statement":
        return `${name} presses for action on ${topic}`;
      case "response":
        return `${name} responds on ${topic}`;
    }
  })();
  const category: NpcCommunicationCategory =
    kind === "campaign_statement"
      ? "election"
      : kind === "announcement" && input.currentOffice !== "terAssembly"
        ? "executive"
        : "general";
  return {
    eligible: true,
    kind,
    period,
    title,
    content,
    category,
    eventRef: `npc-comm:${input.nppId}`,
    idSeed: `npc-comm:${input.nppId}:${period}:${kind}`,
  };
}

export function communicationStreakGuard(
  previousTurn: number | null | undefined,
  currentTurn: number,
  cadenceTurns = 24
): boolean {
  if (previousTurn == null) return true;
  return currentTurn - finite(previousTurn) >= Math.max(1, Math.floor(cadenceTurns));
}
