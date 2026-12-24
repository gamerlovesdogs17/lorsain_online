import { quoteSaleTax } from "@/lib/corporations/commands/shareTrading/quoteSaleTax";
import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";

// POST /api/corporations/[id]/shares/tax-quote
// Auth: requireBasicAuth. Owner-only read-only preview. Errors: 400, 401, 404, 429.
async function handlePOST(request: Request, context: { params: Promise<{ id: string }> }) {
  return quoteSaleTax(request, context);
}

export const POST = withWorldMutationRoute(handlePOST);
