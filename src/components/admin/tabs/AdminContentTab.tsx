"use client";

import dynamic from "next/dynamic";

const WikiManagementTab = dynamic(
  () =>
    import("@/components/admin/wiki/WikiManagementTab").then((m) => ({
      default: m.WikiManagementTab,
    })),
  { ssr: false }
);
const WikiReviewTab = dynamic(
  () => import("@/components/admin/wiki/WikiReviewTab").then((m) => ({ default: m.WikiReviewTab })),
  { ssr: false }
);

export type ContentSubTab = "wiki" | "wiki-review";

interface AdminContentTabProps {
  activeSub: ContentSubTab;
}

export function AdminContentTab({ activeSub }: AdminContentTabProps) {
  return (
    <>
      <div className="space-y-6">
        {activeSub === "wiki" && <WikiManagementTab isAdmin />}
        {activeSub === "wiki-review" && <WikiReviewTab />}
      </div>
    </>
  );
}
