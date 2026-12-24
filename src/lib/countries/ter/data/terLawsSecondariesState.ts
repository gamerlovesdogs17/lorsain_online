import type { PoliticalLaw } from "@/lib/politicalLegislation/types";
import { buildSecondaryLaw, type TerProgramSpec } from "./terLawSpec";

/** Terena secondary law subjects: society, government, defence and cross-cutting national statutes. */
export const TER_SECONDARY_STATE_LAWS: PoliticalLaw[] = [
  ...([
    {
      slug: "immigration",
      title: "Immigration and Residency Act",
      description:
        "Sets work permits, family reunion and residency routes for people moving to Terena.",
      category: "society",
      baselineLevel: 2,
      unitCost: 0.003,
      metrics: ["society.integration", "society.socialMobility", "society.demography"],
      levels: [
        ["Closed Borders", "Entry is limited to diplomats and a few seasonal permits."],
        ["Quota Permits", "A small annual quota admits skilled workers and close family."],
        [
          "Points and Family Routes",
          "A points system and family reunion run alongside regional shortage lists.",
        ],
        [
          "Open Work Permits",
          "Residents may sponsor workers and permits renew without employer ties.",
        ],
        [
          "Free Movement Area",
          "Citizens of partner countries may live and work in Terena without a permit.",
        ],
      ],
    },
    {
      slug: "familySupport",
      title: "Family Support and Child Benefits Act",
      description: "Sets child benefits, paid parental leave and support for working parents.",
      category: "society",
      baselineLevel: 2,
      unitCost: 0.005,
      metrics: ["society.womensOpportunity", "society.demography", "society.familyStability"],
      levels: [
        ["No Family Payments", "Families receive no child payment or leave."],
        ["Child Allowance", "A modest child benefit is paid to low-income families."],
        ["Universal Child Payment", "Every child receives a payment and parents share paid leave."],
        [
          "Paid Parental Leave",
          "Generous shared leave, childcare and a higher child payment are provided.",
        ],
        [
          "Family Income Guarantee",
          "A universal child income and funded care support every family.",
        ],
      ],
    },
    {
      slug: "civicAssociations",
      title: "Charity Registration and Volunteer Support Act",
      description:
        "Sets charity registration, volunteer leave and matching grants for local associations.",
      category: "society",
      baselineLevel: 2,
      unitCost: 0.002,
      metrics: ["society.socialMobility", "society.civicLife", "society.tradition"],
      levels: [
        ["No Public Support", "Associations operate without legal status or grants."],
        ["Simple Registration", "Clubs and charities can register for legal recognition."],
        ["Civic Grants", "Matched grants fund local clubs, sports and volunteering."],
        [
          "Public Civic Space",
          "Funded community halls and civic service leave support local groups.",
        ],
        [
          "Civic Foundation",
          "A public foundation funds associations and protects civic space by charter.",
        ],
      ],
    },
    {
      slug: "citizenship",
      title: "Citizenship and Social Cohesion Act",
      description:
        "Sets naturalisation, language duties, civic education and anti-discrimination rules.",
      category: "society",
      baselineLevel: 2,
      unitCost: 0.003,
      metrics: [
        "society.integration",
        "society.womensOpportunity",
        "society.civicLife",
        "society.familyStability",
        "society.tradition",
      ],
      levels: [
        [
          "Residence Only",
          "Long-term residents never gain citizenship and integration is left to charities.",
        ],
        ["Basic Naturalisation", "Residents may apply after a long wait and a language test."],
        [
          "Citizenship and Language Classes",
          "Funded language courses and a clear naturalisation route apply.",
        ],
        [
          "Civic Integration Charter",
          "Equal rights, language support and civic education accompany citizenship.",
        ],
        [
          "Equal Citizenship Guarantee",
          "Every permanent resident holds local voting rights and integration services are universal.",
        ],
      ],
    },
    {
      slug: "electionsEthics",
      title: "Elections, Ethics and Executive Accountability Act",
      description:
        "Sets election administration, ethics review, open records and executive answerability.",
      category: "governance",
      baselineLevel: 2,
      unitCost: 0.002,
      metrics: [
        "governance.participation",
        "governance.openness",
        "governance.integrity",
        "governance.decisiveness",
      ],
      levels: [
        ["Partisan Administration", "Ministers run elections and keep cabinet records closed."],
        ["Public Register", "A national voter register and basic conflict rules apply."],
        [
          "Independent Electoral Commission",
          "An independent commission runs elections and publishes results.",
        ],
        [
          "Open and Ethical Government",
          "Cabinet records are published and an ethics commissioner reviews conduct.",
        ],
        [
          "Democratic Guarantee",
          "Constitutional elections, open records and binding ethics enforcement apply.",
        ],
      ],
    },
    {
      slug: "provincialAutonomy",
      title: "Provincial Revenue Sharing and Home Rule Act",
      description:
        "Sets the provincial share of national taxes, borrowing powers and home-rule petitions.",
      category: "governance",
      baselineLevel: 2,
      unitCost: 0.003,
      metrics: [
        "governance.localAutonomy",
        "governance.administration",
        "governance.centralAuthority",
        "governance.decisiveness",
      ],
      levels: [
        ["Central Control", "Ministers appoint governors and direct provincial offices."],
        ["Devolved Services", "Provinces administer schools and roads under national rules."],
        [
          "Guaranteed Competence",
          "Provinces hold defined exclusive powers and a fixed share of national taxes.",
        ],
        [
          "Asymmetric Autonomy",
          "Provinces may vary national standards and borrow on their own account.",
        ],
        [
          "Provincial Home Rule",
          "Provinces hold residual powers and may call local referendums on competence.",
        ],
      ],
    },
    {
      slug: "publicAdministration",
      title: "Public Administration and Integrity Act",
      description:
        "Sets civil service recruitment, procurement audits and open government standards.",
      category: "governance",
      baselineLevel: 2,
      unitCost: 0.005,
      metrics: ["governance.integrity", "governance.administration", "governance.openness"],
      levels: [
        ["Patronage Offices", "Ministers hire staff directly and contracts stay secret."],
        ["Basic Civil Service", "A permanent service handles taxes and publishes basic reports."],
        [
          "Merit Service and Audits",
          "Open recruitment, national pay scales and procurement audits apply.",
        ],
        [
          "Open Contracting",
          "Every public contract is published and awarded through an open portal.",
        ],
        [
          "High-Capacity Integrity State",
          "A professional service, open contracts and an anti-corruption office cover all ministries.",
        ],
      ],
    },
    {
      slug: "privacyLocalDemocracy",
      title: "Privacy, Open Records and Local Democracy Act",
      description: "Sets data protection, public records access and local initiative rights.",
      category: "governance",
      baselineLevel: 2,
      unitCost: 0.0015,
      metrics: [
        "governance.participation",
        "governance.localAutonomy",
        "governance.centralAuthority",
      ],
      levels: [
        ["Official Secrecy", "Records are closed and local councils have no independent powers."],
        [
          "Basic Privacy Rules",
          "Citizens may request records and local councils advise on services.",
        ],
        [
          "Data Protection and Records Act",
          "A privacy commissioner enforces data rules and local councils hold service budgets.",
        ],
        [
          "Digital Rights and Local Initiative",
          "Residents may initiate local referendums and public bodies must publish data.",
        ],
        [
          "Open Data and Home Rule",
          "Strong privacy law, open records and binding local initiative apply nationwide.",
        ],
      ],
    },
    {
      slug: "armedForces",
      title: "Reserve Forces and Territorial Command Act",
      description:
        "Sets reserve training, territorial commands and readiness pay for the armed forces.",
      category: "defense",
      baselineLevel: 2,
      unitCost: 0.015,
      metrics: ["defense.security", "defense.armedForces", "defense.projection"],
      levels: [
        ["Border Guards Only", "Only a small border guard exists."],
        ["Small Professional Force", "A limited regular army covers the coastline and borders."],
        [
          "National Defence Force",
          "A funded combined force with reserves and territorial commands.",
        ],
        [
          "Modern Armed Forces",
          "Higher pay, professional training and modern equipment build a capable force.",
        ],
        ["Total Defence System", "A large standing force with reserves trains every citizen."],
      ],
    },
    {
      slug: "diplomacy",
      title: "Embassy Network and Treaty Office Act",
      description:
        "Sets embassy staffing, treaty negotiation capacity and dues for international bodies.",
      category: "defense",
      baselineLevel: 2,
      unitCost: 0.003,
      metrics: ["defense.diplomacy", "defense.institutions", "defense.softPower"],
      levels: [
        ["Minimal Missions", "A few consuls handle trade and citizen emergencies."],
        ["Basic Foreign Service", "Embassies cover neighbouring countries and key trade partners."],
        [
          "Professional Diplomatic Corps",
          "A career service with language training staffs missions in every region.",
        ],
        [
          "Global Mission Network",
          "Embassies, trade offices and aid agencies share a unified foreign service.",
        ],
        [
          "Diplomatic Leadership",
          "A funded network leads treaty initiatives and hosts regular summits.",
        ],
      ],
    },
    {
      slug: "defenceIndustry",
      title: "Military Procurement and Domestic Arsenal Act",
      description: "Sets defence tenders, offset rules and support for a domestic arms industry.",
      category: "defense",
      baselineLevel: 2,
      unitCost: 0.006,
      metrics: ["defense.defenseIndustry", "defense.armedForces", "defense.projection"],
      levels: [
        ["Imports Only", "Equipment is bought abroad without a national programme."],
        ["Open Tenders", "Defence purchases follow public tenders with offset obligations."],
        [
          "Domestic Industrial Base",
          "Government co-funds domestic production of essential equipment.",
        ],
        [
          "Strategic Defence Fund",
          "A programme invests in domestic research and a national arsenal.",
        ],
        [
          "Full Defence Industry",
          "A state defence industry supplies the armed forces and exports.",
        ],
      ],
    },
    {
      slug: "securityCooperation",
      title: "National Security and International Cooperation Act",
      description:
        "Sets intelligence oversight, treaty commitments and joint security institutions.",
      category: "defense",
      baselineLevel: 2,
      unitCost: 0.004,
      metrics: [
        "defense.diplomacy",
        "defense.institutions",
        "defense.softPower",
        "defense.security",
        "defense.defenseIndustry",
      ],
      levels: [
        ["No Security Service", "No standing intelligence service or treaty framework exists."],
        [
          "Basic Intelligence Office",
          "A small office reports to the President with limited powers.",
        ],
        [
          "Joint Security Council",
          "Police and military intelligence share a council and a warrant process.",
        ],
        [
          "Oversight Commission",
          "An independent commission reviews warrants and security treaties.",
        ],
        [
          "Chartered Security and Cooperation Service",
          "A statutory service with judicial warrants joins binding international institutions.",
        ],
      ],
    },
    {
      slug: "publicOwnership",
      title: "Public Ownership and Strategic Assets Act",
      description:
        "Sets state ownership of key firms, public shareholding and golden-share protections.",
      category: "infrastructure",
      baselineLevel: 1,
      unitCost: 0.003,
      metrics: ["infrastructure.ownership", "economy.competition", "governance.decisiveness"],
      levels: [
        ["Full Privatisation", "Public firms are sold and the state holds no strategic assets."],
        ["Golden Shares", "The state keeps veto shares in utilities and defence suppliers."],
        [
          "Mixed Ownership",
          "Public holding companies own stakes in key energy, transport and water firms.",
        ],
        [
          "Public Service Corporations",
          "Crown corporations run utilities, rail and the national development bank.",
        ],
        [
          "Strategic Public Economy",
          "The state owns firms in every strategic sector under a public ownership plan.",
        ],
      ],
    },
    {
      slug: "tradeIndustry",
      title: "Trade, Industry and Export Promotion Act",
      description: "Sets export credit, trade diplomacy and support for strategic industries.",
      category: "economy",
      baselineLevel: 2,
      unitCost: 0.002,
      metrics: ["defense.defenseIndustry", "defense.diplomacy", "economy.productivity"],
      levels: [
        ["Open Borders Only", "No public body promotes exports or industrial strategy."],
        ["Trade Offices", "Consulates advise exporters and trade fairs receive small grants."],
        ["Export Credit Agency", "A public agency insures export finance and maps supply chains."],
        [
          "Strategic Industry Plan",
          "Sector councils and export credits support priority industries.",
        ],
        [
          "Industrial Sovereignty Programme",
          "A funded plan builds domestic capacity in strategic sectors.",
        ],
      ],
    },
    {
      slug: "workplaceSafety",
      title: "Workplace Safety and Labour Inspection Act",
      description: "Sets safety standards, inspector numbers and accident reporting for employers.",
      category: "economy",
      baselineLevel: 2,
      unitCost: 0.002,
      metrics: ["economy.workerSecurity", "health.prevention", "health.outcomes"],
      levels: [
        ["No Inspection", "Employers set their own safety rules."],
        ["Basic Safety Rules", "Minimum fire and machine guards apply to factories."],
        [
          "Public Labour Inspectorate",
          "Inspectors may enter workplaces and fine unsafe employers.",
        ],
        ["Safety Committees", "Worker safety committees and mandatory accident reporting apply."],
        [
          "Zero-Harm Safety Code",
          "A funded inspectorate and worker committees enforce strict injury limits.",
        ],
      ],
    },
    {
      slug: "agriculture",
      title: "Agriculture and Food Security Act",
      description: "Sets farm support, food reserves, land use and rural resilience rules.",
      category: "environment",
      baselineLevel: 2,
      unitCost: 0.004,
      metrics: ["environment.affordability", "environment.conservation", "economy.stability"],
      levels: [
        ["No Farm Policy", "Farming depends entirely on market prices."],
        ["Price Support", "A modest floor price supports staple crops."],
        [
          "Food Security Programme",
          "Provinces fund farm diversification, irrigation and a grain reserve.",
        ],
        [
          "Sustainable Farming Contracts",
          "Public contracts reward soil, water and animal welfare standards.",
        ],
        [
          "National Food Guarantee",
          "A funded reserve and farm plan secure affordable domestic food.",
        ],
      ],
    },
    {
      slug: "campaignFinance",
      title: "Campaign Finance and Lobbying Transparency Act",
      description: "Sets party funding limits, donation disclosure and a lobbyist register.",
      category: "governance",
      baselineLevel: 2,
      unitCost: 0.0015,
      metrics: ["governance.integrity", "governance.openness", "governance.administration"],
      levels: [
        ["No Disclosure", "Parties and lobbyists report nothing."],
        ["Donation Disclosure", "Large donations are published after each election."],
        ["Spending Caps", "Campaign spending limits and a public lobbyist register apply."],
        ["Public Election Fund", "Parties receive public funds and donations are capped."],
        [
          "Clean Elections Charter",
          "Strict donation caps, real-time disclosure and a public election fund apply.",
        ],
      ],
    },
  ] satisfies TerProgramSpec[]),
].map(buildSecondaryLaw);
