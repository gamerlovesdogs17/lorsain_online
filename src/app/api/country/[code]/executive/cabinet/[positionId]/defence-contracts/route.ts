import { errorResponse } from "@/lib/api/errors";
import { DELETE as handleDELETE } from "@/lib/api/commands/country/[code]/executive/cabinet/[positionId]/defence-contracts/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

async function handlePOST() {
  return errorResponse(
    410,
    "Direct awards have been replaced by government contract bidding. Publish a country tender instead."
  );
}

function routeDELETE(...args: Parameters<typeof handleDELETE>) {
  return handleDELETE(...args);
}

export const POST = withWorldMutationRoute(handlePOST);
export const DELETE = withWorldMutationRoute(routeDELETE);
