import { toPersianDigits } from "./persianDigits";

export { toPersianDigits } from "./persianDigits";

const MAX_PRICE_DIGITS = 13; // backend MAX_PRICE = 10**12 (13 digits inclusive of 10^12 itself)

/**
 * Normalize pasted/typed digit text to ASCII digits only.
 * Accepts Persian (۰-۹) and Arabic-Indic (٠-٩) digits; strips separators and other chars.
 */
export function normalizeMoneyDigits(raw: string): string {
  let out = "";
  for (const ch of raw) {
    if (ch >= "0" && ch <= "9") {
      out += ch;
    } else if (ch >= "۰" && ch <= "۹") {
      out += String(ch.charCodeAt(0) - "۰".charCodeAt(0));
    } else if (ch >= "٠" && ch <= "٩") {
      out += String(ch.charCodeAt(0) - "٠".charCodeAt(0));
    }
  }
  if (out.length > MAX_PRICE_DIGITS) {
    out = out.slice(0, MAX_PRICE_DIGITS);
  }
  // Drop leading zeros except a single zero.
  out = out.replace(/^0+(?=\d)/, "");
  return out;
}

/**
 * Format ASCII digit string with Latin thousands separators (e.g. 5,000,000).
 * Empty string stays empty. Never coerces to JS number.
 */
export function formatMoneyInputDisplay(digits: string): string {
  if (!digits) return "";
  if (!/^\d+$/.test(digits)) {
    throw new Error(`Invalid money digits: ${digits}`);
  }
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

/**
 * Count how many digit characters appear in `display` before `caret` (UTF-16 index).
 */
export function digitIndexFromCaret(display: string, caret: number): number {
  const text = display ?? "";
  const safe = Math.max(0, Math.min(caret ?? 0, text.length));
  let digits = 0;
  for (let i = 0; i < safe; i += 1) {
    const ch = text[i];
    if (ch !== undefined && ch >= "0" && ch <= "9") {
      digits += 1;
    }
  }
  return digits;
}

/**
 * Map a digit count back to a caret position in a grouped display string.
 */
export function caretFromDigitIndex(display: string, digitIndex: number): number {
  if (digitIndex <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < display.length; i += 1) {
    const ch = display[i];
    if (ch !== undefined && ch >= "0" && ch <= "9") {
      seen += 1;
      if (seen >= digitIndex) {
        return i + 1;
      }
    }
  }
  return display.length;
}

/**
 * Format an integer rial amount string with Persian digit grouping.
 * Never converts the amount to a JS number (safe for values beyond Number.MAX_SAFE_INTEGER).
 */
export function formatRial(amount: string): string {
  const trimmed = amount.trim();
  if (!/^-?\d+$/.test(trimmed)) {
    throw new Error(`Invalid rial amount: ${amount}`);
  }
  const negative = trimmed.startsWith("-");
  const digits = negative ? trimmed.slice(1) : trimmed;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, "٬");
  const withSign = negative ? `-${grouped}` : grouped;
  return `${toPersianDigits(withSign)} ریال`;
}
