import { getDb } from "@/lib/mongodb";
import { getAuthUser } from "@/lib/auth";
import { getCharacterByUserId } from "@/lib/db/characterLookup";
import { loadCivilSocietyDirectory } from "@/lib/civilSociety/views";
import type { DirectoryResponse } from "./types";

/** Server-side load of the shared civil society directory read model. */
export async function loadCivilSocietyPageData(): Promise<{
  data: DirectoryResponse | null;
  error: string | null;
}> {
  try {
    const db = await getDb();
    const auth = await getAuthUser().catch(() => null);
    const character = auth
      ? await getCharacterByUserId(db, auth.userId).catch(() => null)
      : null;
    const view = await loadCivilSocietyDirectory(db, character);
    return { data: view as unknown as DirectoryResponse, error: null };
  } catch (error) {
    return {
      data: null,
      error:
        error instanceof Error
          ? error.message
          : "Civil society records could not be loaded. Try again shortly.",
    };
  }
}
