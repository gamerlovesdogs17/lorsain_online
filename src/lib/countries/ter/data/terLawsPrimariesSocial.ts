import type { PoliticalLaw } from "@/lib/politicalLegislation/types";
import { buildPrimaryLaw, type TerProgramSpec } from "./terLawSpec";

/** Terena primary law subjects: economy, education and health. */
export const TER_PRIMARY_SOCIAL_LAWS: PoliticalLaw[] = [
  ...([
    {
      slug: "workerSecurity",
      title: "Labour Protection and Bargaining Act",
      description:
        "Sets the floor of worker protections, union rights and collective bargaining coverage.",
      category: "economy",
      baselineLevel: 2,
      unitCost: 0.004,
      levels: [
        [
          "Individual Contracts Only",
          "Unions have no statutory role and terms are set one worker at a time.",
        ],
        ["Basic Protections", "Minimum notice, safety rules and a limited right to organise."],
        [
          "Sectoral Bargaining",
          "Sector agreements set pay floors and working conditions for covered firms.",
        ],
        [
          "Extended Coverage",
          "Agreements are extended across an industry and union access is protected.",
        ],
        [
          "Works Council Economy",
          "Elected councils share decisions on staffing and workplace change.",
        ],
      ],
    },
    {
      slug: "mobility",
      title: "Economic Opportunity and Antipoverty Act",
      description:
        "Sets how far national policy opens training, credit and hiring to people outside the capital.",
      category: "economy",
      baselineLevel: 2,
      unitCost: 0.003,
      levels: [
        ["Standstill", "No national programme addresses regional gaps in opportunity."],
        ["Pilot Areas", "Limited grants support hiring and training in the poorest provinces."],
        [
          "Mobility Grants",
          "Portable training and relocation support reach workers across all provinces.",
        ],
        [
          "Opportunity Guarantee",
          "Every unemployed adult has an offer of work, training or a community role.",
        ],
        [
          "Universal Endowment",
          "Every young adult receives a funded skills and starter-capital account.",
        ],
      ],
    },
    {
      slug: "householdIncome",
      title: "Household Income and Wage Growth Act",
      description:
        "Sets the national framework for wage growth, in-work benefits and household purchasing power.",
      category: "economy",
      baselineLevel: 2,
      unitCost: 0.004,
      levels: [
        ["No Wage Floor", "Wage levels are left entirely to individual employers and workers."],
        ["Basic Wage Floor", "A modest national minimum hourly wage with few in-work supplements."],
        [
          "Indexed Wage Floor",
          "The minimum wage tracks prices and a working-family top-up applies.",
        ],
        ["Living Wage Standard", "A higher statutory floor plus a national in-work benefit."],
        [
          "Universal Wage Supplement",
          "A broad income supplement lifts low-earning households above the poverty line.",
        ],
      ],
    },
    {
      slug: "stability",
      title: "Price Stability and Economic Resilience Act",
      description:
        "Sets the mandate for price stability, supply buffers and counter-cyclical fiscal tools.",
      category: "economy",
      baselineLevel: 2,
      unitCost: 0.003,
      levels: [
        [
          "No Buffer Mandate",
          "Government keeps no price or supply reserve beyond ordinary cash management.",
        ],
        ["Emergency Reserves", "A small grain and fuel reserve covers short interruptions."],
        [
          "Stability Mandate",
          "The Central Bank and Finance Ministry share a defined inflation and reserve target.",
        ],
        [
          "Automatic Stabilisers",
          "Unemployment insurance and reserve funds expand automatically in a downturn.",
        ],
        [
          "Full Resilience System",
          "Strategic reserves, counter-cyclical funds and price monitoring cover every province.",
        ],
      ],
    },
    {
      slug: "productivity",
      title: "Productivity and Private Investment Act",
      description:
        "Sets the national approach to business investment, commercial research and capital spending.",
      category: "economy",
      baselineLevel: 2,
      unitCost: 0.005,
      levels: [
        [
          "No National Support",
          "Investment relies on firms and credit markets with no public programme.",
        ],
        ["Capital Allowances", "Modest tax allowances reward new machinery and equipment."],
        [
          "Investment Promotion",
          "A national innovation agency co-funds research and regional investment.",
        ],
        [
          "Industrial Investment Bank",
          "A public development bank finances long-term capital and technology projects.",
        ],
        [
          "National Growth Compact",
          "Government, banks and industry share a binding national investment target.",
        ],
      ],
    },
    {
      slug: "fiscal",
      title: "Fiscal Responsibility and Tax Administration Act",
      description:
        "Sets the budget rules, debt ceiling and administrative capacity of the national tax service.",
      category: "economy",
      baselineLevel: 2,
      unitCost: 0.003,
      levels: [
        ["No Fiscal Rule", "Budgets are set year to year with no statutory debt or balance rule."],
        ["Debt Ceiling", "The Assembly fixes a debt ceiling and a simple annual balance target."],
        [
          "Medium-Term Framework",
          "A rolling three-year framework publishes costed borrowing and repayment plans.",
        ],
        [
          "Stabilising Rule",
          "An independent fiscal council certifies targets and automatic corrections apply.",
        ],
        [
          "Constitutional Budget Rule",
          "Structural balance and debt limits are entrenched and enforced by the Court.",
        ],
      ],
    },
    {
      slug: "competition",
      title: "Competition and Consumer Protection Act",
      description: "Sets the standards for competition, merger review and unfair trade practices.",
      category: "economy",
      baselineLevel: 3,
      unitCost: 0.002,
      levels: [
        ["No Enforcement", "No public authority reviews mergers or cartel conduct."],
        ["Case-by-Case Review", "A weak commission investigates only clear abuse on complaint."],
        [
          "Active Enforcement",
          "Mergers over a share threshold are reviewed and cartels are fined.",
        ],
        [
          "Structural Enforcement",
          "Government can order divestment and block dominance in essential markets.",
        ],
        [
          "Open Markets Charter",
          "Strict dominance limits, consumer rights and public interest tests apply.",
        ],
      ],
    },
  ] satisfies TerProgramSpec[]),
].map((spec) => buildPrimaryLaw(spec.category, spec));

