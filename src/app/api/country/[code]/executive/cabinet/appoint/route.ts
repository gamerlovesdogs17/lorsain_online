import { errorResponse } from "@/lib/api/errors";
import { COUNTRY_CONFIGS, type CountryId, isParliamentarySystem } from "@/lib/constants/countries";
import { appointCabinetMemberHandler } from "@/lib/countries/uk/cabinetApi";

import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

async function handlePOST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const countryId = code.toUpperCase() as CountryId;
  const config = COUNTRY_CONFIGS[countryId];

  if (!config || !isParliamentarySystem(config)) {
    return errorResponse(404, "Not found");
  }

  return appointCabinetMemberHandler(request, countryId);
}

export const POST = withWorldMutationRoute(handlePOST);
