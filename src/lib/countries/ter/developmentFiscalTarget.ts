import type { Db } from "mongodb";

/** The approved provisional policy is confined to isolated processing databases. */
export function assertTerenaDevelopmentFiscalTarget(db: Db) {
  if (
    !/^lorsain-2-dev-terena-processing-[a-z0-9-]+$/.test(db.databaseName) ||
    db.databaseName === "lorsain-2-dev-terena-processing-20261217-a9" ||
    db.databaseName === "lorsain-2-dev-terena-processing-20261217-funded-c2" ||
    db.databaseName === "lorsain-2-dev-terena-processing-recurring-20261218-e2" ||
    db.databaseName === "lorsain-2-dev-terena-processing-renewal-20261218-f2" ||
    !db.client.options.hosts?.length ||
    db.client.options.hosts.some(
      (host) => !["127.0.0.1", "localhost", "::1"].includes(host.host ?? "")
    )
  )
    throw new Error(
      "Provisional Terena fiscal policy requires an isolated loopback processing target"
    );
}
