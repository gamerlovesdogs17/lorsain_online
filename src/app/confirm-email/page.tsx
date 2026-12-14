import { sitePageTitle } from "@/lib/siteBrand";
import { Suspense } from "react";
import ConfirmEmailPageClient from "./ConfirmEmailPageClient";

export const metadata = {
  title: sitePageTitle("Confirm email"),
};

export default function ConfirmEmailPage() {
  return (
    <Suspense>
      <ConfirmEmailPageClient />
    </Suspense>
  );
}
