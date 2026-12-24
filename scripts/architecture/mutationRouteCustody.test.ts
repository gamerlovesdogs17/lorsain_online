import { afterAll, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { findMutationCustodyHandlers } from "./mutationRouteCustody";
import { EXEMPT_MUTATION_CUSTODY_ROUTES } from "./mutationRouteCustody.allowlist";
import { routeKey } from "./mutationRouteAuth";

const fixtureRoot = mkdtempSync(join(tmpdir(), "mutation-route-custody-"));
afterAll(() => rmSync(fixtureRoot, { recursive: true, force: true }));

function fixture(files: Record<string, string>): string {
  const root = mkdtempSync(join(fixtureRoot, "case-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

function resolutions(files: Record<string, string>, allowlist: Record<string, string> = {}) {
  return Object.fromEntries(
    findMutationCustodyHandlers(fixture(files), allowlist).map((h) => [
      `${h.route.replace(/^src\/app\//, "")} ${h.method}`,
      h.resolution,
    ])
  );
}

describe("mutation route custody coverage", () => {
  it("accepts wrapped const exports and rejects bare handlers", () => {
    expect(
      resolutions({
        "src/app/a/route.ts":
          'import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";\nasync function handlePost() {}\nexport const POST = withWorldMutationRoute(handlePost);',
        "src/app/b/route.ts":
          'import { withWorldMutationMethod } from "@/lib/api/withWorldMutationCustody";\nexport const PATCH = withWorldMutationMethod(async () => new Response());',
        "src/app/c/route.ts": "export async function POST() { return new Response(); }",
        "src/app/d/route.ts":
          'import { withWorldMutationRoute as guard } from "@/lib/api/withWorldMutationCustody";\nexport const DELETE = guard(async () => new Response());',
      })
    ).toEqual({
      "a/route.ts POST": "wrapped",
      "b/route.ts PATCH": "wrapped",
      "c/route.ts POST": "unwrapped",
      "d/route.ts DELETE": "wrapped",
    });
  });

  it("handles retrofitting existing wrappers, retired handlers and re-exports", () => {
    expect(
      resolutions({
        "src/app/a/route.ts":
          'import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";\nimport { withAdminRoute } from "@/lib/api/withAdminAuth";\nexport const POST = withWorldMutationRoute(withAdminRoute(async () => new Response()));',
        "src/app/b/route.ts":
          'import { errorResponse } from "@/lib/api/errors";\nexport async function DELETE() { return errorResponse(410, "Moved"); }',
        "src/app/c/route.ts": 'export { POST } from "../a/route";',
        "src/app/d/route.ts": "export function POST() {}",
      })
    ).toEqual({
      "a/route.ts POST": "wrapped",
      "b/route.ts DELETE": "inert",
      "c/route.ts POST": "wrapped",
      "d/route.ts POST": "unwrapped",
    });
  });

  it("uses the allowlist only for handlers without custody", () => {
    const root = fixture({
      "src/app/login/route.ts": "export async function POST() {}",
      "src/app/wrapped/route.ts":
        'import { withWorldMutationRoute } from "@/lib/api/withWorldMutationCustody";\nexport const POST = withWorldMutationRoute(async () => new Response());',
    });
    const handlers = findMutationCustodyHandlers(root, {
      "src/app/login/route.ts POST": "Auth-session sign-in for maintenance recovery.",
      "src/app/wrapped/route.ts POST": "Auth-session sign-in for maintenance recovery.",
    });
    expect(
      Object.fromEntries(handlers.map((h) => [routeKey(h.route, h.method), h.resolution]))
    ).toEqual({
      "src/app/login/route.ts POST": "allowlisted",
      "src/app/wrapped/route.ts POST": "wrapped",
    });
  });
});

describe("repository mutation routes", () => {
  it("all enter durable mutation custody except reviewed auth-session routes", () => {
    const handlers = findMutationCustodyHandlers(process.cwd(), EXEMPT_MUTATION_CUSTODY_ROUTES);
    expect(handlers.length).toBeGreaterThan(1000);

    const unwrapped = handlers.filter((h) => h.resolution === "unwrapped");
    expect(
      unwrapped.map((h) => routeKey(h.route, h.method)),
      "Wrap the route export with withWorldMutationRoute from @/lib/api/withWorldMutationCustody. Add an entry to mutationRouteCustody.allowlist.ts only for auth-session routes that must stay reachable during maintenance recovery."
    ).toEqual([]);

    const allowlisted = new Set(
      handlers.filter((h) => h.resolution === "allowlisted").map((h) => routeKey(h.route, h.method))
    );
    const stale = Object.keys(EXEMPT_MUTATION_CUSTODY_ROUTES).filter(
      (key) => !allowlisted.has(key)
    );
    expect(stale, "Remove allowlist entries that no longer name an unwrapped handler.").toEqual([]);
    for (const [key, reason] of Object.entries(EXEMPT_MUTATION_CUSTODY_ROUTES))
      expect(reason.trim().length, `${key} needs a reason`).toBeGreaterThan(20);

    for (const [script, marker] of [
      ["scripts/rebase/restore-terena-backup.ts", "restoreTerenaBackupDirectory"],
      ["scripts/rebase/compact-terena-storage.mts", "acquireWorldMaintenanceLease"],
      ["scripts/rebase/terena-lifecycle-qualification.mts", "resetTerenaNativeWorld"],
    ] as const) {
      expect(
        readFileSync(script, "utf8"),
        `${script} must use its guarded maintenance service`
      ).toContain(marker);
    }
  }, 90_000);
});
