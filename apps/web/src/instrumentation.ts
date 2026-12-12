/**
 * Next.js instrumentation  -  runs once when the Node server starts.
 * Refuses unsafe production env bypasses before serving traffic.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { assertProductionSafeEnv } = await import("./lib/prod-guards");
    assertProductionSafeEnv();
  }
}
