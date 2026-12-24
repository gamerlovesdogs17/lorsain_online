import { POST as countryPost } from "@/app/api/country/[code]/central-bank/chair-selection/decline/route";
import {
  countryCentralBankContext,
  resolveIntorgCentralBankCountry,
  type IntorgRouteContext,
} from "../../_helpers";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

async function handlePOST(request: Request, context: IntorgRouteContext) {
  const resolved = await resolveIntorgCentralBankCountry(context);
  if ("response" in resolved) return resolved.response;
  return countryPost(request, countryCentralBankContext(resolved.countryId));
}

export const POST = withWorldMutationRoute(handlePOST);
