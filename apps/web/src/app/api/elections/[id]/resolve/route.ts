import { NextResponse } from "next/server";

type Params = { params: Promise<{ id: string }> };

/**
 * Election counting is worker-owned.
 * HTTP force-resolve (including by admin/moderator) is disabled so staff cannot
 * invent, shortcut, or secretly alter electoral outcomes via an undocumented path.
 * See docs/PRODUCTION_SECURITY_REVIEW.md and docs/ADMINISTRATION_AND_PERMISSIONS.md.
 */
export async function POST(_req: Request, { params }: Params) {
  await params; // consume dynamic segment
  return NextResponse.json(
    {
      error:
        "Forbidden  -  election resolution is worker-owned; admin cannot resolve or invent results via HTTP",
    },
    { status: 403 },
  );
}
