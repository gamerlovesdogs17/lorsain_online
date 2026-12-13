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
  subtitle?: string | null;
  moderationHint?: "pending" | null;
  className?: string;
  /** When false, render as a non-link block (e.g. current user chrome). */
  link?: boolean;
};

const SIZES = { xs: 24, sm: 32, md: 40, lg: 56, xl: 96 } as const;

/** Consistent clickable politician chip: portrait + name + optional party short. */
export function PoliticianIdentity({
  fullName,
  initials,
  slug,
  partyColor,
  partyShort,
  portraitUrl,
  size = "sm",
  subtitle,
  moderationHint = null,
  className,
  link = true,
}: PoliticianIdentityProps) {
  const px = SIZES[size];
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
        <span className="lo-entity-name">{fullName}</span>
        {partyShort || subtitle ? (
          <span className="lo-entity-meta">
            {[partyShort, subtitle].filter(Boolean).join(" · ")}
          </span>
        ) : null}
      </span>
    </>
  );

  const cls = ["lo-entity-chip", className].filter(Boolean).join(" ");
  if (link && slug) {
    return (
      <Link href={`/politicians/${slug}`} className={cls} style={{ textDecoration: "none" }}>
        {inner}
      </Link>
    );
  }
  return <div className={cls}>{inner}</div>;
}
