import { sitePageTitle } from "@/lib/siteBrand";
import type { Metadata } from "next";
import { publicPageMetadata } from "@/lib/siteMetadata";
import SectorsClient from "./SectorsClient";

export function generateMetadata(): Metadata {
  return publicPageMetadata({
    title: sitePageTitle("Sectors"),
    description: "Browse operating sectors and sectors for sale by industry and country.",
    pathname: "/sectors",
  });
}

export default function SectorsPage() {
  return <SectorsClient />;
}
