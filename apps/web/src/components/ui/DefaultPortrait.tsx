type Props = {
  initials: string;
  partyColor: string;
  size?: number;
  label?: string;
  className?: string;
};
export function DefaultPortrait({ initials, partyColor, size = 36, label, className }: Props) {
  return (
    <span
      role="img"
      aria-label={label ?? `Default portrait ${initials}`}
      className={className}
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: partyColor,
        color: "#fff",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: Math.max(10, size * 0.34),
        fontWeight: 700,
        flexShrink: 0,
        position: "relative",
        overflow: "hidden",
      }}
    >
      <span aria-hidden style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.12)" }} />
      <span style={{ position: "relative", zIndex: 1 }}>{initials}</span>
    </span>
  );
}
