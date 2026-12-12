import Link from "next/link";

export type PartyIdentityProps = {
  name: string;
  shortName: string;
  colorHex: string;
  canonId?: string | null;
  logoUrl?: string | null;
  size?: "xs" | "sm" | "md" | "lg";
  subtitle?: string | null;
  className?: string;
  link?: boolean;
};

const SIZES = { xs: 20, sm: 28, md: 36, lg: 48 } as const;

/** Consistent party chip: logo or color mark + name. */
export function PartyIdentity({
  name,
  shortName,
  colorHex,
  canonId,
  logoUrl,
  size = "sm",
  subtitle,
  className,
  link = true,
}: PartyIdentityProps) {
  const px = SIZES[size];
  const mark = logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={logoUrl}
      alt=""
      width={px}
      height={px}
      style={{
        width: px,
        height: px,
        borderRadius: 4,
        objectFit: "cover",
        flexShrink: 0,
        background: colorHex,
      }}
    />
  ) : (
    <span
      aria-hidden
      style={{
        width: px,
        height: px,
        borderRadius: 4,
        flexShrink: 0,
        background: colorHex,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        color: "#fff",
        fontSize: Math.max(9, Math.round(px * 0.38)),
        fontWeight: 700,
      }}
    >
      {shortName.slice(0, 3)}
    </span>
  );

  const inner = (
    <>
      {mark}
      <span className="lo-entity-text" style={{ minWidth: 0 }}>
        <span className="lo-entity-name">{name}</span>
        <span className="lo-entity-meta">
          {[shortName, subtitle].filter(Boolean).join(" · ")}
        </span>
      </span>
    </>
  );

  const cls = ["lo-entity-chip", className].filter(Boolean).join(" ");
  if (link && canonId) {
    return (
      <Link href={`/parties/${canonId}`} className={cls} style={{ textDecoration: "none" }}>
        {inner}
      </Link>
    );
  }
  return <div className={cls}>{inner}</div>;
}
