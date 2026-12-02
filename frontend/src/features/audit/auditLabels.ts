/** Persian labels for audit action types; unknown codes fall back to the raw code. */
const ACTION_LABELS: Record<string, string> = {
  "product.created": "ایجاد کالا",
  "product.updated": "ویرایش کالا",
  "product.image_added": "افزودن تصویر کالا",
  "product.image_deleted": "حذف تصویر کالا",
  "product.image_primary_set": "تعیین تصویر اصلی",
  "product.image_reordered": "تغییر ترتیب تصاویر",
  "customer.created": "ایجاد مشتری",
  "customer.updated": "ویرایش مشتری",
  "inventory.receipt": "رسید انبار",
  "inventory.adjustment": "اصلاح موجودی",
  "inventory.reserve": "رزرو موجودی",
  "inventory.allocate": "تخصیص موجودی",
  "inventory.consume": "خروج موجودی",
  "order.draft_created": "ایجاد پیش‌نویس سفارش",
  "order.draft_updated": "ویرایش پیش‌نویس",
  "order.reserved": "رزرو سفارش",
  "order.confirmed": "تأیید سفارش",
  "order.shipped": "ارسال سفارش",
  "order.cancelled": "لغو سفارش",
  "order.expired": "انقضای رزرو",
  "membership.created": "افزودن عضو",
  "membership.role_changed": "تغییر نقش عضو",
  "membership.deactivated": "غیرفعال‌سازی عضو",
  "membership.password_reset": "بازنشانی رمز عضو",
  "ops.replay.failed_job": "اجرای دوباره کار ناموفق",
};

const ENTITY_LABELS: Record<string, string> = {
  product: "کالا",
  customer: "مشتری",
  order: "سفارش",
  inventory: "موجودی",
  stock_movement: "حرکت انبار",
  membership: "عضویت",
  tenant: "سازمان",
};

export function auditActionLabel(code: string): string {
  return ACTION_LABELS[code] ?? code;
}

export function auditEntityLabel(code: string): string {
  return ENTITY_LABELS[code] ?? code;
}

export type AuditTone = "default" | "success" | "warning" | "error" | "info";

export function auditActionTone(code: string): AuditTone {
  if (/(cancelled|deactivated|deleted|expired)$/.test(code)) return "error";
  if (/(created|confirmed|shipped|receipt|added)$/.test(code)) return "success";
  if (/(reserved|reserve|password_reset|role_changed)$/.test(code)) return "warning";
  if (code.startsWith("ops.")) return "info";
  return "default";
}
