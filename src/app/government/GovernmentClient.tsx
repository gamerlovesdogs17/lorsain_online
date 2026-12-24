"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { GOVERNMENT_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
import { PortraitNoticeLink } from "@/components/portraits/PortraitNoticeLink";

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

function Initials({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-[var(--lr-divider)] bg-[var(--lr-surface-subtle)] text-sm font-semibold text-[var(--lr-muted)]"
    >
      {name.slice(0, 1)}
    </span>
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
  const president = exec?.president ?? null;
  const positions = [...(cabinet.status === "ready" ? (cabinet.data?.positions ?? []) : [])].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0)
  );
  const filled = positions.filter((position) => position.member).length;
  const vacant = positions.length - filled;

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="Office of the President · Republic of Terena"
          title="The Government"
          lede="The President is head of state and chief executive. Ministers lead the departments of state and answer for their portfolios to the President and the National Assembly."
          emblem="government"
          tabs={GOVERNMENT_NAV}
          tabLabel="Executive sections"
          stats={[
            {
              label: "President",
              value: president?.characterName ?? "Not recorded",
            },
            {
              label: "Portfolios filled",
              value: cabinet.status === "ready" ? `${filled} of ${positions.length}` : "Loading",
            },
            {
              label: "Vacant portfolios",
              value: cabinet.status === "ready" ? vacant : "Loading",
            },
            { label: "Next in succession", value: "Speaker of the Assembly" },
          ]}
          actions={
            <Link href="/government/executive" className="lr-btn lr-btn-sm">
              Executive powers
            </Link>
          }
        />

        {executive.status === "error" ? (
          <div className="lr-alert lr-alert-error mt-4">
            The executive record could not be loaded. Reload the page to try again.
          </div>
        ) : null}

        <PortraitNoticeLink className="mt-2" />

        <section className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="lr-card lr-card-pad lr-card-rule">
            <div className="flex flex-wrap items-start gap-5">
              {president?.avatarUrl ? (
                <Image
                  src={president.avatarUrl}
                  alt={`Portrait of ${president.characterName ?? "the President"}`}
                  width={96}
                  height={96}
                  unoptimized
                  className="h-24 w-24 shrink-0 rounded border border-[var(--lr-divider)] object-cover"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-24 w-24 shrink-0 items-center justify-center rounded border border-[var(--lr-divider)] bg-[var(--lr-surface-subtle)] text-3xl font-semibold text-[var(--lr-muted)]"
                >
                  {(president?.characterName ?? "V").slice(0, 1)}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="lr-label">President of the Republic</p>
                <h2 className="mt-1 text-2xl font-semibold leading-tight">
                  {president?.characterId ? (
                    <Link
                      href={`/character/${president.characterId}`}
                      className="hover:text-[var(--lr-accent-ink)]"
                    >
                      {president.characterName}
                    </Link>
                  ) : (
                    (president?.characterName ?? "Office not recorded")
                  )}
                </h2>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[var(--lr-muted)]">
                  {president?.partyName ? (
                    <>
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 rounded-full"
                        style={{ background: president.partyColor ?? "#777777" }}
                      />
                      {president.partyName}
                    </>
                  ) : (
                    "No seated holder"
                  )}
                  {president?.isActing ? (
                    <span className="lr-status lr-status-warning">Acting</span>
                  ) : null}
                </p>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--lr-muted)]">
                  Elected nationally for a five-year term. Appoints ministers, directs the executive
                  administration and serves as commander in chief under the Constitution.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Link href="/government/executive" className="lr-btn lr-btn-primary lr-btn-sm">
                    Executive powers
                  </Link>
                  <Link href="/assembly/accountability" className="lr-btn lr-btn-sm">
                    Accountability
                  </Link>
                  <Link href="/elections" className="lr-btn lr-btn-sm">
                    Presidential elections
                  </Link>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-5">
            <div className="lr-card lr-card-pad lr-card-rule">
              <p className="lr-label">Constitutional succession</p>
              <p className="mt-2 text-[1.05rem] font-semibold leading-snug">
                Speaker, then the senior ministers
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[var(--lr-muted)]">
                If the presidency becomes vacant, the Speaker of the National Assembly is next in
                line, followed by the Ministers of Justice, Finance and Foreign Affairs. The
                Constitution sets the order of succession.
              </p>
              <Link
                href="/constitution"
                className="lr-link mt-3 inline-block text-xs font-semibold"
              >
                Read the Constitution
              </Link>
            </div>
            <div className="lr-card lr-card-pad">
              <p className="lr-label">Executive tools</p>
              <div className="mt-3 grid gap-2">
                <Link href="/government/executive" className="lr-directory-item !block">
                  <strong>Regulations and treaties</strong>
                  <span>Instruments issued by the President and ministers</span>
                </Link>
                <Link href="/budget" className="lr-directory-item !block">
                  <strong>Federal budget</strong>
                  <span>Appropriations and ministry spending</span>
                </Link>
                <Link href="/assembly/code" className="lr-directory-item !block">
                  <strong>Terena Code</strong>
                  <span>Laws in force and the records behind them</span>
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="lr-card lr-card-pad mt-5" aria-labelledby="cabinet-heading">
          <div className="lr-row">
            <div>
              <h2 id="cabinet-heading" className="lr-section-title">
                The Cabinet
              </h2>
              <p className="lr-meta mt-1">
                {cabinet.status === "loading"
                  ? "Loading the ministries..."
                  : cabinet.status === "error"
                    ? "Cabinet record unavailable"
                    : `${filled} of ${positions.length} portfolios filled · ${vacant} vacant`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href="/assembly/accountability" className="lr-btn lr-btn-sm">
                Ministerial censure
              </Link>
              <Link href="/budget" className="lr-btn lr-btn-sm">
                Budget
              </Link>
            </div>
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
            <div className="lr-table-wrap mt-4">
              <table className="lr-table">
                <thead>
                  <tr>
                    <th scope="col">Ministry</th>
                    <th scope="col">Portfolio</th>
                    <th scope="col">Minister</th>
                    <th scope="col">Party</th>
                    <th scope="col">Status</th>
                    <th scope="col" />
                  </tr>
                </thead>
                <tbody>
                  {positions.map((position) => (
                    <tr key={position.id}>
                      <td className="align-top">
                        <span className="lr-label">{position.group ?? "Ministry"}</span>
                      </td>
                      <th scope="row" className="align-top">
                        <Link
                          href={`/country/ter/executive/cabinet/${position.id}/office`}
                          className="font-semibold hover:text-[var(--lr-accent-ink)]"
                        >
                          {position.name}
                        </Link>
                      </th>
                      <td className="align-top">
                        {position.member ? (
                          <span className="flex items-start gap-2.5">
                            {position.member.avatarUrl ? (
                              <Image
                                src={position.member.avatarUrl}
                                alt={`Portrait of ${position.member.characterName ?? "the minister"}`}
                                width={40}
                                height={40}
                                unoptimized
                                className="h-10 w-10 shrink-0 rounded border border-[var(--lr-divider)] object-cover"
                              />
                            ) : (
                              <Initials name={position.member.characterName ?? "V"} />
                            )}
                            <span className="min-w-0">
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
                                <span className="mt-0.5 block text-xs text-[var(--lr-muted)]">
                                  Acting minister
                                </span>
                              ) : null}
                            </span>
                          </span>
                        ) : (
                          <span className="text-[var(--lr-muted)]">Vacant</span>
                        )}
                      </td>
                      <td className="align-top">
                        {position.member ? (
                          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--lr-muted)]">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{
                                background: position.member.partyColor ?? "#777777",
                              }}
                            />
                            {position.member.partyName ?? "Independent"}
                          </span>
                        ) : (
                          <span className="text-xs text-[var(--lr-muted)]">No appointment</span>
                        )}
                      </td>
                      <td className="align-top">
                        {position.member ? (
                          <span className="lr-status lr-status-accent">Filled</span>
                        ) : (
                          <span className="lr-status">Vacant</span>
                        )}
                      </td>
                      <td className="align-top text-right">
                        <Link
                          href={`/country/ter/executive/cabinet/${position.id}/office`}
                          className="lr-link text-xs font-semibold"
                        >
                          Open ministry
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="lr-card lr-card-pad mt-5" aria-labelledby="governance-heading">
          <h2 id="governance-heading" className="lr-section-title">
            How the Republic is governed
          </h2>
          <div className="lr-grid lr-grid-3 mt-4">
            <div className="border-t border-[var(--lr-divider)] pt-3">
              <h3 className="text-[1.02rem] font-semibold">The Presidency</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                Head of state and chief executive, elected by the nation. Administers the law and
                leads the federal government from Valen.
              </p>
              <Link
                href="/government/executive"
                className="lr-link mt-2 inline-block text-xs font-semibold"
              >
                Executive powers
              </Link>
            </div>
            <div className="border-t border-[var(--lr-divider)] pt-3">
              <h3 className="text-[1.02rem] font-semibold">The National Assembly</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--lr-muted)]">
                420 members elected by single transferable vote across 48 districts. Writes the
                statute book, authorizes supply and reviews the executive.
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
