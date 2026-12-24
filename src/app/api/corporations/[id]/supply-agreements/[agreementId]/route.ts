import { updateSupplyAgreement } from "@/lib/corporations/commands/supplyAgreements";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

interface RouteParams {
  params: Promise<{ id: string; agreementId: string }>;
}

/** PATCH: accept, counter, or cancel a supply agreement. */
async function handlePATCH(request: Request, { params }: RouteParams) {
  const { id, agreementId } = await params;
  return updateSupplyAgreement(request, id, agreementId);
}

export const PATCH = withWorldMutationRoute(handlePATCH);
