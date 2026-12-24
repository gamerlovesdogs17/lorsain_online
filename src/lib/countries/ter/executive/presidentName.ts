/**
 * Read-only helper for the Terena President's display name. Uses the shared
 * executive overview read so home and politics pages report the same holder.
 */
export interface TerenaPresidentName {
  name: string;
  party: string | null;
}

export async function readTerenaPresidentName(): Promise<TerenaPresidentName | null> {
  try {
    const { handleExecutiveOverview } = await import("@/lib/country/executiveOverview");
    const response = await handleExecutiveOverview(
      new Request("http://localhost/api/country/ter/executive"),
      { params: Promise.resolve({ code: "ter" }) }
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      president?: { characterName?: string; partyName?: string | null } | null;
    };
    if (!data.president?.characterName) return null;
    return { name: data.president.characterName, party: data.president.partyName ?? null };
  } catch {
    return null;
  }
}
