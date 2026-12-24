import { POST as handlePOST } from "@/lib/api/commands/country/[code]/parties/[id]/slate/[electionId]/invitations/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

function routePOST(...args: Parameters<typeof handlePOST>) {
  return handlePOST(...args);
}

export const POST = withWorldMutationRoute(routePOST);
