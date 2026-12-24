import type { PoliticalLaw } from "@/lib/politicalLegislation/types";
import { buildPrimaryLaw, type TerProgramSpec } from "./terLawSpec";

/** Terena primary law subjects: society, government and defence. */
export const TER_PRIMARY_SOCIETY_LAWS: PoliticalLaw[] = [
  ...([
    {
      slug: "integration",
      title: "Civil Rights and Integration Act",
      description: "Sets equal treatment duties, language support and local integration services.",
      category: "society",
      baselineLevel: 2,
      unitCost: 0.004,
      levels: [
        ["No Equality Law", "Public services may treat residents differently by origin or belief."],
        [
          "Basic Equality Duty",
          "Public bodies must publish an equality policy and accept complaints.",
        ],
        [
          "Integration Programme",
          "Funded language classes and local welcome services support new residents.",
        ],
        [
          "Strong Equality Code",
          "An equality commission investigates discrimination across public and private services.",
        ],
        [
          "Charter of Equal Citizenship",
          "Strict anti-discrimination law and funded integration apply everywhere.",
        ],
      ],
    },
    {
      slug: "womensOpportunity",
      title: "Women's Opportunity and Family Support Act",
      description: "Sets parental leave, childcare support and pay transparency rules.",
      category: "society",
      baselineLevel: 2,
      unitCost: 0.005,
      levels: [
        ["No Family Policy", "Leave, childcare and pay reporting are left to employers."],
        ["Maternity Leave", "A short paid maternity leave applies to employees."],
        [
          "Shared Parental Leave",
          "Paid leave for both parents and a childcare subsidy are provided.",
        ],
        ["Pay Transparency", "Employers must publish pay gaps and provide funded childcare."],
        [
          "Equal Opportunity Guarantee",
          "Generous shared leave, universal childcare and pay audits apply nationally.",
        ],
      ],
    },
    {
      slug: "socialMobility",
      title: "Social Mobility and Community Opportunity Act",
      description: "Sets support for children from poor households and struggling towns.",
      category: "society",
      baselineLevel: 2,
      unitCost: 0.006,
      levels: [
        ["No Programme", "Life chances follow family income without public action."],
        ["Area Grants", "Small grants support community centres in the poorest areas."],
        ["Opportunity Fund", "A national fund backs tutoring, mentoring and local jobs."],
        [
          "Birth-to-Work Guarantee",
          "Health visits, childcare and job coaching follow children from birth to work.",
        ],
        [
          "Open Society Mission",
          "A statutory mission closes regional gaps in income and schooling.",
        ],
      ],
    },
    {
      slug: "demography",
      title: "Demographic Balance and Family Policy Act",
      description:
        "Sets child benefits, parental payments and immigration levers that shape population.",
      category: "society",
      baselineLevel: 2,
      unitCost: 0.006,
      levels: [
        ["No Population Policy", "No public payments or targets address birth rates."],
        ["Child Allowance", "A modest child benefit is paid to low-income families."],
        ["Family Payment", "A universal child payment and parent bonus support birth rates."],
        [
          "Parental Wage",
          "Paid parental leave and housing priority for larger families are provided.",
        ],
        [
          "Population Strategy",
          "A funded plan combines child payments, housing and managed immigration.",
        ],
      ],
    },
    {
      slug: "civicLife",
      title: "Civic Associations and Community Life Act",
      description:
        "Sets registration, grants and protections for clubs, charities and local groups.",
      category: "society",
      baselineLevel: 2,
      unitCost: 0.003,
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
      slug: "familyStability",
      title: "Family Stability and Child Wellbeing Act",
      description: "Sets relationship support, child protection and family mediation services.",
      category: "society",
      baselineLevel: 2,
      unitCost: 0.006,
      levels: [
        ["No Family Service", "Family disputes go straight to the courts."],
        ["Court Mediation", "Couples must try mediation before a separation hearing."],
        [
          "Family Support Service",
          "Counselling and child protection teams work in every province.",
        ],
        [
          "Early Family Support",
          "Health visitors and parenting programmes support families at home.",
        ],
        [
          "Child Wellbeing Guarantee",
          "Every child has a named support worker and a statutory wellbeing plan.",
        ],
      ],
    },
    {
      slug: "tradition",
      title: "Religious Institutions and Traditional Heritage Act",
      description:
        "Sets state support for religious bodies, heritage sites and traditional observances.",
      category: "society",
      baselineLevel: 1,
      unitCost: 0.002,
      levels: [
        ["Strict Separation", "No public funds or privileges go to religious bodies."],
        ["Heritage Register", "Protected sites and listed customs receive maintenance grants."],
        [
          "Registered Institutions",
          "Recognised religious bodies may apply for social service grants.",
        ],
        [
          "Public Observance",
          "National ceremonies receive state support and church schools share funding.",
        ],
        [
          "Established Traditions",
          "Recognised faiths hold a formal public role and funded institutions.",
        ],
      ],
    },
  ] satisfies TerProgramSpec[]),
].map((spec) => buildPrimaryLaw(spec.category, spec));

