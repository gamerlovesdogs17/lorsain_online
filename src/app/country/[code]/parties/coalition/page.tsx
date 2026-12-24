"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { CoalitionsTab } from "../components/CoalitionsTab";
import { coalitionsApiUrl } from "@/lib/urls";
import type { CoalitionListItem } from "@/lib/coalitions/types";

export default function CoalitionDirectoryPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const effectiveCountry = code.toLowerCase();
  const [coalitions, setCoalitions] = useState<CoalitionListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(coalitionsApiUrl(effectiveCountry))
      .then((res) => {
        if (!res.ok) throw new Error("Coalition request failed");
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        setCoalitions(data?.coalitions ?? []);
        setFailed(false);
      })
      .catch(() => {
        if (!active) return;
        setCoalitions([]);
        setFailed(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [effectiveCountry]);

  return (
    <main className="mx-auto min-w-0 max-w-7xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
      <div className="space-y-2">
        <Link href="/parties" className="lr-link text-xs font-semibold">
          Back to parties
        </Link>
        <h1 className="lr-inst-title">Coalitions</h1>
        <p className="lr-meta max-w-2xl">
          Coalition blocs unite party organizations under a shared national banner and negotiate the
          national agenda.
        </p>
      </div>
      {failed ? (
        <div className="lr-alert lr-alert-error">
          Coalitions could not be loaded. Reload the page to try again.
        </div>
      ) : (
        <CoalitionsTab
          coalitions={coalitions}
          loading={loading}
          effectiveCountry={effectiveCountry}
        />
      )}
    </main>
  );
}
