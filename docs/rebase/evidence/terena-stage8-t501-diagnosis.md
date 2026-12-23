# Stage 8 ten-year extension — T501 duplicate candidacy diagnosis

World preserved: `lorsain-2-dev-terena-processing-living-world-s8final-20261223` (not reset, not advanced, not dropped).
Run: source revision `6b090a3d5`, T319 to T559 attempt, stopped unhealthy at T501 (2038-06-01); 182 turns attempted, 1 unhealthy turn.
Evidence: [ten-year summary](terena-stage8-horizon-s8final-10y.summary.json).

## Failure

`countryElections` failed for `terenaAssemblyLifecycle` at T501:

`E11000 duplicate key error ... electionCandidates index: unique_active_player_or_unbounded_npc_candidate dup key: { characterId: ObjectId('6b2bed6cb241169c1e27f1e1') }`

The stack shows `Collection.insertMany` inside Speaker election opening, called by `processTerenaSpeakerLifecycle` inside `processTerenaAssemblyLifecycle`.

## Identity trace

`6b2bed6cb241169c1e27f1e1` is the NPP Tessa Harn (party 5, Regional League), not a character document. Her active candidacies at T501:

| Candidate id               | Election                   | Type / state                   | Election state                                          | Candidate state                                              |
| -------------------------- | -------------------------- | ------------------------------ | ------------------------------------------------------- | ------------------------------------------------------------ |
| `6b2bf198b241169c1e2b3338` | `6b2beb213cb2a60968be6f97` | `terAssembly` C010, cycle 2038 | completed (endTurn 499), certified, not yet assumed     | active, `isNPP: true`, `nppId` and `boundedNpcNomineeId` set |
| `6b2bf306b241169c1e2bc5fc` | `6b2bea9b3cb2a60968bdd277` | `president`, cycle 3           | active (startTurn 490, primaryEndTurn 514, endTurn 519) | active, `isNPP: true`, `nppId` set, no `boundedNpcNomineeId` |

The world held 510 active `terAssembly` candidacies on completed 2038 elections and 6 active presidential candidacies. No active unbound duplicate for the identity existed before T501.

## Guard and trigger

`unique_active_player_or_unbounded_npc_candidate` is unique on `{ characterId: 1 }` with partial filter `{ status: "active", $or: [{ isNPP: { $in: [false, null] } }, { boundedNpcNomineeId: null }] }`.

At T501 the new Assembly term opened a `terSpeaker` election. `openSpeakerElection` inserted five party-caucus Speaker candidacies with `terenaSpeakerCandidacy` metadata and no `boundedNpcNomineeId`. Four inserted; the fifth (Tessa Harn) collided with her active unbound presidential candidacy in the same public-candidacy guard. Speakership candidacies are internal legislative-office contests and must coexist with a member's public candidacy.

## Contributing lifecycle defects found in `assemblyFiling.ts`

- Certification never closed active candidacies on completed Assembly contests, leaving stale active rows.
- Filing read active candidacies across all historical Assembly election ids, so stale rows from completed races blocked later filing.
- Special-election transfer accepted sources from any Assembly election, did not check that the source regular contest was open and inside its filing window, did not advance its stop count, and mutated `electionId` on an existing candidacy instead of preserving the old candidacy and creating a new one.
- Speaker candidacies shared the public-candidacy guard because the partial filter did not exclude `terenaSpeakerCandidacy` records.

The preserved world is left untouched for verification; fixes use targeted isolated tests and clones.
