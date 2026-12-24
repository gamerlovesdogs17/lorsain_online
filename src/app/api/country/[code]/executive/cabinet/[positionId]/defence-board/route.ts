import { POST as handlePOST } from "@/lib/api/commands/country/[code]/executive/cabinet/[positionId]/defence-board/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

function routePOST(...args: Parameters<typeof handlePOST>) {
  return handlePOST(...args);
}

export const POST = withWorldMutationRoute(routePOST);
