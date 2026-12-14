import fs from "node:fs";
import path from "node:path";
import election from "../../src/lib/countries/ter/data/terena_election_assembly_2026.json";
import { countPrStv } from "../../src/lib/elections/rules/prStv";

export function auditTerenaCounting() {
  const districts = election.constituencies.map((district) => {
    const ballots = district.ballots.map((ballot) => {
      if (!/^\d+$/.test(ballot.weight) || !Number.isSafeInteger(Number(ballot.weight)))
        throw new Error("Archive ballot weight cannot be represented as a native integer group");
      return { preferences: ballot.rankings, weight: Number(ballot.weight) };
    });
    const native = countPrStv(
      district.candidates.map((candidate) => candidate.id),
      district.seats,
      ballots
    );
    const certified = new Set(district.result.elected);
    const nativeWinners = new Set(native.elected);
    return {
      constituencyId: district.constituency_id,
      nativeElected: native.elected,
      certifiedElected: district.result.elected,
      missing: district.result.elected.filter((id) => !nativeWinners.has(id)),
      extra: native.elected.filter((id) => !certified.has(id)),
      nativeTieBreak: native.tieBreak,
    };
  });
  const different = districts.filter(
    (district) => district.missing.length || district.extra.length
  );
  return {
    archive: election.election_id,
    constituencyCount: districts.length,
    matchingConstituencies: districts.length - different.length,
    different,
    compatibleForActivation: false,
    unresolvedRequirements: [
      "Canonical final ties require recorded deterministic lots, not candidate-id ordering.",
      "Canonical receipts require exact rational serialization for every transfer and count.",
      "Presidential IRV requires a continuing-ballot majority after exhaustion.",
    ],
  };
}

if (require.main === module) {
  const report = auditTerenaCounting();
  const output = path.resolve(".cache/rebase/terena-counting-audit.json");
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
  console.log(
    `${report.matchingConstituencies}/${report.constituencyCount} constituencies reproduce certified winners; future counting remains blocked.`
  );
  console.log(output);
  process.exitCode = report.compatibleForActivation ? 0 : 1;
}
