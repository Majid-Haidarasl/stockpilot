import { describe, expect, it } from "vitest";
import {
  caretFromDigitIndex,
  digitIndexFromCaret,
  formatMoneyInputDisplay,
  formatRial,
  normalizeMoneyDigits,
} from "./money";

describe("formatRial", () => {
  it("keeps big integer amounts exact without JS number coercion", () => {
    const amount = "9007199254740993"; // beyond Number.MAX_SAFE_INTEGER
    const formatted = formatRial(amount);
    expect(formatted).toContain("۹٬۰۰۷٬۱۹۹٬۲۵۴٬۷۴۰٬۹۹۳");
    expect(formatted.endsWith("ریال")).toBe(true);
    const ascii = formatted
      .replace(/[^\u06F0-\u06F9]/g, "")
      .replace(/[\u06F0-\u06F9]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)));
    expect(ascii).toBe(amount);
    expect(String(Number(amount))).not.toBe(amount);
  });
});

describe("normalizeMoneyDigits", () => {
  it("accepts Latin, Persian, and Arabic-Indic digits and strips separators", () => {
    expect(normalizeMoneyDigits("5,000,000")).toBe("5000000");
    expect(normalizeMoneyDigits("۵٬۰۰۰٬۰۰۰")).toBe("5000000");
    expect(normalizeMoneyDigits("٥٠٠٠")).toBe("5000");
    expect(normalizeMoneyDigits("12abc34")).toBe("1234");
  });

  it("strips leading zeros except a lone zero", () => {
    expect(normalizeMoneyDigits("000")).toBe("0");
    expect(normalizeMoneyDigits("00012")).toBe("12");
  });
});

describe("formatMoneyInputDisplay", () => {
  it("groups with Latin commas", () => {
    expect(formatMoneyInputDisplay("5000000")).toBe("5,000,000");
    expect(formatMoneyInputDisplay("")).toBe("");
  });
});

describe("caret mapping", () => {
  it("maps caret ↔ digit index across commas", () => {
    const display = "5,000,000";
    expect(digitIndexFromCaret(display, 1)).toBe(1); // after '5'
    expect(digitIndexFromCaret(display, 2)).toBe(1); // on comma
    expect(caretFromDigitIndex(display, 1)).toBe(1);
    expect(caretFromDigitIndex(display, 4)).toBe(5); // after 5,000
  });
});