export const TER_PRIMARY_EDUCATION_LAWS: PoliticalLaw[] = [
  ...([
    {
      slug: "universalSchooling",
      title: "Universal Public Schooling Act",
      description:
        "Sets national funding, access and standards for public primary and secondary schools.",
      category: "education",
      baselineLevel: 3,
      unitCost: 0.02,
      levels: [
        ["Private Schooling Only", "The state does not fund or operate schools."],
        ["Fee Schools", "Public grants cover only part of school costs and fees remain."],
        [
          "Universal Free Schooling",
          "Public schools are free and open to every child in the province.",
        ],
        [
          "Extended Public Schooling",
          "Full-day schools, meals and transport are provided nationally.",
        ],
        [
          "Integrated Learning System",
          "Public schools, health clinics and community learning centres share one system.",
        ],
      ],
    },
    {
      slug: "teacherCorps",
      title: "Teaching Profession and School Staffing Act",
      description: "Sets teacher pay, training, licensing and the national supply of school staff.",
      category: "education",
      baselineLevel: 2,
      unitCost: 0.012,
      levels: [
        ["Unregulated Teaching", "Schools hire unlicensed staff and pay is set locally."],
        ["Basic Licensing", "A teaching certificate and minimum pay scale exist."],
        ["National Teacher Scale", "Pay is negotiated nationally and posts are allocated by need."],
        [
          "Teacher Development Corps",
          "Accelerated training, housing support and rural incentives recruit teachers.",
        ],
        [
          "Professional Teaching Council",
          "Teachers set standards through an elected council with advanced career pay.",
        ],
      ],
    },
    {
      slug: "adultSkills",
      title: "Vocational Training and Adult Skills Act",
      description: "Sets apprenticeships, retraining leave and public funding for adult learning.",
      category: "education",
      baselineLevel: 2,
      unitCost: 0.004,
      levels: [
        ["No Public Programme", "Adult training is offered only by employers and private schools."],
        [
          "Apprenticeship Grants",
          "Small grants support registered apprenticeships in selected trades.",
        ],
        [
          "National Skills Fund",
          "Employers and workers can draw on a shared levy for certified training.",
        ],
        [
          "Retraining Entitlement",
          "Every adult has a funded right to retrain and keep income support while studying.",
        ],
        [
          "Lifelong Learning Account",
          "Every citizen holds a public learning account for courses and certifications.",
        ],
      ],
    },
    {
      slug: "attainment",
      title: "Educational Attainment and Literacy Act",
      description:
        "Sets literacy targets, school completion support and second-chance qualifications.",
      category: "education",
      baselineLevel: 2,
      unitCost: 0.005,
      levels: [
        ["No National Targets", "Completion and literacy are left to individual schools."],
        ["Measured Outcomes", "Schools report dropout and reading results to the province."],
        [
          "Completion Strategy",
          "National targets, tutoring and attendance support raise school completion.",
        ],
        [
          "Second-Chance Schools",
          "Free second-chance colleges award recognised diplomas at any age.",
        ],
        [
          "Learning Guarantee",
          "Every pupil stays in education until a recognised qualification is earned.",
        ],
      ],
    },
    {
      slug: "research",
      title: "Scientific Research and University Funding Act",
      description:
        "Sets public funding for universities, research councils and laboratory infrastructure.",
      category: "education",
      baselineLevel: 2,
      unitCost: 0.006,
      levels: [
        [
          "No Research Funding",
          "Universities and laboratories rely only on private donors and fees.",
        ],
        ["Small Research Grants", "A modest national fund supports individual scholars."],
        [
          "Research Council",
          "A statutory council awards competitive grants and pays for shared laboratories.",
        ],
        [
          "National Research Base",
          "Universities receive core funding for priority fields and regional science centres.",
        ],
        [
          "Networks of Excellence",
          "Large national institutes link universities and industry in every province.",
        ],
      ],
    },
    {
      slug: "standards",
      title: "School Standards and Inspection Act",
      description: "Sets curriculum standards, inspection and the reporting duties of schools.",
      category: "education",
      baselineLevel: 2,
      unitCost: 0.003,
      levels: [
        ["No Inspection", "Schools set their own curriculum with no public inspection."],
        ["Basic Registration", "Schools must register and meet minimum safety rules."],
        ["National Curriculum", "A national curriculum and regular school inspections apply."],
        [
          "Outcome League Reports",
          "Inspection results and value-added measures are published by school.",
        ],
        [
          "Independent Standards Board",
          "An independent board sets core standards and audits every school.",
        ],
      ],
    },
    {
      slug: "choice",
      title: "School Choice and Independent Schools Act",
      description:
        "Sets the rules for independent schools, enrolment lotteries and portable public funding.",
      category: "education",
      baselineLevel: 1,
      unitCost: 0.002,
      levels: [
        ["Public Monopoly", "Independent schools are not authorised."],
        [
          "Limited Licences",
          "A small number of independent schools may operate without public funding.",
        ],
        [
          "Public Grants for Choice",
          "Approved independent schools receive a per-pupil grant and must meet open admission.",
        ],
        [
          "Parent Choice Vouchers",
          "Families receive a portability grant usable at any approved school.",
        ],
        ["Open Education Market", "Any accredited school competes equally for per-pupil funding."],
      ],
    },
  ] satisfies TerProgramSpec[]),
].map((spec) => buildPrimaryLaw(spec.category, spec));

