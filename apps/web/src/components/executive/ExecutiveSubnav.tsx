import Link from "next/link";

const ITEMS = [
  { href: "/executive", id: "office", label: "Office" },
  { href: "/executive/cabinet", id: "cabinet", label: "Cabinet" },
  { href: "/executive/programme", id: "programme", label: "Programme" },
  { href: "/executive/coalition", id: "coalition", label: "Coalition" },
  { href: "/executive/campaigns", id: "campaigns", label: "Campaigns" },
  { href: "/executive/succession", id: "succession", label: "Succession" },
] as const;

export function ExecutiveSubnav({ current }: { current: (typeof ITEMS)[number]["id"] }) {
  return (
    <nav className="lo-exec-subnav" aria-label="Executive">
      {ITEMS.map((item) => (
        <Link
          key={item.id}
          href={item.href}
          aria-current={item.id === current ? "page" : undefined}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
