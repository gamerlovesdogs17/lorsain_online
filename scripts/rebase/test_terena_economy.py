"""Offline accounting checks; no database, network, install hooks or telemetry."""
import copy
import importlib.util
import json
from pathlib import Path
import unittest

HERE = Path(__file__).resolve().parent
import sys
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location("generator", HERE / "build-terena-economy.py")
generator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(generator)

class EconomyChecks(unittest.TestCase):
    def setUp(self):
        self.d = generator.generate()
    def test_snapshot_reproducible(self):
        self.assertEqual(self.d, json.loads((generator.DATA / "terena_provisional_economy_2028.json").read_text(encoding="utf-8")))
    def test_geography_and_money(self):
        rows = self.d["provinces"]
        self.assertEqual(len(rows), 21)
        self.assertEqual(sum(r["population"] for r in rows), 72000000)
        self.assertEqual(sum(r["gdpTrnPerYear"] for r in rows), 3240000000000)
        self.assertEqual(self.d["national"]["gdpPerCapitaTrn"], 45000)
    def test_disparities(self):
        p = {r["id"]: r for r in self.d["provinces"]}
        self.assertGreater(p["P11"]["gdpPerCapitaTrn"], p["P05"]["gdpPerCapitaTrn"])
        self.assertGreater(p["FDV"]["gdpPerCapitaTrn"], p["P17"]["gdpPerCapitaTrn"])
        self.assertGreater(p["P17"]["unemployed"] / p["P17"]["laborForce"], p["P02"]["unemployed"] / p["P02"]["laborForce"])
    def test_fiscal_accounting(self):
        g = self.d["government"]
        self.assertEqual(sum(g["annualSpendingByPurposeTrn"].values()), g["annualExpenditureTrn"])
        self.assertEqual(g["annualRevenueTrn"] - g["annualExpenditureTrn"], g["annualFiscalBalanceTrn"])
        self.assertEqual(-g["annualFiscalBalanceTrn"], g["annualBorrowingRequirementTrn"])
        self.assertEqual(g["debtPrincipalTrn"] / self.d["national"]["gdpTrnPerYear"], .65)
        self.assertEqual(g["annualDebtInterestTrn"], g["debtPrincipalTrn"] * .04)
    def test_national_accounts(self):
        x = self.d["expenditureIdentity"]
        self.assertEqual(x["householdConsumption"] + x["governmentConsumption"] + x["grossCapitalFormation"] + x["exports"] - x["imports"], self.d["national"]["gdpTrnPerYear"])
    def test_labor_categories(self):
        n = self.d["national"]
        for r in self.d["provinces"] + [n]:
            self.assertEqual(r["employed"] + r["unemployed"], r["laborForce"])
            self.assertEqual(r["laborForce"] + r["outsideLaborForceWorkingAge"], r["workingAgePopulation"])
            self.assertEqual(r["workingAgePopulation"] + r["outsideWorkingAgePopulation"], r["population"])
        for key in ["employed", "unemployed", "laborForce", "workingAgePopulation"]:
            self.assertEqual(sum(r[key] for r in self.d["provinces"]), n[key])
    def test_sectors(self):
        self.assertEqual(sum(r["annualValueAddedTrn"] for r in self.d["sectors"]), self.d["national"]["gdpTrnPerYear"])
        self.assertEqual(sum(r["employees"] for r in self.d["sectors"]), self.d["national"]["employed"])
    def test_wages_and_currency(self):
        n = self.d["national"]
        self.assertLess(n["annualMedianGrossWageTrn"], n["annualMeanGrossWageTrn"])
        self.assertAlmostEqual(n["annualMeanGrossWageTrn"] * n["employed"], n["gdpTrnPerYear"] * .52)
        c = self.d["currency"]
        self.assertEqual(c["trnPerUsd"] * c["usdPerTrn"], 1)
    def test_companies_do_not_exhaust_economy(self):
        rows = self.d["corporateCandidates"]
        self.assertEqual(len({c["id"] for c in rows}), 9)
        for p in self.d["provinces"]:
            self.assertLessEqual(sum(c["employees"] for c in rows if c["provinceId"] == p["id"]), p["employed"])
        for s in self.d["sectors"]:
            self.assertLessEqual(sum(c["annualValueAddedTrn"] for c in rows if c["sector"] == s["type"]), s["annualValueAddedTrn"])
        self.assertTrue(all(c["legalStructure"] == "generic_corp" and "not seeded" in c["activation"] for c in rows))
    def test_invalid_inputs_refused(self):
        a, g, e = [json.loads((generator.DATA / name).read_text()) for name in ["terena_economic_assumptions_2028.json", "terena_geography.json", "terena_economy_2028.json"]]
        for key, value in [("workingAgeParticipationBps", 12000), ("nominalGdpTrnPerYear", -1)]:
            bad = copy.deepcopy(a); bad[key] = value
            with self.assertRaises(ValueError): generator.rules.build(bad, g, e)
        bad = copy.deepcopy(a); bad["provinces"][0]["id"] = "unknown"
        with self.assertRaises(ValueError): generator.rules.build(bad, g, e)

if __name__ == "__main__": unittest.main()
