import geography from "./data/terena_geography.json";

/** Constituency and province metadata for the human Assembly ballot page. */
export const TERENA_BALLOT_DISTRICTS = geography.constituencies as readonly {
  id: string;
  name: string;
  seats: number;
  plurality_province_id: string;
}[];

export const TERENA_BALLOT_PROVINCES = geography.provinces as readonly {
  id: string;
  name: string;
}[];
