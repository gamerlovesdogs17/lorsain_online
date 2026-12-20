import type { Metadata } from "next";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sitePageTitle } from "@/lib/siteBrand";
import { terenaAmendmentCatalogue } from "@/lib/countries/ter/rules/constitutionalAmendments";
import { ConstitutionClient } from "./ConstitutionClient";

export const metadata: Metadata = {
  title: sitePageTitle("Constitution"),
  description:
    "The Constitution of the Republic of Terena: a navigable constitutional browser with founding arrangements, operative alternatives and the amendment catalogue.",
};

type ConstitutionData = {
  system_name: string;
  effective_date: string;
  document: {
    title: string;
    preamble: string;
    articles: Array<{
      id: string;
      number: string;
      title: string;
      sections: Array<{
        id: string;
        number: string;
        title: string;
        clauses: Array<{ id: string; number: string; text: string; amendment_difficulty?: string }>;
      }>;
    }>;
  };
};

export default function ConstitutionPage() {
  // Read the canonical constitution file on the server so the page does not
  // ship a large static JSON import into the client build surface.
  const raw = readFileSync(
    join(process.cwd(), "src/lib/countries/ter/data/terena_constitution.json"),
    "utf8"
  );
  const data = JSON.parse(raw) as ConstitutionData;
  return (
    <ConstitutionClient
      document={data.document}
      catalogue={terenaAmendmentCatalogue()}
      systemName={data.system_name}
      effectiveDate={data.effective_date}
    />
  );
}
