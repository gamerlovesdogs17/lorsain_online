import {
  GET as handleGET,
  PATCH as handlePATCH,
  POST as handlePOST,
} from "@/lib/api/commands/admin/corporations/[id]/imf-bailout/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

export function GET(...args: Parameters<typeof handleGET>) {
  return handleGET(...args);
}

function routePATCH(...args: Parameters<typeof handlePATCH>) {
  return handlePATCH(...args);
}

function routePOST(...args: Parameters<typeof handlePOST>) {
  return handlePOST(...args);
}

export const PATCH = withWorldMutationRoute(routePATCH);
export const POST = withWorldMutationRoute(routePOST);
