import { toPersianDigits } from "../../shared/money";

export function compareHint(current: number, previous: number): string {
  const delta = current - previous;
  if (delta === 0) return "بدون تغییر نسبت به دوره قبل";
  const sign = delta > 0 ? "↑" : "↓";
  return `${sign} ${toPersianDigits(String(Math.abs(delta)))} نسبت به دوره قبل`;
}
