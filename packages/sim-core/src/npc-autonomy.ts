/**
 * NPC autonomy configuration — levels and category gates.
 *
 * Inspired by A House Divided's NPP autonomy levels
 * (`src/lib/nppAutonomy/levels.ts` @ 10b65b6c), adapted for Terena's
 * monthly political model and category toggles rather than a single
 * version ladder that unlocks US/Cold-War systems.
 *
 * Required Notice: Copyright Lakeside Games (https://lakesidegames.net)
 * Source license: PolyForm Noncommercial 1.0.0
 */

export const NPC_AUTONOMY_LEVELS = [
  "off",
  "minimal",
  "standard",
  "full",
] as const;

export type NpcAutonomyLevel = (typeof NPC_AUTONOMY_LEVELS)[number];

export const NPC_AUTONOMY_LEVEL_RANK: Record<NpcAutonomyLevel, number> = {
  off: 0,
  minimal: 1,
  standard: 2,
  full: 3,
};

/** Independent category switches — admin can disable one area without wiping others. */
export type NpcAutonomyCategories = {
  /** Monthly agent reviews, goals, endorsements */
  career: boolean;
  /** Bill introduction / legislative attention */
  legislative: boolean;
  /** Presidential / ministerial NPC decisions when those seats are NPC-held */
  executive: boolean;
  /** Campaign filing / electoral ambition actions */
  campaign: boolean;
  /** Relationship / endorsement / negotiation responses */
  relationships: boolean;
  /** Automated news/event generation from NPC acts */
  news: boolean;
};

export type NpcAutonomyConfig = {
  level: NpcAutonomyLevel;
  categories: NpcAutonomyCategories;
};

export const DEFAULT_NPC_AUTONOMY_CATEGORIES: NpcAutonomyCategories = {
  career: true,
  legislative: true,
  executive: true,
  campaign: true,
  relationships: true,
  news: true,
};

export const DEFAULT_NPC_AUTONOMY: NpcAutonomyConfig = {
  level: "standard",
  categories: { ...DEFAULT_NPC_AUTONOMY_CATEGORIES },
};

/** Defaults that apply when level is set without an explicit category overlay. */
export function categoriesForLevel(level: NpcAutonomyLevel): NpcAutonomyCategories {
  switch (level) {
    case "off":
      return {
        career: false,
        legislative: false,
        executive: false,
        campaign: false,
        relationships: false,
        news: false,
      };
    case "minimal":
      return {
        career: false,
        legislative: true,
        executive: true,
        campaign: false,
        relationships: false,
        news: false,
      };
    case "standard":
      return { ...DEFAULT_NPC_AUTONOMY_CATEGORIES, news: false };
    case "full":
      return { ...DEFAULT_NPC_AUTONOMY_CATEGORIES };
  }
}

export function parseNpcAutonomyConfig(raw: unknown): NpcAutonomyConfig {
  const base = { ...DEFAULT_NPC_AUTONOMY, categories: { ...DEFAULT_NPC_AUTONOMY.categories } };
  if (!raw || typeof raw !== "object") return base;
  const obj = raw as Record<string, unknown>;
  const level =
    typeof obj.level === "string" && (NPC_AUTONOMY_LEVELS as readonly string[]).includes(obj.level)
      ? (obj.level as NpcAutonomyLevel)
      : base.level;
  const fromLevel = categoriesForLevel(level);
  const catRaw = obj.categories && typeof obj.categories === "object" ? (obj.categories as Record<string, unknown>) : {};
  const categories: NpcAutonomyCategories = { ...fromLevel };
  for (const key of Object.keys(fromLevel) as (keyof NpcAutonomyCategories)[]) {
    if (typeof catRaw[key] === "boolean") categories[key] = catRaw[key] as boolean;
  }
  // Hard off: level off always wins
  if (level === "off") {
    return { level, categories: categoriesForLevel("off") };
  }
  return { level, categories };
}

export function autonomyAllows(
  config: NpcAutonomyConfig,
  category: keyof NpcAutonomyCategories,
): boolean {
  if (config.level === "off") return false;
  return config.categories[category] === true;
}

/** Read from world_state.metadata.npcAutonomy */
export function npcAutonomyFromWorldMeta(metadata: unknown): NpcAutonomyConfig {
  const meta = metadata && typeof metadata === "object" ? (metadata as Record<string, unknown>) : {};
  return parseNpcAutonomyConfig(meta.npcAutonomy);
}
