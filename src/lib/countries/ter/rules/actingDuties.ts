export interface TerenaDutySuspension {
  receiptId: string;
  holderIdentity: string;
}

export interface TerenaActingService {
  receiptId: string;
  holderIdentity: string;
  civilDate: string;
  turn: number;
  retained: { id: string; kind: "elected" | "cabinet"; duty: string }[];
  priorOffice: { type: string; state?: string } | null;
  endedAt?: Date;
  restoredIds?: string[];
}

/** A retained mandate is still a mandate; its incompatible duties confer no current authority. */
export function terenaDutyIsSuspended(row: {
  countryId?: string;
  holderIdentity: string | null;
  terenaDutySuspension?: TerenaDutySuspension;
}) {
  if (row.countryId !== "TER" || !row.terenaDutySuspension) return false;
  return row.holderIdentity === row.terenaDutySuspension.holderIdentity;
}

export function terenaActingDutyPlan(input: {
  receiptId: string;
  holderIdentity: string;
  civilDate: string;
  turn: number;
  priorOffice: TerenaActingService["priorOffice"];
  duties: { id: string; kind: "elected" | "cabinet"; countryId?: string; duty: string }[];
}): TerenaActingService {
  if (
    !input.receiptId ||
    !/^(npp|player):[a-f\d]{24}$/.test(input.holderIdentity) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(input.civilDate) ||
    !Number.isSafeInteger(input.turn) ||
    input.turn < 1
  )
    throw new Error("Invalid native acting-duty custody");
  for (const row of input.duties) {
    if (
      row.countryId !== "TER" ||
      !row.id ||
      (row.kind === "elected" && !["speaker", "terAssembly"].includes(row.duty)) ||
      (row.kind === "cabinet" && !row.duty.startsWith("minister_of_"))
    )
      throw new Error("Terena acting continuity requires compatible retained duties");
  }
  if (
    input.priorOffice &&
    (input.duties.length === 0 ||
      !["speaker", "terAssembly", "terCabinet", "parliamentaryCabinet"].includes(
        input.priorOffice.type
      ))
  )
    throw new Error(
      "Terena acting continuity requires incompatible-office suspension before appointment"
    );
  return {
    receiptId: input.receiptId,
    holderIdentity: input.holderIdentity,
    civilDate: input.civilDate,
    turn: input.turn,
    priorOffice: input.priorOffice,
    retained: input.duties.map(({ id, kind, duty }) => ({ id, kind, duty })),
  };
}
