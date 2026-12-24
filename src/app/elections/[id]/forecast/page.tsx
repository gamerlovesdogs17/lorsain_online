import Link from "next/link";
import { sitePageTitle } from "@/lib/siteBrand";
import type { Metadata } from "next";
import { InstitutionalHeader } from "@/components/lorsain/InstitutionalHeader";
import { ForecastLeagueClient } from "./ForecastLeagueClient";

export const metadata: Metadata = {
  title: sitePageTitle("Forecast League"),
  description: "Score the election result against the whole field, for free.",
};

export default async function ForecastPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="lr-page">
      <div className="lr-container pb-10 pt-6 md:pt-8">
        <InstitutionalHeader
          kicker="National elections · Prediction league"
          title="Forecast League"
          lede="Call the whole field before the count. Every entry is scored against the certified result, and the league never changes the outcome of a race."
          emblem="elections"
          actions={
            <Link href={`/elections/${id}`} className="lr-btn lr-btn-sm">
              Back to the race
            </Link>
          }
        />
        <div className="mx-auto mt-6 max-w-4xl">
          <ForecastLeagueClient electionId={id} />
        </div>
      </div>
    </div>
  );
}
