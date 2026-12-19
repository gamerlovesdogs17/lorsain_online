export interface TerenaCivicSupporterRegistration {
  receiptId: string;
  identity: string;
  candidateIdentity: string;
  canonicalPartyId: string;
  contestReceiptId: string;
  provinceId: string;
  registeredTurn: number;
  registeredAt: string;
}

/** Civic Reform opens its nomination to registered supporters without conferring party membership. */
export function buildTerenaCivicSupporterRegistration(input: {
  receiptId: string;
  identity: string;
  candidateIdentity: string;
  canonicalPartyId: string;
  contestReceiptId: string;
  provinceId: string;
  residents: ReadonlyMap<string, string>;
  provinces: readonly string[];
  turn: number;
  at: string;
}): TerenaCivicSupporterRegistration {
  if (
    !/^[a-f\d]{24}$/.test(input.receiptId) ||
    !/^(npp|player):[a-f\d]{24}$/.test(input.identity) ||
    !/^(npp|player):[a-f\d]{24}$/.test(input.candidateIdentity) ||
    !input.contestReceiptId ||
    !Number.isSafeInteger(input.turn) ||
    input.turn < 1 ||
    !Number.isFinite(Date.parse(input.at))
  )
    throw new Error("Civic supporter registration requires a native identity and contest receipt");
  if (input.canonicalPartyId !== "PARTY_CR")
    throw new Error("Only Civic Reform's isolated nomination uses registered supporters");
  if (input.identity === input.candidateIdentity)
    throw new Error("A candidate cannot register as their own civic supporter");
  if (
    !input.provinces.includes(input.provinceId) ||
    input.residents.get(input.identity) !== input.provinceId
  )
    throw new Error("Civic supporter registration requires a current native provincial residence");
  return {
    receiptId: input.receiptId,
    identity: input.identity,
    candidateIdentity: input.candidateIdentity,
    canonicalPartyId: input.canonicalPartyId,
    contestReceiptId: input.contestReceiptId,
    provinceId: input.provinceId,
    registeredTurn: input.turn,
    registeredAt: input.at,
  };
}

export function terenaCivicSupporterRegistrationQualifies(
  registration: TerenaCivicSupporterRegistration,
  scope: {
    candidateIdentity: string;
    canonicalPartyId: string;
    contestReceiptId: string;
    filedTurn: number;
    currentTurn: number;
    provinceIds: readonly string[];
    residents: ReadonlyMap<string, string>;
  }
) {
  return (
    registration.canonicalPartyId === scope.canonicalPartyId &&
    registration.canonicalPartyId === "PARTY_CR" &&
    registration.candidateIdentity === scope.candidateIdentity &&
    registration.contestReceiptId === scope.contestReceiptId &&
    registration.identity !== scope.candidateIdentity &&
    /^[a-f\d]{24}$/.test(registration.receiptId) &&
    /^(npp|player):[a-f\d]{24}$/.test(registration.identity) &&
    scope.provinceIds.includes(registration.provinceId) &&
    scope.residents.get(registration.identity) === registration.provinceId &&
    Number.isSafeInteger(registration.registeredTurn) &&
    registration.registeredTurn >= scope.filedTurn &&
    registration.registeredTurn <= scope.currentTurn &&
    Number.isFinite(Date.parse(registration.registeredAt))
  );
}
