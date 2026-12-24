import type { PoliticalLaw } from "@/lib/politicalLegislation/types";
import { buildSecondaryLaw, type TerProgramSpec } from "./terLawSpec";

/** Terena secondary law subjects: economy, education, health, infrastructure, justice and environment. */
export const TER_SECONDARY_SOCIAL_LAWS: PoliticalLaw[] = [
  ...([
    {
      slug: "labourRelations",
      title: "Labour Relations and Minimum Wage Act",
      description:
        "Sets the minimum wage, union recognition and sector bargaining rights in one national labour code.",
      category: "economy",
      baselineLevel: 2,
      unitCost: 0.003,
      metrics: [
        "economy.workerSecurity",
        "economy.mobility",
        "economy.householdIncome",
        "economy.stability",
      ],
      levels: [
        ["No Wage Floor", "No minimum wage or union rights are set in law."],
        ["Basic Floor", "A low minimum wage and a right to organise apply to large firms."],
        [
          "Sectoral Minimum Wage",
          "A national wage floor and sector bargaining cover most workers.",
        ],
        [
          "Living Wage and Sector Councils",
          "A living wage and elected sector councils set binding terms.",
        ],
        [
          "Universal Bargaining Code",
          "All workers hold bargaining rights and wage floors track the cost of living.",
        ],
      ],
    },
    {
      slug: "enterprise",
      title: "Small Business and Enterprise Act",
      description:
        "Sets credit guarantees, licensing and tax relief for small firms and cooperatives.",
      category: "economy",
      baselineLevel: 2,
      unitCost: 0.002,
      metrics: ["economy.workerSecurity", "economy.productivity", "economy.fiscal"],
      levels: [
        ["Heavy Registration", "Small firms face the same licensing as large companies."],
        ["Simple Registration", "A single low-cost licence covers small businesses."],
        ["Credit Guarantee Fund", "A public guarantee helps small firms borrow from banks."],
        [
          "Cooperative Development Agency",
          "A funded agency helps workers buy and run cooperatives.",
        ],
        [
          "Enterprise Guarantee",
          "Every new small firm receives start-up capital and a tax holiday.",
        ],
      ],
    },
    {
      slug: "competition",
      title: "Competition and Consumer Markets Act",
      description:
        "Sets merger review, price transparency and consumer redress in national markets.",
      category: "economy",
      baselineLevel: 2,
      unitCost: 0.002,
      metrics: ["economy.mobility", "economy.productivity", "economy.competition"],
      levels: [
        ["No Review", "Mergers and cartels face no public scrutiny."],
        ["Light Review", "Large mergers are notified and consumer complaints are recorded."],
        ["Active Merger Review", "A commission reviews mergers and can fine price fixing."],
        [
          "Consumer Markets Code",
          "Firms must publish unit prices and face divestment for dominance.",
        ],
        [
          "Open Markets Authority",
          "An independent authority can break up cartels and regulate essential markets.",
        ],
      ],
    },
    {
      slug: "fiscalStability",
      title: "Fiscal Stability and Household Income Act",
      description:
        "Sets borrowing rules, tax indexation and support for household incomes during downturns.",
      category: "economy",
      baselineLevel: 2,
      unitCost: 0.002,
      metrics: [
        "economy.householdIncome",
        "economy.stability",
        "economy.fiscal",
        "economy.competition",
      ],
      levels: [
        ["No Rule", "Budgets, taxes and benefits are adjusted without a framework."],
        ["Balanced Budget Rule", "Ordinary spending must be matched by revenue over the cycle."],
        ["Stabiliser Fund", "A reserve fund pays benefits automatically when unemployment rises."],
        [
          "Debt Brake and Tax Indexation",
          "Debt limits and indexed thresholds protect household incomes.",
        ],
        [
          "Fiscal Stability Charter",
          "A fiscal council certifies rules and a rainy-day fund covers every province.",
        ],
      ],
    },
    {
      slug: "earlyEducation",
      title: "Early Education and Childcare Act",
      description:
        "Sets free preschool places, child-minder licensing and early learning standards.",
      category: "education",
      baselineLevel: 2,
      unitCost: 0.004,
      metrics: ["education.universalSchooling", "education.attainment", "education.choice"],
      levels: [
        ["Unregulated Care", "Childcare is private and unlicensed."],
        ["Licensed Nurseries", "Nurseries must register and meet basic safety rules."],
        ["Subsidised Places", "Low-income families receive help with preschool fees."],
        ["Universal Preschool", "Every child receives two free years of preschool."],
        [
          "Birth-to-School Service",
          "Free childcare and family centres run from birth to school age.",
        ],
      ],
    },
    {
      slug: "teachingProfession",
      title: "Teaching Profession and School Funding Act",
      description: "Sets national teacher pay, school funding formulas and classroom standards.",
      category: "education",
      baselineLevel: 2,
      unitCost: 0.008,
      metrics: ["education.teacherCorps", "education.standards", "education.universalSchooling"],
      levels: [
        ["Local Pay Only", "Schools hire unlicensed staff on local pay."],
        ["National Pay Scale", "A licensed profession and minimum pay scale apply."],
        ["Needs-Based Funding", "A national formula sends extra funds to poor schools."],
        [
          "Teacher Career Ladder",
          "Advanced teaching roles and classroom research posts are funded.",
        ],
        [
          "Professional Schools Compact",
          "A national contract sets class sizes, pay and school budgets.",
        ],
      ],
    },
    {
      slug: "vocationalTraining",
      title: "Apprenticeship and Retraining Levy Act",
      description:
        "Sets the training levy, apprenticeship places and portable certificates for adult workers.",
      category: "education",
      baselineLevel: 2,
      unitCost: 0.003,
      metrics: ["education.adultSkills", "education.attainment", "education.research"],
      levels: [
        ["No Programme", "Training is offered only by employers."],
        ["Apprentice Grants", "Small grants support registered apprenticeships."],
        ["Skills Levy", "Employers and workers share a levy for certified training."],
        ["Retraining Right", "Adults may retrain with income support and portable certificates."],
        [
          "Lifelong Learning Guarantee",
          "A public learning account funds courses throughout working life.",
        ],
      ],
    },
    {
      slug: "universityResearch",
      title: "Universities, Skills and Research Act",
      description:
        "Sets university funding, research grants, student support and quality standards.",
      category: "education",
      baselineLevel: 2,
      unitCost: 0.004,
      metrics: [
        "education.teacherCorps",
        "education.adultSkills",
        "education.research",
        "education.standards",
        "education.choice",
      ],
      levels: [
        ["No Public Funding", "Universities charge full fees and research relies on donors."],
        ["Public University Grants", "A basic grant supports universities and student loans."],
        ["Research Council", "Competitive research grants and income-based student support apply."],
        [
          "National Research Base",
          "Universities receive core funding and regional colleges share research facilities.",
        ],
        [
          "Networks of Excellence",
          "Large institutes link universities, colleges and industry in every province.",
        ],
      ],
    },
    {
      slug: "publicHealth",
      title: "Public Health and Universal Coverage Act",
      description:
        "Sets public clinic funding, vaccination programmes and national coverage standards.",
      category: "health",
      baselineLevel: 2,
      unitCost: 0.015,
      metrics: ["health.universalCare", "health.prevention", "health.outcomes"],
      levels: [
        ["Emergency Only", "Public clinics treat urgent cases only."],
        ["Basic Clinics", "Public clinics offer general care and childhood vaccines."],
        ["Universal Public Cover", "Every resident can use public hospitals and clinics."],
        ["Comprehensive Cover", "Dental, maternity and mental health care join the public plan."],
        ["Single Public Plan", "One public plan covers all needed care in every district."],
      ],
    },
    {
      slug: "socialInsurance",
      title: "Pension Contributions and Benefit Indexation Act",
      description:
        "Sets contribution rates, benefit indexation and survivor cover for public pensions.",
      category: "health",
      baselineLevel: 3,
      unitCost: 0.02,
      metrics: ["health.socialInsurance", "health.universalCare", "health.responsibility"],
      levels: [
        ["No State Pension", "Old-age income depends on savings and family support."],
        ["Basic Pension", "A small means-tested pension is paid to poor older residents."],
        ["Contributory Pension", "Employees and employers fund a defined public pension."],
        ["Adequate Pension", "A higher pension includes survivors and disability benefits."],
        [
          "Social Insurance Guarantee",
          "Public insurance guarantees a living income for older and disabled residents.",
        ],
      ],
    },
    {
      slug: "privateCare",
      title: "Private Care and Health Markets Act",
      description: "Sets private hospital licensing, supplemental insurance and patient charges.",
      category: "health",
      baselineLevel: 1,
      unitCost: 0.002,
      metrics: ["health.responsibility", "health.providerChoice", "health.systemEfficiency"],
      levels: [
        ["Public Only", "Private hospitals and insurers are not permitted."],
        ["Licensed Clinics", "Private clinics may provide services outside the public plan."],
        ["Dual Practice", "Consultants may work privately and insurers sell supplemental cover."],
        ["Competing Insurers", "Approved insurers compete to provide the basic benefit package."],
        [
          "Patient Choice Market",
          "Residents direct public subsidies to any approved insurer or provider.",
        ],
      ],
    },
    {
      slug: "healthQuality",
      title: "Health Quality and System Performance Act",
      description: "Sets hospital waiting-time limits, medical records and health quality targets.",
      category: "health",
      baselineLevel: 2,
      unitCost: 0.008,
      metrics: [
        "health.socialInsurance",
        "health.prevention",
        "health.outcomes",
        "health.providerChoice",
        "health.systemEfficiency",
      ],
      levels: [
        ["No Standards", "Hospitals manage waits and quality without public targets."],
        ["Public Reporting", "Provinces publish waiting times and infection rates."],
        ["Waiting-Time Guarantees", "Legal maximum waits apply for surgery and emergency care."],
        ["Outcome Contracts", "Hospitals are paid against recovery and survival targets."],
        [
          "Integrated Health System",
          "One medical record, pooled purchasing and public labs serve all providers.",
        ],
      ],
    },
    {
      slug: "housingSupply",
      title: "Housing Supply and Public Housing Act",
      description: "Sets social housing construction, land servicing and housing targets.",
      category: "infrastructure",
      baselineLevel: 2,
      unitCost: 0.005,
      metrics: [
        "infrastructure.publicHousing",
        "infrastructure.ownership",
        "infrastructure.development",
      ],
      levels: [
        ["No Public Housing", "Housing is supplied only by private builders and landlords."],
        ["Social Housing Grants", "Provinces receive grants for a small social housing stock."],
        [
          "National Housing Programme",
          "A funded programme builds mixed-income housing in every province.",
        ],
        [
          "Housing Land Bank",
          "Public land is serviced and released for housing at controlled prices.",
        ],
        ["Housing Guarantee", "A statutory duty guarantees suitable housing for every resident."],
      ],
    },
    {
      slug: "housingTenancy",
      title: "Housing, Tenancy and Utilities Act",
      description: "Sets rent limits, tenancy security and utility connections for rented homes.",
      category: "infrastructure",
      baselineLevel: 2,
      unitCost: 0.004,
      metrics: [
        "infrastructure.publicHousing",
        "infrastructure.utilities",
        "infrastructure.condition",
        "infrastructure.ownership",
      ],
      levels: [
        ["No Tenancy Law", "Landlords set rents and evictions without rules."],
        ["Basic Tenancy Rules", "Written leases and minimum notice are required."],
        [
          "Rent Stabilisation",
          "Rent rises are capped and homes must meet a basic fitness standard.",
        ],
        ["Tenant Utility Rights", "Renters have secure tenure and guaranteed utility connections."],
        [
          "Housing Rights Charter",
          "Rent controls, public utilities and a housing ombudsman protect every renter.",
        ],
      ],
    },
    {
      slug: "publicTransit",
      title: "Regional Rail and Bus Funding Act",
      description:
        "Sets operating grants for provincial bus networks, commuter rail and rural routes.",
      category: "infrastructure",
      baselineLevel: 2,
      unitCost: 0.006,
      metrics: ["infrastructure.transit", "infrastructure.condition", "infrastructure.highways"],
      levels: [
        ["No Transit Funding", "Buses and rail are left to private operators."],
        ["Rural Route Grants", "Grants keep a few unprofitable routes running."],
        ["National Transit Fund", "Provinces receive stable funds for buses and regional rail."],
        [
          "Frequent Electric Network",
          "Major corridors run frequent electric services under one ticket.",
        ],
        ["Free Public Transport", "Local public transport is free at the point of use."],
      ],
    },
    {
      slug: "infrastructureNetworks",
      title: "Infrastructure Networks and Development Act",
      description:
        "Sets national grid planning, road maintenance, water networks and regional infrastructure grants.",
      category: "infrastructure",
      baselineLevel: 2,
      unitCost: 0.006,
      metrics: [
        "infrastructure.transit",
        "infrastructure.utilities",
        "infrastructure.highways",
        "infrastructure.development",
      ],
      levels: [
        ["No National Plan", "Each province repairs its roads and pipes alone."],
        ["Trunk Road Authority", "A national agency maintains principal roads and bridges."],
        ["National Infrastructure Plan", "A costed plan funds grid, water and road maintenance."],
        [
          "Resilient Networks Standard",
          "All networks must meet redundancy and climate resilience rules.",
        ],
        [
          "Integrated Infrastructure Authority",
          "One authority plans road, rail, water and power networks.",
        ],
      ],
    },
    {
      slug: "sentencing",
      title: "Prison Rehabilitation and Parole Act",
      description:
        "Sets parole rules, prison education and rehabilitation programmes for sentenced offenders.",
      category: "order",
      baselineLevel: 2,
      unitCost: 0.005,
      metrics: ["order.dueProcess", "order.safety", "order.deterrence"],
      levels: [
        ["No Sentencing Code", "Judges set sentences without limits and parole is rare."],
        ["Fixed Penalties", "Minimum sentences apply for serious crimes with limited review."],
        [
          "Structured Guidelines",
          "A sentencing council issues guidelines and funds rehabilitation.",
        ],
        [
          "Rehabilitation Priority",
          "Community sentences and early parole are favoured for non-violent crimes.",
        ],
        [
          "Restorative Justice Code",
          "Restorative panels and mandatory review replace most prison terms.",
        ],
      ],
    },
    {
      slug: "policingOversight",
      title: "Policing and Civilian Oversight Act",
      description: "Sets police complaints, independent review and community accountability.",
      category: "order",
      baselineLevel: 2,
      unitCost: 0.004,
      metrics: ["order.dueProcess", "order.communityTrust", "order.policeStrength"],
      levels: [
        ["No Oversight", "Police run without complaint records or review."],
        ["Internal Complaints", "An internal office records and investigates complaints."],
        [
          "Provincial Police Boards",
          "Elected provincial boards set priorities and monitor complaints.",
        ],
        [
          "Independent Complaints Commission",
          "An independent commission investigates serious misconduct.",
        ],
        [
          "Community Safety Councils",
          "Neighbourhood councils share budget and hiring decisions with the police.",
        ],
      ],
    },
    {
      slug: "legalAid",
      title: "Community Law Centres and Public Defender Act",
      description: "Sets funding for neighbourhood law centres, duty counsel and public defenders.",
      category: "order",
      baselineLevel: 2,
      unitCost: 0.002,
      metrics: ["order.legalAid", "order.communityTrust", "order.courts"],
      levels: [
        ["No Legal Aid", "Defendants pay for their own legal advice."],
        ["Criminal Duty Counsel", "A public defender is appointed for serious criminal charges."],
        [
          "Means-Tested Aid",
          "Low-income residents receive funded advice in criminal and family cases.",
        ],
        ["Universal Civil Advice", "Legal aid covers housing, benefits and employment tribunals."],
        [
          "Public Defender Service",
          "A salaried public defender office represents anyone who asks.",
        ],
      ],
    },
    {
      slug: "courtsSafety",
      title: "Courts, Enforcement and Public Safety Act",
      description:
        "Sets court capacity, legal aid, police funding, sentencing and crime prevention together.",
      category: "order",
      baselineLevel: 2,
      unitCost: 0.006,
      metrics: [
        "order.legalAid",
        "order.safety",
        "order.courts",
        "order.policeStrength",
        "order.deterrence",
      ],
      levels: [
        ["Fragmented Justice", "Courts, police and prevention are funded ad hoc."],
        ["Basic Justice Budget", "Provincial courts and police receive a minimum grant."],
        [
          "National Justice Fund",
          "A shared fund sets case targets, police numbers and prevention grants.",
        ],
        [
          "Modern Justice System",
          "Digital filing, funded police and victim services work under one plan.",
        ],
        [
          "Justice Guarantee",
          "Every district has a funded court, legal aid office and prevention team.",
        ],
      ],
    },
    {
      slug: "cleanEnergy",
      title: "Clean Energy and Energy Security Act",
      description: "Sets clean generation targets, grid reserves and public energy investment.",
      category: "environment",
      baselineLevel: 2,
      unitCost: 0.006,
      metrics: ["environment.energySecurity", "environment.stewardship", "environment.resourceDev"],
      levels: [
        ["Market Only", "Supply is left to private generators with no reserve."],
        ["Emergency Reserve", "A small fuel stock covers winter peaks."],
        [
          "Diversified Energy Plan",
          "A national plan funds new plants, grid upgrades and reserves.",
        ],
        ["Clean Energy Standard", "A growing share of electricity must come from clean sources."],
        [
          "Public Energy Transition",
          "A public grid and funded clean generation replace fossil plants.",
        ],
      ],
    },
    {
      slug: "emissions",
      title: "Clean Air and Emissions Pricing Act",
      description: "Sets pollution limits, emissions charges and clean-up duties for industry.",
      category: "environment",
      baselineLevel: 1,
      unitCost: 0.0015,
      revenueFromLevel: 2,
      revenueFraction: 0.0008,
      metrics: ["environment.stewardship", "environment.urbanAir", "environment.conservation"],
      levels: [
        ["No Limits", "Polluters face no statutory limits or charges."],
        ["Basic Standards", "Large plants have modest discharge limits."],
        ["Emissions Charge", "A charge on carbon and effluent funds inspection and clean-up."],
        [
          "Strict Environmental Code",
          "Independent inspectors enforce caps and habitat protection.",
        ],
        ["Restoration Programme", "A funded national plan restores polluted land and water."],
      ],
    },
    {
      slug: "energyMarkets",
      title: "Energy Markets and Affordability Act",
      description: "Sets energy price protection, fuel supply rules and extraction terms.",
      category: "environment",
      baselineLevel: 2,
      unitCost: 0.003,
      metrics: [
        "environment.energySecurity",
        "environment.affordability",
        "environment.extraction",
      ],
      levels: [
        ["Unregulated Market", "Fuel prices and supply follow private contracts only."],
        ["Winter Allowance", "A small payment helps poor households with winter bills."],
        ["Price Cap and Licensing", "A regulated price cap and licensing rounds apply."],
        [
          "Social Tariff",
          "Low-income households receive a discounted tariff and supply security rules apply.",
        ],
        [
          "Public Energy Service",
          "A public supplier offers universal low-cost energy and insulation.",
        ],
      ],
    },
    {
      slug: "landStewardship",
      title: "Land, Water and Farm Stewardship Act",
      description: "Sets farming support, water use, protected areas and rural development rules.",
      category: "environment",
      baselineLevel: 2,
      unitCost: 0.004,
      metrics: [
        "environment.conservation",
        "environment.urbanAir",
        "environment.resourceDev",
        "environment.affordability",
        "environment.extraction",
      ],
      levels: [
        ["Open Access", "Land, water and minerals are used without public rules."],
        ["Reserve System", "A ranger service protects designated forests and water sources."],
        [
          "Stewardship Trust",
          "A statutory trust manages public land and water for long-term yield.",
        ],
        [
          "Catchment Boards",
          "Elected catchment boards plan water, farm and forest use by river basin.",
        ],
        [
          "Public Trust in Perpetuity",
          "Public lands, water and minerals are held in trust and cannot be privatised.",
        ],
      ],
    },
  ] satisfies TerProgramSpec[]),
].map(buildSecondaryLaw);
