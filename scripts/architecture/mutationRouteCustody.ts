/**
 * Prove every exported POST/PUT/PATCH/DELETE route handler runs inside the
 * durable world-mutation custody scope. A handler is covered when its export
 * is a wrapper call from `@/lib/api/withWorldMutationCustody`, a re-export of
 * such a handler, a retired error-only handler, or a reviewed auth-session
 * exemption.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import ts from "typescript";
import { isInert, listRouteFiles, MUTATION_METHODS, routeKey } from "./mutationRouteAuth";

const CUSTODY_MODULE = "@/lib/api/withWorldMutationCustody";
const CUSTODY_WRAPPERS = new Set(["withWorldMutationRoute", "withWorldMutationMethod"]);

export type CustodyResolution = "wrapped" | "inert" | "allowlisted" | "unwrapped";

export interface CustodyHandler {
  route: string;
  method: string;
  resolution: CustodyResolution;
  via?: string;
}

interface ModuleInfo {
  file: string;
  source: ts.SourceFile;
  locals: Map<string, ts.Node>;
  imports: Map<string, { specifier: string; name: string }>;
  exports: Map<string, { local?: string; specifier?: string; name?: string }>;
  starExports: string[];
}

function unwrapExpression(node: ts.Expression): ts.Expression {
  let current = node;
  while (
    ts.isParenthesizedExpression(current) ||
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function hasExportModifier(node: ts.Node): boolean {
  return (
    ts.canHaveModifiers(node) &&
    (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
  );
}

function collectModule(file: string): ModuleInfo {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true
  );
  const info: ModuleInfo = {
    file,
    source,
    locals: new Map(),
    imports: new Map(),
    exports: new Map(),
    starExports: [],
  };
  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const specifier = statement.moduleSpecifier.text;
      const clause = statement.importClause;
      if (clause?.name) info.imports.set(clause.name.text, { specifier, name: "default" });
      const bindings = clause?.namedBindings;
      if (bindings && ts.isNamedImports(bindings)) {
        for (const element of bindings.elements) {
          info.imports.set(element.name.text, {
            specifier,
            name: (element.propertyName ?? element.name).text,
          });
        }
      }
    } else if (ts.isFunctionDeclaration(statement) && statement.name) {
      info.locals.set(statement.name.text, statement);
      if (hasExportModifier(statement))
        info.exports.set(statement.name.text, { local: statement.name.text });
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue;
        if (declaration.initializer)
          info.locals.set(declaration.name.text, declaration.initializer);
        if (hasExportModifier(statement))
          info.exports.set(declaration.name.text, { local: declaration.name.text });
      }
    } else if (ts.isExportDeclaration(statement)) {
      const specifier =
        statement.moduleSpecifier && ts.isStringLiteral(statement.moduleSpecifier)
          ? statement.moduleSpecifier.text
          : undefined;
      const clause = statement.exportClause;
      if (!clause) {
        if (specifier) info.starExports.push(specifier);
      } else if (ts.isNamedExports(clause)) {
        for (const element of clause.elements) {
          const original = (element.propertyName ?? element.name).text;
          info.exports.set(
            element.name.text,
            specifier ? { specifier, name: original } : { local: original }
          );
        }
      }
    }
  }
  return info;
}

export class CustodyResolver {
  private modules = new Map<string, ModuleInfo | null>();

  constructor(private readonly root: string) {}

  resolveSpecifier(fromFile: string, specifier: string): string | null {
    let base: string;
    if (specifier.startsWith("@/")) base = join(this.root, "src", specifier.slice(2));
    else if (specifier.startsWith(".")) base = resolve(dirname(fromFile), specifier);
    else return null;
    for (const candidate of [
      base,
      `${base}.ts`,
      `${base}.tsx`,
      join(base, "index.ts"),
      join(base, "index.tsx"),
    ]) {
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    }
    return null;
  }

  module(file: string): ModuleInfo | null {
    if (this.modules.has(file)) return this.modules.get(file)!;
    const info = existsSync(file) ? collectModule(file) : null;
    this.modules.set(file, info);
    return info;
  }

  private isCustodyWrapper(info: ModuleInfo, expression: ts.Expression): boolean {
    const target = unwrapExpression(expression);
    if (!ts.isIdentifier(target)) return false;
    const imported = info.imports.get(target.text);
    if (!imported) return false;
    const resolved = this.resolveSpecifier(info.file, imported.specifier);
    const custodyFile = resolve(this.root, "src/lib/api/withWorldMutationCustody.ts");
    return (
      (imported.specifier === CUSTODY_MODULE || resolved === custodyFile) &&
      CUSTODY_WRAPPERS.has(imported.name)
    );
  }

  private isWrappedExpression(info: ModuleInfo, node: ts.Node | undefined): boolean {
    if (!node) return false;
    const expression = unwrapExpression(node as ts.Expression);
    if (!ts.isCallExpression(expression)) return false;
    return this.isCustodyWrapper(info, expression.expression);
  }

  private resolveExport(
    file: string,
    name: string,
    visited = new Set<string>()
  ): { resolution: CustodyResolution; via?: string } {
    const key = `${file}#${name}`;
    if (visited.has(key)) return { resolution: "unwrapped" };
    visited.add(key);
    const info = this.module(file);
    if (!info) return { resolution: "unwrapped" };
    const exported = info.exports.get(name);
    if (exported?.local) {
      const local = info.locals.get(exported.local);
      if (local && ts.isVariableDeclaration(local)) {
        if (this.isWrappedExpression(info, local.initializer))
          return { resolution: "wrapped", via: "withWorldMutationRoute" };
      }
      if (this.isWrappedExpression(info, local))
        return { resolution: "wrapped", via: "withWorldMutationRoute" };
      if (isInert(local)) return { resolution: "inert" };
      return { resolution: "unwrapped" };
    }
    if (exported?.specifier) {
      const target = this.resolveSpecifier(file, exported.specifier);
      if (target) return this.resolveExport(target, exported.name ?? name, visited);
      return { resolution: "unwrapped" };
    }
    for (const specifier of info.starExports) {
      const target = this.resolveSpecifier(file, specifier);
      if (!target) continue;
      const targetInfo = this.module(target);
      if (!targetInfo) continue;
      if (targetInfo.exports.has(name) || targetInfo.starExports.length > 0) {
        const hit = this.resolveExport(target, name, new Set(visited));
        if (hit.resolution === "wrapped" || hit.resolution === "inert") return hit;
      }
    }
    return { resolution: "unwrapped" };
  }

  resolveRouteExport(
    file: string,
    method: string
  ): { resolution: CustodyResolution; via?: string } {
    const info = this.module(file);
    if (!info) return { resolution: "unwrapped" };
    const exported = info.exports.get(method);
    if (exported?.local) {
      const local = info.locals.get(exported.local);
      if (this.isWrappedExpression(info, local))
        return { resolution: "wrapped", via: CUSTODY_MODULE };
      if (isInert(local)) return { resolution: "inert" };
      return { resolution: "unwrapped" };
    }
    if (exported?.specifier) {
      const target = this.resolveSpecifier(file, exported.specifier);
      if (target) return this.resolveExport(target, exported.name ?? method);
      return { resolution: "unwrapped" };
    }
    if (!exported && info.starExports.length > 0) {
      for (const specifier of info.starExports) {
        const target = this.resolveSpecifier(file, specifier);
        if (!target) continue;
        const targetInfo = this.module(target);
        if (!targetInfo?.exports.has(method)) continue;
        const hit = this.resolveExport(target, method);
        if (hit.resolution === "wrapped" || hit.resolution === "inert") return hit;
      }
    }
    return { resolution: "unwrapped" };
  }
}

export function findMutationCustodyHandlers(
  root: string,
  allowlist: Record<string, string> = {}
): CustodyHandler[] {
  const resolver = new CustodyResolver(root);
  const handlers: CustodyHandler[] = [];
  for (const file of listRouteFiles(root)) {
    const route = relative(root, file).replace(/\\/g, "/");
    const source = readFileSync(file, "utf8");
    const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const exportedNames = new Set<string>();
    let hasStarExport = false;
    for (const statement of parsed.statements) {
      if (ts.isExportDeclaration(statement)) {
        if (!statement.exportClause) hasStarExport = true;
        else if (ts.isNamedExports(statement.exportClause)) {
          for (const element of statement.exportClause.elements)
            exportedNames.add(element.name.text);
        }
      } else if (hasExportModifier(statement)) {
        if (ts.isFunctionDeclaration(statement) && statement.name)
          exportedNames.add(statement.name.text);
        else if (ts.isVariableStatement(statement)) {
          for (const declaration of statement.declarationList.declarations)
            if (ts.isIdentifier(declaration.name)) exportedNames.add(declaration.name.text);
        }
      }
    }
    for (const method of MUTATION_METHODS) {
      if (!exportedNames.has(method) && !hasStarExport) continue;
      const resolved = resolver.resolveRouteExport(file, method);
      let resolution: CustodyResolution = resolved.resolution;
      if (resolution === "unwrapped" && allowlist[routeKey(route, method)]) {
        resolution = "allowlisted";
      }
      if (resolution === "unwrapped" || resolution === "wrapped" || resolution === "inert") {
        handlers.push({ route, method, resolution, via: resolved.via });
      } else {
        handlers.push({ route, method, resolution });
      }
    }
  }
  return handlers;
}
