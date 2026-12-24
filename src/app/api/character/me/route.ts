import { GET as handleGET, PATCH as handlePATCH } from "@/lib/api/commands/character/me/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

export function GET(request: Request) {
  return handleGET(request);
}

function routePATCH(...args: Parameters<typeof handlePATCH>) {
  return handlePATCH(...args);
}

export const PATCH = withWorldMutationRoute(routePATCH);
