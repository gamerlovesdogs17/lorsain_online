import { and, asc, eq } from "drizzle-orm";
import { createDb } from "../index";
import { statisticObservations, worldState } from "../schema";

const url =
  process.env.QA_DATABASE_URL ?? "postgres://lorsain:lorsain@127.0.0.1:54329/lorsain_phase62";
const db = createDb(url);
const [ws] = await db.select().from(worldState).limit(1);
console.log(
  "ws",
  ws?.gameDate,
  "cal",
  (ws?.metadata as Record<string, unknown> | undefined)?.scenarioHistoryCalibrationVersion,
);
const rows = await db
  .select({
    d: statisticObservations.gameDate,
    src: statisticObservations.source,
    ind: statisticObservations.indicator,
    v: statisticObservations.value,
  })
  .from(statisticObservations)
  .where(
    and(
      eq(statisticObservations.indicator, "gdp_growth"),
      eq(statisticObservations.geographyLevel, "national"),
    ),
  )
  .orderBy(asc(statisticObservations.gameDate));
console.log("count", rows.length);
console.log("first", rows.slice(0, 3));
console.log("last", rows.slice(-6));
process.exit(0);
