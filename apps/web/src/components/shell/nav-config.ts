export type NavItem = {
  href: string;
  label: string;
  requiresPolitician?: boolean;
  available?: boolean;
  description?: string;
};

export type NavGroup = {
  id: string;
  label: string;
  items: NavItem[];
  /** Shown only when authenticated with a politician (or explicitly listed). */
  requiresAuth?: boolean;
  requiresPolitician?: boolean;
};

/** Grouped primary navigation  -  only implemented screens. */
export const NAV_GROUPS: NavGroup[] = [
  {
    id: "my-politician",
    label: "My politician",
    requiresAuth: true,
    items: [
      { href: "/agenda", label: "Agenda", requiresPolitician: true, available: true, description: "Your political HQ" },
      { href: "/messages", label: "Messages", requiresPolitician: true, available: true, description: "Inbox and threads" },
      { href: "/create", label: "Create politician", available: true, description: "Enter public life" },
      { href: "/settings", label: "Settings", available: true, description: "Account preferences" },
    ],
  },
  {
    id: "politics",
    label: "Politics",
    items: [
      { href: "/news", label: "Chronicle", available: true, description: "Political developments" },
      { href: "/politicians", label: "Directory", available: true, description: "Search politicians" },
      { href: "/parties", label: "Parties", available: true, description: "Party landscape" },
      { href: "/politics/compare", label: "Compare parties", available: true, description: "Ideology and seats side by side" },
      { href: "/bookmarks", label: "Bookmarks", available: true, description: "Followed politicians and parties" },
      { href: "/notifications", label: "Notifications", available: true, description: "Organized alerts", requiresPolitician: true },
      { href: "/issues", label: "Issues", available: true, description: "Political issues" },
    ],
  },
  {
    id: "government",
    label: "Government",
    items: [
      { href: "/assembly", label: "National Assembly", available: true, description: "Chamber and membership" },
      { href: "/assembly/bills", label: "Bills", available: true, description: "Legislation on the floor" },
      { href: "/executive", label: "Executive", available: true, description: "Presidency and cabinet" },
      { href: "/laws", label: "Laws", available: true, description: "Operative statute book" },
      { href: "/constitution", label: "Constitution", available: true, description: "Founding charter" },
    ],
  },
  {
    id: "elections",
    label: "Elections",
    items: [
      { href: "/elections", label: "Electoral calendar", available: true, description: "Races and map" },
      { href: "/elections/polling", label: "Polling", available: true, description: "Published polls" },
      { href: "/executive/campaigns", label: "Presidential campaigns", available: true, description: "Executive contests" },
    ],
  },
  {
    id: "terena",
    label: "Terena",
    items: [
      { href: "/news", label: "Chronicle", available: true, description: "Terena political journal" },
      { href: "/statistics", label: "Statistics", available: true, description: "National conditions" },
      { href: "/history", label: "History", available: true, description: "Historical record" },
      { href: "/calendar", label: "Political calendar", available: true, description: "Deadlines and contests" },
    ],
  },
  {
    id: "help",
    label: "Help",
    items: [
      { href: "/help", label: "Player handbook", available: true, description: "How to play" },
    ],
  },
];

/** Flat list for public drawer when logged out (no My politician group). */
export const PUBLIC_NAV: NavItem[] = [
  ...NAV_GROUPS.filter((g) => !g.requiresAuth).flatMap((g) => g.items.filter((i) => i.available !== false)),
  { href: "/login", label: "Sign in", available: true },
  { href: "/register", label: "Register", available: true },
];

export const ASSEMBLY_SUBNAV: NavItem[] = [
  { href: "/assembly", label: "Chamber", available: true },
  { href: "/assembly/bills", label: "Bills", available: true },
  { href: "/assembly/bills/new", label: "Draft bill", available: true, requiresPolitician: true },
];

export const EXECUTIVE_SUBNAV: NavItem[] = [
  { href: "/executive", label: "Office", available: true },
  { href: "/executive/cabinet", label: "Cabinet", available: true },
  { href: "/executive/programme", label: "Programme", available: true },
  { href: "/executive/coalition", label: "Coalition", available: true },
  { href: "/executive/succession", label: "Succession", available: true },
  { href: "/executive/campaigns", label: "Campaigns", available: true },
];

/** @deprecated Use NAV_GROUPS  -  kept for transitional imports. */
export const PRIMARY_NAV: NavItem[] = NAV_GROUPS.flatMap((g) =>
  g.items.filter((i) => i.available !== false),
);
