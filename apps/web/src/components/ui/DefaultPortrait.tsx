type Props = {
  initials: string;
  partyColor: string;
  size?: number;
  label?: string;
  className?: string;
};
export function DefaultPortrait({ initials, partyColor, size = 36, label, className }: Props) {
  // Decorative when paired with a visible name (PoliticianIdentity). Avoid leaking
  // initials into the parent link's accessible name (e.g. "RV Risa Vale").
  const decorative = label === "";
  return (
    <span
      role={decorative ? undefined : "img"}
      aria-hidden={decorative ? true : undefined}
      aria-label={decorative ? undefined : (label ?? `Portrait initials ${initials}`)}
      className={className}
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: `radial-gradient(circle at 30% 28%, color-mix(in srgb, ${partyColor} 72%, #fff), ${partyColor} 55%, color-mix(in srgb, ${partyColor} 70%, #0b1c33))`,
        color: "#fff",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: Math.max(10, size * 0.34),
        fontWeight: 700,
        letterSpacing: "0.02em",
        flexShrink: 0,
        position: "relative",
        overflow: "hidden",
        boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${partyColor} 40%, #fff)`,
      }}
    >
      <span
        aria-hidden
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(165deg, rgba(255,255,255,0.18), transparent 42%, rgba(0,0,0,0.22))",
        }}
      />
      <span aria-hidden style={{ position: "relative", zIndex: 1 }}>
        {initials}
      </span>
    </span>
  );
}
