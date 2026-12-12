import { DefaultPortrait } from "./DefaultPortrait";

type Props = {
  fullName: string;
  initials: string;
  partyColor?: string | null;
  portraitUrl?: string | null;
  size?: number;
  className?: string;
};

/** Shared portrait: approved image when public; otherwise initials fallback. */
export function PoliticianPortrait({
  fullName,
  initials,
  partyColor = "#5a7d8c",
  portraitUrl = null,
  size = 36,
  className,
}: Props) {
  if (portraitUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={portraitUrl}
        alt={`${fullName} portrait`}
        width={size}
        height={size}
        className={className}
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          objectFit: "cover",
          flexShrink: 0,
          background: partyColor ?? "#5a7d8c",
        }}
      />
    );
  }
  return (
    <DefaultPortrait
      initials={initials}
      partyColor={partyColor ?? "#5a7d8c"}
      size={size}
      label={`${fullName} portrait`}
    />
  );
}

export function portraitAssetUrlFromKey(portraitKey: string, variant = "200w"): string {
  const parts = portraitKey.split("/");
  const politicianId = parts[1];
  const hash = parts[2];
  return `/api/portraits/asset/${politicianId}/${hash}/${variant}.webp`;
}
