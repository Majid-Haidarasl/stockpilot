import { describe, expect, it } from "vitest";
import { formatTehranDate, formatTehranDateTime } from "./tehranDisplay";

describe("formatTehranDateTime", () => {
  it("formats a known UTC instant as Jalali Tehran wall time with Persian digits", () => {
    // 2024-03-20T12:00:00Z = 15:30 Tehran (+03:30); Jalali ≈ ۱۴۰۳/۰۱/۰۱ (Nowruz)
    const out = formatTehranDateTime("2024-03-20T12:00:00.000Z");
    expect(out).toContain("۱۴۰۳");
    expect(out).toContain("۱۵");
    expect(out).not.toMatch(/[0-9]/);
  });

  it("formatTehranDate omits time", () => {
    const out = formatTehranDate("2024-03-20T12:00:00.000Z");
    expect(out).toContain("۱۴۰۳");
    expect(out).not.toContain("۱۵");
  });
});
