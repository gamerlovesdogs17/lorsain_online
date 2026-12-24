import { updateAdvertisingAgreement } from "@/lib/advertising/commands";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string; agreementId: string }>;
}

/** PATCH: accept, counter, or cancel an advertising agreement (CEO only). */
async function handlePATCH(request: Request, { params }: RouteParams) {
  const { id, agreementId } = await params;
  return updateAdvertisingAgreement(request, id, agreementId);
}

export const PATCH = withWorldMutationRoute(handlePATCH);
