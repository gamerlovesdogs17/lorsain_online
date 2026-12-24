import Link from "next/link";
import { CIVIL_SOCIETY_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";

export function CivilSocietyHeader({
  kicker,
  title,
  lede,
  turn,
}: {
  kicker: string;
  title: string;
  lede: string;
  turn?: number;
}) {
  return (
    <InstitutionalHeader
      kicker={kicker}
      title={title}
      lede={lede}
      emblem="parties"
      tabs={CIVIL_SOCIETY_NAV}
      tabLabel="Civil society sections"
      stats={typeof turn === "number" ? [{ label: "Turn", value: turn }] : undefined}
    />
  );
}

export function CivilSocietyLoadError({ message }: { message: string }) {
  return (
    <div className="lr-alert lr-alert-error">
      {message}{" "}
      <Link href="/civil-society" className="lr-link font-semibold">
        Reload the directory
      </Link>
    </div>
  );
}

export function CivilSocietyUnseeded() {
  return (
    <div className="lr-card lr-card-pad">
      <h2 className="lr-section-title">The civil society registry is not active yet</h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--lr-muted)]">
        Canonical Terena organizations, media desks and public opinion snapshots are recorded when
        the world clock processes its next turn. This browser does not change a paused world.
      </p>
      <Link href="/unions" className="lr-btn lr-btn-primary lr-btn-sm mt-4">
        Go to native unions
      </Link>
    </div>
  );
}
