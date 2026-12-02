import { describe, expect, it } from "vitest";
import { auditActionLabel, auditActionTone, auditEntityLabel } from "./auditLabels";
import { auditQueryString } from "./api";

describe("audit labels", () => {
  it("maps known codes and falls back to raw code", () => {
    expect(auditActionLabel("order.shipped")).toBe("ارسال سفارش");
    expect(auditActionLabel("x.unknown")).toBe("x.unknown");
    expect(auditEntityLabel("product")).toBe("کالا");
  });

  it("assigns tones by verb", () => {
    expect(auditActionTone("order.cancelled")).toBe("error");
    expect(auditActionTone("product.created")).toBe("success");
    expect(auditActionTone("order.reserved")).toBe("warning");
    expect(auditActionTone("ops.replay.failed_job")).toBe("info");
    expect(auditActionTone("product.updated")).toBe("default");
  });

  it("builds query string with only set filters", () => {
    expect(auditQueryString({ page: 2, pageSize: 25 })).toBe("page=2&page_size=25");
    expect(
      auditQueryString({ page: 1, pageSize: 10, actionType: "order.shipped", entityType: "order" }),
    ).toBe("page=1&page_size=10&action_type=order.shipped&entity_type=order");
  });
});
