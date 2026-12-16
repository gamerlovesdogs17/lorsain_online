import type { BillLifecycleConfig } from "@/lib/turn/billLifecycle/types";
import { TER_CONFIG } from "../institutionsFacts";

/** Ordinary Assembly bills reuse the native vote, executive and override engine. */
export const TER_NATIONAL_CONFIG: BillLifecycleConfig = {
  country: "TER",
  governmentType: "presidential",
  hasPresidentialExecutive: true,
  level: "national",
  originChambers: ["terAssembly"],
  activateProposed: true,
  skipWhenGovPending: false,
  stages: [
    {
      kind: "chamberVote",
      status: "active",
      voteField: "votes",
      officeTypeFor: () => "terAssembly",
      passRule: "simpleMajority",
      onReject: "fail",
      onPassStatus: "enrolled",
      votingDurationHours: 24,
    },
    {
      kind: "executiveAction",
      status: "enrolled",
      execKind: "presidentVeto",
      officeType: "president",
      windowHours: 10,
      onTimeout: "sign",
    },
    {
      kind: "override",
      status: "veto_override",
      threshold: "twoThirdsSeats",
      chambers: ["terAssembly"],
      votingDurationHours: 24,
      seatLayout: {
        lowerOfficeType: "terAssembly",
        lowerSeats: TER_CONFIG.legislature.lowerChamber.seats,
      },
    },
  ],
};
