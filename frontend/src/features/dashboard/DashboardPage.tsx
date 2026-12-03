import Inventory2OutlinedIcon from "@mui/icons-material/Inventory2Outlined";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import LocalShippingOutlinedIcon from "@mui/icons-material/LocalShippingOutlined";
import {
  Box,
  Button,
  Paper,
  Skeleton,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import { AdapterDateFnsJalali } from "@mui/x-date-pickers/AdapterDateFnsJalali";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link as RouterLink, useParams } from "react-router-dom";
import {
  apiFetch,
  type Dashboard,
  type DashboardLowStock,
} from "../../shared/api";
import { formatRial, toPersianDigits } from "../../shared/money";
import { formatOrderNumber } from "../../shared/orderNumber";
import { statusFromQueryError } from "../../shared/pageStatus";
import { queryKeys } from "../../shared/query/keys";
import { formatTehranDateTime } from "../../shared/tehranDisplay";
import {
  DataTable,
  EmptyState,
  ErrorState,
  ForbiddenState,
  isLowStock,
  LoadingState,
  LowStockMark,
  SectionCard,
  StatCard,
  TenantShell,
  type DataTableColumn,
} from "../../shared/ui";
import { OrderStatusBadge } from "../orders/status";
import { compareHint } from "./compareHint";
import { OrdersOverTimeChart, StatusBarChart } from "./DashboardCharts";
import {
  dateToTehranYmd,
  tehranDatePresets,
  ymdToUtcNoon,
  type DatePresetId,
} from "./jalaliRange";
import {
  isValidYmdRange,
  tehranDayEndUtcIso,
  tehranDayStartUtcIso,
  todayTehranYmd,
} from "./tehranRange";

function DateRangeFields({
  fromYmd,
  toYmd,
  rangeValid,
  onFrom,
  onTo,
  onPreset,
}: {
  fromYmd: string;
  toYmd: string;
  rangeValid: boolean;
  onFrom: (v: string) => void;
  onTo: (v: string) => void;
  onPreset: (id: DatePresetId) => void;
}) {
  const presets = useMemo(() => tehranDatePresets(), []);
  const fromDate = ymdToUtcNoon(fromYmd);
  const toDate = ymdToUtcNoon(toYmd);
  const activePreset =
    presets.find((p) => p.fromYmd === fromYmd && p.toYmd === toYmd)?.id ?? null;

  return (
    <LocalizationProvider dateAdapter={AdapterDateFnsJalali}>
      <Stack
        direction={{ xs: "column", lg: "row" }}
        spacing={2}
        alignItems={{ lg: "flex-start" }}
        justifyContent="space-between"
      >
        <ToggleButtonGroup
          exclusive
          size="small"
          color="primary"
          value={activePreset}
          onChange={(_, id: DatePresetId | null) => {
            if (id) onPreset(id);
          }}
          aria-label="بازه‌های آماده"
          sx={{ flexWrap: "wrap", "& .MuiToggleButton-root": { px: 1.75, fontWeight: 600 } }}
        >
          {presets.map((preset) => (
            <ToggleButton key={preset.id} value={preset.id}>
              {preset.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} useFlexGap>
          <DatePicker
            label="از تاریخ (تهران)"
            value={fromDate}
            onChange={(value) => {
              if (value) onFrom(dateToTehranYmd(value));
            }}
            slotProps={{
              textField: {
                size: "small",
                error: !rangeValid,
                helperText: !rangeValid
                  ? "تاریخ شروع باید قبل یا برابر تاریخ پایان باشد."
                  : " ",
                inputProps: { "aria-label": "از تاریخ به وقت تهران" },
                sx: { minWidth: 180 },
              },
            }}
          />
          <DatePicker
            label="تا تاریخ (تهران)"
            value={toDate}
            onChange={(value) => {
              if (value) onTo(dateToTehranYmd(value));
            }}
            slotProps={{
              textField: {
                size: "small",
                error: !rangeValid,
                inputProps: { "aria-label": "تا تاریخ به وقت تهران" },
                sx: { minWidth: 180 },
              },
            }}
          />
        </Stack>
      </Stack>
    </LocalizationProvider>
  );
}

function DashboardSkeleton() {
  return (
    <Stack spacing={2}>
      <Box
        sx={{
          display: "grid",
          gap: 1.5,
          gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", md: "repeat(4, 1fr)" },
        }}
      >
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} variant="rounded" height={96} />
        ))}
      </Box>
      <Skeleton variant="rounded" height={160} />
      <Skeleton variant="rounded" height={180} />
      <LoadingState />
    </Stack>
  );
}

