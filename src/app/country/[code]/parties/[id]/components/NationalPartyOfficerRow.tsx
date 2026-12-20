import { OfficeholderPortrait } from "@/components/OfficeholderPortrait";
import { PARTY_SECTION_HEADING_CLASS } from "@/components/party/partyPageStyles";
import { getPositionLabels, POSITION_DESC } from "./helpers";
import type { PartyData } from "../../../../../../lib/parties/dto/partyView";

// Chair first: the cards look alike, so a centred chair read as out of order,
// and on a phone it stacked second.
const officerOrder = ["chair", "viceChair", "treasurer"] as const;

export function NationalPartyOfficerRow({ party }: { party: PartyData }) {
  const labels = getPositionLabels(party.countryId, party.leadershipTitles);

  return (
    <section aria-labelledby="leadership-title" className="min-w-0">
      <p className="lr-eyebrow">Officers of the party</p>
      <h2 id="leadership-title" className={`mt-1 mb-4 ${PARTY_SECTION_HEADING_CLASS}`}>
        National leadership
      </h2>
      {party.interimChair && (
        <p className="mb-3 text-body-sm text-[#aab7c9]">
          {party.interimChair.name} serves as interim chair until the scheduled chair election.
        </p>
      )}
      <ul role="list" className="grid gap-3 sm:grid-cols-3">
        {officerOrder.map((office) => {
          const officer = party[office];
          return (
            <li
              key={office}
              className="min-w-0 rounded-lg border border-[#24364c] bg-[#0f1a2a] p-4"
            >
              <OfficeholderPortrait
                role={
                  office === "chair" && officer && party.interimChair?.id === officer.id
                    ? `${labels[office]} (interim)`
                    : labels[office]
                }
                holder={
                  officer && {
                    ...officer,
                    href: `/${officer.isNPP ? "politicians/npp" : "character"}/${officer.sequentialId ?? officer.id}`,
                  }
                }
              />
              <p className="mt-3 text-center text-body-sm leading-relaxed text-[#aab7c9]">
                {POSITION_DESC[office]}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
