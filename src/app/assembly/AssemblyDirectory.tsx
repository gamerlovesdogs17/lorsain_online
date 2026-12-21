"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { bypassNextImageOptimization } from "@/lib/images/bypassImageOptimization";
import type {
  TerenaAssemblyMember,
  TerenaAssemblyReadModel,
} from "@/lib/countries/ter/assemblyRead";
import { AssemblyRosterMap, POLITICAL_FILL_COLORS, type PoliticalFill } from "./AssemblyRosterMap";

type PartyGroup = {
  partyId: string;
  partyName: string;
  partyColor: string;
  seats: number;
  members: TerenaAssemblyMember[];
};

function profileHref(member: TerenaAssemblyMember): string {
  if (!member.isNPP && member.sequentialId != null) {
    return `/character/${member.sequentialId}`;
  }
  return `/politicians/npp/${member.sequentialId ?? member.characterId}`;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function seatLabel(count: number): string {
  return `${count} ${count === 1 ? "seat" : "seats"}`;
}

function groupByParty(members: TerenaAssemblyMember[]): PartyGroup[] {
  const groups = new Map<string, PartyGroup>();
  for (const member of members) {
    const partyId = member.party || "independent";
    const group = groups.get(partyId) ?? {
      partyId,
      partyName: member.partyName || "Independent",
      partyColor: member.partyColor || "#777777",
      seats: 0,
      members: [],
    };
    group.seats += member.seatsHeld;
    group.members.push(member);
    groups.set(partyId, group);
  }
  return Array.from(groups.values())
    .map((group) => ({
      ...group,
      members: [...group.members].sort((a, b) => a.characterName.localeCompare(b.characterName)),
    }))
    .sort((a, b) => b.seats - a.seats || a.partyName.localeCompare(b.partyName));
}

function MemberAvatar({ member }: { member: TerenaAssemblyMember }) {
  if (member.avatarUrl) {
    return (
      <Image
        src={member.avatarUrl}
        alt=""
        width={36}
        height={36}
        loading="lazy"
        unoptimized={bypassNextImageOptimization(member.avatarUrl)}
        className="h-9 w-9 shrink-0 rounded-full border border-[var(--lr-card-border)] object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--lr-card-border)] bg-[var(--lr-surface-muted)] text-xs font-semibold text-[var(--lr-muted)]"
    >
      {initials(member.characterName)}
    </span>
  );
}

function MemberCard({
  member,
  onSelectConstituency,
}: {
  member: TerenaAssemblyMember;
  onSelectConstituency?: (id: string) => void;
}) {
  const href = profileHref(member);
  const canOpenConstituency = Boolean(member.constituencyId && onSelectConstituency);
  return (
    <li className="flex items-start gap-3 py-2">
      <Link href={href} className="shrink-0" aria-label={`Open ${member.characterName}'s profile`}>
        <MemberAvatar member={member} />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <Link href={href} className="lr-link font-medium leading-snug">
            {member.characterName}
          </Link>
          {member.seatsHeld > 1 ? (
            <span className="text-xs tabular-nums text-[var(--lr-muted)]">
              {seatLabel(member.seatsHeld)}
            </span>
          ) : null}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--lr-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ background: member.partyColor }}
            />
            {member.partyName}
          </span>
          <span aria-hidden="true">·</span>
          {canOpenConstituency ? (
            <button
              type="button"
              className="lr-link text-left"
              onClick={() => onSelectConstituency?.(member.constituencyId!)}
            >
              {member.constituency}
            </button>
          ) : (
            <span>{member.constituency}</span>
          )}
        </div>
      </div>
    </li>
  );
}

