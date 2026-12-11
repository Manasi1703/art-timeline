/**
 * Best-effort start year from free-text museum dates (mirrors scripts/sources-extra.mjs):
 * "c. 1880" → 1880, "12th-13th century" → 1100, "500 BC" → -500, "late 17th century" → 1670.
 */
export function parseYear(text: unknown): number | null {
  if (text == null) return null;
  const s = String(text).toLowerCase();
  const bc = /\b(bc|bce|b\.c\.)\b/.test(s);
  const century = s.match(/(\d{1,2})(st|nd|rd|th)\s*(?:[-–]\s*\d{1,2}(?:st|nd|rd|th)\s*)?centur/);
  if (century) {
    const c = Number(century[1]);
    const part = /\blate\b/.test(s) ? 70 : /\bmid\b/.test(s) ? 50 : /\bearly\b/.test(s) ? 10 : 0;
    return bc ? -(c * 100 - part) : (c - 1) * 100 + part;
  }
  const num = s.match(/\b(\d{3,4})\b/);
  if (!num) return null;
  return bc ? -Number(num[1]) : Number(num[1]);
}
