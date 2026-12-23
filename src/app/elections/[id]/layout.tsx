import { sitePageTitle } from "@/lib/siteBrand";
import type { Metadata } from "next";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { isSeatId } from "@/lib/elections/resolveElection";
import { electionsCollection } from "@/lib/db/repositories/elections";
import { formatElectionTypeLabel } from "@/lib/utils/electionLabels";
import { getCountryDisplayName } from "@/lib/country/countryDisplayNames";
import type { CountryId } from "@/lib/constants/countries";

interface LayoutProps {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}

const NATIONAL_TYPES = new Set([
  "president",
  "special_president",
  "commons",
  "primeMinister",
  "uachtaran",
  "terAssembly",
  "special_terAssembly",
]);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const db = await getDb();
  const projection = {
    electionType: 1,
    state: 1,
    cycle: 1,
    status: 1,
    countryId: 1,
    terenaAssemblyElection: 1,
  } as const;
  const election = isSeatId(id)
    ? await electionsCollection(db)
        .find({ seatId: id }, { projection })
        .sort({ cycle: -1 })
        .limit(1)
        .next()
    : ObjectId.isValid(id)
      ? await electionsCollection(db).findOne({ _id: new ObjectId(id) }, { projection })
      : null;
  if (!election) return {};

  const countryName = getCountryDisplayName(election.countryId as CountryId);
  const typeLabel = formatElectionTypeLabel(election.electionType, election.countryId as CountryId);
  const national =
    NATIONAL_TYPES.has(election.electionType) || election.state === election.countryId;
  const title = sitePageTitle(national ? typeLabel : `${typeLabel} in ${countryName}`);
  const description = `Follow the ${typeLabel.toLowerCase()} with ${countryName} election dates, candidates and results on Lorsain.`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: "website",
      url: `/elections/${id}`,
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
  };
}

export default function ElectionLayout({ children }: LayoutProps) {
  return <>{children}</>;
}
