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
      fn: async (now, currentTurn) => {
        await ensureTerenaPresidentialElection(now, currentTurn);
        await processTerenaNpcNominationPhase(now, currentTurn);
        return processTerenaPresidentialPhase(now, currentTurn);
      },
    },
    {
      name: "terenaPoliticalActivity",
      fn: async (now, currentTurn) => {
        if (currentTurn == null) throw new Error("Terena political activity needs a turn");
        const db = await getDb();
        const campaign = await processTerenaCampaignActivity(db, now, currentTurn);
        const political = await processTerenaPoliticalActivity(db, now, currentTurn);
        return { ...political, campaignEndorsements: campaign.created };
      },
    },
    {
      name: "terenaNpcParity",
      fn: async (now, currentTurn) => {
        if (currentTurn == null) throw new Error("Terena NPC parity needs a turn");
        const db = await getDb();
        const scope = ["TER"] as const;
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
        const portraits =
          currentTurn % 4 === 0 ? await reconcileTerenaLeadershipPortraits(db, { now }) : null;
        return {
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
      fn: async (now, currentTurn) => {
        if (currentTurn == null) throw new Error("Terena Assembly lifecycle needs a turn");
        return processTerenaAssemblyLifecyclePhase(now, currentTurn);
      },
    },
    {
      name: "terenaAssemblyLeadership",
      fn: async (now, currentTurn) => {
        if (currentTurn == null) throw new Error("Terena Assembly leadership needs a turn");
        return processTerenaAssemblyLeadershipLifecycle(await getDb(), { now, currentTurn });
      },
    },
    {
      name: "terenaAssemblyCommittees",
      fn: async (now, currentTurn) => {
        if (currentTurn == null) throw new Error("Terena Assembly committees need a turn");
        return processTerenaCommitteeTurn(await getDb(), { now, currentTurn });
      },
    },
    {
      name: "terenaProvincialInstitutions",
      fn: async (now) => processTerenaProvincialAssemblyPhase(now),
    },
    {
      name: "terenaGovernors",
      fn: async (now, currentTurn) => {
        if (currentTurn == null) throw new Error("Terena governors need a turn");
        return processTerenaGovernorLifecycle(await getDb(), now, currentTurn);
      },
    },
    {
      name: "terenaExecutiveAccountability",
      fn: async (now, currentTurn) => {
        if (currentTurn == null) throw new Error("Terena executive accountability needs a turn");
        return processTerenaCensureLifecycle(await getDb(), now, currentTurn);
      },
    },
    {
      name: "terenaExecutiveLifecycle",
      fn: async (now, currentTurn) => {
        if (currentTurn == null) throw new Error("Terena executive lifecycle needs a turn");
        return processTerenaExecutiveLifecycle(await getDb(), now, currentTurn);
      },
    },
    {
      name: "terenaJudiciary",
      fn: async (now, currentTurn) => {
        if (currentTurn == null) throw new Error("Terena judiciary needs a turn");
        return processTerenaJudiciaryPhase(now, currentTurn);
      },
    },
    {
      name: "terenaAccountability",
      fn: async (now, currentTurn) => {
        if (currentTurn == null) throw new Error("Terena accountability needs a turn");
        return processTerenaAccountabilityLifecycle(await getDb(), now, currentTurn);
      },
    },
  ],
};
