import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FormEvent } from "react";
import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { apiFetch, mapApiError, type MeResponse, type Member } from "../../shared/api";
import { createIdempotentAction } from "../../shared/mutations/idempotentAction";
import { statusFromQueryError } from "../../shared/pageStatus";
import { queryKeys } from "../../shared/query/keys";
import { getTenant } from "../../shared/tenant";
import {
  DataTable,
  ErrorState,
  ForbiddenState,
  LoadingState,
  RoleChip,
  roleLabel,
  TenantShell,
  type DataTableColumn,
} from "../../shared/ui";
import { isLastAdminDemotion } from "./lastAdmin";

const ROLES = [
  { value: "admin", label: "مدیر" },
  { value: "sales", label: "فروش" },
  { value: "warehouse", label: "انبار" },
  { value: "viewer", label: "ناظر" },
] as const;

function MemberRoleEditor({
  member,
  selected,
  blocked,
  isSelfLastAdmin,
  inactive,
  saving,
  onSelect,
  onSave,
}: {
  member: Member;
  selected: string;
  blocked: boolean;
  isSelfLastAdmin: boolean;
  inactive: boolean;
  saving: boolean;
  onSelect: (role: string) => void;
  onSave: () => void;
}) {
  return (
    <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ sm: "center" }}>
      <TextField
        select
        label="نقش"
        value={selected}
        onChange={(e) => onSelect(e.target.value)}
        disabled={isSelfLastAdmin || inactive}
        helperText={
          inactive
            ? "عضو غیرفعال است."
            : isSelfLastAdmin
              ? "شما آخرین مدیر هستید؛ تغییر نقش خودتان غیرفعال است."
              : " "
        }
        sx={{ minWidth: 160 }}
        size="small"
      >
        {ROLES.map((opt) => (
          <MenuItem
            key={opt.value}
            value={opt.value}
            disabled={isSelfLastAdmin && opt.value !== "admin"}
          >
            {opt.label}
          </MenuItem>
        ))}
      </TextField>
      <Button
        variant="contained"
        disabled={
          blocked || isSelfLastAdmin || inactive || selected === member.role || saving
        }
        onClick={onSave}
      >
        ذخیره نقش
      </Button>
    </Stack>
  );
}

