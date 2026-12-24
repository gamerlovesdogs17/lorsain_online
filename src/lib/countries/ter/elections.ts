import type { CountryElections } from "../contract";
import { processTerenaPresidentialPhase } from "./elections/presidentialTransition";
import { processTerenaPoliticalActivity } from "./politics/activity";
import { processTerenaCampaignActivity } from "./politics/campaignEndorsements";
import { processTerenaAssemblyLifecyclePhase } from "./elections/assemblyLifecycleHost";
import { processTerenaJudiciaryPhase } from "./judicial";
import { processTerenaProvincialAssemblyPhase } from "./provincialAssemblies";
import { processTerenaAssemblyLeadershipLifecycle } from "./legislature/leadership/host";
import { processTerenaCommitteeTurn } from "./legislature/committees/host";
import { processTerenaCensureLifecycle } from "./executive/censure/host";
import { processTerenaExecutiveLifecycle } from "./executive/host";
import { processTerenaAccountabilityLifecycle } from "./executive/accountability/host";
import { processTerenaGovernorLifecycle } from "./governors";
import { processNpcCampaignManagement } from "@/lib/turn/npp/npcCampaignHost";
import { processNpcPartyManagement } from "@/lib/turn/npp/npcPartyHost";
import { processNpcWhipRecommendations } from "@/lib/turn/npp/npcLegislativeHost";
import { processNpcPoliticalRelationships } from "@/lib/turn/npp/npcRelationshipHost";
import { processNpcPoliticalCommunications } from "@/lib/turn/npp/npcCommunicationsHost";
import { processNpcPresidentialBillDecisions } from "@/lib/turn/npp/npcExecutiveHost";
import { processNpcBillCoalitions } from "@/lib/turn/npp/npcCoalitionHost";
import { processNpcCommitteeAmendments } from "@/lib/turn/npp/npcCommitteeAmendmentHost";
import { processNpcJudicialAgency } from "@/lib/turn/npp/npcJudicialHost";
import { processNpcPartyOrganization } from "@/lib/turn/npp/npcPartyOrganizationHost";
import { processNpcProvincialLeadership } from "@/lib/turn/npp/npcProvincialHost";
import { processNpcAssemblySlates } from "@/lib/turn/npp/npcSlateHost";
import { getDb } from "@/lib/mongodb";
import {
  ensureTerenaPresidentialElection,
  processTerenaNpcNominationPhase,
} from "./elections/presidentialElectionHost";
import { TER_MAJOR_DEFAULT_PARTIES } from "./data/terParties";
import { TER_CANDIDATE_FILING } from "./elections/presidentialFiling";
import { reconcileTerenaLeadershipPortraits } from "./portraits/service";

