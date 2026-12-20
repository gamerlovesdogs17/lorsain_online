"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { POLITICS_NAV, SectionNav } from "@/components/lorsain/SectionNav";

type Holder = {
  characterId?: string;
  characterName?: string;
  partyName?: string | null;
  partyColor?: string | null;
  avatarUrl?: string | null;
  isActing?: boolean;
};

type Executive = {
  president?: Holder | null;
  vicePresident?: Holder | null;
  isPresident?: boolean;
};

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

type LoadState<T> =
  { status: "loading" } | { status: "ready"; data: T | null } | { status: "error" };

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Request failed: ${res.status}`);
  return (await res.json()) as T;
}

function PersonCard({
  role,
  holder,
  href,
}: {
  role: string;
  holder?: Holder | null;
  href?: string;
}) {
  const body = (
    <div className="flex items-start gap-4">
      {holder?.avatarUrl ? (
        <Image
          src={holder.avatarUrl}
          alt=""
          width={60}
          height={60}
          unoptimized
          className="h-15 w-15 shrink-0 rounded border border-[var(--lr-divider)] object-cover"
        />
      ) : (
        <div
          aria-hidden="true"
          className="flex h-15 w-15 shrink-0 items-center justify-center rounded border border-[var(--lr-divider)] bg-[var(--lr-surface-subtle)] text-xl font-semibold text-[var(--lr-muted)]"
        >
          {(holder?.characterName ?? "V").slice(0, 1)}
        </div>
      )}
      <div className="min-w-0">
        <p className="lr-label">{role}</p>
        <p className="mt-1 text-[1.3rem] font-semibold leading-tight">
          {holder?.characterName ?? "Vacant"}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[var(--lr-muted)]">
          {holder?.partyName ? (
            <>
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full"
                style={{ background: holder.partyColor ?? "#777777" }}
              />
              {holder.partyName}
            </>
          ) : (
            "No seated holder"
          )}
          {holder?.isActing ? <span className="lr-status lr-status-warning">Acting</span> : null}
        </p>
      </div>
    </div>
  );
  return href ? (
    <Link href={href} className="block rounded hover:opacity-90">
      {body}
    </Link>
  ) : (
    body
  );
}

export function GovernmentClient() {
  const [executive, setExecutive] = useState<LoadState<Executive>>({ status: "loading" });
  const [cabinet, setCabinet] = useState<LoadState<Cabinet>>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    getJson<Executive>("/api/country/ter/executive")
      .then((data) => !cancelled && setExecutive({ status: "ready", data }))
      .catch(() => !cancelled && setExecutive({ status: "error" }));
    getJson<Cabinet>("/api/whitehouse/cabinet?country=TER")
      .then((data) => !cancelled && setCabinet({ status: "ready", data }))
      .catch(() => !cancelled && setCabinet({ status: "error" }));
    return () => {
      cancelled = true;
    };
  }, []);

  const exec = executive.status === "ready" ? executive.data : null;
  const positions = [...(cabinet.status === "ready" ? (cabinet.data?.positions ?? []) : [])].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );
  const filled = positions.filter((position) => position.member).length;

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <SectionNav items={POLITICS_NAV} label="Politics sections" />
        <header className="lr-header">
          <div className="lr-header-row">
            <div>
              <p className="lr-kicker">Office of the President · Republic of Terena</p>
              <h1 className="lr-title mt-1">The Government</h1>
              <p className="lr-lede mt-2">
                The President is head of state and chief executive. Ministers lead the departments
                of state and answer for their portfolios to the President and the National Assembly.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/country/ter/executive" className="lr-btn lr-btn-sm">
                Executive office
              </Link>
              <Link href="/country/ter/executive/cabinet" className="lr-btn lr-btn-sm">
                Cabinet management
              </Link>
              <Link href="/country/ter/budget" className="lr-btn lr-btn-sm">
                Federal budget
              </Link>
            </div>
          </div>
        </header>

        {executive.status === "error" ? (
          <div className="lr-alert lr-alert-error mb-5">
            The executive record could not be loaded. Reload the page to try again.
          </div>
        ) : null}

        <section className="lr-grid lr-grid-2">
          <div className="lr-card lr-card-pad lr-card-rule">
            <PersonCard
              role="President of the Republic"
              holder={exec?.president}
              href={
                exec?.president?.characterId
                  ? `/character/${exec.president.characterId}`
                  : "/country/ter/executive"
              }
            />
            <p className="mt-4 border-t border-[var(--lr-divider)] pt-3 text-xs leading-relaxed text-[var(--lr-muted)]">
              Elected nationally for a five-year term. Appoints ministers, directs the executive
              administration and serves as commander in chief under the Constitution.
            </p>
          </div>
          <div className="lr-card lr-card-pad lr-card-rule">
            <PersonCard
              role="Vice President"
              holder={exec?.vicePresident}
              href={
                exec?.vicePresident?.characterId
                  ? `/character/${exec.vicePresident.characterId}`
                  : "/country/ter/executive"
              }
            />
            <p className="mt-4 border-t border-[var(--lr-divider)] pt-3 text-xs leading-relaxed text-[var(--lr-muted)]">
              First in the line of succession and a constitutional officer of the Republic. The
              office is vacant when no Vice President is seated.
            </p>
          </div>
        </section>

        <section className="lr-card lr-card-pad mt-5">
          <div className="lr-row">
            <div>
              <h2 className="lr-section-title">The Cabinet</h2>
              <p className="lr-meta mt-1">
                {cabinet.status === "loading"
                  ? "Loading the ministries..."
                  : cabinet.status === "error"
                    ? "Cabinet record unavailable"
                    : `${filled} of ${positions.length} portfolios filled`}
              </p>
            </div>
            <Link href="/country/ter/executive/cabinet" className="lr-link text-sm font-semibold">
              Cabinet management
            </Link>
          </div>
          {cabinet.status === "error" ? (
            <div className="lr-alert lr-alert-error mt-4">
              The cabinet list could not be loaded.
            </div>
          ) : cabinet.status === "loading" ? (
            <div className="mt-4 space-y-2" aria-busy="true">
              <div className="lr-skeleton h-5 w-1/2" />
              <div className="lr-skeleton h-5 w-2/3" />
              <div className="lr-skeleton h-5 w-1/3" />
            </div>
          ) : positions.length === 0 ? (
            <div className="lr-empty mt-4">No ministries are recorded for this government yet.</div>
          ) : (
            <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {positions.map((position) => (
                <div key={position.id} className="border-t border-[var(--lr-divider)] pt-3">
                  <p className="lr-label">{position.group ?? "Ministry"}</p>
                  <h3 className="mt-0.5 text-[0.98rem] font-semibold">{position.name}</h3>
                  {position.member ? (
                    <>
                      <p className="mt-1 text-sm">
                        {position.member.characterId ? (
                          <Link
                            href={`/character/${position.member.characterId}`}
                            className="lr-link font-medium"
                          >
                            {position.member.characterName}
                          </Link>
                        ) : (
                          <span className="font-medium">{position.member.characterName}</span>
                        )}
                        {position.member.acting ? (
                          <span className="ml-2 text-xs text-[var(--lr-muted)]">Acting</span>
                        ) : null}
                      </p>
                      <p className="mt-0.5 flex items-center gap-2 text-xs text-[var(--lr-muted)]">
                        {position.member.partyColor ? (
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 rounded-full"
                            style={{ background: position.member.partyColor }}
                          />
                        ) : null}
                        {position.member.partyName ?? "Independent"}
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-xs leading-relaxed text-[var(--lr-muted)]">
                      Unfilled. A nominee must be appointed through the native executive process.
                    </p>
                  )}
                  <Link
                    href={`/country/ter/executive/cabinet/${position.id}/office`}
                    className="lr-link mt-2 inline-block text-xs font-semibold"
                  >
                    Open ministry
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lr-card lr-card-pad mt-5">
          <h2 className="lr-section-title">How the Republic is governed</h2>
          <div className="lr-grid lr-grid-3 mt-4">
            <div className="border-t border-[var(--lr-divider)] pt-3">
              <h3 className="text-[1.02rem] font-semibold">The Presidency</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                Head of state and chief executive, elected by the nation. Administers the law and
                leads the federal government from Valen.
              </p>
              <Link
                href="/country/ter/executive"
                className="lr-link mt-2 inline-block text-xs font-semibold"
              >
                Office of the President
              </Link>
            </div>
            <div className="border-t border-[var(--lr-divider)] pt-3">
              <h3 className="text-[1.02rem] font-semibold">The National Assembly</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                420 members elected by single transferable vote across 48 constituencies. Writes the
                statute book and authorizes supply.
              </p>
              <Link href="/assembly" className="lr-link mt-2 inline-block text-xs font-semibold">
                Open the chamber
              </Link>
            </div>
            <div className="border-t border-[var(--lr-divider)] pt-3">
              <h3 className="text-[1.02rem] font-semibold">The Constitution</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                Supreme law of the Republic. Sets the powers of the Presidency, the Assembly, the
                courts and the amendment process.
              </p>
              <Link
                href="/constitution"
                className="lr-link mt-2 inline-block text-xs font-semibold"
              >
                Read the Constitution
              </Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
