import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { formatLorsainNumber } from "@/lib/currency/lorsainCurrency";
import { readProvincialDisplayData } from "@/lib/countries/ter/provincialAssemblyRead";
import geography from "@/lib/countries/ter/data/terena_geography.json";
import { PROVINCES_NAV } from "@/components/lorsain/sectionNavItems";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
import { ProvinceComposition } from "../ProvinceComposition";
import { ProvinceAssemblyWorkbench } from "../ProvinceAssemblyWorkbench";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ provinceId: string }>;
}): Promise<Metadata> {
  const { provinceId } = await params;
  const province = geography.provinces.find((row) => row.id === provinceId.toUpperCase());
  if (!province) return { title: sitePageTitle("Provincial Assembly") };
  return {
    title: sitePageTitle(`${province.name} Provincial Assembly`),
    description: `${province.name} Provincial Assembly: weighted party delegations, presiding officer, priorities, motions and voting record.`,
  };
}

export default async function ProvinceAssemblyPage({
  params,
}: {
  params: Promise<{ provinceId: string }>;
}) {
  const { provinceId: rawId } = await params;
  const provinceId = rawId.toUpperCase();
  const canonical = geography.provinces.find((row) => row.id === provinceId);
  if (!canonical) notFound();

  const db = await getDb();
  const auth = await getAuthUser().catch(() => null);
  const character = auth ? await getCharacterByUserId(db, auth.userId).catch(() => null) : null;
  let data = null;
  try {
    data = await readProvincialDisplayData(db, character?._id.toHexString() ?? null, {
      provinceId,
    });
  } catch {
    data = null;
  }
  const province = data?.provinces.find((row) => row.provinceId === provinceId) ?? null;
  if (!province) {
    return (
      <div className="lr-page">
        <div className="lr-container py-10">
          <div className="lr-alert lr-alert-error">The provincial records could not be read.</div>
        </div>
      </div>
    );
  }

  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="Provincial Assembly · Republic of Terena"
          title={province.name}
          lede={`${province.seats} seated ${province.seats === 1 ? "delegate" : "delegates"} · quorum ${province.quorum} · total voting weight ${formatLorsainNumber(province.totalWeight)} · population ${formatLorsainNumber(province.population)}`}
          emblem="provinces"
          tabs={PROVINCES_NAV}
          tabLabel="Provincial institutions"
          stats={[
            { label: "Turn", value: data?.turn ?? 1 },
            { label: "Date", value: data?.date ?? "Unavailable" },
            { label: "Delegates", value: province.seats },
            { label: "Voting weight", value: formatLorsainNumber(province.totalWeight) },
            { label: "Open motions", value: province.openMotions.length },
          ]}
          actions={
            <Link href="/provinces" className="lr-btn lr-btn-sm">
              All provinces
            </Link>
          }
        />

        <div className="mt-5 flex flex-wrap gap-2">
          <Link href={`/country/ter/region/${province.provinceId}`} className="lr-btn lr-btn-sm">
            Regional profile
          </Link>
          <Link href="/provinces/governors" className="lr-btn lr-btn-sm">
            Governors
          </Link>
          <Link href="/constitution" className="lr-btn lr-btn-sm">
            Constitution
          </Link>
          <Link href="/politics" className="lr-btn lr-btn-sm">
            Politics overview
          </Link>
        </div>

        <div className="mt-5 space-y-5">
          <ProvinceComposition province={province} />
          <ProvinceAssemblyWorkbench
            provinceId={province.provinceId}
            provinceName={province.name}
            turn={data?.turn ?? 1}
            openMotions={province.openMotions}
            decidedMotions={province.decidedMotions}
            delegates={province.delegates}
            playerDelegate={data?.playerDelegate ?? null}
            signedIn={Boolean(auth)}
          />
        </div>
      </div>
    </div>
  );
}
