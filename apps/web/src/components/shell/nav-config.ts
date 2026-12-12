export type NavItem = {
  href: string;
  label: string;
  requiresPolitician?: boolean;
  available?: boolean;
};

/** Only ship links for implemented screens. */
export const PRIMARY_NAV: NavItem[] = [
  { href: "/agenda", label: "Agenda", requiresPolitician: true, available: true },
  { href: "/messages", label: "Messages", requiresPolitician: true, available: true },
  { href: "/parties", label: "Parties", available: true },
  { href: "/assembly", label: "Assembly", available: true },
  { href: "/executive", label: "Executive", available: true },
  { href: "/elections", label: "Elections", available: true },
];

export const PUBLIC_NAV: NavItem[] = [
  { href: "/parties", label: "Parties", available: true },
  { href: "/assembly", label: "Assembly", available: true },
  { href: "/executive", label: "Executive", available: true },
  { href: "/elections", label: "Elections", available: true },
  { href: "/login", label: "Sign in", available: true },
  { href: "/register", label: "Register", available: true },
];
