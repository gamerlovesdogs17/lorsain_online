"use client";

import { useState } from "react";
import { DefaultPortrait } from "./DefaultPortrait";

type Props = {
  fullName: string;
  initials: string;
  partyColor?: string | null;
  portraitUrl?: string | null;
  size?: number;
  className?: string;
  /** Optional status badge for owner pending preview */
  moderationHint?: "pending" | null;
  /**
   * When true (default for chips next to a visible name), portrait is decorative
   * and must not contribute initials to the accessible name.
   */
  decorative?: boolean;
};

/**
 * Shared portrait renderer. Always fall back to initials on missing URL or load error.
 * Callers must only pass public-approved URLs (or owner pending preview URLs).
 */
export function PoliticianPortrait({
  fullName,
  initials,
  partyColor = "#5a7d8c",
  portraitUrl = null,
  size = 36,
  className,
  moderationHint = null,
  decorative = false,
}: Props) {
  const [failed, setFailed] = useState(false);
  const showImage = Boolean(portraitUrl) && !failed;

  if (showImage && portraitUrl) {
    return (
      <span
        className={className}
        aria-hidden={decorative ? true : undefined}
        style={{
          position: "relative",
          display: "inline-flex",
          width: size,
          height: size,
          flexShrink: 0,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={portraitUrl}
          alt={decorative ? "" : `${fullName} portrait`}
          width={size}
          height={size}
          onError={() => setFailed(true)}
          style={{
            width: size,
            height: size,
            borderRadius: "50%",
            objectFit: "cover",
            flexShrink: 0,
            background: partyColor ?? "#5a7d8c",
          }}
        />
        {moderationHint === "pending" ? (
          <span
            title="Pending moderation"
            style={{
              position: "absolute",
              right: -2,
              bottom: -2,
              width: Math.max(8, Math.round(size * 0.22)),
              height: Math.max(8, Math.round(size * 0.22)),
              borderRadius: "50%",
              background: "var(--color-secondary, #B68B42)",
              border: "2px solid var(--color-bg-surface, #fff)",
            }}
          />
        ) : null}
      </span>
    );
  }

  return (
    <DefaultPortrait
      initials={initials}
      partyColor={partyColor ?? "#5a7d8c"}
      size={size}
      label={decorative ? "" : `${fullName} portrait`}
      className={className}
    />
  );
}

export function portraitAssetUrlFromKey(portraitKey: string, variant = "200w"): string {
  const parts = portraitKey.split("/");
  const politicianId = parts[1];
  const hash = parts[2];
  return `/api/portraits/asset/${politicianId}/${hash}/${variant}.webp`;
}
