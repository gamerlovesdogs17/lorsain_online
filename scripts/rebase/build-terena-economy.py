"""Build the provisional snapshot without writing to a world or altering canonical sources."""
import hashlib
import importlib.util
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "src/lib/countries/ter/data"
import sys
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("calibration", ROOT / "src/lib/countries/ter/rules/provisional_calibration.py")
rules = importlib.util.module_from_spec(spec)
spec.loader.exec_module(rules)

def generate():
    names = ["terena_economic_assumptions_2028.json", "terena_geography.json", "terena_economy_2028.json"]
    a, g, e = [json.loads((DATA / name).read_text()) for name in names]
    result = rules.build(a, g, e)
    result["sourceHashes"] = {name: hashlib.sha256((DATA / name).read_bytes()).hexdigest() for name in names}
    return result

def summary(d):
    n, f, c = d["national"], d["government"], d["currency"]
    lines = ["# Terena provisional economic calibration", "", "Version: " + d["version"] + ". Reference: January 1, 2028. Scope: issue #3. DRAFT ONLY; no world writes or shipping activation.", "",
        "## Basis and classification", "", "The canonical 72 million people, geography and province descriptions are unchanged. The archive calls Terena a major power; that does not establish income per capita. A diversified industrial/service economy with extensive lower-productivity agriculture, prosperous capital/coastal centers and declining industrial/highland areas supports an upper-middle-income provisional design. National GDP is assumed at 3.24 trillion TRN (45,000 per person); the explicit quote of 2 TRN per USD gives a proposed 22,500 USD equivalent per person. These comparisons are design assumptions, not external measurements or established fictional history.", "",
        "Regional productivity factors are individually authored in the assumption file, normalized against population and allocated by deterministic largest remainders. They are not calculated from reference index levels. Working-age shares and unemployment assumptions likewise reflect described employment differences without inferring a census from electoral blocs. Integer residuals are assigned deterministically. The proposed statistical working-age interval is 18-64 inclusive; native policy-bound cohort mapping is pending.", "",
        "All money, labor, wage, sector, FX and fiscal values below are provisional assumptions or calculations from them. Only geography/population and quoted provincial character are canonical. Generic corporation legal treatment is an existing native default. Tax laws, census buckets, ministry appropriations, ownership/funding receipts, plants/resources and bilateral counterparties remain pending. The five categories are carried in snapshot.classifications.", "", "## National starting conditions", "", "| Figure | Value and unit |", "| --- | ---: |"]
    for key in ["population", "gdpTrnPerYear", "gdpPerCapitaTrn", "grossNationalIncomeTrnPerYear", "workingAgePopulation", "laborForce", "employed", "unemployed", "unemploymentPercent", "annualMeanGrossWageTrn", "annualMedianGrossWageTrn", "inflationPercent", "realGdpGrowthPercent"]:
        lines.append(f"| {key} | {n[key]:,.4f} |")
    lines += ["", "Money flows and wages are annual TRN, population/labor entries are people and rates labelled Percent are percentages. National median wage is an explicit 80% of mean assumption; it is not derived from a nonexistent wage-distribution census.", "", "## Provincial accounts", "", "| Province | People | Annual GDP (TRN) | GDP/person (TRN) |", "| --- | ---: | ---: | ---: |"]
    for r in d["provinces"]: lines.append(f"| {r['name']} | {r['population']:,} | {r['gdpTrnPerYear']:,} | {r['gdpPerCapitaTrn']:,.2f} |")
    lines += [f"| Total | {n['population']:,} | {n['gdpTrnPerYear']:,} | {n['gdpPerCapitaTrn']:,.2f} |", "", "Population and monetary rows add exactly to totals. Per-capita figures are ratios, not additive columns.", "", "## Fiscal and monetary accounts", "", "| Annual spending purpose | TRN/year |", "| --- | ---: |"]
    for k,v in f["annualSpendingByPurposeTrn"].items(): lines.append(f"| {k} | {v:,} |")
    lines += [f"| Total expenditure | {f['annualExpenditureTrn']:,} |", "", f"Annual revenue: {f['annualRevenueTrn']:,} TRN. Fiscal balance: {f['annualFiscalBalanceTrn']:,} TRN; borrowing requirement is its positive deficit counterpart. Debt principal: {f['debtPrincipalTrn']:,} TRN, 65% of GDP. Interest is 4% of the debt stock, not 4% of GDP.", "", "Fiscal pressure 0.41 remains an independent canonical reference measure, not a conversion factor for revenue, spending or debt. Spending-purpose envelopes are not ministry appropriations. Government consumption is only one GDP component, and does not equal all government expenditure. Monthly display uses annual/12; native turn finance needs the established annual-to-turn mapping.", "", f"TRN/USD: {c['trnPerUsd']}; USD/TRN: {c['usdPerTrn']}. Frozen campaign cost basis: {c['frozenTrnPerAnchor']} TRN/anchor. Proposed policy rate: {c['policyRatePercent']}%; neutral rate: {c['neutralRatePercent']}%; inflation target: {c['targetInflationPercent']}%. These values are prepared, not written to active native currency tables.", "", "## Companies, production and foreign economy", "", "Nine provisional private corporate candidates cover farming, manufacturing, energy, logistics, construction, retail, telecom, finance and technology. They are a small representative subset, not all national employment/output. Capital and value added are distinct stocks/flows. No capital is credited or taken from a budget; native holders and funding sources must be reconciled before seeding. Annual value added is not gross sales or physical plant capacity.", "", "The archived world has 48 country profiles. W41 lists neighbors Bharesh (W05), Krigh (W12), Graeven (W13), Vaskara (W40) and Nigis (W48). Profiles are not bilateral trade/monetary datasets. The proposal retains aggregate exports/imports only and introduces no foreign-world activation.", "", "## Native integration and remaining work", "", "prepareProvisionalTerenaEconomy consumes actual generated nominalInput through the existing strict nominal adapter. Native state GDP is million TRN/year; repEcon is full TRN/year. Working-age stocks, monetary quotes, fiscal inputs, native-sector references and company candidates are prepared in a country-owned draft plan. No global shipping, live 2027 configuration, turn phases or DB schemas are changed.", "", "Native NationalBudgetSeedConfig currently lacks TER/TRN support and needs reviewed tax-law, spending-category, baseline and debt-policy wiring. Native census/metric providers, money-supply/central-bank funding, company holders/CEO records, resource/recipe/capacity and reset/index qualification remain. No claim of running registration, businesses, production or turn progression.", "", "Regenerate: python scripts/rebase/build-terena-economy.py. Verify: python scripts/rebase/build-terena-economy.py --check and python scripts/rebase/test_terena_economy.py. No install hooks, telemetry, database or network are used.", ""]
    return "\n".join(lines)

if __name__ == "__main__":
    target = DATA / "terena_provisional_economy_2028.json"
    result = generate()
    content = json.dumps(result, indent=2, ensure_ascii=False) + "\n"
    report = ROOT / "docs/rebase/ECONOMIC_CALIBRATION.md"
    if "--check" in sys.argv:
        assert json.loads(target.read_text(encoding="utf-8")) == result, "Snapshot differs; regenerate from assumptions"
        print("Provisional economic snapshot matches sources")
    else:
        target.write_text(content, encoding="utf-8")
        report.write_text(summary(result), encoding="utf-8")
        print("Wrote snapshot and calibration summary")
