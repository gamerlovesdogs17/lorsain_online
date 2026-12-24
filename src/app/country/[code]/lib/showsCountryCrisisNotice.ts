/*
 * The shared country layout injects a crisis notice above every country page.
 * Legislative pages carry their own agenda and should not show a second
 * crisis block, so the country layout asks this before rendering it.
 */
export function showsCountryCrisisNotice(
  pathname: string | null | undefined,
  countryCode: string
): boolean {
  if (!pathname) return true;
  const path = pathname.toLowerCase();
  const code = countryCode.toLowerCase();
  if (path === "/assembly" || path.startsWith("/assembly/")) return false;
  if (path === `/country/${code}/legislature` || path.startsWith(`/country/${code}/legislature/`)) {
    return false;
  }
  return true;
}
