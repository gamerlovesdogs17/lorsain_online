/**
 * Role-adaptive agenda helpers (Phase 9C).
 * Pure recommendation lists — no AHD corporate/office-pool imports.
 */

export type AgendaRole =
  | "new_account"
  | "unelected"
  | "candidate"
  | "assembly"
  | "minister"
  | "president";

export type EngagementOpportunity = {
  id: string;
  title: string;
  detail: string;
  href: string;
  priority: "high" | "normal";
};

export function resolveAgendaRole(input: {
  hasPolitician: boolean;
  hasSeat: boolean;
  isPresident: boolean;
  isMinister: boolean;
  hasActiveCandidacy: boolean;
}): AgendaRole {
  if (!input.hasPolitician) return "new_account";
  if (input.isPresident) return "president";
  if (input.isMinister) return "minister";
  if (input.hasSeat) return "assembly";
  if (input.hasActiveCandidacy) return "candidate";
  return "unelected";
}

export function roleLabel(role: AgendaRole): string {
  switch (role) {
    case "new_account":
      return "New player";
    case "unelected":
      return "Unelected politician";
    case "candidate":
      return "Campaigning candidate";
    case "assembly":
      return "Assembly member";
    case "minister":
      return "Minister";
    case "president":
      return "President";
  }
}

/** Strategic opportunities that stay useful between elections. */
export function engagementOpportunities(input: {
  role: AgendaRole;
  partyHref?: string | null;
  profileHref?: string | null;
  campaignHref?: string | null;
  actionsRemaining?: number | null;
  openVotes?: number;
  pendingSignatures?: number;
}): EngagementOpportunity[] {
  const out: EngagementOpportunity[] = [];
  const profile = input.profileHref ?? "/create";
  const party = input.partyHref ?? "/parties";

  if (input.role === "new_account") {
    out.push({
      id: "create",
      title: "Create your politician",
      detail: "Enter Terena's public life before the next electoral cycle.",
      href: "/create",
      priority: "high",
    });
    return out;
  }

  if ((input.actionsRemaining ?? 0) > 0 && input.role !== "president") {
    out.push({
      id: "spend-actions",
      title: `You have ${input.actionsRemaining} political action${input.actionsRemaining === 1 ? "" : "s"} this month`,
      detail: "Campaign, organise, or communicate — unused actions do not roll over.",
      href: input.campaignHref ?? "/elections",
      priority: "high",
    });
  }

  switch (input.role) {
    case "unelected":
      out.push(
        {
          id: "organize",
          title: "Organise politically this month",
          detail: "Constituency outreach, party work, and advocacy spend actions and raise standing.",
          href: "/agenda#organize",
          priority: "high",
        },
        {
          id: "file-or-scout",
          title: "Find a viable race",
          detail: "Review open filings in your home constituency and beyond.",
          href: "/elections",
          priority: "high",
        },
        {
          id: "party-work",
          title: "Build party standing",
          detail: "Join organising work, seek endorsements, or shape platform debates.",
          href: party,
          priority: "normal",
        },
        {
          id: "positions",
          title: "Sharpen your public positions",
          detail: "Clear issue stances improve endorsement and voter-fit readability.",
          href: profile.includes("/politicians/") ? `${profile}/settings` : "/issues",
          priority: "normal",
        },
      );
      break;
    case "candidate":
      out.push(
        {
          id: "campaign-desk",
          title: "Run your campaign desk",
          detail: "Spend actions on outreach while the window is open.",
          href: input.campaignHref ?? "/elections",
          priority: "high",
        },
        {
          id: "endorsements",
          title: "Seek endorsements",
          detail: "Allies and NPCs respond to ideology, loyalty, and prior cooperation.",
          href: profile,
          priority: "normal",
        },
      );
      break;
    case "assembly":
      if ((input.openVotes ?? 0) > 0) {
        out.push({
          id: "votes",
          title: "Cast open floor votes",
          detail: `${input.openVotes} vote${input.openVotes === 1 ? "" : "s"} need a decision.`,
          href: "/assembly",
          priority: "high",
        });
      }
      out.push(
        {
          id: "legislate",
          title: "Advance legislation",
          detail: "Introduce, amend, or coordinate with colleagues on the floor.",
          href: "/assembly",
          priority: "normal",
        },
        {
          id: "caucus",
          title: "Work your party and caucus",
          detail: "Internal politics continues between elections.",
          href: party,
          priority: "normal",
        },
      );
      break;
    case "minister":
      out.push(
        {
          id: "portfolio",
          title: "Review your portfolio",
          detail: "Cabinet coordination and programme priorities.",
          href: "/executive/cabinet",
          priority: "high",
        },
        {
          id: "assembly-link",
          title: "Support government legislation",
          detail: "Ministers still vote and shape Assembly outcomes.",
          href: "/assembly",
          priority: "normal",
        },
      );
      break;
    case "president":
      if ((input.pendingSignatures ?? 0) > 0) {
        out.push({
          id: "sign",
          title: "Bills awaiting the presidential hand",
          detail: `${input.pendingSignatures} measure${input.pendingSignatures === 1 ? "" : "s"} pending.`,
          href: "/executive",
          priority: "high",
        });
      }
      out.push(
        {
          id: "programme",
          title: "Set executive priorities",
          detail: "Programme, appointments, and constitutional responses.",
          href: "/executive",
          priority: "high",
        },
        {
          id: "cabinet",
          title: "Manage the Cabinet",
          detail: "Fill vacancies and maintain ministerial accountability.",
          href: "/executive/cabinet",
          priority: "normal",
        },
      );
      break;
  }

  return out;
}
