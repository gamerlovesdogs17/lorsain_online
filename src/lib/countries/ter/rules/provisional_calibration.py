"""Pure snapshot authoring: explicit assumptions in, reconciled economic data out."""
from fractions import Fraction


def allocate(total, weights):
    if total < 0 or not weights or any(w < 0 for w in weights) or sum(weights) <= 0:
        raise ValueError("Invalid allocation")
    exact = [Fraction(total * w, sum(weights)) for w in weights]
    rows = [int(x) for x in exact]
    for i in sorted(range(len(rows)), key=lambda i: (-(exact[i] - rows[i]), i))[:total - sum(rows)]:
        rows[i] += 1
    return rows


def build(a, geography, reference):
    profiles = {p["id"]: p for p in a["provinces"]}
    if len(profiles) != len(a["provinces"]) or set(profiles) != {p["id"] for p in geography["provinces"]}:
        raise ValueError("Province coverage")
    if not 0 < a["workingAgeParticipationBps"] <= 10000:
        raise ValueError("Labor participation out of range")
    if any(not 0 < q["workingAgeShareBps"] <= 10000 or not 0 <= q["unemploymentBps"] < 10000 or q["relativeProductivity"] <= 0 for q in profiles.values()):
        raise ValueError("Invalid regional labor/productivity assumption")
    n = a["nominalGdpTrnPerYear"]
    share = lambda bps: n * bps // 10000
    gdp = allocate(n, [p["population"] * profiles[p["id"]]["relativeProductivity"] for p in geography["provinces"]])
    regions = []
    refs = {p["province_id"]: p for p in reference["provinces"]}
    for p, nominal in zip(geography["provinces"], gdp):
        q = profiles[p["id"]]
        working = p["population"] * q["workingAgeShareBps"] // 10000
        force = working * a["workingAgeParticipationBps"] // 10000
        unemployed = force * q["unemploymentBps"] // 10000
        employed = force - unemployed
        regions.append({"id": p["id"], "name": p["name"], "population": p["population"], "gdpTrnPerYear": nominal,
            "gdpPerCapitaTrn": nominal / p["population"], "workingAgePopulation": working,
            "outsideWorkingAgePopulation": p["population"] - working,
            "laborForce": force, "outsideLaborForceWorkingAge": working - force,
            "employed": employed, "unemployed": unemployed,
            "annualMeanGrossWageTrn": nominal * a["annualGrossWageToGdpPerWorkerBps"] / 10000 / employed,
            "canonicalCharacter": refs[p["id"]]["character"],
            "provisionalRelativeProductivity": q["relativeProductivity"]})
    population = sum(p["population"] for p in regions)
    employed = sum(p["employed"] for p in regions)
    force = sum(p["laborForce"] for p in regions)
    working = sum(p["workingAgePopulation"] for p in regions)
    interest = share(a["debtGdpBps"]) * a["debtInterestBps"] // 10000
    spending = {k: share(v) for k, v in a["budgetGdpBps"].items()}
    spending["interest"] = interest
    revenue = share(a["revenueGdpBps"])
    expenditure = sum(spending.values())
    sectors = list(a["nativeSectorsGdpBps"])
    if sum(a["nativeSectorsGdpBps"].values()) != 10000 or sum(a["nativeSectorsEmploymentBps"].values()) != 10000:
        raise ValueError("Sector shares must reconcile")
    output = allocate(n, [a["nativeSectorsGdpBps"][s] for s in sectors])
    jobs = allocate(employed, [a["nativeSectorsEmploymentBps"][s] for s in sectors])
    corps = []
    for c in a["corporations"]:
        if c["provinceId"] not in profiles or c["sector"] not in sectors or min(c["capitalTrn"], c["employees"], c["annualValueAddedTrn"]) <= 0:
            raise ValueError("Invalid corporate candidate")
        corps.append({**c, "classification": "provisional calibration assumption", "activation": "candidate only; not seeded", "fundingSource": "pending native holder and money-stock allocation; not a government expenditure"})
    return {"version": a["version"], "referenceDate": a["referenceDate"], "issue": a["issue"], "activation": "draft-only, not shipping",
        "units": {"moneyStocks": "TRN", "annualFlows": "TRN/year", "nativeStateGdp": "million TRN/year", "employment": "people", "rates": "basis points unless explicitly percent"},
        "classifications": {
            "canonical": ["population", "region ids/names/populations", "canonicalCharacter", "reference indices and reference trends (unmodified source)"],
            "derivedFromCanon": ["regional population total"],
            "provisionalCalibration": ["all nominal values and their derived ratios", "labor and wage estimates", "sector shares", "FX and monetary conditions", "fiscal allocations", "corporate candidates"],
            "nativeAhdDefault": ["generic_corp legal form"],
            "pendingDecision": ["native census bucket distributions", "tax-law options and revenue elasticity", "company holders/CEO and funding receipts", "plant technologies/capacity and resource deposits", "foreign partner identities and bilateral flows"]},
        "nominalInput": {"unit": "TRN/year", "nationalGdp": n, "provinces": [{"id": p["id"], "gdp": p["gdpTrnPerYear"]} for p in regions],
            "provenance": {"source": "TER-2028-PROVISIONAL-1; issue #3; explicit calibration assumptions, not historical canon", "status": "provisional"}},
        "national": {"workingAgeDefinition": a["workingAgeDefinition"], "population": population, "gdpTrnPerYear": n, "gdpPerCapitaTrn": n / population,
            "grossNationalIncomeTrnPerYear": n + share(a["netPrimaryIncomeGdpBps"]), "workingAgePopulation": working,
            "outsideWorkingAgePopulation": population - working, "laborForce": force,
            "outsideLaborForceWorkingAge": working - force, "employed": employed, "unemployed": force - employed,
            "unemploymentPercent": (force - employed) * 100 / force,
            "annualMeanGrossWageTrn": n * a["annualGrossWageToGdpPerWorkerBps"] / 10000 / employed,
            "annualMedianGrossWageTrn": n * a["annualGrossWageToGdpPerWorkerBps"] * a["medianToMeanWageBps"] / 100000000 / employed,
            "inflationPercent": a["inflationBps"] / 100, "realGdpGrowthPercent": a["realGdpGrowthBps"] / 100},
        "provinces": regions,
        "currency": {"code": "TRN", "frozenTrnPerAnchor": a["trnPerUsd"], "trnPerUsd": a["trnPerUsd"], "usdPerTrn": 1 / a["trnPerUsd"], "policyRatePercent": a["policyRateBps"] / 100, "targetInflationPercent": a["inflationTargetBps"] / 100, "neutralRatePercent": a["neutralRateBps"] / 100},
        "expenditureIdentity": {"householdConsumption": share(a["consumptionGdpBps"]), "governmentConsumption": share(a["governmentConsumptionGdpBps"]), "grossCapitalFormation": share(a["investmentGdpBps"]), "exports": share(a["exportsGdpBps"]), "imports": share(a["importsGdpBps"]), "note": "Government consumption is a GDP component, not the entire fiscal spending envelope. Investment includes public and private investment."},
        "government": {"annualRevenueTrn": revenue, "annualExpenditureTrn": expenditure, "annualFiscalBalanceTrn": revenue - expenditure,
            "annualBorrowingRequirementTrn": max(0, expenditure - revenue), "debtPrincipalTrn": share(a["debtGdpBps"]), "debtToGdpPercent": a["debtGdpBps"] / 100,
            "annualDebtInterestTrn": interest, "annualSpendingByPurposeTrn": spending,
            "periodNote": "Annual flows; monthly presentation divides by 12. Native turns require their own annual/turn conversion. No monthly tick rate assumed.",
            "fiscalPressureReferenceIndex": reference["national"]["fiscal_pressure"],
            "ministryBudgetStatus": "Purpose envelopes are not ministry appropriations; reviewed native law/category mapping pending."},
        "sectors": [{"type": s, "annualValueAddedTrn": value, "employees": count} for s, value, count in zip(sectors, output, jobs)],
        "corporateCandidates": corps,
        "internationalStatus": "Aggregate trade assumptions only. No new foreign countries or bilateral counterparties invented.",
        "productionStatus": "Canonical agriculture, industrial, port and mining descriptions inform locations; native plant resource/recipe/capacity calibration is still required."}
