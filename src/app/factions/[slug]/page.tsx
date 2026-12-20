import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getAuthUserWithCharacter } from "@/lib/auth";
import { getDb } from "@/lib/mongodb";
import { sitePageTitle } from "@/lib/siteBrand";
import { loadTerenaFaction } from "@/lib/countries/ter/politics/factions";
import { FactionDetailClient } from "./FactionDetailClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const db = await getDb();
  const detail = await loadTerenaFaction(db, slug, null).catch(() => null);
  return {
    title: sitePageTitle(detail?.name ?? "Faction"),
    description: detail?.description ?? "Faction profile, platform and internal contest.",
  };
}

export default async function FactionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [db, viewer] = await Promise.all([getDb(), getAuthUserWithCharacter().catch(() => null)]);
  const detail = await loadTerenaFaction(db, slug, viewer?.character?._id.toString() ?? null);
  if (!detail) notFound();
  return <FactionDetailClient initial={detail} />;
}