export function MembersPage() {
  const { tenantId = "" } = useParams();
  const role = getTenant()?.role ?? "";
  const queryClient = useQueryClient();
  const [draftRoles, setDraftRoles] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [createEmail, setCreateEmail] = useState("");
  const [createName, setCreateName] = useState("");
  const [createRole, setCreateRole] = useState<string>("sales");
  const [createPassword, setCreatePassword] = useState("");
  const [revealedPassword, setRevealedPassword] = useState<string | null>(null);

  const [resetTarget, setResetTarget] = useState<Member | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [resetRevealed, setResetRevealed] = useState<string | null>(null);

  const patchAction = useMemo(() => createIdempotentAction("members.patch"), []);
  const createAction = useMemo(() => createIdempotentAction("members.create"), []);
  const resetAction = useMemo(() => createIdempotentAction("members.reset_password"), []);
  const deactivateAction = useMemo(() => createIdempotentAction("members.deactivate"), []);

  const meQuery = useQuery({
    queryKey: queryKeys.me(),
    queryFn: () => apiFetch<MeResponse>("/api/v1/me"),
  });

  const membersQuery = useQuery({
    queryKey: queryKeys.members(tenantId),
    queryFn: () => apiFetch<Member[]>(`/api/v1/tenants/${tenantId}/members`),
    enabled: Boolean(tenantId) && role === "admin",
  });

  const currentUserId = meQuery.data?.user.id ?? "";

  const patchMutation = useMutation({
    mutationFn: async ({ memberId, body }: { memberId: string; body: Record<string, unknown> }) => {
      patchAction.begin();
      const req = patchAction.buildRequest(body);
      return apiFetch(`/api/v1/tenants/${tenantId}/members/${memberId}`, {
        method: "PATCH",
        headers: req.headers,
        body: JSON.stringify(req.body),
      });
    },
    onSuccess: async () => {
      patchAction.clear();
      setFormError(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.members(tenantId) });
    },
    onError: (err) => {
      setFormError(mapApiError(err));
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      createAction.begin();
      const req = createAction.buildRequest({
        email: createEmail.trim(),
        display_name: createName.trim(),
        role: createRole,
        initial_password: createPassword,
      });
      return apiFetch<Member>(`/api/v1/tenants/${tenantId}/members`, {
        method: "POST",
        headers: req.headers,
        body: JSON.stringify(req.body),
      });
    },
    onSuccess: async () => {
      createAction.clear();
      setRevealedPassword(createPassword);
      setCreatePassword("");
      setCreateEmail("");
      setCreateName("");
      setFormError(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.members(tenantId) });
    },
    onError: (err) => {
      setFormError(mapApiError(err));
    },
  });

  const resetMutation = useMutation({
    mutationFn: async (memberId: string) => {
      resetAction.begin();
      const req = resetAction.buildRequest({ new_password: resetPassword });
      return apiFetch(`/api/v1/tenants/${tenantId}/members/${memberId}/reset-password`, {
        method: "POST",
        headers: req.headers,
        body: JSON.stringify(req.body),
      });
    },
    onSuccess: () => {
      resetAction.clear();
      setResetRevealed(resetPassword);
      setResetPassword("");
      setFormError(null);
    },
    onError: (err) => {
      setFormError(mapApiError(err));
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: async (memberId: string) => {
      deactivateAction.begin();
      const req = deactivateAction.buildRequest({ is_active: false });
      return apiFetch(`/api/v1/tenants/${tenantId}/members/${memberId}`, {
        method: "PATCH",
        headers: req.headers,
        body: JSON.stringify(req.body),
      });
    },
    onSuccess: async () => {
      deactivateAction.clear();
      setFormError(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.members(tenantId) });
    },
    onError: (err) => {
      setFormError(mapApiError(err));
    },
  });

  const members = useMemo(
    () => (Array.isArray(membersQuery.data) ? membersQuery.data : []),
    [membersQuery.data],
  );
  const adminCount = useMemo(
    () => members.filter((m) => m.role === "admin" && m.is_active !== false).length,
    [members],
  );

  function closeCreateDialog() {
    setCreateOpen(false);
    setRevealedPassword(null);
    setCreatePassword("");
    createAction.clear();
  }

  function closeResetDialog() {
    setResetTarget(null);
    setResetRevealed(null);
    setResetPassword("");
    resetAction.clear();
  }

  if (role !== "admin") {
    return (
      <TenantShell title="اعضای سازمان">
        <ForbiddenState message="فقط مدیر سازمان می‌تواند اعضا را مدیریت کند." />
      </TenantShell>
    );
  }

  if (membersQuery.isPending || meQuery.isPending) {
    return (
      <TenantShell title="اعضای سازمان">
        <LoadingState />
      </TenantShell>
    );
  }

  if (membersQuery.isError) {
    const failure = statusFromQueryError(membersQuery.error);
    return (
      <TenantShell title="اعضای سازمان">
        {failure.kind === "forbidden" ? (
          <ForbiddenState message={failure.message} />
        ) : (
          <ErrorState message={failure.message} onRetry={() => void membersQuery.refetch()} />
        )}
      </TenantShell>
    );
  }

  function editorProps(member: Member) {
    const inactive = member.is_active === false;
    const selected = draftRoles[member.id] ?? member.role;
    const blocked =
      member.user_id === currentUserId && isLastAdminDemotion(members, member.id, selected);
    const isSelfLastAdmin =
      member.user_id === currentUserId && adminCount <= 1 && member.role === "admin";
    return {
      member,
      selected,
      blocked,
      isSelfLastAdmin,
      inactive,
      saving: savingId === member.id,
      onSelect: (next: string) => setDraftRoles((prev) => ({ ...prev, [member.id]: next })),
      onSave: () => {
        setSavingId(member.id);
        void patchMutation
          .mutateAsync({ memberId: member.id, body: { role: selected } })
          .catch(() => undefined)
          .finally(() => setSavingId(null));
      },
    };
  }

  const columns: DataTableColumn<Member>[] = [
    {
      id: "name",
      header: "عضو",
      render: (m) => (
        <Box>
          <Typography sx={{ fontWeight: 600 }}>
            {m.display_name ?? m.email ?? m.user_id}
            {m.is_active === false ? " (غیرفعال)" : ""}
          </Typography>
          {m.email ? (
            <Typography variant="body2" color="text.secondary" dir="ltr">
              {m.email}
            </Typography>
          ) : null}
        </Box>
      ),
    },
    {
      id: "role",
      header: "نقش فعلی",
      render: (m) => <RoleChip role={m.role} label={roleLabel(m.role)} />,
    },
    {
      id: "actions",
      header: "مدیریت",
      render: (m) => {
        const props = editorProps(m);
        const isSelf = m.user_id === currentUserId;
        return (
          <Stack spacing={1}>
            <MemberRoleEditor {...props} />
            <Stack direction="row" spacing={1} flexWrap="wrap">
              <Button
                size="small"
                variant="outlined"
                disabled={m.is_active === false}
                onClick={() => {
                  setResetTarget(m);
                  setResetRevealed(null);
                  setResetPassword("");
                }}
              >
                بازنشانی رمز
              </Button>
              <Button
                size="small"
                color="warning"
                variant="outlined"
                disabled={m.is_active === false || (isSelf && adminCount <= 1)}
                onClick={() => void deactivateMutation.mutateAsync(m.id).catch(() => undefined)}
              >
                غیرفعال‌سازی
              </Button>
            </Stack>
          </Stack>
        );
      },
    },
  ];

  async function onCreateSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    await createMutation.mutateAsync();
  }

  return (
    <TenantShell title="اعضای سازمان">
      <Stack direction="row" justifyContent="flex-end" sx={{ mb: 2 }}>
        <Button variant="contained" onClick={() => setCreateOpen(true)}>
          عضو جدید
        </Button>
      </Stack>

      <Alert severity="info" sx={{ mb: 2 }} role="status">
        آخرین مدیر فعال سازمان را نمی‌توان به نقش دیگر تغییر داد. این محدودیت هم در رابط و هم در
        سرور اعمال می‌شود.
      </Alert>

      {formError ? (
        <Box sx={{ mb: 2 }}>
          <ErrorState message={formError} showIllustration={false} />
        </Box>
      ) : null}

      <DataTable
        columns={columns}
        rows={members}
        rowKey={(m) => m.id}
        emptyMessage="عضوی یافت نشد."
        renderMobileRow={(m) => {
          const props = editorProps(m);
          const isSelf = m.user_id === currentUserId;
          return (
            <Stack
              spacing={1.5}
              sx={{ p: 1.5, border: 1, borderColor: "divider", borderRadius: 1 }}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 600 }}>
                    {m.display_name ?? m.email ?? m.user_id}
                    {m.is_active === false ? " (غیرفعال)" : ""}
                  </Typography>
                  {m.email ? (
                    <Typography variant="body2" color="text.secondary" dir="ltr">
                      {m.email}
                    </Typography>
                  ) : null}
                </Box>
                <RoleChip role={m.role} />
              </Stack>
              <MemberRoleEditor {...props} />
              <Stack direction="row" spacing={1}>
                <Button
                  size="small"
                  variant="outlined"
                  disabled={m.is_active === false}
                  onClick={() => {
                    setResetTarget(m);
                    setResetRevealed(null);
                    setResetPassword("");
                  }}
                >
                  بازنشانی رمز
                </Button>
                <Button
                  size="small"
                  color="warning"
                  variant="outlined"
                  disabled={m.is_active === false || (isSelf && adminCount <= 1)}
                  onClick={() => void deactivateMutation.mutateAsync(m.id).catch(() => undefined)}
                >
                  غیرفعال‌سازی
                </Button>
              </Stack>
            </Stack>
          );
        }}
      />

      <Dialog open={createOpen} onClose={closeCreateDialog} fullWidth maxWidth="sm">
        <form onSubmit={(e) => void onCreateSubmit(e)}>
          <DialogTitle>عضو جدید</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ pt: 1 }}>
              {revealedPassword ? (
                <Alert severity="success">
                  رمز موقت (فقط یک‌بار نمایش داده می‌شود):{" "}
                  <Box component="span" dir="ltr" sx={{ fontFamily: "monospace" }}>
                    {revealedPassword}
                  </Box>
                </Alert>
              ) : null}
              <TextField
                label="ایمیل"
                type="email"
                required
                value={createEmail}
                onChange={(e) => setCreateEmail(e.target.value)}
                disabled={Boolean(revealedPassword)}
                dir="ltr"
              />
              <TextField
                label="نام نمایشی"
                required
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                disabled={Boolean(revealedPassword)}
              />
              <TextField
                select
                label="نقش"
                value={createRole}
                onChange={(e) => setCreateRole(e.target.value)}
                disabled={Boolean(revealedPassword)}
              >
                {ROLES.map((opt) => (
                  <MenuItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </MenuItem>
                ))}
              </TextField>
              {!revealedPassword ? (
                <TextField
                  label="رمز اولیه"
                  type="password"
                  required
                  value={createPassword}
                  onChange={(e) => setCreatePassword(e.target.value)}
                  helperText="حداقل ۸ کاراکتر با حروف بزرگ و کوچک، رقم و نماد"
                  dir="ltr"
                />
              ) : null}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={closeCreateDialog}>{revealedPassword ? "بستن" : "انصراف"}</Button>
            {!revealedPassword ? (
              <Button type="submit" variant="contained" disabled={createMutation.isPending}>
                ایجاد
              </Button>
            ) : null}
          </DialogActions>
        </form>
      </Dialog>

      <Dialog open={resetTarget !== null} onClose={closeResetDialog} fullWidth maxWidth="sm">
        <DialogTitle>بازنشانی رمز</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {resetRevealed ? (
              <Alert severity="success">
                رمز موقت جدید (فقط یک‌بار):{" "}
                <Box component="span" dir="ltr" sx={{ fontFamily: "monospace" }}>
                  {resetRevealed}
                </Box>
              </Alert>
            ) : (
              <TextField
                label="رمز موقت جدید"
                type="password"
                required
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                dir="ltr"
              />
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeResetDialog}>{resetRevealed ? "بستن" : "انصراف"}</Button>
          {!resetRevealed && resetTarget ? (
            <Button
              variant="contained"
              disabled={resetMutation.isPending}
              onClick={() =>
                void resetMutation.mutateAsync(resetTarget.id).catch(() => undefined)
              }
            >
              بازنشانی
            </Button>
          ) : null}
        </DialogActions>
      </Dialog>
    </TenantShell>
  );
}