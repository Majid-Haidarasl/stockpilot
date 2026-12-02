import { describe, expect, it } from "vitest";
import { createMemberSchema } from "./memberSchemas";

const valid = {
  email: "  New.User@Example.com ",
  display_name: "کاربر",
  role: "sales",
  initial_password: "Passw0rd!",
};

describe("createMemberSchema", () => {
  it("accepts a valid member and trims text", () => {
    const parsed = createMemberSchema.parse(valid);
    expect(parsed.email).toBe("New.User@Example.com");
  });

  it("rejects bad email, empty name and unknown role", () => {
    const r = createMemberSchema.safeParse({ ...valid, email: "x@", display_name: " ", role: "root" });
    expect(r.success).toBe(false);
    const fields = r.success ? [] : r.error.issues.map((i) => i.path[0]);
    expect(fields).toEqual(expect.arrayContaining(["email", "display_name", "role"]));
  });

  it.each([
    ["short", "Pa0!"],
    ["no upper", "passw0rd!"],
    ["no lower", "PASSW0RD!"],
    ["no digit", "Password!"],
    ["no symbol", "Passw0rdX"],
  ])("rejects weak password (%s)", (_label, pw) => {
    expect(createMemberSchema.safeParse({ ...valid, initial_password: pw }).success).toBe(false);
  });
});
