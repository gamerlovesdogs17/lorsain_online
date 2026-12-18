# Terena fiscal authority and regional organization implementation

## Scope and legal status

The stakeholder approved [TER-DEV-FISCAL-1](TERENA_FISCAL_PROPOSAL.md) for fresh isolated development calibration and testing. The approval is not an Assembly vote, presidential assent, a historical enactment, production access or ordinary admission. Its native cash services accept only loopback `lorsain-2-dev-terena-processing-<id>` databases. Native enactment also requires the qualified 2028 world identity and a bound MongoDB transaction.

The existing appropriation service exposes `spendTerenaAppropriation`. It verifies the current ministry holder, excludes a holder exercising acting presidential authority, fences Cabinet authority and the native clock, verifies an effective signed or override-enacted bill, and atomically consumes the shared purpose ceiling while debiting Treasury and crediting a named native counterparty. The native presidential assent/override hook attaches authority to the same persisted supply grant. An opening budget envelope grants no cash authority.

All twelve portfolios map to the existing seven purpose ceilings. Shared purposes are consumed once across their ministries. No twelve-way numerical split is invented. Amendments retain consumption and cannot reduce authority below already consumed amounts. Continuing supply inherits the previous annual instrument and remaining balance, lasts at most four turns, and funds only existing essential services within the prior annual purpose ceiling divided by 48 per turn. It refuses new projects, exhausted authority and unavailable cash.

The native fiscal year starts at turn-in-year **40**. An act effective at opening T1 therefore expires at T39, rather than silently changing the fiscal calendar to January. T40-T43 continuation was verified inside a deliberately rolled-back constitutional fixture transaction; the persisted fixture clock remains T1. T49 requires a legitimate new annual act and qualified institutional transitions.

## Finite refinancing capacity

The native bootstrap service exposes the optional `seedTerenaInstitutionalLiquidity` provider. Ordinary bootstrap does not automatically grant dealer cash. The explicit verifier option `--institutional-liquidity` calls this provider only after native initialization of a fresh exact target. It moves 369.9 billion TRN from existing background monetary stock into the native institutional bond pool, recording the existing `openingAllocationIn` money-accounting witness. No new monetary stock, sovereign instrument, principal, bank charter or recurring top-up is created.

Opening native M2 remains **3,658,273,850,000 TRN**. Background monetary stock falls from 3.606 trillion to 3.2361 trillion; the finite dealer holds 369.9 billion. Concurrent attempts have one successful allocation; later receipt replay preserves the current stock and dealer balances.

The fresh funded ordinary-host run reaches T13 with no overdue instrument and 67,434,978,555.89223 TRN Treasury cash. Its cash bridge is opening 50 billion + 101,413,112,000 primary placements - 68,183,796,000 funded maturity principal - 15,794,411,939.374998 external coupons + 74,495.26723312138 settled corporate tax. Outstanding sovereign face reconciles to **2,139,229,316,000 TRN**. The finite dealer ends with approximately 284.489 billion TRN. Native appetite and guarded settlement determine purchases; the provider does not guarantee refinancing or erase liabilities.

The historical T13 target remains paused with its original unpaid claim and 4.284972325 billion Treasury cash. These two results describe different worlds and must not be combined.

## Recurring cash integration and remaining dependency

The existing Treasury phase invokes `processTerenaFiscalReceipts` after corporate remittances and before its Treasury reads. Historical fallback worlds perform no new read or collection. The qualified development world collects nothing from its opening envelope or a future bill. Once actual enacted cash authority becomes effective, collection debits finite background money and credits Treasury, net of already settled corporate withholding from native journal receipts. A failed required collection stops the turn through `TurnMustStopError`; replay cannot collect twice.

The full recurring primary-expenditure host is **not complete**. Existing public-buyer funding and household transfers still use their qualified opening native path. Before activating aggregate primary cash expenditure, replace their applicable minting with authorized Treasury advances, return unused public funding to its originating Treasury/authority, and deduct those already funded amounts from remaining background service payments. Posting the full primary envelope alongside existing public payments would duplicate expenditure. Do not flip unrelated fiscal stages or fund public buyers twice.

`RecurringFiscalCash` diagnostics require effective authority plus both current-turn native tax and recurring-primary receipts and nonnegative Treasury liquidity. The new funded T13 world correctly remains missing this contract. Reconciled accounting and funded twelve-turn refinancing do not establish sustainability. The twelve-turn qualification limit and ordinary admission remain closed.

## Regional political organizations

Native initialization now inserts 126 regional party organizations and 21 registration pools. First preferences from the certified 2026 constituency ballots determine relative party strength. Cross-province constituencies use the canonical population shares, normalized only within their six-decimal rounding tolerance. All **34,766,322** certified valid votes reconcile after projection. A null candidate party is the canonical independent identity.

The registration calibration is explicitly a voter-propensity proxy, not a membership census or invented historical registration count. Independent voters retain their native pool; provisional unregistered share is zero. Each regional registration row, independent share and unregistered share sums to 100%. Native organization formulas produce unequal durable organization units and normalized shares consumed by ordinary Build Org rules.

No regional cash, political-strength resource or action-point grant is added. Existing national party balances, NPC memberships, ideology and personal influence are preserved. Existing matching rows use insert-only replay; later played-state changes survive. Missing or conflicting rows on a played world are refused rather than reconstructed over stakeholder work. Counts alone do not qualify membership, leadership, meaningful player activity or autonomous gameplay.

## Persistence and verification boundaries

No new collection or index is introduced. Existing organization/pool identities and unique indexes apply. Fiscal laws and consumption live under native `federalBudget.legislativeSupply`; journals and double-entry projections use existing native money/ledger collections. Cabinet adds an optional, lazily initialized authority fence, removed with its runtime appointment row. Reference replay intentionally preserves enacted authority and settled balances. The 2028 shipping/reset gate remains closed; bootstrap accepts fresh isolated targets and does not reset retained worlds.

The fresh fiscal verifier explicitly uses hypothetical Assembly passage inputs, followed by actual native presidential assent and transactional spending. It demonstrates payment, receipt, ministry refusal, insufficient funding, concurrent shared ceilings, rejected amendments, continuation restrictions, rollback and replay. It is marked `fixtureOnly`, with `completeNativeTurnAcceptance: false`. It does not substitute for actual native Assembly voting, longer ordinary-host processing or ordinary browser acceptance.

Remaining constitutional work includes incompatible-duty suspension/restoration, general succession and civil-day deadlines, nominations, Assembly/June transitions, provincial authority, amendments and other unfinished canonical responsibilities. Preserve the existing President-elect continuity and legislative implementation. Preserve [NPC_INTEGRATION_PLAN.md](NPC_INTEGRATION_PLAN.md); no separate NPC or simulation engine is introduced.
