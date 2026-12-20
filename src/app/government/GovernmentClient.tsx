"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";

type Holder = {
  characterId?: string;
  characterName?: string;
  partyName?: string | null;
  partyColor?: string | null;
  avatarUrl?: string | null;
  administrationStartDate?: string | null;
  isActing?: boolean;
};

type Executive = { president?: Holder | null; vicePresident?: Holder | null; isPresident?: boolean };

type PositionMember = {
  characterId?: string;
  characterName?: string;
  partyName?: string | null;
  partyColor?: string | null;
  avatarUrl?: string | null;
  acting?: boolean;
};

type Position = {
  id: string;
  name: string;
  order?: number;
  group?: string;
  member?: PositionMember | null;
};

type Cabinet = { positions?: Position[] };

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function PersonCard({ role, holder, href }: { role: string; holder?: Holder | null; href?: string }) {
  const body = (
    <div className="flex items-start gap-4">
      {holder?.avatarUrl ? (
        <Image
          src={holder.avatarUrl}
          alt=""
          width={64}
          height={64}
          unoptimized
          className="h-16 w-16 shrink-0 rounded-lg border border-[var(--card-border)] object-cover"
        />
      ) : (
        <div
          aria-hidden="true"
          className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg border border-[#3a506a] bg-[#0f1c2e] font-[family-name:var(--font-fraunces)] text-2xl font-semibold text-[#c9a227]"
        >
          {(holder?.characterName ?? "V").slice(0, 1)}
        </div>
      )}
      <div className="min-w-0">
        <p className="lr-label">{role}</p>
        <p className="mt-1 font-[family-name:var(--font-fraunces)] text-[1.35rem] font-semibold leading-tight text-[var(--foreground)]">
          {holder?.characterName ?? "Vacant"}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[var(--muted)]">
          {holder?.partyName ? (
            <>
              <span className="h-2 w-2 rounded-full" style={{ background: holder.partyColor ?? "#5a7d8c" }} />
              {holder.partyName}
            </>
          ) : (
            "No seated holder"
          )}
          {holder?.isActing ? <span className="lr-pill lr-pill-gold">Acting</span> : null}
        </p>
      </div>
    </div>
  );
  return href ? <Link href={href} className="block rounded-lg transition-opacity hover:opacity-90">{body}</Link> : body;
}

export function GovernmentClient() {
  const [executive, setExecutive] = useState<Executive | null>(null);
  const [cabinet, setCabinet] = useState<Cabinet | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getJson<Executive>("/api/country/ter/executive"),
      getJson<Cabinet>("/api/whitehouse/cabinet?country=TER"),
    ]).then(([execData, cabinetData]) => {
      if (cancelled) return;
      setExecutive(execData);
      setCabinet(cabinetData);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const positions = [...(cabinet?.positions ?? [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const filled = positions.filter((position) => position.member).length;

  return (
    <div className="lr-page">
      <div className="lr-container py-8 md:py-10">
        <header className="lr-banner lr-banner-pad">
          <div className="flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="lr-eyebrow">Office of the President · Republic of Terena</p>
              <h1 className="mt-2 font-[family-name:var(--font-fraunces)] text-[2.3rem] font-semibold leading-tight text-[#f4f7fb] md:text-[3rem]">
                The Government
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[#c5d0e0]">
                The President is head of state and chief executive. Ministers lead the departments
                of state and answer for their portfolios to the President and the National Assembly.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/country/ter/executive" className="lr-btn lr-btn-sm">Executive office</Link>
              <Link href="/country/ter/executive/cabinet" className="lr-btn lr-btn-sm">Cabinet management</Link>
              <Link href="/country/ter/budget" className="lr-btn lr-btn-sm">Federal budget</Link>
            </div>
          </div>
        </header>

        <section className="lr-grid lr-grid-2 mt-5">
          <div className="lr-card lr-card-pad lr-card-rule">
            <PersonCard role="President of the Republic" holder={executive?.president} href={executive?.president?.characterId ? `/character/${executive.president.characterId}` : "/country/ter/executive"} />
            <p className="mt-4 border-t border-[var(--card-border)] pt-3 text-xs leading-relaxed text-[var(--muted)]">
              Elected nationally for a five-year term. Appoints ministers, directs the executive
              administration and serves as commander in chief under the Constitution.
            </p>
          </div>
          <div className="lr-card lr-card-pad lr-card-rule">
            <PersonCard role="Vice President" holder={executive?.vicePresident} href={executive?.vicePresident?.characterId ? `/character/${executive.vicePresident.characterId}` : "/country/ter/executive"} />
            <p className="mt-4 border-t border-[var(--card-border)] pt-3 text-xs leading-relaxed text-[var(--muted)]">
              First in the line of succession and a constitutional officer of the Republic. The
              office is vacant when no Vice President is seated.
            </p>
          </div>
        </section>

        <section className="lr-card lr-card-pad mt-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="lr-eyebrow">The Cabinet</p>
              <h2 className="lr-section-title mt-1">Ministries and portfolios</h2>
            </div>
            <p className="lr-meta">
              {loading ? "Loading..." : `${filled} of ${positions.length} seats filled`}
            </p>
          </div>

          {positions.length === 0 ? (
            <div className="lr-empty mt-4">
              {loading
                ? "Loading the cabinet roster..."
                : "No cabinet positions are configured for Terena in this world yet."}
            </div>
          ) : (
            <div className="lr-grid lr-grid-3 mt-4">
              {positions.map((position) => (
                <div key={position.id} className="rounded-lg border border-[var(--card-border)] bg-[var(--card-muted)] p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="lr-label">{position.group ? position.group.replaceAll("_", " ") : "Department"}</p>
                      <h3 className="mt-1 font-[family-name:var(--font-fraunces)] text-[1.08rem] font-semibold leading-snug">
                        {position.name}
                      </h3>
                    </div>
                    <span className={`lr-pill shrink-0 ${position.member ? "" : "lr-pill-gold"}`}>
                      {position.member ? "Seated" : "Vacant"}
                    </span>
                  </div>
                  <div className="mt-3 border-t border-[var(--card-border)] pt-3">
                    {position.member ? (
                      <>
                        <p className="text-sm font-semibold">{position.member.characterName}</p>
                        <p className="mt-0.5 text-xs text-[var(--muted)]">
                          {position.member.partyName ?? "Independent"}
                          {position.member.acting ? " · Acting" : ""}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs leading-relaxed text-[var(--muted)]">
                        The portfolio is presently unfilled. A nominee must be appointed through the native executive process.
                      </p>
                    )}
                    <Link
                      href={`/country/ter/executive/cabinet/${position.id}/office`}
                      className="lr-link mt-3 inline-block text-xs font-semibold"
                    >
                      Open ministry →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lr-card lr-card-pad mt-5">
          <p className="lr-eyebrow">Institutions</p>
          <h2 className="lr-section-title mt-1">How the Republic is governed</h2>
          <div className="lr-grid lr-grid-3 mt-4 text-sm">
            <div className="rounded-lg border border-[var(--card-border)] p-4">
              <h3 className="font-[family-name:var(--font-fraunces)] text-lg font-semibold">The Presidency</h3>
              <p className="mt-1.5 leading-relaxed text-[var(--muted)]">
                Head of state and chief executive, elected by the nation. Administers the law and
                leads the federal government from Valen.
              </p>
              <Link href="/country/ter/executive" className="lr-link mt-3 inline-block text-xs font-semibold">Office of the President →</Link>
            </div>
            <div className="rounded-lg border border-[var(--card-border)] p-4">
              <h3 className="font-[family-name:var(--font-fraunces)] text-lg font-semibold">The National Assembly</h3>
              <p className="mt-1.5 leading-relaxed text-[var(--muted)]">
                420 members elected by single transferable vote across 48 constituencies. Writes
                the statute book and authorizes supply.
              </p>
              <Link href="/assembly" className="lr-link mt-3 inline-block text-xs font-semibold">Open the chamber →</Link>
            </div>
            <div className="rounded-lg border border-[var(--card-border)] p-4">
              <h3 className="font-[family-name:var(--font-fraunces)] text-lg font-semibold">The Constitution</h3>
              <p className="mt-1.5 leading-relaxed text-[var(--muted)]">
                Supreme law of the Republic. Sets the powers of the Presidency, the Assembly, the
                courts and the amendment process.
              </p>
              <Link href="/constitution" className="lr-link mt-3 inline-block text-xs font-semibold">Read the Constitution →</Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
