import { POST as handlePOST } from "@/lib/api/commands/corporations/[id]/bond-default/cash/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

function routePOST(...args: Parameters<typeof handlePOST>) {
  return handlePOST(...args);
}

export const POST = withWorldMutationRoute(routePOST);
