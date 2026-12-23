/**
 * Shared global navigation model for the Lorsain website.
 *
 * The navbar, mobile menu and section sub-navigation all derive from this one
 * list so destinations, labels and active-category rules cannot drift apart.
 * Only routes that exist and are relevant to Terena are listed here.
 */

export type LorsainNavLink = {
  href: string;
  label: string;
  description: string;
  /** Path prefixes that mark this link (and its parent group) as active. */
  match: string[];
};

export type LorsainNavColumn = {
  heading: string;
  links: LorsainNavLink[];
};

export type LorsainNavGroup = {
  id: string;
  label: string;
  href: string;
  tagline: string;
  /** Path prefixes that mark the parent category as active. */
  match: string[];
  columns: LorsainNavColumn[];
};

function link(
  href: string,
  label: string,
  description: string,
  match: string[] = [href.split("?")[0].split("#")[0]]
): LorsainNavLink {
  return { href, label, description, match };
}

export const LORSAIN_NAV_GROUPS: LorsainNavGroup[] = [
  {
    id: "politics",
    label: "Politics",
    href: "/politics",
    tagline: "The institutions of the Republic, its parties and the people who hold office.",
    match: [
      "/politics",
      "/assembly",
      "/congress",
      "/government",
      "/whitehouse",
      "/provinces",
      "/court",
      "/constitution",
      "/parties",
      "/factions",
      "/politicians",
      "/approval",
      "/country/ter/legislature",
      "/country/ter/executive",
      "/country/ter/parties",
      "/country/ter/politicians",
      "/country/ter/policy",
      "/country/ter/referendums",
      "/country/ter/provinces",
      "/country/ter/assembly",
      "/country/ter/government",
      "/country/ter/court",
      "/country/ter/constitution",
    ],
    columns: [
      {
        heading: "Legislative",
        links: [
          link("/assembly", "National Assembly", "420 seats, legislation and voting record", [
            "/assembly",
            "/congress",
            "/country/ter/legislature",
          ]),
          link(
            "/assembly/leadership",
            "Assembly Leadership",
            "Floor Leaders, Whips and delegation elections",
            ["/assembly/leadership"]
          ),
          link(
            "/assembly/committees",
            "Assembly Committees",
            "Members, chairs, bill reviews and oversight",
            ["/assembly/committees"]
          ),
          link(
            "/provinces",
            "Provincial Assemblies",
            "Delegates, motions and provincial priorities",
            ["/provinces", "/country/ter/provinces"]
          ),
        ],
      },
      {
        heading: "Executive",
        links: [
          link("/government", "Presidency", "The President, Cabinet and executive record", [
            "/government",
            "/whitehouse",
            "/country/ter/executive",
          ]),
          link(
            "/government/executive",
            "Cabinet and Ministries",
            "Ministers, regulations and treaties",
            ["/government/executive"]
          ),
          link(
            "/provinces/governors",
            "Provincial Governors",
            "The 21 governors, terms and contests",
            ["/provinces/governors"]
          ),
        ],
      },
      {
        heading: "Judicial",
        links: [
          link("/court", "Constitutional Court", "Judges, cases and constitutional rulings"),
          link("/constitution", "Constitution", "Operative text and amendment procedure"),
        ],
      },
      {
        heading: "Parties and people",
        links: [
          link("/parties", "Political Parties", "Membership parties and headquarters"),
          link("/factions", "Factions", "Blocs, caucuses and internal alliances"),
          link("/politicians", "Politicians", "Profiles of players and public figures"),
        ],
      },
    ],
  },
  {
    id: "elections",
    label: "Elections",
    href: "/elections",
    tagline: "Schedules, candidacies, campaigns and the record of every vote.",
    match: ["/elections", "/contests", "/campaign", "/campaign-manager", "/political-operations"],
    columns: [
      {
        heading: "Voting and campaigns",
        links: [
          link(
            "/elections",
            "Upcoming and active races",
            "Schedules, deadlines, candidates and live contests",
            ["/elections", "/contests", "/country/ter/elections"]
          ),
          link(
            "/campaign-manager",
            "Campaign manager",
            "Organize your campaign, party support and field work",
            ["/campaign-manager"]
          ),
          link(
            "/campaign",
            "Campaign actions",
            "Campaign on the trail and spend political capital",
            ["/campaign", "/political-operations"]
          ),
          link(
            "/political-operations",
            "Political operations",
            "Party and political operations outside election season",
            ["/political-operations"]
          ),
        ],
      },
      {
        heading: "The record",
        links: [
          link(
            "/history#elections",
            "Election results archive",
            "Past results, transitions and mandates",
            ["/history"]
          ),
          link("/politicians", "Political careers", "Players and public figures in office"),
          link("/assembly", "Assembly terms", "Current composition and legislative record", [
            "/assembly",
            "/congress",
          ]),
        ],
      },
    ],
  },
  {
    id: "economy",
    label: "Economy",
    href: "/economy",
    tagline: "Output, public finances, the Central Bank and Terena's businesses.",
    match: [
      "/economy",
      "/banking",
      "/budget",
      "/corporations",
      "/corporation",
      "/centralbank",
      "/commodity",
      "/forex",
      "/market",
      "/stockmarket",
      "/bond",
      "/sectors",
      "/country/ter/economy",
      "/country/ter/budget",
      "/country/ter/central-bank",
      "/country/ter/stockmarket",
      "/country/ter/state-ownership",
      "/country/ter/forex",
      "/country/ter/metrics",
    ],
    columns: [
      {
        heading: "National economy",
        links: [
          link("/economy", "Economy overview", "Output, households and national market"),
          link("/country/ter/economy", "National accounts", "GDP, labour and regional conditions", [
            "/country/ter/economy",
            "/country/ter/metrics",
          ]),
          link("/sectors", "Industries and sectors", "Sector output, employment and conditions"),
          link("/budget", "Government finances", "Revenue, spending and treasury position", [
            "/budget",
            "/country/ter/budget",
          ]),
        ],
      },
      {
        heading: "Money and markets",
        links: [
          link(
            "/country/ter/central-bank",
            "Central bank and banking",
            "Rates, credit and the Bank of Terena",
            ["/country/ter/central-bank", "/banking", "/centralbank"]
          ),
          link("/corporations", "Businesses", "Companies, ownership and performance", [
            "/corporations",
            "/corporation",
          ]),
          link("/country/ter/stockmarket", "Markets", "Listings, exchange and commodities", [
            "/country/ter/stockmarket",
            "/country/ter/forex",
            "/stockmarket",
            "/market",
            "/commodity",
            "/forex",
          ]),
        ],
      },
    ],
  },
  {
    id: "civil-society",
    label: "Civil Society",
    href: "/civil-society",
    tagline: "Organizations, unions, public opinion, civic events and independent media.",
    match: ["/civil-society", "/unions"],
    columns: [
      {
        heading: "Organizations",
        links: [
          link("/civil-society", "Organizations", "Associations, advocacy groups and employers", [
            "/civil-society",
            "/civil-society/advocacy",
          ]),
          link("/unions", "Labour unions", "Industry unions and the labour confederation", [
            "/unions",
            "/civil-society/labour",
          ]),
        ],
      },
      {
        heading: "Public life",
        links: [
          link(
            "/civil-society/opinion",
            "Public opinion",
            "Issue salience, mood and advocacy standing",
            ["/civil-society/opinion"]
          ),
          link("/civil-society/events", "Civic events", "Rallies, hearings and public campaigns", [
            "/civil-society/events",
          ]),
          link("/civil-society/media", "Media", "Outlets, credibility and press coverage", [
            "/civil-society/media",
          ]),
        ],
      },
    ],
  },
  {
    id: "world",
    label: "World",
    href: "/atlas",
    tagline: "The land, regions and long record of the Republic of Terena.",
    match: ["/atlas", "/map", "/world", "/international", "/history"],
    columns: [
      {
        heading: "Terena",
        links: [
          link("/atlas", "Atlas and geography", "Map, provinces and regional profiles", [
            "/atlas",
            "/map",
            "/country/ter/map",
            "/country/ter/region",
          ]),
          link("/country/ter", "National overview", "The Republic at a glance"),
          link("/chronicle", "The Chronicle", "News and developments from the simulation", [
            "/chronicle",
            "/news",
          ]),
        ],
      },
      {
        heading: "History and record",
        links: [
          link(
            "/history",
            "History and archive",
            "Elections, governments, terms and civic milestones",
            ["/history"]
          ),
          link("/history#elections", "Elections archive", "Past results and transitions", [
            "/history",
          ]),
          link("/constitution", "Constitutional record", "Amendments and operative text"),
        ],
      },
    ],
  },
];

export const LORSAIN_CHRONICLE_LINK: LorsainNavLink = link(
  "/chronicle",
  "The Chronicle",
  "News from the simulation",
  ["/chronicle", "/news"]
);

/** True when `pathname` equals or sits below one of the match prefixes. */
export function isNavPathActive(pathname: string, prefixes: string[]): boolean {
  if (prefixes.includes("/")) return pathname === "/";
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** All links in one group, in navigation order. */
export function navGroupLinks(groupId: string): LorsainNavLink[] {
  const group = LORSAIN_NAV_GROUPS.find((item) => item.id === groupId);
  if (!group) return [];
  return group.columns.flatMap((column) => column.links);
}
