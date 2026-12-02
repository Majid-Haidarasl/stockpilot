import { apiFetch } from "../../shared/api";
import type { components } from "../../generated/api/schema";

export type AuditEntry = components["schemas"]["AuditEntryOut"];
export type AuditPage = components["schemas"]["AuditPageOut"];

export type AuditQuery = {
  page: number;
  pageSize: number;
  actionType?: string;
  entityType?: string;
};

export function auditQueryString(q: AuditQuery): string {
  const qs = new URLSearchParams();
  qs.set("page", String(q.page));
  qs.set("page_size", String(q.pageSize));
  if (q.actionType) qs.set("action_type", q.actionType);
  if (q.entityType) qs.set("entity_type", q.entityType);
  return qs.toString();
}

export async function listAuditLog(tenantId: string, q: AuditQuery): Promise<AuditPage> {
  return apiFetch<AuditPage>(`/api/v1/tenants/${tenantId}/audit-log?${auditQueryString(q)}`);
}
