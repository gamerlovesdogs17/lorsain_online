/**
 * Homepage LATEST ticker. Every entry comes from a persisted record in the
 * current world: published news, bills, party leadership records or elections.
 * Nothing here is a static headline or a decorative statistic.
 */
import type { Db } from "mongodb";
import { newsPostsCollection } from "@/lib/db/repositories/newsPosts";
import { billsCollection } from "@/lib/db/repositories/bills";
import { politicalPartiesCollection } from "@/lib/db/repositories/politicalParties";
import { charactersCollection } from "@/lib/db/repositories/characters";
import { nppsCollection } from "@/lib/db/repositories/npps";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { electionRegionLabel } from "@/lib/elections/electionRegionLabel";

export interface LatestTickerItem {
  id: string;
  text: string;
  href: string | null;
  timestamp: string | null;
}

function shortText(value: string, max = 96): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).trimEnd()}…`;
}

function billStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    proposed: "filed",
    voting: "at vote",
    passed_chamber: "passed its chamber",
    passed_one_chamber: "passed one chamber",
    enacted: "enacted",
    signed: "signed",
    vetoed: "vetoed",
    rejected: "rejected",
    failed: "failed",
    withdrawn: "withdrawn",
  };
  return labels[status] ?? status.replaceAll("_", " ");
}

function electionTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    president: "Presidential election",
    special_president: "Special presidential election",
    terAssembly: "Assembly election",
    special_terAssembly: "Assembly by-election",
    house: "House election",
    senate: "Senate election",
    governor: "Governor election",
    commons: "Commons election",
    special_commons: "Commons by-election",
  };
  return labels[type] ?? `${type.replaceAll("_", " ")} election`;
}

export async function loadLatestTickerItems(db: Db, limit = 8): Promise<LatestTickerItem[]> {
  const [posts, bills, parties, elections] = await Promise.all([
    newsPostsCollection(db)
      .find(
        {
          parentId: { $exists: false },
          "moderation.status": { $nin: ["hidden", "removed"] },
          $or: [{ feedType: { $exists: false } }, { feedType: "article" }],
        },
        { projection: { title: 1, content: 1, createdAt: 1, category: 1 } }
      )
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray()
      .catch(() => []),
    billsCollection(db)
      .find(
        { countryId: "TER" },
        { projection: { title: 1, status: 1, proposedAt: 1, updatedAt: 1 } }
      )
      .sort({ updatedAt: -1, proposedAt: -1 })
      .limit(limit)
      .toArray()
      .catch(() => []),
    politicalPartiesCollection(db)
      .find(
        { countryId: "TER", isDefunct: { $ne: true } },
        {
          projection: {
            name: 1,
            sequentialId: 1,
            chairId: 1,
            chairNppId: 1,
            updatedAt: 1,
          },
        }
      )
      .sort({ updatedAt: -1 })
      .limit(limit)
      .toArray()
      .catch(() => []),
    electionsCollection(db)
      .find(
        { countryId: "TER" },
        { projection: { electionType: 1, state: 1, status: 1, updatedAt: 1, endTime: 1 } }
      )
      .sort({ updatedAt: -1 })
      .limit(limit)
      .toArray()
      .catch(() => []),
  ]);

  const chairCharIds = parties
    .map((party) => party.chairId)
    .filter((id): id is NonNullable<typeof id> => !!id);
  const chairNppIds = parties
    .map((party) => party.chairNppId)
    .filter((id): id is NonNullable<typeof id> => !!id);
  const [chairs, nppChairs] = await Promise.all([
    chairCharIds.length
      ? charactersCollection(db)
          .find({ _id: { $in: chairCharIds } }, { projection: { name: 1 } })
          .toArray()
      : [],
    chairNppIds.length
      ? nppsCollection(db)
          .find({ _id: { $in: chairNppIds } }, { projection: { name: 1 } })
          .toArray()
      : [],
  ]);
  const chairNames = new Map<string, string>([
    ...chairs.map((row) => [row._id.toString(), row.name] as const),
    ...nppChairs.map((row) => [row._id.toString(), row.name] as const),
  ]);

  const items: Array<LatestTickerItem & { sortTime: number }> = [];
  for (const post of posts) {
    const title = post.title?.trim() || post.content || "News dispatch";
    const createdAt = post.createdAt instanceof Date ? post.createdAt : null;
    items.push({
      id: `news-${post._id.toString()}`,
      text: shortText(title),
      href: `/news/post/${post._id.toString()}`,
      timestamp: createdAt?.toISOString() ?? null,
      sortTime: createdAt?.getTime() ?? 0,
    });
  }
  for (const bill of bills) {
    const updated =
      bill.updatedAt instanceof Date
        ? bill.updatedAt
        : bill.proposedAt instanceof Date
          ? bill.proposedAt
          : null;
    items.push({
      id: `bill-${bill._id.toString()}`,
      text: shortText(`Bill: ${bill.title} (${billStatusLabel(bill.status)})`, 110),
      href: `/congress/bills/${bill._id.toString()}`,
      timestamp: updated?.toISOString() ?? null,
      sortTime: updated?.getTime() ?? 0,
    });
  }
  for (const party of parties) {
    const chairId = (party.chairId ?? party.chairNppId)?.toString();
    if (!chairId) continue;
    const chairName = chairNames.get(chairId);
    if (!chairName) continue;
    const updated = party.updatedAt instanceof Date ? party.updatedAt : null;
    items.push({
      id: `party-leader-${party._id.toString()}-${chairId}`,
      text: shortText(`${party.name}: ${chairName} is party chair`),
      href: `/country/ter/parties/${party.sequentialId}`,
      timestamp: updated?.toISOString() ?? null,
      sortTime: updated?.getTime() ?? 0,
    });
  }
  for (const election of elections) {
    const updated =
      election.updatedAt instanceof Date
        ? election.updatedAt
        : election.endTime instanceof Date
          ? election.endTime
          : null;
    const status =
      election.status === "active"
        ? "is open"
        : election.status === "upcoming"
          ? "is scheduled"
          : election.status === "resolved" || election.status === "completed"
            ? "has results"
            : `is ${election.status}`;
    const region = electionRegionLabel("TER", election.state);
    const place = region === "Terena" ? "" : ` in ${region}`;
    items.push({
      id: `election-${election._id.toString()}`,
      text: shortText(`${electionTypeLabel(election.electionType)}${place} ${status}`, 110),
      href: "/elections",
      timestamp: updated?.toISOString() ?? null,
      sortTime: updated?.getTime() ?? 0,
    });
  }

  items.sort((a, b) => b.sortTime - a.sortTime || a.id.localeCompare(b.id));
  const seen = new Set<string>();
  const result: LatestTickerItem[] = [];
  for (const item of items) {
    if (seen.has(item.text)) continue;
    seen.add(item.text);
    result.push({ id: item.id, text: item.text, href: item.href, timestamp: item.timestamp });
    if (result.length >= limit) break;
  }
  return result;
}
