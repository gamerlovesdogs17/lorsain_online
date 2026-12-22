import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { OrganizationProfileClient } from "./OrganizationProfileClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Civil society organization"),
  description: "Organization profile, membership, advocacy, events, labour links and finances.",
};

export default async function CivilSocietyOrganizationPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return <OrganizationProfileClient slug={slug} />;
}
