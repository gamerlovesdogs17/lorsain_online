import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import messages from "../../../messages/en/elections.json";
import { TER_ATLAS } from "@/lib/countries/ter/atlas";
import { ReferenceCountryAtlas } from "./ReferenceCountryAtlas";

describe("ReferenceCountryAtlas displayed totals", () => {
  for (const layer of ["provinces", "constituencies"] as const) {
    it(`reconciles the rendered ${layer} table, including the federal district and border crossings`, () => {
      const html = renderToStaticMarkup(
        <NextIntlClientProvider locale="en" timeZone="UTC" messages={messages}>
          <ReferenceCountryAtlas atlas={TER_ATLAS} initialLayer={layer} />
        </NextIntlClientProvider>
      );
      const body = html.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1] ?? "";
      const rows = [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)];
      expect(rows).toHaveLength(layer === "provinces" ? 21 : 48);
      const total = rows.reduce(
        (sum, row) => {
          const cells = [...row[1].matchAll(/<td[^>]*>([\d,]+)<\/td>/g)];
          sum.population += Number(cells[0]?.[1].replaceAll(",", ""));
          sum.seats += Number(cells[1]?.[1] ?? 0);
          return sum;
        },
        { population: 0, seats: 0 }
      );
      expect(total.population).toBe(72_000_000);
      const footer = html.match(/<tfoot>([\s\S]*?)<\/tfoot>/)?.[1] ?? "";
      expect(footer).toContain("72,000,000");
      if (layer === "constituencies") {
        expect(total.seats).toBe(420);
        expect(footer).toContain("420");
        expect(html).toContain("Includes parts of: Darsen, Northmarch");
      } else {
        expect(html).toContain("Valen (national capital)");
        expect(total.seats).toBe(0);
      }
      expect(html).toContain("2028-01-01");
      expect(html).not.toMatch(/[\u2013\u2014]/);
    });
  }
});
