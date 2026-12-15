/**
 * GET /api/game/countries
 *
 * Returns the list of country IDs that are currently enabled for players,
 * along with registered player counts and game state info for the
 * character creation screen.
 */
import { NextResponse } from "next/server";
import { PRESET_CHARACTER_CREATION_FLAVOR } from "@/lib/registration/presetFlavor";
import { getEnabledCountryIds } from "@/lib/countryAccess";
import { handleRouteError } from "@/lib/api/errors";
import { loadCampaignCurrencyRates } from "@/lib/campaigns/campaignCurrency";
import { getDb } from "@/lib/mongodb";
import { getGameState } from "@/lib/gameState";
import { COUNTRY_CONFIGS, getCountryDisplayName } from "@/lib/constants/countries";
import { resolveCountryIdentities } from "@/lib/country/countryIdentity";
import { getCountryFlagUrlForEra } from "@/lib/constants/flags";
import { getStartingYearForPreset } from "@/lib/constants/turnTime";
import { calendarTurn } from "@/lib/utils/gameDate";
import type { CountryCreationInfo } from "@/lib/registration/types";
import { DEFAULT_SEED_PRESET } from "@/lib/constants/seedPreset";
import { charactersCollection } from "@/lib/db/repositories/characters";

export type { CountryCreationInfo };

// ── Preset flavor text ──────────────────────────────────────────────

function getFlavorText(preset: string): string {
  return (
    PRESET_CHARACTER_CREATION_FLAVOR[preset] ??
    PRESET_CHARACTER_CREATION_FLAVOR["2019-default"] ??
    ""
  );
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function turnToDate(startingYear: number, turn: number): { month: string; year: number } {
  const yearOffset = Math.floor(Math.max(0, turn - 1) / 48);
  const monthIndex = Math.max(0, turn - 1) % 48;
  const month = Math.min(11, Math.floor(monthIndex / 4));
  return { month: MONTHS[month], year: startingYear + yearOffset };
}

function formatDate(startingYear: number, turn: number): string {
  const d = turnToDate(startingYear, turn);
  return `${d.month} ${d.year}`;
}

// ── Handler ────────────────────────────────────────────────────────

// GET /api/game/countries — Returns enabled country IDs + player counts + game state for character creation.
// Auth: public
export async function GET() {
  try {
    const [db, enabledIds] = await Promise.all([getDb(), getEnabledCountryIds()]);

    const baseRates = await loadCampaignCurrencyRates(db);
    const enabledSet = new Set(enabledIds.map((id) => id.toUpperCase()));

    // Get active player count per country (characters tied to non-retired users)
    const playerCountsByCountry: Record<string, number> = {};
    const players = await charactersCollection(db)
      .aggregate([
        { $match: { retiredAt: { $exists: false } } },
        { $group: { _id: "$countryId", count: { $sum: 1 } } },
      ])
      .toArray();
    for (const row of players) {
      playerCountsByCountry[row._id ?? "US"] = row.count;
    }

    // Game state — fetched first so country names honor the era (e.g. the FRG
    // shows as "West Germany" in 1979 while the GDR exists).
    const gameState = await getGameState();
    const preset = gameState?.preset ?? DEFAULT_SEED_PRESET;

    // Runtime identity: a country unified or converted at runtime must not be
    // offered under the name and system it no longer has.
    const eligible = Object.values(COUNTRY_CONFIGS).filter((cfg) => enabledSet.has(cfg.id));
    const identities = await resolveCountryIdentities(
      await getDb(),
      eligible.map((cfg) => cfg.id),
      preset
    );
    const countries: CountryCreationInfo[] = eligible.map((cfg) => {
      const identity = identities.get(cfg.id);
      return {
        id: cfg.id.toLowerCase(),
        name: identity?.name ?? getCountryDisplayName(cfg.id, preset),
        flagUrl: getCountryFlagUrlForEra(cfg.code, preset),
        desc: identity?.governmentTypeLabel ?? cfg.governmentTypeLabel,
        playerCount: playerCountsByCountry[cfg.id] ?? 0,
        governmentType: identity?.governmentType ?? cfg.governmentType,
      };
    });

    const startingYear = gameState?.startingYear ?? getStartingYearForPreset(preset);
    // Display date must go through the pre-iteration clock, exactly as the
    // in-app status bar does. Reading the raw turn counter here is what put the
    // creation dateline a founding-cycle ahead of the clock every other surface
    // shows (a 48-turn founding cycle rendered as a whole extra year).
    const currentTurn = calendarTurn(gameState?.currentTurn ?? 1, {
      preIterationActive: gameState?.preIteration?.active,
      preIterationTurns: gameState?.preIterationTurns,
    });
    const currentDateText = formatDate(startingYear, currentTurn);
    const startDateText = formatDate(startingYear, 1); // Turn 1 = world start
    const flavorText = getFlavorText(preset);

    return NextResponse.json(
      {
        countries,
        baseRates,
        gameDate: currentDateText,
        startDate: startDateText,
        flavorText,
        // The flavour text is written in the present tense of the world's FIRST
        // turn, not of now. Ship the date it describes so the client can label
        // it as the opening scene instead of passing it off as today's news.
        flavorDate: startDateText,
        preset,
      },
      {
        // Global signup/country-picker data (no per-user fields); cache at edge to avoid recomputing the full-collection player-count aggregation each request.
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=60, no-transform",
        },
      }
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
