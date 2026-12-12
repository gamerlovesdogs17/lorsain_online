import { OwnerSetupForm } from "@/components/admin/OwnerSetupForm";
import { getAdminPath } from "@/lib/admin-path";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Owner setup",
  robots: { index: false, follow: false },
};

export default function OwnerSetupPage() {
  return <OwnerSetupForm adminPath={getAdminPath()} />;
}
