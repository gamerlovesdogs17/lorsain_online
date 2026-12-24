import { internalSupplyPolicy } from "@/lib/corporations/commands/internalSupplyPolicy";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

export const GET = internalSupplyPolicy;
export const POST = withWorldMutationRoute(internalSupplyPolicy);
