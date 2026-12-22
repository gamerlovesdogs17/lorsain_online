import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import {
  CivilSocietyHeader,
  CivilSocietyLoadError,
  CivilSocietyUnseeded,
} from "../CivilSocietyHeader";
import { EventsSection } from "../EventsSection";
import { loadCivilSocietyPageData } from "../pageData";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Civic events"),
  description:
    "Civic events and mobilization in Terena: rallies, petitions, public meetings and campaigns in progress.",
};

export default async function CivilSocietyEventsPage() {
  const { data, error } = await loadCivilSocietyPageData();
  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <CivilSocietyHeader
          kicker="Civil Society · Civic events"
          title="Civic events"
          lede="Rallies, petitions, public meetings and campaigns organized by civil society. Each event is a persisted record with a sponsor, schedule, permit status and outcome."
          turn={data?.currentTurn}
        />
        {error ? <CivilSocietyLoadError message={error} /> : null}
        {data && !data.seeded ? <CivilSocietyUnseeded /> : null}
        {data?.seeded ? <EventsSection initialData={data} /> : null}
      </div>
    </div>
  );
}
