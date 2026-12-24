import { getDb } from "@/lib/mongodb";
import { requireAuthWithCharacter } from "@/lib/api/requireAuth";
import { ensureCampaignForCandidate } from "@/lib/campaigns/createInitialCampaign";
import type { ElectionCandidate } from "@/lib/db/types/election";
import type { CountryId } from "@/lib/constants/countries";
import { countryHasFeature } from "@/lib/countries/rules/countryFeatures";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electionCandidatesCollection } from "@/lib/db/repositories/electionCandidates";
import { campaignManagerHref } from "@/lib/campaignManager/links";
import { formatElectionTypeLabel } from "@/lib/utils/electionLabels";

export interface PoliticalOperationsActiveCampaign {
  electionId: string;
  candidateId: string;
  electionType: string;
  seatId: string | null;
  label: string;
  raceHref: string;
}

export interface PoliticalOperationsPageData {
  character: {
    _id: string;
    name: string;
    countryId: string;
    homeState: string;
  };
  /** Whether the character's country uses the American state-level party organization tools. */
  hasUsStateOrganization: boolean;
  /**
   * Active candidacy in the current presidential election, or null.
   * `campaignId` is the Campaign document id, resolved or created on load.
   * The embedded Campaign Manager loads `/campaign/{campaignId}`.
   */
  activePresidentialCandidacy: {
    electionId: string;
    candidateId: string;
    campaignId: string;
  } | null;
  /** Every upcoming or active race the character is a candidate in. */
  activeCampaigns: PoliticalOperationsActiveCampaign[];
}

/**
 * Load the political-operations snapshot for the authenticated character.
 * Returns null when the request is unauthenticated or has no character.
 * State-level party organization tools stay limited to countries with the
 * American political-operations surface; every country gets the race overview.
 */
export async function loadPoliticalOperationsData(): Promise<PoliticalOperationsPageData | null> {
  const auth = await requireAuthWithCharacter();
  if (!auth.ok) return null;
  const char = auth.user.character;

  const db = await getDb();
  const candidacies = await electionCandidatesCollection(db)
    .find({ characterId: char._id, status: "active" })
    .toArray();

  const electionIds = candidacies.map((c) => c.electionId);
  const openElections =
    electionIds.length > 0
      ? await electionsCollection(db)
          .find(
            {
              _id: { $in: electionIds },
              status: { $in: ["upcoming", "active"] },
            },
            { projection: { _id: 1, electionType: 1, seatId: 1, countryId: 1 } }
          )
          .toArray()
      : [];

  const activeCampaigns: PoliticalOperationsActiveCampaign[] = [];
  for (const election of openElections) {
    const candidacy: ElectionCandidate | undefined = candidacies.find((c) =>
      c.electionId.equals(election._id)
    );
    if (!candidacy) continue;
    const electionId = election._id.toString();
    const label = formatElectionTypeLabel(
      election.electionType,
      election.countryId as CountryId | undefined
    );
    activeCampaigns.push({
      electionId,
      candidateId: candidacy._id.toString(),
      electionType: election.electionType,
      seatId: election.seatId ?? null,
      label,
      raceHref:
        election.electionType === "president" || election.electionType === "special_president"
          ? `/elections/${election.seatId ?? electionId}`
          : campaignManagerHref({ race: electionId }),
    });
  }

  let activePresidentialCandidacy: PoliticalOperationsPageData["activePresidentialCandidacy"] =
    null;
  const presidential = openElections.find((e) => e.electionType === "president");
  if (presidential) {
    const candidacy = candidacies.find((c) => c.electionId.equals(presidential._id));
    if (candidacy) {
      // Resolve (creating if missing) the Campaign document for this candidate
      // so the embedded campaign view can address it by campaign id.
      const campaignId = await ensureCampaignForCandidate({
        db,
        electionId: candidacy.electionId,
        candidateId: char._id,
        candidateIsNPP: false,
        party: char.party,
      });
      activePresidentialCandidacy = {
        electionId: candidacy.electionId.toString(),
        candidateId: candidacy._id.toString(),
        campaignId: campaignId.toString(),
      };
    }
  }

  return {
    character: {
      _id: char._id.toString(),
      name: char.name,
      countryId: char.countryId,
      homeState: char.homeState,
    },
    hasUsStateOrganization: countryHasFeature("usUi", char.countryId),
    activePresidentialCandidacy,
    activeCampaigns,
  };
}
