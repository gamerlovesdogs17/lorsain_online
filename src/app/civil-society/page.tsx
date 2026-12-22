import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { sitePageTitle } from "@/lib/siteBrand";
import {
  CivilSocietyHeader,
  CivilSocietyLoadError,
  CivilSocietyUnseeded,
} from "./CivilSocietyHeader";
import { OrganizationsSection } from "./OrganizationsSection";
import { loadCivilSocietyPageData } from "./pageData";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Civil society organizations"),
  description:
    "Terena civil society directory: unions, employer associations, advocacy organizations and media desks.",
};

export default async function CivilSocietyPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const params = searchParams ? await searchParams : {};
  if (params.tab === "opinion") redirect("/civil-society/opinion");
  if (params.tab === "events") redirect("/civil-society/events");
  if (params.tab === "media") redirect("/civil-society/media");

  const { data, error } = await loadCivilSocietyPageData();
  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <CivilSocietyHeader
          kicker="Civil Society · Organizations"
          title="Civil society"
          lede="Unions, employer associations, professional bodies, advocacy organizations and the public they answer to. Organizations act on their own priorities, resources and relationships."
          turn={data?.currentTurn}
        />
        {error ? <CivilSocietyLoadError message={error} /> : null}
        {data && !data.seeded ? <CivilSocietyUnseeded /> : null}
        {data?.seeded ? <OrganizationsSection initialData={data} /> : null}
      </div>
    </div>
  );
}
