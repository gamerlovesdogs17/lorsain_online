import { handleRedeemFundShares } from "@/lib/indexFunds/redeemFundShares";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

// POST /api/investment-funds/[slug]/redeem - Redeem (sell) fund units
// Auth: logged-in user with a character
// Pays from fund cash, sells underlying shares to public float when needed,
// then queues any remainder for the hourly fund cycle.
async function handlePOST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return handleRedeemFundShares(request, { params });
}

export const POST = withWorldMutationRoute(handlePOST);
