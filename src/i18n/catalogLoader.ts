import type { AbstractIntlMessages } from "next-intl";

type Messages = Record<string, unknown>;

export const CATALOG_NAMESPACES = [
  "layout",
  "nav",
  "settings",
  "tutorial",
  "auth",
  "profile",
  "elections",
  "corporations",
  "worldConflicts",
  "worldOrganizations",
  "centralBank",
  "parties",
  "contests",
  "governmentConfidence",
  "legislation",
  "economyHistory",
  "appropriations",
] as const;

function mergeWithFallback(base: Messages, overlay: Messages): Messages {
  const merged: Messages = { ...base };
  for (const [key, value] of Object.entries(overlay)) {
    const baseValue = merged[key];
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      baseValue &&
      typeof baseValue === "object" &&
      !Array.isArray(baseValue)
    ) {
      merged[key] = mergeWithFallback(baseValue as Messages, value as Messages);
    } else {
      merged[key] = value;
    }
  }
  return merged;
}

const namespaceCache = new Map<string, Promise<AbstractIntlMessages>>();

async function loadRawNamespace(locale: string, namespace: string): Promise<Messages> {
  return (await import(`../../messages/${locale}/${namespace}.json`)).default as Messages;
}

async function loadNamespaceContent(
  locale: string,
  namespace: string
): Promise<AbstractIntlMessages> {
  const englishRaw = await loadRawNamespace("en", namespace);
  const english = (englishRaw[namespace] ?? englishRaw) as AbstractIntlMessages;
  if (locale === "en") return english;
  try {
    const localizedRaw = await loadRawNamespace(locale, namespace);
    const localized = (localizedRaw[namespace] ?? localizedRaw) as Messages;
    return mergeWithFallback(english as Messages, localized) as AbstractIntlMessages;
  } catch {
    return english;
  }
}

function loadNamespace(locale: string, namespace: string): Promise<AbstractIntlMessages> {
  const key = `${locale}:${namespace}`;
  const cached = namespaceCache.get(key);
  if (cached) return cached;
  const loading = loadNamespaceContent(locale, namespace);
  namespaceCache.set(key, loading);
  return loading;
}

/** Resolve only the requested namespaces, sharing cached locale objects across requests. */
export async function loadCatalogNamespaces(
  locale: string,
  namespaces: readonly string[]
): Promise<Record<string, AbstractIntlMessages>> {
  const entries = await Promise.all(
    namespaces.map(
      async (namespace) => [namespace, await loadNamespace(locale, namespace)] as const
    )
  );
  return Object.fromEntries(entries) as Record<string, AbstractIntlMessages>;
}