export function DashboardPage() {
  const { tenantId = "" } = useParams();
  const today = useMemo(() => todayTehranYmd(), []);
  const [fromYmd, setFromYmd] = useState(today);
  const [toYmd, setToYmd] = useState(today);
  const rangeValid = isValidYmdRange(fromYmd, toYmd);

  const fromUtc = rangeValid ? tehranDayStartUtcIso(fromYmd) : "";
  const toUtc = rangeValid ? tehranDayEndUtcIso(toYmd) : "";

  const dashboardQuery = useQuery({
    queryKey: queryKeys.dashboard(tenantId, fromUtc, toUtc),
    queryFn: () => {
      const params = new URLSearchParams({ from: fromUtc, to: toUtc });
      return apiFetch<Dashboard>(`/api/v1/tenants/${tenantId}/dashboard?${params}`);
    },
    enabled: Boolean(tenantId) && rangeValid,
  });

  function applyPreset(id: DatePresetId) {
    const preset = tehranDatePresets().find((p) => p.id === id);
    if (!preset) return;
    setFromYmd(preset.fromYmd);
    setToYmd(preset.toYmd);
  }

  const dateActions = (
    <DateRangeFields
      fromYmd={fromYmd}
      toYmd={toYmd}
      rangeValid={rangeValid}
      onFrom={setFromYmd}
      onTo={setToYmd}
      onPreset={applyPreset}
    />
  );

  return (
    <TenantShell title="داشبورد" subtitle="نمای کلی سفارش‌ها و موجودی در بازهٔ انتخابی (به وقت تهران)">
      <Paper variant="outlined" sx={{ p: 2, pb: 0.5, mb: 3, borderRadius: 3 }}>
        {dateActions}
      </Paper>
      {!rangeValid ? null : dashboardQuery.isPending ? (
        <DashboardSkeleton />
      ) : dashboardQuery.isError ? (
        statusFromQueryError(dashboardQuery.error).kind === "forbidden" ? (
          <ForbiddenState message={statusFromQueryError(dashboardQuery.error).message} />
        ) : (
          <ErrorState
            message={statusFromQueryError(dashboardQuery.error).message}
            onRetry={() => void dashboardQuery.refetch()}
          />
        )
      ) : (
        <DashboardBody data={dashboardQuery.data} tenantId={tenantId} />
      )}
    </TenantShell>
  );
}

