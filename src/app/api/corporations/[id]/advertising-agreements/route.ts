import { listAdvertisingAgreements, proposeAdvertisingAgreement } from "@/lib/advertising/commands";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string }>;
}

/** GET: list this corp's advertising agreements (CEO only). */
export async function GET(_request: Request, { params }: RouteParams) {
  const { id } = await params;
  return listAdvertisingAgreements(id);
}

/** POST: propose an advertising agreement (CEO only). */
async function handlePOST(request: Request, { params }: RouteParams) {
  const { id } = await params;
  return proposeAdvertisingAgreement(request, id);
}

export const POST = withWorldMutationRoute(handlePOST);
