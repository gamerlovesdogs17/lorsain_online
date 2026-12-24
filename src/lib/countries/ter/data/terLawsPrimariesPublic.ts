import type { PoliticalLaw } from "@/lib/politicalLegislation/types";
import { buildPrimaryLaw, type TerProgramSpec } from "./terLawSpec";

/** Terena primary law subjects: infrastructure, justice and environment. */
export const TER_PRIMARY_INFRASTRUCTURE_LAWS: PoliticalLaw[] = [
  ...([
    {
      slug: "publicHousing",
      title: "Public Housing and Rent Protection Act",
      description: "Sets public housing construction, rent limits and security of tenure.",
      category: "infrastructure",
      baselineLevel: 2,
      unitCost: 0.006,
      levels: [
        ["No Housing Role", "Housing is supplied entirely by private landlords and builders."],
        ["Rent Register", "Landlords must register tenancies and give minimum notice."],
        ["Public Housing Programme", "Provinces build social housing and rent rises are capped."],
        ["Mixed-Income Estates", "Public and cooperative housing is built in every large town."],
        ["Housing as a Right", "A statutory duty guarantees suitable housing for every resident."],
      ],
    },
    {
      slug: "transit",
      title: "Public Transit and Rail Investment Act",
      description:
        "Sets national funding for buses, commuter rail and intercity passenger services.",
      category: "infrastructure",
      baselineLevel: 2,
      unitCost: 0.008,
      levels: [
        ["No Public Transport", "Transit is left to private operators and informal routes."],
        ["Selected Services", "Grants keep a few loss-making rural routes open."],
        [
          "National Transit Fund",
          "Provinces receive stable funding for bus and regional rail services.",
        ],
        [
          "Frequent Network",
          "Major corridors run frequent electric services with one national ticket.",
        ],
        [
          "Free Public Transit",
          "Local public transport is free at the point of use, funded nationally.",
        ],
      ],
    },
    {
      slug: "utilities",
      title: "Universal Utility and Communications Act",
      description: "Sets guaranteed access to power, water and broadband across all provinces.",
      category: "infrastructure",
      baselineLevel: 2,
      unitCost: 0.006,
      levels: [
        ["No Access Duty", "Utility access follows commercial demand alone."],
        ["Licence Conditions", "Utility licences require service in towns above a size threshold."],
        ["Universal Service Fund", "Surcharges fund connections for rural and poor households."],
        [
          "Public Wholesale Grid",
          "A public grid and open wholesale market carry power and data to every district.",
        ],
        [
          "Household Utility Guarantee",
          "Every household holds a guaranteed lifeline supply of water, power and broadband.",
        ],
      ],
    },
    {
      slug: "condition",
      title: "Infrastructure Maintenance and Reliability Act",
      description:
        "Sets inspection, maintenance funding and reliability standards for public works.",
      category: "infrastructure",
      baselineLevel: 2,
      unitCost: 0.01,
      levels: [
        ["Deferred Maintenance", "Repairs happen only after a failure."],
        ["Annual Inspection", "Bridge and water inspections publish safety reports."],
        [
          "National Maintenance Fund",
          "Ring-fenced funding keeps roads, dams and water mains in good repair.",
        ],
        [
          "Asset Management Standard",
          "A public register tracks every asset and sets repair deadlines.",
        ],
        [
          "Resilient Infrastructure Obligation",
          "All networks must meet redundancy and climate resilience standards.",
        ],
      ],
    },
    {
      slug: "highways",
      title: "Highway Network and Freight Logistics Act",
      description: "Sets national road building, freight corridors and trucking rules.",
      category: "infrastructure",
      baselineLevel: 2,
      unitCost: 0.008,
      levels: [
        ["Local Roads Only", "No national road programme exists."],
        ["Trunk Road Authority", "A public agency maintains the principal intercity roads."],
        ["National Motorway Plan", "A funded plan completes the main freight corridors."],
        [
          "Priority Freight Network",
          "Dedicated freight lanes and rail links connect ports and inland hubs.",
        ],
        [
          "Integrated Logistics System",
          "Road, rail and port timetables share one public logistics authority.",
        ],
      ],
    },
    {
      slug: "ownership",
      title: "Homeownership and Land Development Act",
      description: "Sets support for home buyers, land assembly and private development.",
      category: "infrastructure",
      baselineLevel: 2,
      unitCost: 0.004,
      levels: [
        ["No Market Intervention", "Land and housing markets operate without public support."],
        ["Buyer Incentives", "A limited tax allowance helps first-time buyers save a deposit."],
        [
          "Public Land Bank",
          "Government assembles serviced land and sells plots for construction.",
        ],
        [
          "Mixed Housing Trust",
          "A housing trust co-invests with builders and housing cooperatives.",
        ],
        [
          "Land Value Partnership",
          "Public land is leased under long-term partnerships that share gains with the public.",
        ],
      ],
    },
    {
      slug: "development",
      title: "Planning and Regional Development Act",
      description: "Sets provincial planning powers, building permits and development zones.",
      category: "infrastructure",
      baselineLevel: 1,
      unitCost: 0.004,
      levels: [
        ["Local Veto", "Parish councils can block any new construction."],
        ["Zoning Rules", "Provincial plans set fixed land-use zones."],
        ["Growth Boundaries", "Regions designate compact growth areas with faster permits."],
        [
          "Development Corporations",
          "Public development corporations plan and service new districts.",
        ],
        [
          "New Towns Programme",
          "National new towns and relocation incentives balance the province economies.",
        ],
      ],
    },
  ] satisfies TerProgramSpec[]),
].map((spec) => buildPrimaryLaw(spec.category, spec));

