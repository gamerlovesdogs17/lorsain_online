import { cookies, headers } from "next/headers";
import type { ReactNode } from "react";
import { nonShellClientMessages, templateNamespacesForPath } from "@/i18n/clientCatalog";
import { CATALOG_NAMESPACES, loadCatalogNamespaces } from "@/i18n/catalogLoader";
import { RouteIntlProvider } from "@/i18n/RouteIntlProvider";
import { ExperimentalPageReveal } from "@/components/ExperimentalPageReveal";
import { isExperimentalUiEnabled } from "@/lib/api/experimentalUi";
import { getAuthUser } from "@/lib/auth";
import { LOCALE_COOKIE, resolveLocaleFromCookie } from "@/i18n/locales";

/**
 * Per-navigation message provider.
 *
 * The root layout does not re-render on navigation, so a template is
 * re-created each navigation to carry the rest of the catalog, merged onto the
 * shell by `RouteIntlProvider`. Mapped routes ship only their own namespaces;
 * staff and unmapped routes keep the full catalog.
 */
export default async function RootTemplate({ children }: { children: ReactNode }) {
  const [requestHeaders, cookieStore, experimentalUi] = await Promise.all([
    headers(),
    cookies(),
    isExperimentalUiEnabled(),
  ]);
  const pathname = requestHeaders.get("x-pathname") ?? "/";
  const locale = resolveLocaleFromCookie(cookieStore.get(LOCALE_COOKIE)?.value);
  let viewer: { isAdmin?: boolean; isModerator?: boolean } | null = null;
  try {
    viewer = await getAuthUser();
  } catch {
    viewer = null;
  }
  const trimmed = templateNamespacesForPath(pathname, viewer);
  const routeMessages = trimmed
    ? await loadCatalogNamespaces(locale, trimmed)
    : nonShellClientMessages(await loadCatalogNamespaces(locale, CATALOG_NAMESPACES));
  return (
    <RouteIntlProvider messages={routeMessages}>
      <ExperimentalPageReveal enabled={experimentalUi}>{children}</ExperimentalPageReveal>
    </RouteIntlProvider>
  );
}
