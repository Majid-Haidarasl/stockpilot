import { Box, Stack, Typography, useTheme } from "@mui/material";
import { toPersianDigits } from "../../shared/money";
import { orderStatusTone, type OrderStatusCode } from "../../theme/palette";
import { orderStatusLabel } from "../orders/statusLabels";

const STATUS_ORDER: OrderStatusCode[] = [
  "DRAFT",
  "RESERVED",
  "CONFIRMED",
  "SHIPPED",
  "CANCELLED",
  "EXPIRED",
];

export function StatusBarChart({ counts }: { counts: Record<string, number> }) {
  const theme = useTheme();
  const mode = theme.palette.mode;
  const max = Math.max(1, ...STATUS_ORDER.map((s) => counts[s] ?? 0));
  const height = 160;

  return (
    <Box role="img" aria-label="نمودار تعداد سفارش بر اساس وضعیت">
      <Stack
        direction="row"
        alignItems="flex-end"
        spacing={1}
        sx={{ height, px: 0.5 }}
      >
        {STATUS_ORDER.map((status) => {
          const value = counts[status] ?? 0;
          const tone = orderStatusTone(status, mode);
          const barH = Math.max(4, Math.round((value / max) * (height - 28)));
          return (
            <Stack key={status} spacing={0.5} alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="caption" color="text.secondary">
                {toPersianDigits(String(value))}
              </Typography>
              <Box
                sx={{
                  width: "100%",
                  maxWidth: 36,
                  height: barH,
                  borderRadius: 1,
                  bgcolor: tone.bg,
                  border: 1,
                  borderColor: tone.fg,
                }}
                title={`${orderStatusLabel(status)}: ${value}`}
              />
              <Typography
                variant="caption"
                sx={{
                  fontSize: 10,
                  textAlign: "center",
                  lineHeight: 1.2,
                  color: "text.secondary",
                  maxWidth: "100%",
                }}
              >
                {orderStatusLabel(status)}
              </Typography>
            </Stack>
          );
        })}
      </Stack>
    </Box>
  );
}

export function OrdersOverTimeChart({
  points,
}: {
  points: { day: string; count: number }[];
}) {
  const theme = useTheme();
  const width = 480;
  const height = 160;
  const pad = 24;
  if (points.length === 0) {
    return (
      <Typography variant="body2" color="text.secondary">
        در این بازه سفارشی ثبت نشده است.
      </Typography>
    );
  }
  const max = Math.max(1, ...points.map((p) => p.count));
  const stepX = points.length === 1 ? 0 : (width - pad * 2) / (points.length - 1);
  const coords = points.map((p, i) => {
    const x = pad + i * stepX;
    const y = height - pad - (p.count / max) * (height - pad * 2);
    return { x, y, ...p };
  });
  const line = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x} ${c.y}`).join(" ");

  return (
    <Box
      component="svg"
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label="نمودار روند سفارش‌ها در بازه"
      sx={{ width: "100%", height: "auto", display: "block" }}
    >
      <path
        d={line}
        fill="none"
        stroke={theme.palette.primary.main}
        strokeWidth={2.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {coords.map((c) => (
        <circle
          key={c.day}
          cx={c.x}
          cy={c.y}
          r={4}
          fill={theme.palette.primary.main}
        >
          <title>{`${c.day}: ${c.count}`}</title>
        </circle>
      ))}
    </Box>
  );
}
