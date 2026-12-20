"use client";

import { useTranslations } from "next-intl";

interface CharacterData {
  discordId?: string;
  discordUsername?: string;
  discordAvatar?: string;
  googleId?: string;
  googleEmail?: string;
  googleName?: string;
  googleAvatar?: string;
  appleId?: string;
  appleEmail?: string;
}

interface Props {
  expectedUserId?: string;
  character: CharacterData;
  onCharacterUpdate: (updates: Partial<CharacterData>) => void;
}

/** Lorsain accounts use local credentials only; external identity providers are not configured. */
export function IdentitySection(_props: Props) {
  const t = useTranslations("settings");
  return (
    <div className="space-y-4">
      <div className="lr-card lr-card-pad">
        <p className="lr-eyebrow">{t("identity.localEyebrow")}</p>
        <h2 className="lr-section-title mt-1">{t("identity.localTitle")}</h2>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
          {t("identity.localBody")}
        </p>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--muted)]">
          {t("identity.localSecurity")}
        </p>
      </div>
    </div>
  );
}
