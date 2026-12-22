import type { Metadata } from "next";
import { sitePageTitle } from "@/lib/siteBrand";
import { CivilSocietyClient } from "./CivilSocietyClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: sitePageTitle("Civil society and public life"),
  description:
    "Terena civil society directory, public opinion, civic events, media desks and the Chronicle.",
};

export default function CivilSocietyPage() {
  return <CivilSocietyClient />;
}
