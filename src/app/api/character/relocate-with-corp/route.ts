import { handleRelocateWithCorp } from "@/lib/character/relocateWithCorp";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

// POST /api/character/relocate-with-corp — Combined character and corporation relocation (CEO only).
// Auth: requireAuthWithCharacter
// Errors: 400, 401, 403, 429
async function handlePOST(request: Request) {
  return handleRelocateWithCorp(request);
}

export const POST = withWorldMutationRoute(handlePOST);
