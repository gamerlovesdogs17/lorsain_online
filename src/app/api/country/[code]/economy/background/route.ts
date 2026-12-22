import { NextResponse } from "next/server";
import { getDb } from "@/lib/mongodb";
import { handleRouteError, errorResponse } from "@/lib/api/errors";
import { COUNTRY_CONFIGS, type CountryId } from "@/lib/constants/countries";
import { buildTerenaLivingEconomy } from "@/lib/economy/queries/livingEconomy";
import { isTerenaCountry } from "@/lib/countries/ter/countryId";

interface RouteParams {
  params: Promise<{ code: string }>;
}

// GET /api/country/[code]/economy/background - Household, business, regional and aggregate bank books.
// Auth: public
// Errors: 400, 404
export async function GET(_request: Request, { params }: RouteParams) {
  try {
    const { code } = await params;
    const countryId = code.toUpperCase() as CountryId;
    if (!COUNTRY_CONFIGS[countryId]) {
      return errorResponse(400, "Invalid country code");
    }
    if (!isTerenaCountry(countryId)) {
      return errorResponse(404, "Living economy books are not available for this country");
    }
    const db = await getDb();
    const view = await buildTerenaLivingEconomy(db);
    if (!view) return errorResponse(404, "Living economy books have not been opened");
    return NextResponse.json(view);
  } catch (error) {
    return handleRouteError(error);
  }
}
