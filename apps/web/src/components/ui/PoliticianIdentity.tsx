import Link from "next/link";
import { PoliticianPortrait } from "./PoliticianPortrait";

export type PoliticianIdentityProps = {
  fullName: string;
  initials: string;
  slug?: string | null;
  partyColor?: string | null;
  partyShort?: string | null;
  portraitUrl?: string | null;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  /** chip = compact inline; row = directory/list; hero = institutional prominence */
  variant?: "chip" | "row" | "hero";
  subtitle?: string | null;
  office?: string | null;
  moderationHint?: "pending" | null;
  className?: string;
  /** When false, render as a non-link block (e.g. current user chrome). */
  link?: boolean;
};

const SIZES = { xs: 24, sm: 32, md: 40, lg: 56, xl: 96 } as const;

/** Consistent politician identity: portrait + name + party/office context. */
export function PoliticianIdentity({
  fullName,
  initials,
  slug,
  partyColor,
  partyShort,
  portraitUrl,
  size = "sm",
  variant = "chip",
  subtitle,
  office = null,
  moderationHint = null,
  className,
  link = true,
}: PoliticianIdentityProps) {
  const px = variant === "hero" ? SIZES.xl : variant === "row" ? SIZES.md : SIZES[size];
  const meta = [partyShort, office, subtitle].filter(Boolean).join(" · ");
  const inner = (
    <>
      <PoliticianPortrait
        fullName={fullName}
        initials={initials}
        partyColor={partyColor}
        portraitUrl={portraitUrl}
        size={px}
        moderationHint={moderationHint}
        decorative
      />
      <span className="lo-entity-text" style={{ minWidth: 0 }}>
        <span className={`lo-entity-name${variant === "hero" ? " lo-entity-name-hero" : ""}`}>
          {fullName}
        </span>
        {meta ? <span className="lo-entity-meta">{meta}</span> : null}
      </span>
    </>
  );

  const cls = ["lo-entity-chip", `lo-entity-${variant}`, className].filter(Boolean).join(" ");
  if (link && slug) {
    return (
      <Link href={`/politicians/${slug}`} className={cls} style={{ textDecoration: "none" }}>
        {inner}
      </Link>
    );
  }
  return <div className={cls}>{inner}</div>;
}
