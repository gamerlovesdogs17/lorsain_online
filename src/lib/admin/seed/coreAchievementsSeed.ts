import { ObjectId } from "mongodb";
import type { Db, Document } from "mongodb";
import type { Achievement } from "@/lib/db/types/achievement";
import { getAchievementDocsForSeed } from "@/lib/seeds/achievements";
import { achievementsCollection } from "@/lib/db/repositories/achievements";
import { characterAchievementsCollection } from "@/lib/db/repositories/characterAchievements";
import { usersCollection } from "@/lib/db/repositories/users";
import { charactersCollection } from "@/lib/db/repositories/characters";

/**
 * Ensure seeded achievements exist and grant them to admin characters. Split
 * from the full seed graph so startup can run this on a populated world without
 * loading every seed dataset.
 */
export async function seedCoreAchievements(
  db: Db,
  log: (message: string) => void = console.log
): Promise<void> {
  const achievementCount = await achievementsCollection<Document>(db).countDocuments();
  let achievementDocs: Array<Achievement & { _id: ObjectId }>;
  if (achievementCount === 0) {
    achievementDocs = getAchievementDocsForSeed();
    await achievementsCollection(db).insertMany(achievementDocs);
    await achievementsCollection<Document>(db)
      .createIndex({ slug: 1 }, { unique: true })
      .catch(() => {});
    await characterAchievementsCollection<Document>(db)
      .createIndex({ characterId: 1, achievementId: 1 }, { unique: true })
      .catch(() => {});
    await characterAchievementsCollection<Document>(db)
      .createIndex({ achievementId: 1 })
      .catch(() => {});
    log(`Seeded ${achievementDocs.length} achievements`);
  } else {
    achievementDocs = (await achievementsCollection(db).find({}).toArray()) as Array<
      Achievement & { _id: ObjectId }
    >;
  }

  // Grant all achievements to admin characters (runs every seed)
  if (achievementDocs.length > 0) {
    const adminUsers = await usersCollection(db)
      .find({ $or: [{ isAdmin: true }, { role: "admin" }] })
      .toArray();
    const adminUserIds = adminUsers.map((u) => u._id);
    const adminCharacters =
      adminUserIds.length > 0
        ? await charactersCollection(db)
            .find({ userId: { $in: adminUserIds } })
            .toArray()
        : [];
    let adminGrants = 0;
    for (const char of adminCharacters) {
      for (const a of achievementDocs) {
        try {
          await characterAchievementsCollection<Document>(db).insertOne({
            _id: new ObjectId(),
            characterId: char._id,
            achievementId: a._id,
            earnedAt: new Date(),
          });
          adminGrants++;
        } catch {
          // Ignore duplicate (already has achievement)
        }
      }
    }
    if (adminGrants > 0) {
      log(
        `Granted all achievements to ${adminCharacters.length} admin character(s) (${adminGrants} total grants)`
      );
    }
  }
}
