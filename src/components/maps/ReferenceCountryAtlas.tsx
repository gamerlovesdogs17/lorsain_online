"use client";

import { useMemo, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { RegionMapPaths, type RegionMapData } from "@/components/RegionMapPaths";
import type { ReferenceAtlas } from "@/lib/maps/rules/referenceAtlas";

export function ReferenceCountryAtlas({
  atlas,
  initialLayer = "provinces",
}: {
  atlas: ReferenceAtlas;
  initialLayer?: "provinces" | "constituencies";
}) {
  const t = useTranslations("elections.geographyAtlas");
  const format = useFormatter();
  const [layer, setLayer] = useState(initialLayer);
  const [selectedId, setSelectedId] = useState(atlas[initialLayer][0]?.id ?? "");
  const [focusRegionId, setFocusRegionId] = useState<string | null>(null);
  const rows: { id: string; name: string; population: number; seats?: number }[] =
    layer === "provinces" ? atlas.provinces : atlas.constituencies;
  const selected = rows.find((row) => row.id === selectedId);
  const district =
    layer === "constituencies"
      ? atlas.constituencies.find((row) => row.id === selectedId)
      : undefined;
  const provinceNames = new Map(atlas.provinces.map((province) => [province.id, province.name]));
  const number = (value: number) => format.number(value, { maximumFractionDigits: 0 });
  const regionData = useMemo<Record<string, RegionMapData>>(
    () =>
      Object.fromEntries(
        rows.map((row) => [
          row.id,
          {
            label: row.name,
            color: row.id === selectedId ? "#c4a35a" : "#496f9d",
            tooltip: [row.name],
          },
        ])
      ),
    [rows, selectedId]
  );
  const populationTotal =
    layer === "provinces" ? atlas.totals.provincePopulation : atlas.totals.constituencyPopulation;

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-10">
      <header>
        <p className="text-body-sm text-muted">{t("reference", { date: atlas.referenceDate })}</p>
        <h1 className="mt-1 text-display font-bold text-foreground">
          {t("title", { country: atlas.name })}
        </h1>
        <p className="mt-2 text-body text-muted">{t("capital", { capital: atlas.capital })}</p>
      </header>
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          [t("population"), number(atlas.population)],
          [t("provinces"), number(atlas.provinces.length)],
          [t("constituencies"), number(atlas.constituencies.length)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-card-border bg-card p-4">
            <div className="text-body-sm text-muted">{label}</div>
            <div className="mt-1 text-heading font-semibold text-foreground">{value}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("layers")}>
        {(["provinces", "constituencies"] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={layer === option}
            className={`rounded-lg border border-card-border px-4 py-2 text-body ${layer === option ? "bg-primary text-white" : "bg-card text-foreground"}`}
            onClick={() => {
              setLayer(option);
              setFocusRegionId(null);
              setSelectedId(
                (option === "provinces" ? atlas.provinces : atlas.constituencies)[0]?.id ?? ""
              );
            }}
          >
            {t(option)}
          </button>
        ))}
      </div>
      <p className="text-body text-muted">{t("borderNote")}</p>
      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <div
          className="rounded-xl border border-card-border bg-card p-3"
          style={{ aspectRatio: "720 / 520" }}
        >
          <RegionMapPaths
            key={layer}
            geoUrl={layer === "provinces" ? atlas.provinceGeoUrl : atlas.constituencyGeoUrl}
            width={720}
            height={520}
            regionData={regionData}
            labels={Object.fromEntries(rows.map((row) => [row.id, row.name]))}
            selectedId={selectedId}
            focusRegionId={focusRegionId}
            onRegionClick={setSelectedId}
            zoomable
            maxZoom={layer === "constituencies" ? 8 : 5}
            ariaLabel={t(layer)}
          />
        </div>
        <section
          className="rounded-xl border border-card-border bg-card p-5"
          aria-label={t("locationDetails")}
        >
          <label
            htmlFor="atlas-location"
            className="block text-body-sm font-semibold text-foreground"
          >
            {t("selectLocation")}
          </label>
          <select
            id="atlas-location"
            value={selectedId}
            onChange={(event) => {
              setSelectedId(event.target.value);
              setFocusRegionId(event.target.value);
            }}
            className="mt-2 w-full rounded-lg border border-card-border bg-background p-2 text-body text-foreground"
          >
            {rows.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
          {selected && (
            <div className="mt-5 space-y-3 text-body text-foreground" aria-live="polite">
              <h2 className="text-heading font-semibold">{selected.name}</h2>
              <p>{t("populationValue", { value: number(selected.population) })}</p>
              {district ? (
                <>
                  <p>{t("seatsValue", { count: district.seats })}</p>
                  <p>
                    {t("covers", {
                      provinces: district.provinceIds.map((id) => provinceNames.get(id)).join(", "),
                    })}
                  </p>
                </>
              ) : (
                <>
                  <h3 className="font-semibold">{t("cities")}</h3>
                  <ul className="list-inside list-disc">
                    {atlas.cities
                      .filter((city) => city.provinceId === selected.id)
                      .map((city) => (
                        <li key={city.id}>
                          {city.capital ? t("capitalCity", { city: city.name }) : city.name}
                        </li>
                      ))}
                  </ul>
                  {!atlas.cities.some((city) => city.provinceId === selected.id) && (
                    <p className="text-muted">{t("noCities")}</p>
                  )}
                </>
              )}
            </div>
          )}
        </section>
      </div>
      <div className="overflow-x-auto rounded-xl border border-card-border bg-card">
        <table className="w-full text-left text-body-sm text-foreground">
          <caption className="p-4 text-left text-heading font-semibold">{t(layer)}</caption>
          <thead>
            <tr className="border-b border-card-border">
              <th scope="col" className="px-4 py-3">
                {t("location")}
              </th>
              <th scope="col" className="px-4 py-3 text-right">
                {t("population")}
              </th>
              {layer === "constituencies" && (
                <th scope="col" className="px-4 py-3 text-right">
                  {t("assemblySeats")}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-card-border">
                <th scope="row" className="px-4 py-2 font-normal">
                  <button
                    type="button"
                    className="text-primary hover:underline"
                    onClick={() => {
                      setSelectedId(row.id);
                      setFocusRegionId(row.id);
                    }}
                  >
                    {row.name}
                  </button>
                </th>
                <td className="px-4 py-2 text-right tabular-nums">{number(row.population)}</td>
                {typeof row.seats === "number" && (
                  <td className="px-4 py-2 text-right tabular-nums">{number(row.seats)}</td>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <th scope="row" className="px-4 py-3">
                {t("total")}
              </th>
              <td className="px-4 py-3 text-right tabular-nums">{number(populationTotal)}</td>
              {layer === "constituencies" && (
                <td className="px-4 py-3 text-right tabular-nums">
                  {number(atlas.totals.assemblySeats)}
                </td>
              )}
            </tr>
          </tfoot>
        </table>
      </div>
    </main>
  );
}
