import { NextResponse } from "next/server";
import { handleRouteError } from "@/lib/api/errors";
import { getDb } from "@/lib/mongodb";
import { computeIntakeStatus, type IntakeStatus } from "@/lib/auth/intakeStatus";
import { gameConfigCollection } from "@/lib/db/repositories/gameConfig";

/**
 * Which ways of signing up work on this deployment.
 *
 * External providers are removed from the backend. Signup uses local email,
 * username and password credentials only.
 */
export interface SignupMethods {
  testMode: boolean;
  discordLinkRequired: boolean;
  /** Email + password. Requires the test secret while `testMode` is on. */
  email: { available: true; requiresTestSecret: boolean };
  discord: { available: false; reason: "not_configured" };
  google: { available: false; reason: "not_configured" };
  apple: { available: false; reason: "not_configured" };
  /** Whether new accounts are accepted at all right now, and why not. */
  registration: IntakeStatus["registration"];
  /** Expected reopen time while maintenance is on, else null. */
  expectedEnd: string | null;
}

// GET /api/auth/signup-methods — Which registration methods this deployment supports.
// Auth: public
// Errors: (none)
export async function GET() {
  try {
    const db = await getDb();
    const config = await gameConfigCollection(db).findOne(
      { _id: "default" },
      {
        projection: {
          testMode: 1,
          maintenanceMode: 1,
          registrationEnabled: 1,
          maintenanceExpectedEnd: 1,
        },
      }
    );
    const testMode = config?.testMode === true;
    const intake = computeIntakeStatus(config);

    const body: SignupMethods = {
      testMode,
      discordLinkRequired: false,
      email: { available: true, requiresTestSecret: testMode },
      discord: { available: false, reason: "not_configured" },
      google: { available: false, reason: "not_configured" },
      apple: { available: false, reason: "not_configured" },
      registration: intake.registration,
      expectedEnd: intake.expectedEnd,
    };

    return NextResponse.json(body);
  } catch (error) {
    return handleRouteError(error);
  }
}
