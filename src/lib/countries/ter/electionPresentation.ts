export function isTerenaPresidentialElection(election: {
  countryId?: string | null;
  electionType?: string | null;
}): boolean {
  return (
    election.countryId === "TER" &&
    (election.electionType === "president" || election.electionType === "special_president")
  );
}
