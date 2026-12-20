import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDb } from "@/lib/mongodb";
import { errorResponse, handleRouteError } from "@/lib/api/errors";
import { billsCollection } from "@/lib/db/repositories/bills";
import { loadBillRecommendations } from "@/lib/countries/ter/politics/billRecommendations";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!ObjectId.isValid(id)) return errorResponse(400, "Invalid bill id");
    const db = await getDb();
    const bill = await billsCollection(db).findOne(
      { _id: new ObjectId(id) },
      {
        projection: {
          countryId: 1,
          provisions: 1,
          legislationTypeId: 1,
          legislationTypeName: 1,
        },
      }
    );
    if (!bill) return errorResponse(404, "Bill not found");
    const recommendations = await loadBillRecommendations(db, bill);
    return NextResponse.json(recommendations, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export const runtime = "nodejs";