function DashboardBody({
  data,
  tenantId,
}: {
  data: Dashboard | undefined;
  tenantId: string;
}) {
  if (!data) {
    return <EmptyState message="داده‌ای برای نمایش نیست." />;
  }

  const counts = data.order_counts_by_status;
  const reservedCount = counts.RESERVED ?? 0;
  const lowStockCount = data.low_stock.length;

  const lowStockColumns: DataTableColumn<DashboardLowStock>[] = [
    {
      id: "title",
      header: "کالا",
      render: (row) => (
        <Stack spacing={0.25}>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {row.title}
          </Typography>
          <Typography variant="caption" color="text.secondary" dir="ltr" sx={{ alignSelf: "flex-start" }}>
            {row.sku}
          </Typography>
        </Stack>
      ),
    },
    {
      id: "available",
      header: "قابل فروش",
      render: (row) => toPersianDigits(String(row.available)),
    },
    {
      id: "threshold",
      header: "آستانه",
      render: (row) => toPersianDigits(String(row.stock_warning_threshold)),
    },
    {
      id: "warn",
      header: "وضعیت",
      render: (row) => (
        <LowStockMark show={isLowStock(row.available, row.stock_warning_threshold)} />
      ),
    },
  ];

  const recentColumns: DataTableColumn<(typeof data.recent_orders)[number]>[] = [
    {
      id: "customer",
      header: "مشتری",
      render: (row) => (
        <Typography
          component={RouterLink}
          to={`/t/${tenantId}/orders/${row.id}`}
          sx={{
            fontWeight: 600,
            color: "inherit",
            textDecoration: "none",
            "&:hover": { textDecoration: "underline" },
          }}
        >
          {row.customer_name}
        </Typography>
      ),
    },
    {
      id: "number",
      header: "شماره",
      render: (row) => formatOrderNumber(row.order_number),
    },
    {
      id: "amount",
      header: "مبلغ",
      render: (row) => formatRial(row.total.amount),
    },
    {
      id: "status",
      header: "وضعیت",
      render: (row) => <OrderStatusBadge status={row.status} />,
    },
    {
      id: "date",
      header: "تاریخ",
      render: (row) => formatTehranDateTime(row.created_at),
    },
  ];

  return (
    <Stack spacing={3}>
      <Box
        sx={{
          display: "grid",
          gap: 2,
          gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", lg: "repeat(4, 1fr)" },
        }}
      >
        <StatCard
          label="تعداد سفارش‌ها"
          value={toPersianDigits(String(data.order_count))}
          hint={compareHint(data.order_count, data.previous.order_count)}
          icon={<ReceiptLongOutlinedIcon />}
          tone="primary"
        />
        <StatCard
          label="جمع ارسال‌شده (ریال)"
          value={formatRial(data.shipped_total.amount)}
          hint={`دوره قبل: ${formatRial(data.previous.shipped_total.amount)}`}
          icon={<LocalShippingOutlinedIcon />}
          tone="success"
        />
        <StatCard
          label="سفارش‌های رزروشده"
          value={toPersianDigits(String(reservedCount))}
          hint="در بازه انتخاب‌شده"
          icon={<LockOutlinedIcon />}
          tone="warning"
        />
        <StatCard
          label="کمبود موجودی (فعلی)"
          value={toPersianDigits(String(lowStockCount))}
          hint={lowStockCount > 0 ? "نیاز به سفارش مجدد" : "همه کالاها بالای آستانه"}
          icon={<Inventory2OutlinedIcon />}
          tone={lowStockCount > 0 ? "error" : "secondary"}
        />
      </Box>

      <Box
        sx={{
          display: "grid",
          gap: 2,
          gridTemplateColumns: { xs: "1fr", lg: "7fr 5fr" },
          alignItems: "stretch",
        }}
      >
        <SectionCard>
          <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>
            روند سفارش‌ها در بازه
          </Typography>
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 2 }}>
            تعداد سفارش ثبت‌شده در هر روز
          </Typography>
          <OrdersOverTimeChart points={data.orders_over_time} />
        </SectionCard>
        <SectionCard>
          <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>
            تعداد سفارش‌ها بر اساس وضعیت
          </Typography>
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 2 }}>
            توزیع وضعیت سفارش‌های بازه
          </Typography>
          <StatusBarChart counts={counts} />
        </SectionCard>
      </Box>

      <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: { xs: "1fr", lg: "7fr 5fr" }, alignItems: "start" }}>
      <Box>
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          sx={{ mb: 1.5, minHeight: 36 }}
        >
          <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>
            سفارش‌های اخیر بازه
          </Typography>
          <Button component={RouterLink} to={`/t/${tenantId}/orders`} size="small">
            مشاهدهٔ همه
          </Button>
        </Stack>
        <DataTable
          columns={recentColumns}
          rows={data.recent_orders}
          rowKey={(row) => row.id}
          emptyMessage="هنوز سفارشی ثبت نشده است."
          renderMobileRow={(row) => (
            <Box
              component={RouterLink}
              to={`/t/${tenantId}/orders/${row.id}`}
              sx={{
                p: 1.5,
                display: "block",
                textDecoration: "none",
                color: "inherit",
                border: 1,
                borderColor: "divider",
                borderRadius: 1,
              }}
            >
              <Stack direction="row" justifyContent="space-between" spacing={1}>
                <Box>
                  <Typography sx={{ fontWeight: 600 }}>{row.customer_name}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {formatOrderNumber(row.order_number)} · {formatRial(row.total.amount)}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {formatTehranDateTime(row.created_at)}
                  </Typography>
                </Box>
                <OrderStatusBadge status={row.status} />
              </Stack>
            </Box>
          )}
        />
      </Box>
      <Box>
        <Stack direction="row" alignItems="center" sx={{ mb: 1.5, minHeight: 36 }}>
          <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700 }}>
            کالاهای زیر آستانه هشدار (فعلی)
          </Typography>
        </Stack>
        <DataTable
          columns={lowStockColumns}
          rows={data.low_stock}
          rowKey={(row) => row.product_id}
          emptyMessage="کالایی زیر آستانه هشدار نیست."
          renderMobileRow={(row) => (
            <Box
              sx={{
                p: 1.5,
                border: 1,
                borderColor: "divider",
                borderRadius: 1,
              }}
            >
              <Typography sx={{ fontWeight: 600 }}>{row.title}</Typography>
              <Typography variant="body2" color="text.secondary" dir="ltr">
                {row.sku}
              </Typography>
              <Typography variant="body2">
                قابل فروش: {toPersianDigits(String(row.available))} · آستانه:{" "}
                {toPersianDigits(String(row.stock_warning_threshold))}
              </Typography>
              <LowStockMark show={isLowStock(row.available, row.stock_warning_threshold)} />
            </Box>
          )}
        />
      </Box>
      </Box>
    </Stack>
  );
}
