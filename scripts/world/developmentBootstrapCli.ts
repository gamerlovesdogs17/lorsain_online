export interface DevelopmentBootstrapTarget {
  qualification: "isolated-development";
  developmentTarget: { databaseName: string };
}

/** The development CLI selects only the local rs0, never the configured app target. */
export function developmentBootstrapTarget(
  args: readonly string[]
): DevelopmentBootstrapTarget | null {
  const qualifications = args.filter((arg) => arg.startsWith("--qualification="));
  const targets = args.filter((arg) => arg.startsWith("--expect-db="));
  if (qualifications.length === 0 && targets.length === 0) return null;
  const databaseName = targets[0]?.slice("--expect-db=".length) ?? "";
  if (
    qualifications.length !== 1 ||
    qualifications[0] !== "--qualification=isolated-development" ||
    targets.length !== 1 ||
    !/^lorsain-2-dev-terena-[a-z0-9-]+$/.test(databaseName) ||
    args.filter((arg) => arg === "--preset=2028-default").length !== 1 ||
    args.some((arg) => ![qualifications[0], targets[0], "--preset=2028-default"].includes(arg))
  )
    throw new Error(
      "Development bootstrap requires --preset=2028-default --qualification=isolated-development --expect-db=lorsain-2-dev-terena-<id> only"
    );
  return { qualification: "isolated-development", developmentTarget: { databaseName } };
}

export function developmentBootstrapUri(databaseName: string): string {
  if (!/^lorsain-2-dev-terena-[a-z0-9-]+$/.test(databaseName))
    throw new Error("Development bootstrap requires an isolated Terena target");
  return `mongodb://127.0.0.1:27018/${databaseName}?replicaSet=rs0`;
}