/** Ordinary country phases schedule, contest and assume the regular Terena presidency. */
export const TER_ELECTIONS: CountryElections = {
  candidateFiling: TER_CANDIDATE_FILING,
  majorDefaultParties: TER_MAJOR_DEFAULT_PARTIES,
  electionPhases: [
    {
      name: "terPresidentialLifecycle",
      transactional: true,
      fn: async (now, currentTurn, tx) => {
        const db = tx ?? (await getDb());
        await ensureTerenaPresidentialElection(now, currentTurn, db);
        await processTerenaNpcNominationPhase(now, currentTurn, db);
        return processTerenaPresidentialPhase(now, currentTurn, db);
      },
    },
    {
      name: "terenaPoliticalActivity",
      transactional: true,
      fn: async (now, currentTurn, tx) => {
        if (currentTurn == null) throw new Error("Terena political activity needs a turn");
        const db = tx ?? (await getDb());
        const campaign = await processTerenaCampaignActivity(db, now, currentTurn);
        const political = await processTerenaPoliticalActivity(db, now, currentTurn);
        return { ...political, campaignEndorsements: campaign.created };
      },
    },
    {
      name: "terenaNpcParity",
      transactional: true,
      fn: async (now, currentTurn, tx) => {
        if (currentTurn == null) throw new Error("Terena NPC parity needs a turn");
        const db = tx ?? (await getDb());
        const scope = ["TER"] as const;
        const organization = await processNpcPartyOrganization(db, { now, currentTurn });
        const slates = await processNpcAssemblySlates(db, { now, currentTurn });
        const provincial = await processNpcProvincialLeadership(db, { now, currentTurn });
        const campaign = await processNpcCampaignManagement(db, {
          now,
          currentTurn,
          countryScope: scope,
        });
        const party = await processNpcPartyManagement(db, {
          now,
          currentTurn,
          countryScope: scope,
        });
        const legislative = await processNpcWhipRecommendations(db, { now, currentTurn });
        const relationships = await processNpcPoliticalRelationships(db, {
          now,
          currentTurn,
          countryScope: scope,
        });
        const communications = await processNpcPoliticalCommunications(db, {
          now,
          currentTurn,
          countryScope: scope,
        });
        const presidential = await processNpcPresidentialBillDecisions(db, {
          now,
          currentTurn,
        });
        const coalitions = await processNpcBillCoalitions(db, { now, currentTurn });
        const amendments = await processNpcCommitteeAmendments(db, { now, currentTurn });
        const portraits = await reconcileTerenaLeadershipPortraits(db, { now });
        return {
          organization,
          slates,
          provincial,
          campaign,
          party,
          legislative,
          relationships,
          communications,
          presidential,
          coalitions,
          amendments,
          portraits,
        };
      },
    },
    {
      name: "terenaAssemblyLifecycle",
      transactional: true,
      fn: async (now, currentTurn, tx) => {
        if (currentTurn == null) throw new Error("Terena Assembly lifecycle needs a turn");
        return processTerenaAssemblyLifecyclePhase(now, currentTurn, tx);
      },
    },
    {
      name: "terenaAssemblyLeadership",
      transactional: true,
      fn: async (now, currentTurn, tx) => {
        if (currentTurn == null) throw new Error("Terena Assembly leadership needs a turn");
        return processTerenaAssemblyLeadershipLifecycle(tx ?? (await getDb()), {
          now,
          currentTurn,
        });
      },
    },
    {
      name: "terenaAssemblyCommittees",
      transactional: true,
      fn: async (now, currentTurn, tx) => {
        if (currentTurn == null) throw new Error("Terena Assembly committees need a turn");
        return processTerenaCommitteeTurn(tx ?? (await getDb()), { now, currentTurn });
      },
    },
    {
      name: "terenaProvincialInstitutions",
      transactional: true,
      fn: async (now, currentTurn, tx) =>
        processTerenaProvincialAssemblyPhase(now, currentTurn, tx),
    },
    {
      name: "terenaGovernors",
      transactional: true,
      fn: async (now, currentTurn, tx) => {
        if (currentTurn == null) throw new Error("Terena governors need a turn");
        return processTerenaGovernorLifecycle(tx ?? (await getDb()), now, currentTurn);
      },
    },
    {
      name: "terenaExecutiveAccountability",
      transactional: true,
      fn: async (now, currentTurn, tx) => {
        if (currentTurn == null) throw new Error("Terena executive accountability needs a turn");
        return processTerenaCensureLifecycle(tx ?? (await getDb()), now, currentTurn);
      },
    },
    {
      name: "terenaExecutiveLifecycle",
      transactional: true,
      fn: async (now, currentTurn, tx) => {
        if (currentTurn == null) throw new Error("Terena executive lifecycle needs a turn");
        return processTerenaExecutiveLifecycle(tx ?? (await getDb()), now, currentTurn);
      },
    },
    {
      name: "terenaJudiciary",
      transactional: true,
      fn: async (now, currentTurn, tx) => {
        if (currentTurn == null) throw new Error("Terena judiciary needs a turn");
        const db = tx ?? (await getDb());
        const agency = await processNpcJudicialAgency(db, { now, currentTurn });
        const phase = await processTerenaJudiciaryPhase(now, currentTurn, tx);
        return { ...phase, agency };
      },
    },
    {
      name: "terenaAccountability",
      transactional: true,
      fn: async (now, currentTurn, tx) => {
        if (currentTurn == null) throw new Error("Terena accountability needs a turn");
        return processTerenaAccountabilityLifecycle(tx ?? (await getDb()), now, currentTurn);
      },
    },
  ],
};
