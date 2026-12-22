import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { readProvincialDisplayData } from "@/lib/countries/ter/provincialAssemblyRead";
import { ProvincesDirectory } from "./ProvincesDirectory";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Provincial Assemblies"),
  description:
    "Terena's provincial assemblies: weighted party delegations, presiding officers, priorities, motions and voting records.",
};

export default async function ProvincesPage() {
  const db = await getDb();
  const auth = await getAuthUser().catch(() => null);
  const character = auth ? await getCharacterByUserId(db, auth.userId).catch(() => null) : null;
  let data = null;
  try {
    data = await readProvincialDisplayData(db, character?._id.toHexString() ?? null);
  } catch {
    data = null;
  }
  if (!data) {
    return (
      <div className="lr-page">
        <div className="lr-container py-10">
          <div className="lr-alert lr-alert-error">The provincial records could not be read.</div>
        </div>
      </div>
    );
  }
  return <ProvincesDirectory data={data} />;
}
