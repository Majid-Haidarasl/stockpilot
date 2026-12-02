import { toPersianDigits } from "./persianDigits";

const TEHRAN_TZ = "Asia/Tehran";

/**
 * Format an ISO timestamp for display in Asia/Tehran as Jalali calendar + time.
 * Output uses Persian digits. Invalid input falls back to Persian-digit raw string.
 */
export function formatTehranDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return toPersianDigits(iso);
  }
  const formatted = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone: TEHRAN_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(date);
  return toPersianDigits(formatted);
}

/**
 * Format an ISO timestamp as Jalali date only (no time), Tehran zone, Persian digits.
 */
export function formatTehranDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return toPersianDigits(iso);
  }
  const formatted = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone: TEHRAN_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  return toPersianDigits(formatted);
}
