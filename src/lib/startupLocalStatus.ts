import { NextResponse } from "next/server";
import { getDb, resolveMongoDbName } from "@/lib/mongodb";
import { gameStateCollection } from "@/lib/db/repositories/gameState";
import { serverEnv } from "@/lib/config/read";

export async function localDevelopmentStatus(request: Request) {
  const env = serverEnv();
  const host = new URL(request.url).hostname;
  if (process.env.NODE_ENV !== "development" || !["127.0.0.1", "localhost"].includes(host))
    return new Response(null, { status: 404 });
  if (
    !env.MONGODB_URI?.startsWith("mongodb://127.0.0.1:27018/") ||
    !/^lorsain-2-(dev|vacant)(-[a-z0-9-]+)?$/.test(
      resolveMongoDbName({
        MONGODB_URI: env.MONGODB_URI,
        MONGODB_DB: env.MONGODB_DB,
        MONGO_DB_NAME: env.MONGO_DB_NAME,
      })
    )
  )
    return new Response(null, { status: 404 });
  const db = await getDb();
  if (!/^lorsain-2-(dev|vacant)(-[a-z0-9-]+)?$/.test(db.databaseName))
    return new Response(null, { status: 404 });
  const [hello, state] = await Promise.all([
    db.admin().command({ hello: 1 }),
    gameStateCollection(db).findOne(
      { _id: "current" },
      { projection: { preset: 1, currentTurn: 1, isActive: 1, isProcessing: 1 } }
    ),
  ]);
  return NextResponse.json(
    {
      database: db.databaseName,
      replicaSet: hello.setName,
      writablePrimary: hello.isWritablePrimary === true,
      backgroundDisabled: env.DISABLE_DEV_BACKGROUND === "1",
      cronOwner: env.CRON_OWNER,
      profile: env.LORSAIN_DEV_PROFILE ?? null,
      world: state,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
