/** A chamber may conclude its vote once every weighted seat has a recorded ballot. */
export function chamberVotesComplete(
  seatWeights: ReadonlyMap<string, number>,
  votes: Readonly<Record<string, "for" | "against">> | undefined
): boolean {
  if (seatWeights.size === 0 || !votes) return false;
  let weightedSeats = 0;
  for (const [actorId, weight] of seatWeights) {
    if (!(weight > 0)) continue;
    weightedSeats++;
    const vote = votes[actorId];
    if (vote !== "for" && vote !== "against") return false;
  }
  return weightedSeats > 0;
}
