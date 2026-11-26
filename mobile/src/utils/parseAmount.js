/**
 * Parse a money amount typed by a person.
 *
 * `parseFloat` stops at the first comma, so "12,50" (what the iOS decimal pad
 * produces in comma-decimal regions) silently became 12 and "1,500" became 1.
 *
 * Accepts: "1500", "12.5", "12,50" (decimal comma), "1,500" / "1,500.25"
 * (thousands commas), "1.500,25" (thousands dots + decimal comma).
 * Returns NaN for anything else — callers must treat NaN as invalid input
 * rather than falling back to a partial parse.
 */
export function parseAmount(input) {
  if (typeof input === 'number') return input;
  if (input == null) return NaN;
  let s = String(input).trim().replace(/\s/g, '');
  if (!s) return NaN;

  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
    // 1,500 or 1,500.25
    s = s.replace(/,/g, '');
  } else if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s)) {
    // 1.500,25
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^\d*,\d+$/.test(s)) {
    // 12,50
    s = s.replace(',', '.');
  }

  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
  return parseFloat(s);
}

export default parseAmount;
