import {
  GET as handleGET,
  PATCH as handlePATCH,
} from "@/lib/api/commands/admin/country/[code]/settings/handlers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

export function GET(...args: Parameters<typeof handleGET>) {
  return handleGET(...args);
}

function routePATCH(...args: Parameters<typeof handlePATCH>) {
  return handlePATCH(...args);
}

export const PATCH = withWorldMutationRoute(routePATCH);
