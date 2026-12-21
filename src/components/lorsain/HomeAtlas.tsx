"use client";

import { useMemo } from "react";
import { RegionMapPaths } from "@/components/RegionMapPaths";
import type { ReferenceAtlas } from "@/lib/maps/rules/referenceAtlas";
import { formatLorsainNumber } from "@/lib/currency/lorsainCurrency";

const SCALE = ["#12335c", "#1a4b82", "#2367aa", "#3f86cc", "#6fb3ee"];

function populationTint(population: number, max: number): string {
  const ratio = max > 0 ? Math.max(0, Math.min(1, population / max)) : 0;
  const index = Math.min(SCALE.length - 1, Math.floor(ratio * SCALE.length));
  return SCALE[index];
}

export function HomeAtlas({ atlas, className }: { atlas: ReferenceAtlas; className?: string }) {
  const max = useMemo(
    () => Math.max(...atlas.provinces.map((province) => province.population), 1),
    [atlas.provinces]
  );
  const regionData = useMemo(
    () =>
      Object.fromEntries(
        atlas.provinces.map((province) => [
          province.id,
          {
            color: populationTint(province.population, max),
            label: province.name,
            tooltip: [province.name, `${formatLorsainNumber(province.population)} residents`],
          },
        ])
      ),
    [atlas.provinces, max]
  );
  const labels = useMemo(
    () => Object.fromEntries(atlas.provinces.map((province) => [province.id, province.name])),
    [atlas.provinces]
  );

  return (
    <div className={className} style={{ aspectRatio: "720 / 500" }}>
      <RegionMapPaths
        geoUrl={atlas.provinceGeoUrl}
        width={720}
        height={500}
        regionData={regionData}
        labels={labels}
        smallLabelIds={new Set(["FDV", "P06", "P08", "P07"])}
        minLabelArea={140}
        zoomable
        maxZoom={5}
        ariaLabel="Map of the 21 regions of the Republic of Terena"
      />
    </div>
  );
}
