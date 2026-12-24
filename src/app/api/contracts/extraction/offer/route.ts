import { errorResponse } from "@/lib/api/errors";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

/** Player-directed offers have been replaced by country-scoped tender publication. */
async function handlePOST() {
  return errorResponse(
    410,
    "Direct offers have been replaced by government contract bidding. Publish a country tender instead."
  );
}

export const POST = withWorldMutationRoute(handlePOST);