export const TER_PRIMARY_HEALTH_LAWS: PoliticalLaw[] = [
  ...([
    {
      slug: "universalCare",
      title: "Public Health Coverage and Safety Net Act",
      description:
        "Sets who receives public health cover and how the national safety net is funded.",
      category: "health",
      baselineLevel: 3,
      unitCost: 0.03,
      levels: [
        ["No Public Coverage", "Healthcare is purchased privately with no public safety net."],
        ["Emergency Cover", "Public clinics treat urgent cases only."],
        [
          "Universal Public Cover",
          "Every resident can use public hospitals and clinics without charge.",
        ],
        [
          "Comprehensive Cover",
          "Dental, vision, maternity and mental health care are included in public cover.",
        ],
        [
          "Single Public Plan",
          "One public plan covers all medically needed care and ends private insurance for basic care.",
        ],
      ],
    },
    {
      slug: "socialInsurance",
      title: "Pensions and Social Insurance Act",
      description:
        "Sets contribution rates, pension levels and the guarantees behind national social insurance.",
      category: "health",
      baselineLevel: 3,
      unitCost: 0.03,
      levels: [
        ["No State Pension", "Old-age income is left to personal savings and family support."],
        ["Basic Pension", "A flat means-tested pension is paid to the poorest older residents."],
        [
          "Contributory Pension",
          "Employees and employers pay into a public pension with a defined basic benefit.",
        ],
        [
          "Adequate Universal Pension",
          "A higher universal pension is topped up by contributions and includes survivors' cover.",
        ],
        [
          "Social Insurance Guarantee",
          "Public insurance covers old age, disability, survivors and care with a guaranteed living income.",
        ],
      ],
    },
    {
      slug: "prevention",
      title: "Preventive Care and Community Health Act",
      description: "Sets funding for vaccination, screening, clean water and community clinics.",
      category: "health",
      baselineLevel: 2,
      unitCost: 0.006,
      levels: [
        ["No Public Programme", "Prevention relies on private clinics and individual choice."],
        [
          "Vaccination Drives",
          "Public campaigns cover childhood vaccines and basic hygiene advice.",
        ],
        [
          "Community Clinics",
          "Local clinics offer screening, maternal care and vaccination in every province.",
        ],
        [
          "National Prevention Service",
          "Free annual checks, clean-water inspection and workplace health visits are provided.",
        ],
        [
          "Public Health Guarantee",
          "Agencies track outbreaks and fund community health teams in every district.",
        ],
      ],
    },
    {
      slug: "outcomes",
      title: "Population Health Outcomes Act",
      description:
        "Sets national waiting-time guarantees, hospital capacity and health outcome targets.",
      category: "health",
      baselineLevel: 2,
      unitCost: 0.015,
      levels: [
        ["No Targets", "Hospitals manage waits and outcomes without public standards."],
        ["Reporting Only", "Provinces publish waiting times and mortality data."],
        ["Guaranteed Access", "Legal maximum waiting times apply for surgery and emergency care."],
        ["Outcome Contracts", "Hospitals are paid against recovery and survival targets."],
        [
          "Health Outcomes Mission",
          "A national mission targets life expectancy and regional health gaps.",
        ],
      ],
    },
    {
      slug: "responsibility",
      title: "Personal Responsibility and Cost Sharing Act",
      description:
        "Sets patient charges, co-payments and individual responsibility requirements for care.",
      category: "health",
      baselineLevel: 1,
      unitCost: 0.003,
      levels: [
        ["No Charges", "Public care is free at the point of use with no co-payment."],
        ["Nominal Fees", "A small fee applies for non-urgent visits and prescriptions."],
        [
          "Income-Scaled Co-Pays",
          "Patients share a modest, income-scaled part of the cost of care.",
        ],
        [
          "Health Savings Accounts",
          "Residents hold personal health accounts used to pay for routine care.",
        ],
        [
          "Individual Coverage Mandate",
          "Residents must buy cover or pay a levy, with subsidies for low incomes.",
        ],
      ],
    },
    {
      slug: "providerChoice",
      title: "Private Coverage Quality and Choice Act",
      description: "Sets the role of private hospitals and insurers in the national health system.",
      category: "health",
      baselineLevel: 1,
      unitCost: 0.004,
      levels: [
        ["Public Monopoly", "Private hospitals and insurers are not permitted."],
        [
          "Licensed Private Clinics",
          "Private clinics may provide services outside the public plan.",
        ],
        [
          "Dual Practice",
          "Consultants may work privately and private insurers sell supplemental cover.",
        ],
        ["Competing Insurers", "Approved insurers compete to provide the basic benefit package."],
        [
          "Choice and Portability",
          "Residents direct public subsidies to any approved insurer or provider.",
        ],
      ],
    },
    {
      slug: "systemEfficiency",
      title: "Healthcare Efficiency and Innovation Act",
      description: "Sets purchasing rules, digital records and incentives for efficient care.",
      category: "health",
      baselineLevel: 2,
      unitCost: 0.005,
      levels: [
        ["No National Rules", "Hospitals buy independently with no shared standards."],
        ["Shared Procurement", "Public hospitals join a national purchasing panel."],
        ["Digital Records", "A national medical record and generic prescribing policy apply."],
        ["Value-Based Purchasing", "Payments follow treatment outcomes and integrated care teams."],
        [
          "Integrated Health System",
          "One digital record, pooled purchasing and public labs serve all providers.",
        ],
      ],
    },
  ] satisfies TerProgramSpec[]),
].map((spec) => buildPrimaryLaw(spec.category, spec));