export const TER_PRIMARY_GOVERNANCE_LAWS: PoliticalLaw[] = [
  ...([
    {
      slug: "participation",
      title: "Voting Access and Popular Participation Act",
      description: "Sets registration, election-day access and consultations for citizens.",
      category: "governance",
      baselineLevel: 2,
      unitCost: 0.003,
      levels: [
        ["Restricted Franchise", "Registration is local, costly and excludes many residents."],
        ["Basic Register", "A national register opens at election offices."],
        ["Automatic Registration", "Voters are registered from civil records and may vote early."],
        [
          "Civic Participation Act",
          "Election day is a public holiday and citizens' assemblies advise the Assembly.",
        ],
        [
          "Open Democracy",
          "Weekend voting, automatic registration and binding local referendums apply.",
        ],
      ],
    },
    {
      slug: "openness",
      title: "Freedom of Information and Press Freedom Act",
      description: "Sets public records access, whistleblower protection and media independence.",
      category: "governance",
      baselineLevel: 2,
      unitCost: 0.002,
      levels: [
        [
          "Official Secrecy",
          "Government records are closed by default and reporters face licensing.",
        ],
        ["Open Records", "Citizens may request public records from ministries."],
        ["Right to Know", "A freedom of information commissioner enforces release deadlines."],
        [
          "Open Government Charter",
          "All spending and cabinet papers are published and whistleblowers are protected.",
        ],
        [
          "Press and Information Guarantee",
          "Constitutional protection ensures public broadcasting and citizen access to data.",
        ],
      ],
    },
    {
      slug: "localAutonomy",
      title: "Provincial Autonomy and Local Government Act",
      description:
        "Sets the powers, revenues and boundaries of Terena's provinces and local councils.",
      category: "governance",
      baselineLevel: 2,
      unitCost: 0.004,
      levels: [
        ["Central Control", "Ministers appoint provincial governors and councils."],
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
      slug: "integrity",
      title: "Corruption Control and State Capacity Act",
      description:
        "Sets asset declarations, public procurement audits and anti-corruption enforcement.",
      category: "governance",
      baselineLevel: 2,
      unitCost: 0.004,
      levels: [
        ["No Integrity Rules", "Officials face no disclosure or audit requirements."],
        ["Declaration Register", "Ministers and senior officials file asset declarations."],
        [
          "National Anti-Corruption Office",
          "An independent office audits procurement and investigates abuse.",
        ],
        [
          "Open Contracting",
          "Every public contract is published and awarded through an open portal.",
        ],
        [
          "Integrity Commission",
          "A commission may prosecute officials and seize unexplained assets.",
        ],
      ],
    },
    {
      slug: "administration",
      title: "Public Administration and Civil Service Act",
      description: "Sets civil service recruitment, pay and the delivery of national services.",
      category: "governance",
      baselineLevel: 2,
      unitCost: 0.008,
      levels: [
        ["Patronage Offices", "Ministers hire staff directly and services vary by province."],
        ["Basic Civil Service", "A small permanent service handles national taxes and records."],
        [
          "Merit Civil Service",
          "Open recruitment, national pay scales and service standards apply.",
        ],
        [
          "Digital Government",
          "Online services and a one-stop citizen portal cover national services.",
        ],
        [
          "High-Capacity State",
          "A funded professional service delivers national standards in every district.",
        ],
      ],
    },
    {
      slug: "decisiveness",
      title: "Executive Decision and Fast-Track Authority Act",
      description: "Sets decree powers, fast-track approvals and emergency executive authority.",
      category: "governance",
      baselineLevel: 2,
      unitCost: 0.003,
      levels: [
        ["Assembly Only", "Ministers cannot issue regulations without a new statute."],
        ["Limited Decrees", "The President may issue urgent regulations with Assembly review."],
        [
          "Executive Regulations",
          "Ministers issue binding regulations within a published budget envelope.",
        ],
        [
          "Fast-Track Powers",
          "Major projects can proceed after public consultation and a cabinet decision.",
        ],
        [
          "Decree Authority",
          "The President may govern by decree for a limited period on priority matters.",
        ],
      ],
    },
    {
      slug: "centralAuthority",
      title: "National Unity and Intergovernmental Authority Act",
      description:
        "Sets national standards, emergency direction and the balance between the Republic and provinces.",
      category: "governance",
      baselineLevel: 2,
      unitCost: 0.004,
      levels: [
        ["Loose Federation", "Provinces may ignore national policy and keep their own borders."],
        [
          "Framework Coordination",
          "Ministers convene provincial councils and set voluntary standards.",
        ],
        [
          "National Standards Act",
          "The Assembly sets binding national standards in shared fields.",
        ],
        [
          "Emergency Directive Power",
          "The President may direct provincial agencies during an emergency.",
        ],
        [
          "Unitary Authority",
          "National law overrides provincial law and governors answer to the President.",
        ],
      ],
    },
  ] satisfies TerProgramSpec[]),
].map((spec) => buildPrimaryLaw(spec.category, spec));

export const TER_PRIMARY_DEFENCE_LAWS: PoliticalLaw[] = [
  ...([
    {
      slug: "diplomacy",
      title: "Diplomacy and Foreign Service Act",
      description: "Sets the foreign service, embassy network and treaty negotiation capacity.",
      category: "defense",
      baselineLevel: 2,
      unitCost: 0.004,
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
      slug: "institutions",
      title: "Treaty Ratification and International Institutions Act",
      description: "Sets how Terena negotiates, ratifies and joins international agreements.",
      category: "defense",
      baselineLevel: 2,
      unitCost: 0.004,
      levels: [
        ["No Commitments", "Terena joins no international agreements."],
        ["Case-by-Case Treaties", "The Assembly approves individual trade and security treaties."],
        [
          "Standing Treaty Framework",
          "Binding rules govern ratification, reporting and treaty review.",
        ],
        [
          "International Court Participation",
          "Terena accepts international court jurisdiction and monitoring.",
        ],
        ["Supranational Integration", "Terena delegates defined powers to regional institutions."],
      ],
    },
    {
      slug: "softPower",
      title: "Cultural and Development Diplomacy Act",
      description: "Sets funding for language institutes, development aid and cultural exchange.",
      category: "defense",
      baselineLevel: 2,
      unitCost: 0.004,
      levels: [
        ["No Public Diplomacy", "Cultural exchange is entirely private."],
        ["Cultural Grants", "Small grants support language teaching and student exchanges."],
        [
          "National Cultural Institute",
          "Funded centres promote Terena language and culture abroad.",
        ],
        [
          "Development Partnership Fund",
          "A substantial aid and scholarship programme runs in partner countries.",
        ],
        [
          "Global Cultural Mission",
          "A large foundation funds institutes, aid and broadcasting worldwide.",
        ],
      ],
    },
    {
      slug: "security",
      title: "National Security and Intelligence Oversight Act",
      description: "Sets intelligence services, domestic security powers and judicial oversight.",
      category: "defense",
      baselineLevel: 2,
      unitCost: 0.008,
      levels: [
        ["No Security Service", "No standing intelligence service exists."],
        [
          "Basic Intelligence Office",
          "A small office reports to the President with limited powers.",
        ],
        [
          "Joint Security Council",
          "Police and military intelligence share a council and a warrant process.",
        ],
        ["Oversight Commission", "An independent commission reviews warrants and intercepts."],
        [
          "Chartered Security Service",
          "A statutory service with strict judicial warrants and public reporting.",
        ],
      ],
    },
    {
      slug: "defenseIndustry",
      title: "Defence Industry and Procurement Act",
      description: "Sets military procurement, domestic industry support and equipment standards.",
      category: "defense",
      baselineLevel: 2,
      unitCost: 0.01,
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
      slug: "armedForces",
      title: "Armed Forces and Defence Readiness Act",
      description: "Sets the size, pay and readiness of Terena's armed forces.",
      category: "defense",
      baselineLevel: 2,
      unitCost: 0.02,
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
      slug: "projection",
      title: "Overseas Deployment and Maritime Presence Act",
      description: "Sets the mandate and funding for foreign deployments and naval reach.",
      category: "defense",
      baselineLevel: 1,
      unitCost: 0.006,
      levels: [
        ["No Deployments", "The armed forces never serve outside national territory."],
        [
          "Peacekeeping Only",
          "Small contingents join UN peacekeeping missions with Assembly approval.",
        ],
        ["Regional Presence", "A naval squadron and brigade can patrol the region."],
        ["Blue-Water Navy", "A funded navy and expeditionary forces operate beyond the region."],
        [
          "Global Power Projection",
          "Carrier groups and bases give Terena a global military reach.",
        ],
      ],
    },
  ] satisfies TerProgramSpec[]),
].map((spec) => buildPrimaryLaw(spec.category, spec));
