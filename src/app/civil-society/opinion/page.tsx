import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import {
  CivilSocietyHeader,
  CivilSocietyLoadError,
  CivilSocietyUnseeded,
} from "../CivilSocietyHeader";
import { OpinionPanel } from "../OpinionPanel";
import { loadCivilSocietyPageData } from "../pageData";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Public opinion"),
  description:
    "Terena public opinion: government approval, institutional trust, regional sentiment and issue priorities.",
};

export default async function CivilSocietyOpinionPage() {
  const { data, error } = await loadCivilSocietyPageData();
  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <CivilSocietyHeader
          kicker="Civil Society · Public opinion"
          title="Public opinion"
          lede="Approval, trust in institutions, regional mood and the issues that move them. Readings update gradually from observed conditions."
          turn={data?.currentTurn}
        />
        {error ? <CivilSocietyLoadError message={error} /> : null}
        {data && !data.seeded ? <CivilSocietyUnseeded /> : null}
        {data?.seeded ? <OpinionPanel opinion={data.opinion} /> : null}
      </div>
    </div>
  );
}
