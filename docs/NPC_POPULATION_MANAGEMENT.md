# NPC Population Management — Lorsain Online

> Phase 4 foundation  
> Status: **specified and implemented in code** (no infra purchase; Phase 5 not started)  
> Related: [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md) · [MULTIPLAYER_GAME_DESIGN.md](MULTIPLAYER_GAME_DESIGN.md) · [OPEN_DESIGN_DECISIONS.md](OPEN_DESIGN_DECISIONS.md) (OD-015) · `WORLD_CONFIG.population`

This document is the governing spec for how the live political roster stays near a **soft target of ~530 active figures** (humans + on-stage NPCs) as players join, leave, and return.

It **supersedes** the earlier “NPC shadow” / “NPC mode for human characters” design in [MULTIPLAYER_GAME_DESIGN.md](MULTIPLAYER_GAME_DESIGN.md) §12, [TURN_ENGINE_DESIGN.md](TURN_ENGINE_DESIGN.md) §3.2, and earlier Phase 4 roadmap text.

---

## 1. Soft target

| Constant | Value | Location |
|---|---|---|
| Soft active-figure target | **530** | `WORLD_CONFIG.population.softActiveTarget` |
| Inactivity notice (real days) | **7** | `WORLD_CONFIG.population.inactivityNoticeRealDays` |
| Inactivity retirement (real days) | **30** | `WORLD_CONFIG.population.inactivityRetirementRealDays` |

**Counted toward the soft target:** humans with `activityStatus` `active` or `inactive`, and NPCs with `activityStatus` `active`.

**Not counted:** `reserve` NPCs, `retired` figures of either origin.

The target is **soft**. If every eligible NPC is protected, a human may still be created; the world is allowed to run slightly over 530 rather than evict a protected officeholder.

---

## 2. Activity vs origin (`isNpc`)

`politicians.isNpc` and `politicians.activityStatus` are **independent**.

| `activityStatus` | Meaning |
|---|---|
| `active` | On stage; participates. |
| `inactive` | Human **temporary** absence (logout / short idle). **No population change.** The character is **never impersonated**. |
| `reserve` | NPC parked off-stage (**not deleted**). Eligible to return when a human permanently leaves. **Humans cannot be reserve.** |
| `retired` | Permanently off the active roster. |

Human-created politicians (`isNpc = false`) **MUST NEVER become NPC-controlled**. This overrides every prior “NPC shadow” rule. Database trigger `politicians_prevent_human_to_npc` plus `assertHumanNeverBecomesNpc` enforce it.

NPCs may be simulated only when `maySimulateAsNpc` is true (`isNpc && activityStatus === 'active'`).

---

## 3. Join / reactivate (human occupies a slot)

When a human **creates** a character, or **reactivates** a **retired** original character:

1. The human row stays `isNpc = false`, `activityStatus = active`.
2. One **eligible** NPC is moved to `reserve` (not deleted), chosen by [§5](#5-who-may-be-reserved).
3. Offices of a returning human are **not** auto-restored.

`POST /api/commands/create-politician` runs this in the same transaction as character insert (`onHumanCharacterCreated`).

Temporary return from `inactive` → `active` does **not** reserve another NPC (no population change).

---

## 4. Permanent leave

When a human leaves **permanently** (account deletion, confirmed retirement after the inactivity window, or explicit retire):

1. Retire the human character: `activityStatus = retired`, `retiredAt` set, ownership released.
2. **Never** set `isNpc = true` on that row.
3. Resolve offices **constitutionally** (see §6). The restored NPC does **not** inherit the human’s identity or office.
4. Restore the oldest reserve NPC to `active` (`restoreReserveNpc`).

Logout and temporary inactivity **do not** run this path.

---

## 5. Who may be reserved

**Never auto-reserve:**

- President or Acting President
- Sitting National Assembly members
- Cabinet ministers
- Federal judges (confirmed or pending Court nomination)
- Any live federal officeholder (`office_holders.vacated_at IS NULL`)
- Party leaders and important party officials (`leader`, `whip`, `floor_leader`)
- Active election candidates (open election, not withdrawn)
- Pending institutional duties (open bill as introducer, open ministerial censure target, open party-leadership candidacy, committee chair/ranking)

**Prefer:** inactive (non-officeholding) ordinary members of **larger** parties, so small parties are not weakened.

**Selection is deterministic** (`compareReserveCandidates`): larger party active-NPC count, then ordinary member, then `createdAt`, then `id`. Never purely random. Serialized with `pg_advisory_xact_lock(53042048)`.

---

## 6. Constitutional vacancy (permanent human leave)

- **Presidency:** ART_III §3 order — Speaker of the National Assembly, then Minister of Justice, Finance, Foreign Affairs — first available **other** holder becomes Acting President. The restored reserve NPC is **not** used as successor.
- **Cabinet:** appointment vacated; the (acting) President may appoint later.
- **Assembly seat:** vacated and recorded in seat history; not filled by the restored NPC. By-elections remain a later institutional flow.
- Other federal offices: vacated.

A returning player may reclaim the **original** character only. Offices stay vacant or occupied by whoever constitutionally succeeded.

---

## 7. What this is not

| Old idea (superseded) | Current rule |
|---|---|
| NPC shadow votes/speaks for an idle human | Idle humans take **no** simulated actions. Tick skips them. |
| Dormant human enters “NPC mode” permanently | Human is **retired**. An unrelated reserve NPC may return to the stage. |
| Account deletion converts the character into an NPC | Character is retired as a human; identity is not recycled as an NPC. |
| Character suspension = NPC takeover | Suspension deactivates/retires the human; it does not flip `isNpc`. |
| Returning player inherits whatever office the shadow won | Offices are not auto-restored. |

---

## 8. Code map

| Piece | Location |
|---|---|
| Config | `packages/content/src/world-config.ts` → `WORLD_CONFIG.population` |
| Schema | `packages/db/src/schema/politicians.ts` (`activityStatus`, `reservedAt`) |
| Service | `packages/db/src/services/population-authoritative.ts` |
| Migration | `packages/db/drizzle/0009_phase4_population.sql` |
| Create path | `apps/web/src/app/api/commands/create-politician/route.ts` |
| Tests | `packages/db/src/services/population.integrity.test.ts` · `packages/content/src/world-config.test.ts` |

Automated inactivity **jobs** (notice at 7 real days, retire at 30) are hooked in the sim-worker via `processInactivityNotices` / `processInactivityRetirements` (Phase 5A). Constants remain in `WORLD_CONFIG.population`. See [PRODUCTION_INITIALIZATION.md](PRODUCTION_INITIALIZATION.md).
