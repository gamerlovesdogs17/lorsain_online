/**
 * Human-readable labels for gameplay surfaces — never expose raw internal IDs.
 */
import { constituencyDisplayName, provinceDisplayName } from "@lorsain/content/geographic-names";

const ISSUE_ID_RE = /^ISS_[A-Z0-9_]+$/i;
const PARTY_ID_RE = /^(PARTY_|PART_|PTY_)/i;
const CONSTITUENCY_ID_RE = /^C\d{2,4}$/i;
const PROVINCE_ID_RE = /^P\d{2,3}$/i;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Strip trailing " — C044" / " - C044" style suffixes from election titles. */
export function stripConstituencyIdSuffix(title: string): string {
  return title
    .replace(/\s*[—–-]\s*C\d{2,4}\s*$/i, "")
    .replace(/\s*\(C\d{2,4}\)\s*$/i, "")
    .replace(/\s*\(phase\d+_fixed\)\s*/gi, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function formatElectionTitle(
  title: string | null | undefined,
  constituencyId?: string | null,
): string {
  const raw = (title ?? "").trim();
  const place = constituencyId ? constituencyDisplayName(constituencyId) : null;
  const cleaned = raw ? stripConstituencyIdSuffix(raw) : "";
  if (place && cleaned) {
    // Prefer canonical place when title is generic or still id-heavy.
    if (/national assembly/i.test(cleaned) && !cleaned.toLowerCase().includes(place.toLowerCase())) {
      return `National Assembly election — ${place}`;
    }
    return cleaned;
  }
  if (place) return `National Assembly election — ${place}`;
  return cleaned || "Election";
}

export function humanizeInternalToken(raw: string): string {
  const t = raw.trim();
  if (!t) return t;
  if (UUID_RE.test(t)) return "Record";
  if (CONSTITUENCY_ID_RE.test(t)) return constituencyDisplayName(t) || t;
  if (PROVINCE_ID_RE.test(t)) return provinceDisplayName(t) || t;
  if (ISSUE_ID_RE.test(t)) {
    return t
      .replace(/^ISS_/i, "")
      .replaceAll("_", " ")
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }
  if (PARTY_ID_RE.test(t)) {
    return t.replace(PARTY_ID_RE, "").replaceAll("_", " ");
  }
  return t.replaceAll("_", " ");
}

export function scrubEmbeddedIds(text: string): string {
  return text
    .replace(/\bC\d{2,4}\b/g, (id) => constituencyDisplayName(id) || id)
    .replace(/\bP\d{2,3}\b/g, (id) => provinceDisplayName(id) || id)
    .replace(/\bISS_[A-Z0-9_]+\b/gi, (id) => humanizeInternalToken(id));
}
