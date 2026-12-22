import Link from "next/link";
import { CIVIL_SOCIETY_NAV, SectionNav } from "@/components/lorsain/SectionNav";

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
    <>
      <SectionNav items={CIVIL_SOCIETY_NAV} label="Civil society sections" />
      <header className="lr-header">
        <div className="lr-header-row">
          <div>
            <p className="lr-kicker">{kicker}</p>
            <h1 className="lr-title mt-1">{title}</h1>
            <p className="lr-lede mt-2">{lede}</p>
            {typeof turn === "number" ? (
              <p className="mt-2 text-xs text-[var(--lr-muted)]">Turn {turn}</p>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/unions" className="lr-btn lr-btn-sm">
              Labour unions
            </Link>
            <Link href="/chronicle" className="lr-btn lr-btn-sm">
              The Chronicle
            </Link>
            <Link href="/constitution" className="lr-btn lr-btn-sm">
              Constitutional rights
            </Link>
          </div>
        </div>
      </header>
    </>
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
