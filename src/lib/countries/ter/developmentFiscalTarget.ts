import type { Db } from "mongodb";

/** The approved provisional policy is confined to isolated processing databases. */
export function assertTerenaDevelopmentFiscalTarget(db: Db) {
  if (
    !/^lorsain-2-dev-terena-processing-[a-z0-9-]+$/.test(db.databaseName) ||
    !db.client.options.hosts?.length ||
    db.client.options.hosts.some(
      (host) => !["127.0.0.1", "localhost", "::1"].includes(host.host ?? "")
    )
  )
    throw new Error(
      "Provisional Terena fiscal policy requires an isolated loopback processing target"
    );
}
