import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import {
  CivilSocietyHeader,
  CivilSocietyLoadError,
  CivilSocietyUnseeded,
} from "../CivilSocietyHeader";
import { MediaPanel } from "../MediaPanel";
import { loadCivilSocietyPageData } from "../pageData";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Media desks"),
  description:
    "Terena media organizations: ownership, audience reach, credibility, licence status, reports and editorials.",
};

export default async function CivilSocietyMediaPage() {
  const { data, error } = await loadCivilSocietyPageData();
  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <CivilSocietyHeader
          kicker="Civil Society · Media"
          title="Media desks"
          lede="Outlets, newsrooms and the public record they publish. Reports cite persisted records; editorials are labeled as the view of the outlet."
          turn={data?.currentTurn}
        />
        {error ? <CivilSocietyLoadError message={error} /> : null}
        {data && !data.seeded ? <CivilSocietyUnseeded /> : null}
        {data?.seeded ? <MediaPanel data={data} /> : null}
      </div>
    </div>
  );
}
