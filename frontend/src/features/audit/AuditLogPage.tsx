import FilterAltOffOutlinedIcon from "@mui/icons-material/FilterAltOffOutlined";
import {
  Box,
  Button,
  Chip,
  Collapse,
  IconButton,
  MenuItem,
  Stack,
  TablePagination,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router-dom";
import { statusFromQueryError } from "../../shared/pageStatus";
import { toPersianDigits } from "../../shared/persianDigits";
import { queryKeys } from "../../shared/query/keys";
import { getTenant } from "../../shared/tenant";
import { formatTehranDateTime } from "../../shared/tehranDisplay";
import {
  DataTable,
  ForbiddenState,
  SectionCard,
  TenantShell,
  type DataTableColumn,
} from "../../shared/ui";
import { listAuditLog, type AuditEntry } from "./api";
import { auditActionLabel, auditActionTone, auditEntityLabel } from "./auditLabels";

const ENTITY_OPTIONS = ["product", "customer", "order", "inventory", "membership"];
const TITLE = "گزارش ممیزی";
const SUBTITLE = "تاریخچه‌ی تغییرات مهم سازمان: چه کسی، چه کاری، چه زمانی";

function PayloadCell({ entry }: { entry: AuditEntry }) {
  const [open, setOpen] = useState(false);
  const keys = Object.keys(entry.payload ?? {});
  if (keys.length === 0) return <Typography variant="body2" color="text.secondary">—</Typography>;
  return (
    <Box>
      <Tooltip title={open ? "بستن جزئیات" : "نمایش جزئیات"}>
        <IconButton
          size="small"
          aria-expanded={open}
          aria-label={open ? "بستن جزئیات" : "نمایش جزئیات"}
          onClick={() => setOpen((v) => !v)}
        >
          <ExpandMoreIcon
            fontSize="small"
            sx={{ transform: open ? "rotate(180deg)" : "none", transition: "transform 150ms" }}
          />
        </IconButton>
      </Tooltip>
      <Collapse in={open} unmountOnExit>
        <Box
          component="pre"
          dir="ltr"
          sx={{
            m: 0,
            mt: 0.5,
            p: 1,
            maxWidth: 360,
            overflow: "auto",
            fontSize: 12,
            borderRadius: 1,
            bgcolor: "action.hover",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
          }}
        >
          {JSON.stringify(entry.payload, null, 2)}
        </Box>
      </Collapse>
    </Box>
  );
}

export function AuditLogPage() {
  const { tenantId = "" } = useParams();
  const isAdmin = getTenant()?.role === "admin";
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [actionType, setActionType] = useState("");
  const [entityType, setEntityType] = useState("");

  const query = useQuery({
    queryKey: queryKeys.auditLog(tenantId, page, pageSize, actionType, entityType),
    queryFn: () =>
      listAuditLog(tenantId, {
        page: page + 1,
        pageSize,
        actionType: actionType || undefined,
        entityType: entityType || undefined,
      }),
    enabled: Boolean(tenantId) && isAdmin,
    placeholderData: keepPreviousData,
  });

  if (!isAdmin) {
    return (
      <TenantShell title={TITLE} subtitle={SUBTITLE}>
        <ForbiddenState message="فقط مدیر سازمان می‌تواند گزارش ممیزی را ببیند." />
      </TenantShell>
    );
  }

  const failure = query.isError ? statusFromQueryError(query.error) : null;
  const data = query.data;
  const filtersActive = Boolean(actionType || entityType);

  const columns: DataTableColumn<AuditEntry>[] = [
    {
      id: "when",
      header: "زمان (تهران)",
      render: (r) => (
        <Typography variant="body2" sx={{ whiteSpace: "nowrap" }}>
          {formatTehranDateTime(r.created_at)}
        </Typography>
      ),
    },
    {
      id: "action",
      header: "رویداد",
      render: (r) => (
        <Chip
          size="small"
          variant="outlined"
          color={auditActionTone(r.action_type)}
          label={auditActionLabel(r.action_type)}
        />
      ),
    },
    {
      id: "entity",
      header: "موجودیت",
      render: (r) => (
        <Stack spacing={0.25}>
          <Typography variant="body2">{auditEntityLabel(r.entity_type)}</Typography>
          {r.entity_id ? (
            <Typography variant="caption" color="text.secondary" dir="ltr" sx={{ fontFamily: "monospace" }}>
              {r.entity_id.slice(0, 8)}
            </Typography>
          ) : null}
        </Stack>
      ),
    },
    {
      id: "actor",
      header: "انجام‌دهنده",
      render: (r) => (
        <Typography variant="body2">
          {r.actor_display_name ?? r.actor_email ?? (r.actor_user_id ? "کاربر" : "سیستم")}
        </Typography>
      ),
    },
    { id: "payload", header: "جزئیات", render: (r) => <PayloadCell entry={r} /> },
  ];

  return (
    <TenantShell title={TITLE} subtitle={SUBTITLE}>
      <Stack spacing={2}>
        <SectionCard>
          <Stack
            direction={{ xs: "column", md: "row" }}
            spacing={1.5}
            alignItems={{ md: "center" }}
            component="form"
            role="search"
            aria-label="فیلتر گزارش ممیزی"
            onSubmit={(e) => e.preventDefault()}
          >
            <TextField
              select
              size="small"
              label="نوع رویداد"
              value={actionType}
              onChange={(e) => {
                setActionType(e.target.value);
                setPage(0);
              }}
              sx={{ minWidth: 240 }}
            >
              <MenuItem value="">همه رویدادها</MenuItem>
              {(data?.action_types ?? []).map((code) => (
                <MenuItem key={code} value={code}>
                  {auditActionLabel(code)}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              size="small"
              label="موجودیت"
              value={entityType}
              onChange={(e) => {
                setEntityType(e.target.value);
                setPage(0);
              }}
              sx={{ minWidth: 180 }}
            >
              <MenuItem value="">همه</MenuItem>
              {ENTITY_OPTIONS.map((code) => (
                <MenuItem key={code} value={code}>
                  {auditEntityLabel(code)}
                </MenuItem>
              ))}
            </TextField>
            <Box sx={{ flex: 1 }} />
            {filtersActive ? (
              <Button
                startIcon={<FilterAltOffOutlinedIcon />}
                onClick={() => {
                  setActionType("");
                  setEntityType("");
                  setPage(0);
                }}
              >
                حذف فیلترها
              </Button>
            ) : null}
            {data ? (
              <Typography variant="body2" color="text.secondary" aria-live="polite">
                {toPersianDigits(String(data.total))} رویداد
              </Typography>
            ) : null}
          </Stack>
        </SectionCard>

        <DataTable
          columns={columns}
          rows={data?.items ?? []}
          rowKey={(r) => r.id}
          loading={query.isPending}
          errorMessage={failure?.kind === "error" ? failure.message : null}
          forbiddenMessage={failure?.kind === "forbidden" ? failure.message : null}
          onRetry={() => void query.refetch()}
          emptyMessage={
            filtersActive ? "رویدادی با این فیلترها پیدا نشد." : "هنوز رویدادی ثبت نشده است."
          }
        />

        {data && data.total > 0 ? (
          <TablePagination
            component="div"
            count={data.total}
            page={page}
            onPageChange={(_, p) => setPage(p)}
            rowsPerPage={pageSize}
            onRowsPerPageChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(0);
            }}
            rowsPerPageOptions={[10, 25, 50, 100]}
            labelRowsPerPage="تعداد در صفحه"
            labelDisplayedRows={({ from, to, count }) =>
              `${toPersianDigits(String(from))}–${toPersianDigits(String(to))} از ${toPersianDigits(String(count))}`
            }
          />
        ) : null}
      </Stack>
    </TenantShell>
  );
}