function MemberGroups({
  members,
  emptyText,
  onSelectConstituency,
}: {
  members: TerenaAssemblyMember[];
  emptyText: string;
  onSelectConstituency?: (id: string) => void;
}) {
  const groups = useMemo(() => groupByParty(members), [members]);
  if (groups.length === 0) {
    return <p className="mt-3 text-sm text-[var(--lr-muted)]">{emptyText}</p>;
  }
  return (
    <div className="mt-3 space-y-3">
      {groups.map((group) => (
        <div
          key={group.partyId}
          className="rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] bg-[var(--lr-surface)] px-3 py-2"
        >
          <div className="flex items-center justify-between gap-3 border-b border-[var(--lr-divider)] pb-2">
            <span className="flex min-w-0 items-center gap-2 text-sm font-semibold">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: group.partyColor }}
              />
              <span className="truncate">{group.partyName}</span>
            </span>
            <span className="shrink-0 text-xs font-semibold tabular-nums text-[var(--lr-muted)]">
              {seatLabel(group.seats)}
            </span>
          </div>
          <ul className="divide-y divide-[var(--lr-divider)]">
            {group.members.map((member) => (
              <MemberCard
                key={member.characterId || `${member.characterName}-${member.constituency}`}
                member={member}
                onSelectConstituency={onSelectConstituency}
              />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function PartyTotals({
  groups,
  activeParty,
  onToggleParty,
}: {
  groups: Array<{ partyId: string; partyName: string; partyColor: string; seats: number }>;
  activeParty: string;
  onToggleParty: (partyId: string) => void;
}) {
  if (groups.length === 0) {
    return <p className="mt-2 text-sm text-[var(--lr-muted)]">No seated parties are recorded.</p>;
  }
  const total = groups.reduce((sum, group) => sum + group.seats, 0) || 1;
  return (
    <ul className="mt-3 space-y-1.5">
      {groups.map((group) => {
        const selected = activeParty === group.partyId;
        const share = Math.max(2, Math.round((group.seats / total) * 100));
        return (
          <li key={group.partyId}>
            <button
              type="button"
              className={`w-full rounded-md px-2 py-1.5 text-left text-sm transition-colors ${
                selected
                  ? "bg-[var(--lr-accent-soft)] text-[var(--lr-accent-ink)]"
                  : "hover:bg-[var(--lr-surface-subtle)]"
              }`}
              aria-pressed={selected}
              onClick={() => onToggleParty(group.partyId)}
            >
              <span className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ background: group.partyColor }}
                  />
                  <span className="truncate font-medium">{group.partyName}</span>
                </span>
                <span className="shrink-0 tabular-nums text-[var(--lr-muted)]">{group.seats}</span>
              </span>
              <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-[var(--lr-surface-muted)]">
                <span
                  className="block h-full rounded-full"
                  style={{ width: `${share}%`, background: group.partyColor }}
                />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function leadingPartyFill(rows: TerenaAssemblyMember[] | undefined): PoliticalFill {
  if (!rows) {
    return {
      state: "unavailable",
      color: POLITICAL_FILL_COLORS.unavailable,
      label: "No data",
      detail: "",
    };
  }
  const total = rows.reduce((sum, row) => sum + row.seatsHeld, 0);
  if (total === 0) {
    return {
      state: "vacant",
      color: POLITICAL_FILL_COLORS.vacant,
      label: "Vacant",
      detail: "0 seats filled",
    };
  }
  const groups = groupByParty(rows).filter((group) => group.seats > 0);
  const topSeats = groups[0]?.seats ?? 0;
  const tied = groups.filter((group) => group.seats === topSeats);
  if (tied.length > 1) {
    return {
      state: "tie",
      color: POLITICAL_FILL_COLORS.tie,
      label: "Tied",
      detail: tied.map((group) => `${group.partyName} ${group.seats}`).join(", "),
    };
  }
  const top = groups[0];
  if (!top) {
    return {
      state: "vacant",
      color: POLITICAL_FILL_COLORS.vacant,
      label: "Vacant",
      detail: "0 seats filled",
    };
  }
  return {
    state: "party",
    color: top.partyColor,
    label: top.partyName,
    detail: `${top.seats} of ${total} seats`,
  };
}

export function AssemblyDirectory({
  assembly,
  partyFilter: controlledPartyFilter,
  onPartyFilterChange,
}: {
  assembly: TerenaAssemblyReadModel | null;
  partyFilter?: string;
  onPartyFilterChange?: (partyId: string) => void;
}) {
  const [selectedProvinceId, setSelectedProvinceId] = useState<string | null>(null);
  const [selectedConstituencyId, setSelectedConstituencyId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [internalPartyFilter, setInternalPartyFilter] = useState("all");
  const partyFilter = controlledPartyFilter ?? internalPartyFilter;
  const setPartyFilter = (next: string | ((current: string) => string)) => {
    const value = typeof next === "function" ? next(partyFilter) : next;
    if (onPartyFilterChange) onPartyFilterChange(value);
    else setInternalPartyFilter(value);
  };

  const provinces = useMemo(() => assembly?.provinces ?? [], [assembly]);
  const constituencies = useMemo(() => assembly?.constituencies ?? [], [assembly]);
  const members = useMemo(() => assembly?.members ?? [], [assembly]);
  const composition = useMemo(() => assembly?.composition ?? [], [assembly]);

  const provinceName = useMemo(
    () => new Map(provinces.map((row) => [row.id.toUpperCase(), row.name] as const)),
    [provinces]
  );
  const selectedProvince = selectedProvinceId
    ? provinces.find((row) => row.id.toUpperCase() === selectedProvinceId.toUpperCase())
    : undefined;
  const selectedConstituency = selectedConstituencyId
    ? constituencies.find((row) => row.id.toUpperCase() === selectedConstituencyId.toUpperCase())
    : undefined;

  const membersByConstituency = useMemo(() => {
    const map = new Map<string, TerenaAssemblyMember[]>();
    for (const member of members) {
      if (!member.constituencyId) continue;
      const key = member.constituencyId.toUpperCase();
      const list = map.get(key) ?? [];
      list.push(member);
      map.set(key, list);
    }
    return map;
  }, [members]);

  const memberSeatsByConstituency = useMemo(() => {
    const map = new Map<string, number>();
    for (const [key, list] of membersByConstituency) {
      map.set(
        key,
        list.reduce((sum, member) => sum + member.seatsHeld, 0)
      );
    }
    return map;
  }, [membersByConstituency]);

  const provincePolitical = useMemo(() => {
    const map = new Map<string, PoliticalFill>();
    for (const province of provinces) {
      const key = province.id.toUpperCase();
      map.set(
        key,
        leadingPartyFill(
          members.filter((member) => member.provinceIds.some((id) => id.toUpperCase() === key))
        )
      );
    }
    return map;
  }, [members, provinces]);

  const districtPolitical = useMemo(() => {
    const map = new Map<string, PoliticalFill>();
    for (const district of constituencies) {
      const key = district.id.toUpperCase();
      map.set(key, leadingPartyFill(membersByConstituency.get(key)));
    }
    return map;
  }, [constituencies, membersByConstituency]);

  const regionConstituencies = useMemo(() => {
    if (!selectedProvinceId) return [];
    const key = selectedProvinceId.toUpperCase();
    return constituencies.filter((row) => row.provinceIds.some((id) => id.toUpperCase() === key));
  }, [constituencies, selectedProvinceId]);

  const regionMembers = useMemo(() => {
    if (!selectedProvinceId) return [];
    const key = selectedProvinceId.toUpperCase();
    return members.filter((member) => member.provinceIds.some((id) => id.toUpperCase() === key));
  }, [members, selectedProvinceId]);

  const constituencyMembers = useMemo(() => {
    if (!selectedConstituencyId) return [];
    return (membersByConstituency.get(selectedConstituencyId.toUpperCase()) ?? []).slice();
  }, [membersByConstituency, selectedConstituencyId]);

  const partyTotalsFor = (rows: TerenaAssemblyMember[]) =>
    groupByParty(rows).map((group) => ({
      partyId: group.partyId,
      partyName: group.partyName,
      partyColor: group.partyColor,
      seats: group.seats,
    }));

  const nationalPartyGroups = composition.map((row) => ({
    partyId: row.partyId,
    partyName: row.partyName,
    partyColor: row.partyColor,
    seats: row.seats,
  }));

  const searchResults = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    return members
      .filter((member) => partyFilter === "all" || member.party === partyFilter)
      .filter((member) => {
        if (!needle) return true;
        const provinceNames = member.provinceIds
          .map((id) => provinceName.get(id.toUpperCase()) ?? "")
          .join(" ");
        return [member.characterName, member.constituency, member.partyName, provinceNames]
          .join(" ")
          .toLowerCase()
          .includes(needle);
      });
  }, [members, partyFilter, provinceName, searchQuery]);

  const partyFiltered = (rows: TerenaAssemblyMember[]) =>
    partyFilter === "all" ? rows : rows.filter((member) => member.party === partyFilter);

  const hasActiveSearch = searchQuery.trim().length > 0;
  const hasPartyFilter = partyFilter !== "all";

  function selectProvince(provinceId: string) {
    setSelectedProvinceId(provinceId.toUpperCase());
    setSelectedConstituencyId(null);
  }

  function selectConstituency(constituencyId: string) {
    const key = constituencyId.toUpperCase();
    const district = constituencies.find((row) => row.id.toUpperCase() === key);
    if (!district) return;
    setSelectedProvinceId((current) => {
      if (
        current &&
        district.provinceIds.some((id) => id.toUpperCase() === current.toUpperCase())
      ) {
        return current;
      }
      return district.provinceIds[0]?.toUpperCase() ?? current;
    });
    setSelectedConstituencyId(key);
  }

  function clearSelectionToNation() {
    setSelectedProvinceId(null);
    setSelectedConstituencyId(null);
  }

  function partyNamesFor(ids: string[]): string {
    return ids
      .map((id) => provinceName.get(id.toUpperCase()))
      .filter((name): name is string => Boolean(name))
      .join(", ");
  }

  const partyOptions = composition.map((row) => ({
    id: row.partyId,
    label: row.partyName,
  }));

  const controls = (
    <div className="flex flex-col gap-2 border-b border-[var(--lr-divider)] pb-3 sm:flex-row sm:items-center">
      <label className="min-w-0 flex-1">
        <span className="sr-only">Search Assembly members or districts</span>
        <input
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Search members, districts or regions"
          className="lr-input !h-9 !min-h-0 w-full"
        />
      </label>
      <label className="flex items-center gap-2 text-xs text-[var(--lr-muted)]">
        <span>Party</span>
        <select
          value={partyFilter}
          onChange={(event) => setPartyFilter(event.target.value)}
          className="lr-input !h-9 !min-h-0 max-w-[190px]"
          aria-label="Filter members by party"
        >
          <option value="all">All parties</option>
          {partyOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      {hasActiveSearch || hasPartyFilter ? (
        <button
          type="button"
          className="lr-btn lr-btn-sm lr-btn-ghost shrink-0"
          onClick={() => {
            setSearchQuery("");
            setPartyFilter("all");
          }}
        >
          Clear
        </button>
      ) : null}
    </div>
  );

  if (!assembly) {
    return (
      <div className="lr-empty mt-4 !mt-0">
        <p className="lr-empty-strong">Representation directory unavailable</p>
        <p className="mt-1">
          Current Assembly mandates could not be read. No historical or placeholder members are
          shown as sitting representatives.
        </p>
      </div>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.42fr)_minmax(330px,0.92fr)] lg:items-start">
      <div className="min-w-0">
        <AssemblyRosterMap
          provinces={provinces}
          constituencies={constituencies}
          selectedProvinceId={selectedProvinceId}
          selectedConstituencyId={selectedConstituencyId}
          memberSeatsByConstituency={memberSeatsByConstituency}
          provincePolitical={provincePolitical}
          districtPolitical={districtPolitical}
          onSelectProvince={selectProvince}
          onSelectConstituency={selectConstituency}
          onBackToRegion={() => setSelectedConstituencyId(null)}
          onBackToNation={clearSelectionToNation}
        />
        <div
          className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 px-1 text-xs text-[var(--lr-muted)]"
          aria-label="Map colour legend"
        >
          {composition.map((row) => (
            <span key={row.partyId} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ background: row.partyColor }}
              />
              {row.partyName}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: POLITICAL_FILL_COLORS.tie }}
            />
            Tied
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: POLITICAL_FILL_COLORS.vacant }}
            />
            Vacant
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: POLITICAL_FILL_COLORS.unavailable }}
            />
            No data
          </span>
        </div>
        <p className="mt-1 px-1 text-[0.7rem] leading-relaxed text-[var(--lr-muted)]">
          Colours show the leading party by sitting seats in each region or district. A district
          that crosses regional boundaries counts once in national totals.
        </p>
      </div>

      <div className="min-w-0 rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] bg-[var(--lr-surface-subtle)] p-3.5 lg:max-h-[590px] lg:overflow-y-auto">
        {controls}

        {hasActiveSearch ? (
          <div className="mt-4">
            <p className="lr-kicker">Assembly directory</p>
            <h3 className="lr-section-title mt-1">Search results</h3>
            <p className="lr-meta mt-1">
              {searchResults.length} of {members.length} sitting members match
              {hasPartyFilter ? " this party and search" : " this search"}.
            </p>
            <MemberGroups
              members={searchResults}
              emptyText="No sitting members match this search."
              onSelectConstituency={selectConstituency}
            />
          </div>
        ) : selectedProvince ? (
          selectedConstituency ? (
            <div className="mt-4" aria-live="polite">
              <nav
                className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--lr-muted)]"
                aria-label="Representation directory navigation"
              >
                <button type="button" className="lr-link" onClick={clearSelectionToNation}>
                  All regions
                </button>
                <span aria-hidden="true">/</span>
                <button
                  type="button"
                  className="lr-link"
                  onClick={() => setSelectedConstituencyId(null)}
                >
                  {selectedProvince.name}
                </button>
                <span aria-hidden="true">/</span>
                <span>{selectedConstituency.name}</span>
              </nav>
              <h3 className="lr-section-title mt-2">{selectedConstituency.name}</h3>
              <p className="lr-meta mt-1">
                {selectedConstituency.provinceIds.length > 1
                  ? "District crossing regional boundaries"
                  : `District in ${selectedProvince.name}`}
              </p>

              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-md border border-[var(--lr-card-border)] bg-[var(--lr-surface)] px-2 py-2">
                  <div className="text-lg font-semibold tabular-nums">
                    {memberSeatsByConstituency.get(selectedConstituency.id.toUpperCase()) ?? 0}
                  </div>
                  <div className="lr-label mt-0.5">Seats filled</div>
                </div>
                <div className="rounded-md border border-[var(--lr-card-border)] bg-[var(--lr-surface)] px-2 py-2">
                  <div className="text-lg font-semibold tabular-nums">
                    {selectedConstituency.seats}
                  </div>
                  <div className="lr-label mt-0.5">Seats allotted</div>
                </div>
                <div className="rounded-md border border-[var(--lr-card-border)] bg-[var(--lr-surface)] px-2 py-2">
                  <div className="text-lg font-semibold tabular-nums">
                    {Math.max(
                      0,
                      selectedConstituency.seats -
                        (memberSeatsByConstituency.get(selectedConstituency.id.toUpperCase()) ?? 0)
                    )}
                  </div>
                  <div className="lr-label mt-0.5">Vacant</div>
                </div>
              </div>

              <p className="mt-3 rounded-md border border-[var(--lr-card-border)] bg-[var(--lr-surface)] px-3 py-2 text-xs leading-relaxed text-[var(--lr-muted)]">
                {selectedConstituency.provinceIds.length > 1
                  ? `Geographic association: ${partyNamesFor(selectedConstituency.provinceIds)}. This is one Assembly district. Its seats are counted once in national totals and are not divided between regions.`
                  : `Geographic association: ${partyNamesFor(selectedConstituency.provinceIds) || selectedProvince.name}. Members listed here hold this district mandate.`}
              </p>

              <div className="lr-row mt-4">
                <h4 className="lr-section-title">Representatives by party</h4>
                <span className="lr-meta">{constituencyMembers.length} sitting</span>
              </div>
              <MemberGroups
                members={partyFiltered(constituencyMembers)}
                emptyText={
                  constituencyMembers.length === 0
                    ? "No sitting member is recorded for this district. All seats are vacant."
                    : "No sitting member in this district matches the party filter."
                }
              />
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="lr-btn lr-btn-sm"
                  onClick={() => setSelectedConstituencyId(null)}
                >
                  Back to {selectedProvince.name}
                </button>
                <button
                  type="button"
                  className="lr-btn lr-btn-sm lr-btn-ghost"
                  onClick={clearSelectionToNation}
                >
                  National view
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4" aria-live="polite">
              <nav
                className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--lr-muted)]"
                aria-label="Representation directory navigation"
              >
                <button type="button" className="lr-link" onClick={clearSelectionToNation}>
                  All regions
                </button>
                <span aria-hidden="true">/</span>
                <span>{selectedProvince.name}</span>
              </nav>
              <h3 className="lr-section-title mt-2">{selectedProvince.name}</h3>
              <p className="lr-meta mt-1">
                {regionConstituencies.length}{" "}
                {regionConstituencies.length === 1 ? "district" : "districts"} associated
                {" · "}
                {regionMembers.length} sitting{" "}
                {regionMembers.length === 1 ? "representative" : "representatives"}
              </p>
              {regionConstituencies.some((row) => row.crossesProvinceBoundaries) ? (
                <p className="mt-2 rounded-md border border-[var(--lr-card-border)] bg-[var(--lr-surface)] px-3 py-2 text-xs leading-relaxed text-[var(--lr-muted)]">
                  Some districts cross regional boundaries. They appear under each region they
                  touch, but their seats belong to one district mandate and are counted once in
                  national totals.
                </p>
              ) : null}

              <div className="mt-4">
                <h4 className="lr-section-title">Party seat totals</h4>
                <p className="lr-meta mt-1">Among representatives from associated districts</p>
                <PartyTotals
                  groups={partyTotalsFor(regionMembers)}
                  activeParty={partyFilter}
                  onToggleParty={(partyId) =>
                    setPartyFilter((current) => (current === partyId ? "all" : partyId))
                  }
                />
              </div>

              <div className="mt-5">
                <h4 className="lr-section-title">Districts</h4>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  {regionConstituencies.map((district) => {
                    const filled = memberSeatsByConstituency.get(district.id.toUpperCase()) ?? 0;
                    const vacant = Math.max(0, district.seats - filled);
                    return (
                      <button
                        key={district.id}
                        type="button"
                        className="rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] bg-[var(--lr-surface)] px-3 py-2 text-left transition-colors hover:border-[var(--lr-accent-ink)] hover:bg-[var(--lr-accent-soft)]"
                        onClick={() => setSelectedConstituencyId(district.id)}
                      >
                        <span className="block truncate text-sm font-semibold">
                          {district.name}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--lr-muted)]">
                          <span className="tabular-nums">
                            {filled} of {district.seats} filled
                          </span>
                          {vacant > 0 ? (
                            <span className="font-medium text-[var(--lr-ink)]">
                              {seatLabel(vacant)} vacant
                            </span>
                          ) : null}
                        </span>
                        {district.crossesProvinceBoundaries ? (
                          <span className="mt-1 block text-[0.68rem] font-medium text-[var(--lr-muted)]">
                            Crosses regional boundaries
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-5">
                <div className="lr-row">
                  <h4 className="lr-section-title">Representatives by party</h4>
                  <span className="lr-meta">{partyFiltered(regionMembers).length} shown</span>
                </div>
                <MemberGroups
                  members={partyFiltered(regionMembers)}
                  emptyText={
                    regionMembers.length === 0
                      ? "No sitting representatives are recorded for these districts."
                      : "No sitting representative matches the party filter."
                  }
                  onSelectConstituency={selectConstituency}
                />
              </div>
            </div>
          )
        ) : (
          <div className="mt-4" aria-live="polite">
            <p className="lr-kicker">Assembly directory</p>
            <h3 className="lr-section-title mt-1">The 21 regions</h3>
            <p className="lr-meta mt-1">
              {constituencies.length} districts · {assembly.totalSeats} Assembly seats ·{" "}
              {assembly.filledSeats} filled · {assembly.vacantSeats} vacant
            </p>
            <p className="mt-2 text-xs leading-relaxed text-[var(--lr-muted)]">
              Select a region on the map or in the list to see its districts and sitting
              representatives. National totals come from current Assembly mandates.
            </p>

            <div className="mt-4">
              <h4 className="lr-section-title">National party totals</h4>
              <PartyTotals
                groups={nationalPartyGroups}
                activeParty={partyFilter}
                onToggleParty={(partyId) =>
                  setPartyFilter((current) => (current === partyId ? "all" : partyId))
                }
              />
            </div>

            {hasPartyFilter ? (
              <div className="mt-5">
                <div className="lr-row">
                  <h4 className="lr-section-title">Members in this party</h4>
                  <span className="lr-meta">{searchResults.length} sitting</span>
                </div>
                <MemberGroups
                  members={searchResults}
                  emptyText="No sitting member matches this party filter."
                  onSelectConstituency={selectConstituency}
                />
              </div>
            ) : null}

            <div className="mt-5">
              <h4 className="lr-section-title">Regions</h4>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {[...provinces]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((province) => {
                    const key = province.id.toUpperCase();
                    const count = constituencies.filter((row) =>
                      row.provinceIds.some((id) => id.toUpperCase() === key)
                    ).length;
                    return (
                      <button
                        key={province.id}
                        type="button"
                        className="rounded-[var(--lr-radius)] border border-[var(--lr-card-border)] bg-[var(--lr-surface)] px-3 py-2 text-left transition-colors hover:border-[var(--lr-accent-ink)] hover:bg-[var(--lr-accent-soft)]"
                        onClick={() => selectProvince(province.id)}
                      >
                        <span className="block truncate text-sm font-semibold">
                          {province.name}
                        </span>
                        <span className="mt-0.5 block text-xs text-[var(--lr-muted)]">
                          {count} {count === 1 ? "district" : "districts"}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
