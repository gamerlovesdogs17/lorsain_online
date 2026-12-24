import { getRequestConfig } from "next-intl/server";
import { cookies } from "next/headers";
import { LOCALE_COOKIE, resolveLocaleFromCookie } from "./locales";
import { CATALOG_NAMESPACES, loadCatalogNamespaces } from "./catalogLoader";

export default getRequestConfig(async () => {
  const cookieStore = await cookies();
  const cookieValue = cookieStore.get(LOCALE_COOKIE)?.value;
  const locale = resolveLocaleFromCookie(cookieValue);
  const messages = await loadCatalogNamespaces(locale, CATALOG_NAMESPACES);
  return { locale, messages };
});
