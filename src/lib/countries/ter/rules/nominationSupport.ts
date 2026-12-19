export interface TerenaNominationSupport {
  receiptId: string;
  identity: string;
  kind: "member" | "caucus" | "provincial";
  contestReceiptId: string;
  providedTurn: number;
  providedAt: string;
  organizationId?: string;
  provinceId?: string;
}

export function buildTerenaNominationSupport(input: {
  receiptId: string;
  identity: string;
  candidateIdentity: string;
  canonicalPartyId: string;
  contestReceiptId: string;
  kind: TerenaNominationSupport["kind"];
  activeMember: boolean;
  assemblyMember: boolean;
  organization?: { id: string; provinceId: string; authorized: boolean };
  turn: number;
  at: string;
}): TerenaNominationSupport {
  if (
    !/^[a-f\d]{24}$/.test(input.receiptId) ||
    !/^(npp|player):[a-f\d]{24}$/.test(input.identity) ||
    !/^(npp|player):[a-f\d]{24}$/.test(input.candidateIdentity) ||
    !input.contestReceiptId ||
    !input.activeMember ||
    !Number.isSafeInteger(input.turn) ||
    input.turn < 1 ||
    !Number.isFinite(Date.parse(input.at))
  )
    throw new Error("Nomination support requires a current native member and contest receipt");
  if (input.kind === "member") {
    if (
      !["PARTY_LAB", "PARTY_GRN"].includes(input.canonicalPartyId) ||
      input.identity === input.candidateIdentity
    )
      throw new Error("An additional member must supply this party's nomination support");
  } else if (input.kind === "caucus") {
    if (input.canonicalPartyId !== "PARTY_NU" || !input.assemblyMember)
      throw new Error("Caucus support requires an actual National Union Assembly mandate");
  } else if (input.kind === "provincial") {
    if (
      !["PARTY_PM", "PARTY_RL"].includes(input.canonicalPartyId) ||
      !input.organization?.authorized ||
      !input.organization.id ||
      !input.organization.provinceId ||
      input.identity === input.candidateIdentity
    )
      throw new Error("Provincial support requires independent native organization authority");
  } else throw new Error("Unknown nomination support kind");
  return {
    receiptId: input.receiptId,
    identity: input.identity,
    kind: input.kind,
    contestReceiptId: input.contestReceiptId,
    providedTurn: input.turn,
    providedAt: input.at,
    ...(input.kind === "provincial"
      ? { organizationId: input.organization!.id, provinceId: input.organization!.provinceId }
      : {}),
  };
}
