/**
 * Server-side legislature helpers shared with worker (policy application).
 * Web app uses apps/web/src/lib/legislature.ts for player-facing commands.
 */
export type PolicyProvision = {
  lever: string;
  delta: number;
  note?: string;
};

export function applyProvisionsToPolicyState(
  policy: Record<string, number>,
  provisions: PolicyProvision[],
): Record<string, number> {
  const next = { ...policy };
  for (const p of provisions) {
    next[p.lever] = (next[p.lever] ?? 0) + p.delta;
  }
  return next;
}

export function billPassedAssembly(yes: number, no: number, threshold: number): boolean {
  return yes >= threshold && yes > no;
}
