import { z } from "zod";

/** Mirrors backend CreateMemberBody + Keycloak password policy (upper, lower, digit, symbol, ≥8). */
export const MEMBER_ROLES = ["admin", "sales", "warehouse", "viewer"] as const;

export const createMemberSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, "ایمیل الزامی است")
    .max(320, "ایمیل بیش از حد طولانی است")
    .email("ایمیل معتبر نیست"),
  display_name: z
    .string()
    .trim()
    .min(1, "نام نمایشی الزامی است")
    .max(200, "نام نمایشی حداکثر ۲۰۰ کاراکتر است"),
  role: z.enum(MEMBER_ROLES, { message: "نقش را انتخاب کنید" }),
  initial_password: z
    .string()
    .min(8, "رمز باید حداقل ۸ کاراکتر باشد")
    .max(200, "رمز بیش از حد طولانی است")
    .regex(/[a-z]/, "رمز باید حرف کوچک لاتین داشته باشد")
    .regex(/[A-Z]/, "رمز باید حرف بزرگ لاتین داشته باشد")
    .regex(/[0-9]/, "رمز باید رقم داشته باشد")
    .regex(/[^A-Za-z0-9]/, "رمز باید یک نماد داشته باشد"),
});

export type CreateMemberInput = z.infer<typeof createMemberSchema>;

export const createMemberDefaults: CreateMemberInput = {
  email: "",
  display_name: "",
  role: "sales",
  initial_password: "",
};
