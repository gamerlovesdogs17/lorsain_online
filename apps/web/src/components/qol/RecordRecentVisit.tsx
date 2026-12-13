"use client";

import { useEffect } from "react";
import { recordRecentPolitical } from "@/lib/recent-political";

type Props = {
  kind: string;
  id: string;
  label: string;
  href: string;
};

/** Fire-and-forget recent-entity recorder for dossier pages. */
export function RecordRecentVisit({ kind, id, label, href }: Props) {
  useEffect(() => {
    recordRecentPolitical({ kind, id, label, href });
  }, [kind, id, label, href]);
  return null;
}
