import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
} from "@mui/material";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { FormEvent, ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { apiFetch, mapApiError, type Customer } from "../../shared/api";
import { isApiProblemError } from "../../shared/api/problem";
import { queryKeys } from "../../shared/query/keys";
import { ErrorState } from "../../shared/ui";
import { useActionKey } from "../../shared/mutations/useActionKey";

type CustomerEditDialogProps = {
  open: boolean;
  tenantId: string;
  customer: Customer | null;
  onClose: () => void;
};

export function CustomerEditDialog({
  open,
  tenantId,
  customer,
  onClose,
}: CustomerEditDialogProps) {
  const queryClient = useQueryClient();
  const titleId = useId();
  const nameInputRef = useRef<HTMLInputElement>(null);
  const triggerRestoreRef = useRef<HTMLElement | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [addressLine, setAddressLine] = useState("");
  const [city, setCity] = useState("");
  const [postalCode, setPostalCode] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [expectedVersion, setExpectedVersion] = useState(1);

  function hydrate(c: Customer) {
    setName(c.name);
    setPhone(c.phone ?? "");
    setAddressLine(c.address_line ?? "");
    setCity(c.city ?? "");
    setPostalCode(c.postal_code ?? "");
    setExpectedVersion(c.version);
  }

  useEffect(() => {
    if (open && customer) {
      triggerRestoreRef.current = document.activeElement as HTMLElement | null;
      hydrate(customer);
      setFormError(null);
      const t = window.setTimeout(() => nameInputRef.current?.focus(), 0);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [open, customer]);

  const saveKey = useActionKey();
  const mutation = useMutation({
    mutationFn: async () => {
      if (!customer) throw new Error("مشتری انتخاب نشده است.");
      const payload = {
        expected_version: expectedVersion,
        name: name.trim(),
        phone: phone.trim() || null,
        address_line: addressLine.trim() || null,
        city: city.trim() || null,
        postal_code: postalCode.trim() || null,
      };
      return apiFetch<Customer>(
        `/api/v1/tenants/${tenantId}/customers/${customer.id}`,
        {
          method: "PATCH",
          headers: { "Idempotency-Key": saveKey.keyFor({ id: customer.id, ...payload }) },
          body: JSON.stringify(payload),
        },
      );
    },
    onSuccess: async () => {
      saveKey.reset();
      setFormError(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.customers(tenantId) });
      onClose();
    },
    onError: async (err) => {
      setFormError(mapApiError(err));
      if (isApiProblemError(err) && err.problem.code === "VERSION_CONFLICT") {
        await queryClient.invalidateQueries({ queryKey: queryKeys.customers(tenantId) });
        const refreshed = queryClient
          .getQueryData<Customer[]>(queryKeys.customers(tenantId))
          ?.find((c) => c.id === customer?.id);
        if (refreshed) {
          hydrate(refreshed);
        } else {
          await queryClient.refetchQueries({ queryKey: queryKeys.customers(tenantId) });
        }
      }
    },
  });

  function handleClose() {
    onClose();
    const el = triggerRestoreRef.current;
    if (el && typeof el.focus === "function") {
      window.setTimeout(() => el.focus(), 0);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    try {
      await mutation.mutateAsync();
    } catch {
      // Error mapped in onError; keep dialog open.
    }
  }

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      aria-labelledby={titleId}
      fullWidth
      maxWidth="sm"
    >
      <DialogTitle id={titleId}>ویرایش مشتری</DialogTitle>
      <BoxForm onSubmit={(e) => void onSubmit(e)}>
        <DialogContent sx={{ display: "grid", gap: 1.5, pt: 1 }}>
          {formError ? <ErrorState message={formError} showIllustration={false} /> : null}
          <TextField
            inputRef={nameInputRef}
            label="نام"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            fullWidth
          />
          <TextField
            label="تلفن"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            fullWidth
          />
          <TextField
            label="نشانی"
            value={addressLine}
            onChange={(e) => setAddressLine(e.target.value)}
            fullWidth
          />
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
            <TextField
              label="شهر"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              fullWidth
            />
            <TextField
              label="کد پستی"
              value={postalCode}
              onChange={(e) => setPostalCode(e.target.value)}
              fullWidth
              inputProps={{ dir: "ltr" }}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={handleClose} color="inherit">
            انصراف
          </Button>
          <Button type="submit" variant="contained" disabled={mutation.isPending || !name.trim()}>
            ذخیره
          </Button>
        </DialogActions>
      </BoxForm>
    </Dialog>
  );
}

function BoxForm({
  children,
  onSubmit,
}: {
  children: ReactNode;
  onSubmit: (e: FormEvent) => void;
}) {
  return (
    <form onSubmit={onSubmit} style={{ display: "contents" }}>
      {children}
    </form>
  );
}
