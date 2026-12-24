import type { Db } from "mongodb";

const loaders = {
  TER: async (db: Db) => {
    const { loadTerenaAssemblySpeaker } = await import("./ter/legislature/speakerView");
    return {
      primeMinister: null,
      oppositionLeader: null,
      speaker: await loadTerenaAssemblySpeaker(db),
    };
  },
};

export async function loadCountryAssemblySpeaker(db: Db, countryId: string) {
  const loader = (loaders as Partial<Record<string, (db: Db) => ReturnType<typeof loaders.TER>>>)[
    countryId
  ];
  return loader ? (await loader(db)).speaker : null;
}

export async function loadCountryLegislatureLeadership(db: Db, countryId: string) {
  const loader = (loaders as Partial<Record<string, (db: Db) => ReturnType<typeof loaders.TER>>>)[
    countryId
  ];
  return loader ? loader(db) : undefined;
}
