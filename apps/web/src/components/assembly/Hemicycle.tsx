import { buildSeatDots, type HemicycleParty } from "@lorsain/sim-core";

type Props = {
  parties: HemicycleParty[];
  width?: number;
  height?: number;
  label?: string;
};

export function Hemicycle({ parties, width = 700, height = 390, label = "National Assembly hemicycle" }: Props) {
  const { dots, floorPath } = buildSeatDots(parties, { width, height, dotR: width > 500 ? 4.5 : 3.2 });

  return (
    <svg
      className="lo-hemicycle"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      style={{ display: "block", width: "100%", height: "auto", maxWidth: width }}
    >
      <path d={floorPath} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth="1.5" />
      {dots.map((dot, i) => (
        <circle
          key={i}
          cx={dot.x}
          cy={dot.y}
          r={width > 500 ? 4.5 : 3.2}
          fill={dot.partyId === "empty" ? "#ddd" : dot.color}
          opacity={dot.partyId === "empty" ? 0.25 : 1}
        />
      ))}
    </svg>
  );
}
