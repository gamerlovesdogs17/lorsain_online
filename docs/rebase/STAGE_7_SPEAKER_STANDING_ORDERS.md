# Terena Speaker election standing orders

Date: 2026-12-22
Authority: Constitution of Terena, Article IV, Section 2
Implementation: `src/lib/countries/ter/legislature/speakerElectionHost.ts`, `src/lib/countries/ter/legislature/speakerElectionScoring.ts`, `src/lib/countries/ter/legislature/speakerElectionCommands.ts`, `src/lib/countries/ter/legislature/speakerElectionRead.ts`, `src/lib/countries/ter/rules/speakerElection.ts`

## 1. Office and eligibility

- The Speaker is elected by the seated National Assembly from among its own seated members.
- Every seated member has one vote. A member whose Assembly duties are suspended while serving as Acting President may not stand or vote and is not counted as an eligible voter.
- A human-controlled member controls their own nomination, withdrawal and ballot through the Assembly API and panel. The system never nominates, withdraws or votes for a human member.
- NPP members may be nominated by their party caucus and vote automatically according to the native scoring rules in section 6.
- An outgoing Speaker who loses their Assembly mandate loses Speaker authority immediately. No Speaker is appointed without a ballot.

## 2. When an election is held

A Speaker election opens when any of these conditions is detected by the Assembly lifecycle:

- **Regular term opening**: the newly seated Assembly begins its term on June 1. The incumbent Speaker's previous term is ended as `term-ended` even when the incumbent was returned to the Assembly; the new Assembly must elect its Speaker again.
- **Lost mandate**: the Speaker is no longer a seated Assembly member.
- **Acting-President suspension**: the Speaker's duties are suspended while serving as Acting President.
- **Retirement or death**: the Speaker's NPP record or Assembly mandate records retirement (`retirement`) or death (`death`).
- **Office vacancy**: the Speaker office is vacant, including after an election was voided.

An election already active is advanced instead of opening a duplicate. A voided election is closed as `failed`/`cancelled` with a termination reason; a fresh writ opens on a later turn if the office is still vacant.

## 3. Timetable

All deadlines use simulated chamber turns. One turn advances the game calendar by one week; 48 turns are one game year. The civil date of a deadline comes from the turn clock (`terenaCivilDateAtTurn`), not from the real-world clock. Real-world processing time (how long a server or simulation takes to process a turn) never changes a nomination or ballot window. For example, the T79 to T319 trajectory covers five simulated civil years while its processing duration is an execution measurement only.

| Stage        | Duration | Rules                                                                                                                                                                            |
| ------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Nominations  | 2 turns  | Opened on the detection turn. Human members may stand or withdraw only while the window is open. NPP party caucuses nominate one member per party at opening.                    |
| First ballot | 1 turn   | Opens when nominations close. NPP ballots are cast at the start of balloting. Human members may cast or change a ballot until the voting deadline turn.                          |
| Runoff       | 1 turn   | Opens only when no candidate wins a first-round majority. NPP ballots are cast fresh for the runoff; human members may cast or change a runoff ballot until the runoff deadline. |

Procedural safeguards:

- If no candidate is standing when nominations are due to close, the nomination window may be extended by up to **2** turns. If the Assembly still has no candidate, the election is voided (`no-candidates`).
- If quorum is not met when a ballot closes, balloting is extended by up to **3** turns per election (the clock for the current round moves forward one turn). If quorum is still not met, the election is voided (`no-quorum`).
- Withdrawn candidates are removed from the ballot. A candidate who ceases to be an eligible seated member is withdrawn automatically before counting.
- Ballots are recounted from the current eligible roster at the close of the round. Ballots cast by members who left the Assembly, were suspended, or voted for an ineligible candidate are discarded. Ballots are never fabricated for humans.

## 4. Quorum and majority

- **Quorum**: a majority of the Assembly's total seats, `floor(totalSeats / 2) + 1`.
- **Majority**: a majority of votes cast in the round, `floor(ballotsCast / 2) + 1`.
- If fewer than two candidates stand and quorum is met, the sole candidate is elected when they hold a majority of votes cast.

## 5. Runoffs and tie handling

- If no candidate reaches a majority in round 1, a runoff is held between the two leading candidates.
- If several candidates tie for second place in round 1, all candidates tied for first or second advance to the runoff.
- If a runoff ballot still produces no majority, the winner is the runoff candidate with the highest runoff vote. (A round-1 majority already ends the contest.)
- If runoff candidates remain tied, the winner is resolved in this order:
  1. highest first-round vote total;
  2. longest continuous Assembly service (`since` date, earliest first);
  3. stable member identity (deterministic lot).
- The tie-break used is recorded on the round and shown in the Assembly panel.
- In a runoff, each party organization publishes a runoff endorsement among the finalists; party positions from round 1 and endorsements from round 2 are both retained in the record.

## 6. NPP participation scoring

NPP nominations, endorsements and ballots use the shared native rules (`src/lib/countries/ter/rules/speakerElection.ts`), not hard-coded favourites:

- **Caucus nomination** per party considers political standing (influence and favouritism), incumbent-Speaker status, continuous seniority and the member's strategic preference.
- **Votes** weigh party affiliation and the voter's party caucus nominee most heavily, then coalition ties (from native coalitions and Terena cabinet parties), ideological compatibility (economic/social platform vectors), the voter–candidate relationship (trust and affinity), political standing, incumbency and the voter's strategic preference, institutional loyalty, faction loyalty and stubbornness.
- **Runoff endorsements** use the same scoring from the party organization's perspective among the finalists.
- All NPP ballots use the common ballot schema as human ballots, are recorded per voter identity and are recounted at the close of each round.

## 7. Presiding officer during an election

- A temporary procedural presiding officer is chosen from the seated members (preferring someone other than the outgoing Speaker) at opening.
- The procedural officer administers the election only. They do not become Speaker, cannot schedule legislation, and do not exercise ordinary Speaker authority.
- Normal legislative scheduling and appropriation authority remain unavailable until a Speaker is actually elected and seated (`seatedTerenaSpeaker`).

## 8. Records and interface

- Elections use the shared `elections` collection with `electionType: "terSpeaker"` and `terenaSpeakerElection` state; candidacies use `electionCandidates` with `terenaSpeakerCandidacy`.
- Speaker terms use `electedOfficials` rows with `officeType: "speaker"` and `terenaSpeakerTerm`. Ended terms are preserved with `status: "ended"`, `endedAt`, `endedReason` and the replacement election id where applicable.
- The Assembly panel (`/assembly`) shows current Speaker, active election stage, timetable, candidates, nominating party/body, party positions, round-by-round votes and tie-breaks, procedural officer, results, and historical Speakers/elections.
- API: `GET /api/country/TER/legislature/speaker` returns the read model for the viewer; `POST` accepts `nominate`, `withdraw` and `vote` actions from authenticated seated human members with rate limiting and atomic status checks.
