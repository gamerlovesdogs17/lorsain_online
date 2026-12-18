import type { Db } from "mongodb";
import { assertTerenaDevelopmentFiscalTarget } from "./developmentFiscalTarget";

export function assertTerenaConstitutionalTarget(db: Db) {
  if (!/^lorsain-2-test-terena-continuity-[a-z0-9-]+$/.test(db.databaseName)) {
    assertTerenaDevelopmentFiscalTarget(db);
    return;
  }
  if (
    !db.client.options.hosts?.length ||
    db.client.options.hosts.some(
      (host) => !["127.0.0.1", "localhost", "::1"].includes(host.host ?? "")
    )
  )
    throw new Error("Constitutional fixtures require an isolated loopback target");
}
