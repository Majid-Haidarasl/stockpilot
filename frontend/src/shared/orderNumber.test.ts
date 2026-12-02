import { describe, expect, it } from "vitest";
import { formatOrderNumber } from "./orderNumber";

describe("formatOrderNumber", () => {
  it("formats with Persian digits and hash", () => {
    expect(formatOrderNumber(12)).toBe("#۱۲");
  });
});
