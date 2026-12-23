/**
 * Player political career opportunities for Terena, derived from actual
 * character state and native institutions. No XP, streaks or invented rewards.
 */
import type { Db } from "mongodb";
import type { Character } from "@/lib/db/types/character";
import { caucusesCollection } from "@/lib/db/repositories/caucuses";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { caucusChairElectionsCollection } from "@/lib/db/repositories/caucusChairElections";
import { nationalPartyElectionsCollection } from "@/lib/db/repositories/nationalPartyElections";
import { terenaAssemblyLeadershipElectionsCollection } from "@/lib/db/repositories/terenaAssemblyLeadershipElections";
import { readTerenaGovernorDisplayData } from "@/lib/countries/ter/governorRead";

export interface CareerOpportunity {
  id: string;
  title: string;
  detail: string;
  actionLabel: string;
  href: string;
  cost: string;
  deadline: string | null;
  consequence: string;
  status: "open" | "waiting" | "locked";
}

function officeTypeOf(character: Character): string | null {
  const office = character.currentOffice;
  if (!office) return null;
  if (typeof office === "string") return office;
  return typeof office === "object" && "type" in office
    ? String((office as { type?: unknown }).type ?? "")
    : null;
}

export async function loadTerenaCareerOpportunities(
  db: Db,
  character: Character
): Promise<CareerOpportunity[]> {
  if (character.countryId !== "TER") return [];
  const opportunities: CareerOpportunity[] = [];
  const partyId = character.party && character.party !== "independent" ? character.party : null;
  const [party, caucus, caucusElection, nationalElection, assemblyLeadershipContest] =
    await Promise.all([
      partyId
        ? politicalPartiesCollection(db).findOne({
            countryId: "TER",
            sequentialId: Number(partyId),
          })
        : Promise.resolve(null),
      character.factionId
        ? caucusesCollection(db).findOne({ _id: character.factionId, disbandedAt: null })
        : Promise.resolve(null),
      character.factionId
        ? caucusChairElectionsCollection(db).findOne({
            countryId: "TER",
            caucusId: character.factionId,
            status: "voting",
          })
        : Promise.resolve(null),
      partyId
        ? nationalPartyElectionsCollection(db).findOne({
            countryId: "TER",
            partyId,
            position: "chair",
            status: "voting",
          })
        : Promise.resolve(null),
      partyId
        ? terenaAssemblyLeadershipElectionsCollection(db).findOne({
            countryId: "TER",
            party: partyId,
            status: { $in: ["nominating", "voting"] },
          })
        : Promise.resolve(null),
    ]);

  if (!partyId) {
    opportunities.push({
      id: "join_party",
      title: "Join a membership party",
      detail:
        "Independents stay outside the faction system. Joining a Terena membership party opens faction membership, internal elections and party organizing.",
      actionLabel: "Browse parties",
      href: "/parties",
      cost: "Free",
      deadline: null,
      consequence: "You become eligible for that party's factions and internal contests.",
      status: "open",
    });
  } else if (party) {
    if (!caucus) {
      opportunities.push({
        id: "join_faction",
        title: `Join a ${party.abbreviation} faction`,
        detail:
          "Faction membership is how members enter internal organizing, leadership contests and platform debates.",
        actionLabel: "View factions",
        href: "/factions",
        cost: "Free",
        deadline: null,
        consequence: "You can vote in that faction's chair election and stand for its chair.",
        status: "open",
      });
    } else {
      const isChair = caucus.chairId?.toString() === character._id.toString();
      if (isChair) {
        opportunities.push({
          id: "faction_chair",
          title: `Lead the ${caucus.name}`,
          detail:
            "As chair you can set the faction platform, recruit NPP members, levy the caucus campaign tax and issue whips from the party headquarters.",
          actionLabel: "Open faction",
          href: `/factions/${caucus.slug}`,
          cost: "Ongoing stewardship",
          deadline: null,
          consequence: "Members judge your record at the next chair election.",
          status: "open",
        });
      } else if (caucusElection) {
        opportunities.push({
          id: "faction_chair_contest",
          title: `Compete for chair of ${caucus.name}`,
          detail:
            "The faction chair election is open. Active faction members may declare and vote.",
          actionLabel: "Enter contest",
          href: `/factions/${caucus.slug}`,
          cost: "One declared candidacy",
          deadline: `Turn ${caucusElection.endTurn}`,
          consequence:
            "Winning transfers faction leadership and platform authority from the current chair.",
          status: "open",
        });
      } else {
        opportunities.push({
          id: "faction_chair_wait",
          title: `Organize inside ${caucus.name}`,
          detail:
            "No chair election is open. Compare the faction platform, recruit NPP members as chair and prepare for the next cycle.",
          actionLabel: "Open faction",
          href: `/factions/${caucus.slug}`,
          cost: "Time and native organizing actions",
          deadline: "Next party leadership cycle",
          consequence:
            "Declared candidates compete in the next chair election. NPP members vote under the faction rules.",
          status: "waiting",
        });
      }
    }
    if (nationalElection) {
      opportunities.push({
        id: "party_chair_contest",
        title: `Compete for ${party.name} leadership`,
        detail:
          "The national chair election is open. Declare through the party election and vote under the party ballot rules.",
        actionLabel: "Open party headquarters",
        href: `/country/TER/parties/${party.sequentialId}?tab=elections`,
        cost: "One declared candidacy",
        deadline: `Turn ${nationalElection.endTurn}`,
        consequence: "Winning gives you the party chair, platform authority and chair's office.",
        status: "open",
      });
    }
    const isPartyChair = party.chairId?.toString() === character._id.toString();
    if (isPartyChair) {
      opportunities.push({
        id: "party_platform",
        title: `Set the ${party.abbreviation} platform`,
        detail:
          "As party chair you can revise the 16-issue platform. Revisions update the party's ideological profile and recommendation signals.",
        actionLabel: "Edit platform",
        href: `/country/TER/parties/${party.sequentialId}?tab=platform`,
        cost: "One revision per update",
        deadline: null,
        consequence:
          "Faction agreement scores, NPC recommendations and internal debate respond to the new positions.",
        status: "open",
      });
    } else {
      opportunities.push({
        id: "policy_advocacy",
        title: "Advocate a policy position",
        detail:
          "Compare party and faction platforms and review how your positions compare. Individual politicians remain free to disagree with the leadership.",
        actionLabel: "Compare platforms",
        href: caucus ? `/factions/${caucus.slug}` : "/factions",
        cost: "Free",
        deadline: null,
        consequence:
          "Party and faction platforms are public and set the recommendation signal NPPs see on bills.",
        status: "open",
      });
    }
    opportunities.push({
      id: "local_organization",
      title: `Organize with ${party.abbreviation}`,
      detail:
        "Local party and faction organizing runs through native party actions: recruit NPP members as chair, build relationships and take part in internal elections.",
      actionLabel: "Open party headquarters",
      href: `/country/TER/parties/${party.sequentialId}`,
      cost: "Action points and native party requirements",
      deadline: null,
      consequence: "Organizing changes faction membership, influence and internal contests.",
      status: "open",
    });
  }

  const office = officeTypeOf(character);
  if (office !== "terAssembly") {
    opportunities.push({
      id: "assembly_seat",
      title: "Campaign for an Assembly seat",
      detail:
        "Assembly seats are filled through native Terena elections and campaign actions. Party membership, faction standing and campaign resources affect your path.",
      actionLabel: "View elections",
      href: "/elections",
      cost: "Campaign funds and filing requirements",
      deadline: "Next scheduled Assembly election",
      consequence: "A seat gives you a vote, committee work and eligibility for Assembly offices.",
      status: partyId ? "open" : "waiting",
    });
  } else {
    opportunities.push({
      id: "legislative_work",
      title: "Legislative and opposition career in the Assembly",
      detail:
        "Sponsor bills, vote according to your own judgement and build a record for committee, opposition or executive roles through native Assembly processes.",
      actionLabel: "Open Assembly",
      href: "/assembly",
      cost: "Political capital and legislative time",
      deadline: null,
      consequence:
        "Your legislative record affects re-election, leadership support and party standing.",
      status: "open",
    });
    opportunities.push({
      id: assemblyLeadershipContest ? "assembly_leadership_contest" : "assembly_leadership",
      title: assemblyLeadershipContest
        ? `Stand for ${assemblyLeadershipContest.office === "whip" ? "party Whip" : "Floor Leader"}`
        : "Seek a Floor Leader or Whip office",
      detail:
        "Each seated party delegation elects a Floor Leader and a Whip. Members may stand for either office and vote in delegation contests; challenges open after a leader has served six turns.",
      actionLabel: assemblyLeadershipContest ? "Enter contest" : "View leadership",
      href: "/assembly/leadership",
      cost: "Seated Assembly mandate and delegation support",
      deadline: assemblyLeadershipContest
        ? `Turn ${assemblyLeadershipContest.status === "nominating" ? assemblyLeadershipContest.nominationEndsTurn : assemblyLeadershipContest.votingEndsTurn}`
        : null,
      consequence:
        "Floor Leaders set legislative priorities and lead negotiations; Whips issue voting recommendations and assess support.",
      status: partyId && partyId !== "independent" ? "open" : "waiting",
    });
  }
  opportunities.push({
    id: "executive_appointment",
    title: "Seek executive office",
    detail:
      "Terena executive office follows the native presidential election and transition process. Assembly standing, party support and your public record shape your path.",
    actionLabel: "View executive",
    href: "/country/TER/executive",
    cost: "Native election and appointment requirements",
    deadline: "Next presidential election",
    consequence: "Executive office follows native election and transition rules.",
    status: partyId ? "open" : "waiting",
  });
  const governorData = await readTerenaGovernorDisplayData(db).catch(() => null);
  const homeProvince =
    governorData?.provinces.find((row) => row.provinceId === character.homeState) ?? null;
  const isIncumbentGovernor =
    homeProvince?.governor?.holder.identity === `player:${character._id.toHexString()}`;
  opportunities.push({
    id: "provincial_governor",
    title: isIncumbentGovernor
      ? `Governor of ${homeProvince?.name}`
      : homeProvince
        ? `Run for Governor of ${homeProvince.name}`
        : "Run for provincial governor",
    detail:
      "Each of Terena's 21 provinces elects a Governor who directs provincial administration, budget priorities and infrastructure within provincial competence and national law.",
    actionLabel: "Open governors",
    href: "/provinces/governors",
    cost: "Province residency and native filing requirements",
    deadline: homeProvince?.election?.filingOpen
      ? `Filing closes turn ${homeProvince.election.primaryEndTurn}`
      : homeProvince?.election
        ? `Poll ${homeProvince.election.pollDate}`
        : "Next regular provincial election",
    consequence:
      "A governorship carries provincial administrative responsibility, a public term record and a place in provincial policy.",
    status: homeProvince?.election?.filingOpen
      ? "open"
      : homeProvince?.election
        ? "waiting"
        : "locked",
  });
  if (partyId && caucus && party) {
    opportunities.push({
      id: "bill_sponsorship",
      title: "Turn a platform goal into legislation",
      detail:
        "Draft a bill matching your platform or challenge your party's line. Terena parties publish recommendations but do not bind player votes.",
      actionLabel: "Find bills",
      href: "/congress/bills",
      cost: "Proposal resources under native bill rules",
      deadline: null,
      consequence: "Your bill and votes enter the public record and NPP recommendation responses.",
      status: "open",
    });
  }

  return opportunities;
}
