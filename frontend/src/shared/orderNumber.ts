import { toPersianDigits } from "./persianDigits";

/** Display tenant-scoped order number as #۱۲۳ (Persian digits). */
export function formatOrderNumber(orderNumber: number): string {
  if (!Number.isFinite(orderNumber) || orderNumber < 1) {
    return "—";
  }
  return `#${toPersianDigits(String(Math.trunc(orderNumber)))}`;
}
