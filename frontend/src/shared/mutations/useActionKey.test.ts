import { describe, expect, it } from "vitest";
import { createActionKey } from "./useActionKey";

describe("createActionKey", () => {
  it("reuses the key for a retry of the same payload", () => {
    const action = createActionKey();
    const first = action.keyFor({ name: "Ali" });
    expect(action.keyFor({ name: "Ali" })).toBe(first);
  });

  it("mints a new key when the payload changes", () => {
    const action = createActionKey();
    const first = action.keyFor({ name: "Ali" });
    expect(action.keyFor({ name: "Reza" })).not.toBe(first);
  });

  it("mints a new key after reset (next action)", () => {
    const action = createActionKey();
    const first = action.keyFor({ name: "Ali" });
    action.reset();
    expect(action.keyFor({ name: "Ali" })).not.toBe(first);
  });
});