export const TER_PRIMARY_ORDER_LAWS: PoliticalLaw[] = [
  ...([
    {
      slug: "dueProcess",
      title: "Policing Powers and Due Process Act",
      description: "Sets police search powers, detention limits and safeguards for suspects.",
      category: "order",
      baselineLevel: 2,
      unitCost: 0.004,
      levels: [
        [
          "Broad Discretion",
          "Police may stop and detain at their own discretion with little review.",
        ],
        ["Warrant Rules", "Searches need a warrant and detention is reviewed by a magistrate."],
        [
          "Charter Safeguards",
          "Detainees receive legal advice promptly and stop powers are recorded.",
        ],
        [
          "Strict Warrant Regime",
          "Serious stops need prior judicial approval and all records are auditable.",
        ],
        [
          "Rights-Based Policing",
          "Independent commissioners review every stop and detention power.",
        ],
      ],
    },
    {
      slug: "legalAid",
      title: "Legal Aid and Equal Justice Act",
      description: "Sets public funding for lawyers and representation for people who cannot pay.",
      category: "order",
      baselineLevel: 2,
      unitCost: 0.003,
      levels: [
        ["No Legal Aid", "Defendants pay for their own legal advice."],
        [
          "Criminal Duty Counsel",
          "A public defender is appointed only for serious criminal charges.",
        ],
        [
          "Means-Tested Legal Aid",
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
      slug: "communityTrust",
      title: "Community Policing and Civilian Oversight Act",
      description: "Sets local policing councils, complaints handling and community liaison.",
      category: "order",
      baselineLevel: 2,
      unitCost: 0.005,
      levels: [
        ["No Oversight", "Police run without local councils or complaint records."],
        ["Complaints Office", "An internal office records and investigates public complaints."],
        [
          "Provincial Police Boards",
          "Elected provincial boards set local priorities and monitor complaints.",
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
      slug: "safety",
      title: "Crime Prevention and Public Safety Act",
      description: "Sets funding for crime prevention, victim support and safe public spaces.",
      category: "order",
      baselineLevel: 2,
      unitCost: 0.012,
      levels: [
        ["No Prevention Fund", "Public safety relies on reaction to reported crime."],
        [
          "Local Safety Grants",
          "Small grants fund lighting and youth programmes in high-crime districts.",
        ],
        [
          "National Prevention Programme",
          "Provinces fund youth work, victim support and street lighting on a shared formula.",
        ],
        [
          "Safe Communities Fund",
          "Anti-violence units and neighbourhood wardens operate in every large town.",
        ],
        [
          "Public Safety Mission",
          "A national mission targets the worst crime hotspots with local partnerships.",
        ],
      ],
    },
    {
      slug: "courts",
      title: "Courts and Case Resolution Act",
      description: "Sets court capacity, judicial appointments and waiting-time targets.",
      category: "order",
      baselineLevel: 2,
      unitCost: 0.006,
      levels: [
        ["Underfunded Courts", "Courts sit part time and cases wait for years."],
        [
          "Basic Court Staffing",
          "Provincial courts hold regular sessions with a small clerk staff.",
        ],
        [
          "National Case Targets",
          "Funded judges and case managers must hear cases within a set time.",
        ],
        [
          "Modern Case Management",
          "Digital filing and mediation cut delays across civil and criminal courts.",
        ],
        [
          "Full Access to Justice",
          "A funded court in every district meets strict resolution deadlines.",
        ],
      ],
    },
    {
      slug: "policeStrength",
      title: "National Police Service Act",
      description: "Sets police numbers, pay, equipment and national enforcement priorities.",
      category: "order",
      baselineLevel: 2,
      unitCost: 0.012,
      levels: [
        ["Minimal Force", "Only a small gendarmerie exists for serious crimes."],
        ["Provincial Police", "Provinces maintain small forces with basic equipment."],
        ["National Police Expansion", "A funded national recruitment plan raises police numbers."],
        [
          "Professional Police Service",
          "Higher pay, training and forensic labs support a career police service.",
        ],
        [
          "Dense Enforcement Network",
          "A large national force with local stations covers all districts.",
        ],
      ],
    },
    {
      slug: "deterrence",
      title: "Sentencing and Penal Reform Act",
      description: "Sets statutory sentences, parole rules and prison conditions.",
      category: "order",
      baselineLevel: 2,
      unitCost: 0.008,
      levels: [
        ["No Statutory Code", "Judges set sentences without limits and parole is rarely granted."],
        ["Fixed Penalties", "Minimum sentences apply for serious offences with limited review."],
        [
          "Structured Sentencing",
          "A sentencing council issues guidelines and funded rehabilitation applies.",
        ],
        [
          "Rehabilitation Focus",
          "Community sentences and early parole are favoured for non-violent crimes.",
        ],
        [
          "Restorative Justice Code",
          "Restorative panels and mandatory legal review replace most prison terms.",
        ],
      ],
    },
  ] satisfies TerProgramSpec[]),
].map((spec) => buildPrimaryLaw(spec.category, spec));

export const TER_PRIMARY_ENVIRONMENT_LAWS: PoliticalLaw[] = [
  ...([
    {
      slug: "conservation",
      title: "Conservation and Pollution Control Act",
      description: "Sets national pollution limits, protected areas and clean-up duties.",
      category: "environment",
      baselineLevel: 2,
      unitCost: 0.005,
      levels: [
        ["No Pollution Limits", "Polluters face no statutory limits or clean-up duties."],
        ["Basic Standards", "Licences set modest discharge limits for large plants."],
        [
          "National Clean-Up Rules",
          "Fines and remediation duties apply nationally, with protected river basins.",
        ],
        [
          "Strict Environmental Code",
          "Independent inspectors enforce emission caps and habitat protection.",
        ],
        [
          "Ecological Restoration Programme",
          "A funded national plan restores polluted land and water.",
        ],
      ],
    },
    {
      slug: "stewardship",
      title: "Public Lands and Water Stewardship Act",
      description: "Sets management of national forests, rivers and public land.",
      category: "environment",
      baselineLevel: 2,
      unitCost: 0.005,
      levels: [
        ["Open Access", "Public land is open to any commercial use."],
        ["Basic Reserves", "A small ranger service protects designated forests and water sources."],
        [
          "National Stewardship Trust",
          "A statutory trust manages public land and water for long-term yield.",
        ],
        ["Catchment Boards", "Elected catchment boards plan water and forest use by river basin."],
        [
          "Public Trust in Perpetuity",
          "Public lands and water are held in trust and cannot be privatised.",
        ],
      ],
    },
    {
      slug: "urbanAir",
      title: "Clean Air and Urban Environment Act",
      description: "Sets air quality standards, traffic limits and urban green space rules.",
      category: "environment",
      baselineLevel: 2,
      unitCost: 0.004,
      levels: [
        ["No Air Standards", "Air quality is not monitored or regulated."],
        ["Monitoring Network", "Provincial stations publish air quality data."],
        [
          "National Air Standards",
          "Clean air standards apply and dirty vehicles may be restricted.",
        ],
        [
          "Low-Emission Zones",
          "City centres charge high-polluting vehicles and fund electric fleets.",
        ],
        [
          "Clean Air Guarantee",
          "A statutory right to clean air allows local orders against persistent polluters.",
        ],
      ],
    },
    {
      slug: "energySecurity",
      title: "Energy Security and Clean Supply Act",
      description: "Sets the national power mix, grid reserve and supply reliability rules.",
      category: "environment",
      baselineLevel: 2,
      unitCost: 0.008,
      levels: [
        ["Market Only", "Supply is left to private generators with no strategic reserve."],
        ["Emergency Reserve", "A small fuel stock covers winter peaks."],
        [
          "Diversified Energy Plan",
          "A national plan funds new plants, grid upgrades and a strategic reserve.",
        ],
        ["Clean Energy Standard", "A growing share of electricity must come from clean sources."],
        [
          "Public Energy Transition",
          "A public grid and funded clean generation replace fossil plants on a set timetable.",
        ],
      ],
    },
    {
      slug: "resourceDev",
      title: "Resource Development and Mining Act",
      description: "Sets mineral rights, royalties and licensing for resource extraction.",
      category: "environment",
      baselineLevel: 2,
      unitCost: 0.006,
      revenueFromLevel: 3,
      revenueFraction: 0.0006,
      levels: [
        ["No Mining Code", "Minerals belong to whoever can extract them."],
        ["Basic Licensing", "Large mines need a licence and pay a small royalty."],
        ["Public Royalty Regime", "Royalties and community agreements are set in national law."],
        [
          "Strategic Resource Agency",
          "A state agency maps, licenses and charges royalties on all minerals.",
        ],
        [
          "Public Resource Trust",
          "Mineral rights remain public and a sovereign fund receives the proceeds.",
        ],
      ],
    },
    {
      slug: "affordability",
      title: "Energy Affordability and Fuel Markets Act",
      description: "Sets household energy prices, fuel taxes and support for low-income homes.",
      category: "environment",
      baselineLevel: 2,
      unitCost: 0.004,
      levels: [
        ["Unregulated Prices", "Household energy prices follow import costs with no protection."],
        ["Winter Allowance", "A small payment helps low-income households with winter bills."],
        ["Price Cap", "A regulated cap limits household unit prices."],
        ["Social Tariff", "Low-income households receive a discounted energy tariff."],
        [
          "Public Energy Service",
          "A public supplier offers universal low-cost energy and insulation.",
        ],
      ],
    },
    {
      slug: "extraction",
      title: "Extraction Rights and Licensing Reform Act",
      description:
        "Sets access to oil, gas and mineral prospects and the terms offered to developers.",
      category: "environment",
      baselineLevel: 1,
      unitCost: 0.003,
      revenueFromLevel: 2,
      revenueFraction: 0.001,
      levels: [
        ["Public Monopoly", "All extraction is reserved to the state."],
        ["Limited Licences", "A few prospecting licences are offered with strict terms."],
        [
          "Open Licensing Rounds",
          "Regular licensing rounds offer exploration rights for a royalty.",
        ],
        ["Streamlined Permits", "Fast permits and standard contracts welcome private extraction."],
        ["Unrestricted Access", "Any qualified developer may extract under light registration."],
      ],
    },
  ] satisfies TerProgramSpec[]),
].map((spec) => buildPrimaryLaw(spec.category, spec));
