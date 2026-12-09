/**
 * Shared, dependency-free search utilities.
 *
 * One normalisation pipeline is used by every search surface in the app so that
 * matching is consistent: case-insensitive, accent-insensitive, whitespace
 * collapsed, Bengali digits mapped to ASCII, and Bangladeshi phone numbers
 * reduced to a canonical 11-digit form so 017…, +88017…, 8801… and Bengali
 * numerals all find the same record. Every token in a multi-word query must
 * match somewhere in the record (AND semantics).
 */

const BENGALI_DIGITS = "০১২৩৪৫৬৭৮৯";

export function toAsciiDigits(value) {
  return String(value ?? "").replace(/[০-৯]/g, (digit) => String(BENGALI_DIGITS.indexOf(digit)));
}

export function normalizeText(value) {
  return toAsciiDigits(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeDigits(value) {
  return toAsciiDigits(value).replace(/\D/g, "");
}

/**
 * Reduces a Bangladeshi mobile number written in any common form to the
 * canonical 11-digit national format (01XXXXXXXXX). Non-phone data is returned
 * as its plain digit string so numeric IDs still match.
 */
export function canonicalPhone(value) {
  let digits = normalizeDigits(value);
  if (!digits) return "";
  if (digits.length === 14 && digits.startsWith("880")) digits = digits.slice(2);
  if (digits.length === 13 && digits.startsWith("880")) return `0${digits.slice(3)}`;
  if (digits.length === 11 && digits.startsWith("01")) return digits;
  if (digits.length === 10 && /^1[3-9]\d{8}$/.test(digits)) return `0${digits}`;
  if (digits.length === 12 && digits.startsWith("8801")) return `0${digits.slice(3)}`;
  return digits;
}

export function buildHaystack(values) {
  const parts = [];
  for (const value of values) {
    if (value == null) continue;
    if (Array.isArray(value)) {
      for (const item of value) if (item != null && item !== "") parts.push(String(item));
      continue;
    }
    if (value === "") continue;
    parts.push(String(value));
  }
  return normalizeText(parts.join(" "));
}

export function buildPhoneHaystack(values) {
  const parts = [];
  for (const value of values) {
    if (value == null) continue;
    const raw = String(value);
    const canonical = canonicalPhone(raw);
    if (canonical) parts.push(canonical);
    const digits = normalizeDigits(raw);
    if (digits && digits !== canonical) parts.push(digits);
  }
  return normalizeText(parts.join(" "));
}

export function tokenize(query) {
  const normalized = normalizeText(query);
  if (!normalized) return [];
  return normalized.split(" ").filter(Boolean);
}

function tokenMatches(haystack, token) {
  if (!token) return true;
  if (haystack.includes(token)) return true;
  const digits = token.replace(/[^\d]/g, "");
  if (digits) {
    if (haystack.includes(digits)) return true;
    const canonical = canonicalPhone(digits);
    if (canonical && canonical !== digits && haystack.includes(canonical)) return true;
  }
  return false;
}

export function matchesAllTokens(haystack, tokens) {
  if (!tokens || !tokens.length) return true;
  if (!haystack) return false;
  for (const token of tokens) {
    if (!tokenMatches(haystack, token)) return false;
  }
  return true;
}

export function matchesQuery(haystack, query) {
  const tokens = Array.isArray(query) ? query : tokenize(query);
  return matchesAllTokens(haystack, tokens);
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Splits text into segments so a result row can highlight matched query tokens
 * without dangerouslySetInnerHTML. Returns [{ text, match }].
 */
export function highlightSegments(text, query) {
  const source = String(text ?? "");
  const tokens = tokenize(query).filter((token) => token.length >= 2);
  if (!source || !tokens.length) return [{ text: source, match: false }];
  const pattern = new RegExp(`(${tokens.map(escapeRegExp).join("|")})`, "giu");
  const segments = [];
  let lastIndex = 0;
  for (const found of source.matchAll(pattern)) {
    if (found.index > lastIndex) {
      segments.push({ text: source.slice(lastIndex, found.index), match: false });
    }
    segments.push({ text: found[0], match: true });
    lastIndex = found.index + found[0].length;
  }
  if (lastIndex < source.length) segments.push({ text: source.slice(lastIndex), match: false });
  return segments.length ? segments : [{ text: source, match: false }];
}
