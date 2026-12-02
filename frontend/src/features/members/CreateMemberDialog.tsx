import { zodResolver } from "@hookform/resolvers/zod";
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
} from "@mui/material";
import { useMutation } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { apiFetch, mapApiError, type Member } from "../../shared/api";
import { createIdempotentAction } from "../../shared/mutations/idempotentAction";
import { createMemberDefaults, createMemberSchema, type CreateMemberInput } from "./memberSchemas";

type RoleOption = { readonly value: string; readonly label: string };

type Props = {
  open: boolean;
  tenantId: string;
  roles: readonly RoleOption[];
  onClose: () => void;
  onCreated: (member: Member) => void;
};

/** New-member form: React Hook Form + Zod validation, idempotent POST (spec §10.1). */
export function CreateMemberDialog({ open, tenantId, roles, onClose, onCreated }: Props) {
  const action = useMemo(() => createIdempotentAction("members.create"), []);
  const [revealedPassword, setRevealedPassword] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateMemberInput>({
    resolver: zodResolver(createMemberSchema),
    defaultValues: createMemberDefaults,
    mode: "onTouched",
  });

  const mutation = useMutation({
    mutationFn: async (values: CreateMemberInput) => {
      action.begin();
      const req = action.buildRequest(values);
      return apiFetch<Member>(`/api/v1/tenants/${tenantId}/members`, {
        method: "POST",
        headers: req.headers,
        body: JSON.stringify(req.body),
      });
    },
  });

  async function onSubmit(values: CreateMemberInput) {
    setServerError(null);
    try {
      const member = await mutation.mutateAsync(values);
      action.clear();
      setRevealedPassword(values.initial_password);
      reset({ ...createMemberDefaults, role: values.role });
      onCreated(member);
    } catch (err) {
      setServerError(mapApiError(err));
    }
  }

  function close() {
    setRevealedPassword(null);
    setServerError(null);
    reset(createMemberDefaults);
    action.clear();
    onClose();
  }

  const locked = Boolean(revealedPassword);
  const busy = isSubmitting || mutation.isPending;

  return (
    <Dialog open={open} onClose={close} fullWidth maxWidth="sm">
      <form noValidate onSubmit={(e) => void handleSubmit(onSubmit)(e)} aria-label="فرم عضو جدید">
        <DialogTitle>عضو جدید</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {serverError ? <Alert severity="error">{serverError}</Alert> : null}
            {revealedPassword ? (
              <Alert severity="success">
                رمز موقت (فقط یک‌بار نمایش داده می‌شود):{" "}
                <Box component="span" dir="ltr" sx={{ fontFamily: "monospace" }}>
                  {revealedPassword}
                </Box>
              </Alert>
            ) : null}
            <Controller
              name="email"
              control={control}
              render={({ field }) => (
                <TextField
                  {...field}
                  label="ایمیل"
                  type="email"
                  required
                  autoFocus
                  disabled={locked}
                  error={Boolean(errors.email)}
                  helperText={errors.email?.message}
                  slotProps={{ htmlInput: { dir: "ltr" } }}
                />
              )}
            />
            <Controller
              name="display_name"
              control={control}
              render={({ field }) => (
                <TextField
                  {...field}
                  label="نام نمایشی"
                  required
                  disabled={locked}
                  error={Boolean(errors.display_name)}
                  helperText={errors.display_name?.message}
                />
              )}
            />
            <Controller
              name="role"
              control={control}
              render={({ field }) => (
                <TextField
                  {...field}
                  select
                  label="نقش"
                  disabled={locked}
                  error={Boolean(errors.role)}
                  helperText={errors.role?.message}
                >
                  {roles.map((opt) => (
                    <MenuItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            />
            {!locked ? (
              <Controller
                name="initial_password"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label="رمز اولیه"
                    type="password"
                    required
                    autoComplete="new-password"
                    error={Boolean(errors.initial_password)}
                    helperText={
                      errors.initial_password?.message ??
                      "حداقل ۸ کاراکتر با حروف بزرگ و کوچک، رقم و نماد"
                    }
                    slotProps={{ htmlInput: { dir: "ltr" } }}
                  />
                )}
              />
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={close}>{locked ? "بستن" : "انصراف"}</Button>
          {!locked ? (
            <Button type="submit" variant="contained" disabled={busy}>
              {busy ? "در حال ایجاد…" : "ایجاد"}
            </Button>
          ) : null}
        </DialogActions>
      </form>
    </Dialog>
  );
}
