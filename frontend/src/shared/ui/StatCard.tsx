import { Box, Paper, Stack, Typography } from "@mui/material";
import { alpha } from "@mui/material/styles";
import type { ReactNode } from "react";

export type StatTone = "primary" | "secondary" | "success" | "warning" | "error" | "info";

type StatCardProps = {
  label: string;
  value: ReactNode;
  hint?: string;
  icon?: ReactNode;
  tone?: StatTone;
};

/** KPI tile: tinted icon badge, label, large value and a muted comparison hint. */
export function StatCard({ label, value, hint, icon, tone = "primary" }: StatCardProps) {
  return (
    <Paper variant="outlined" sx={{ p: 2.25, borderRadius: 3, height: "100%" }}>
      <Stack spacing={1.5}>
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
          <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>
            {label}
          </Typography>
          {icon ? (
            <Box
              aria-hidden
              sx={(theme) => ({
                width: 36,
                height: 36,
                borderRadius: 2,
                display: "grid",
                placeItems: "center",
                flexShrink: 0,
                color: theme.palette[tone].main,
                bgcolor: alpha(theme.palette[tone].main, theme.palette.mode === "light" ? 0.1 : 0.18),
                "& svg": { fontSize: 20 },
              })}
            >
              {icon}
            </Box>
          ) : null}
        </Stack>
        <Typography
          variant="h4"
          component="p"
          sx={{ fontWeight: 700, m: 0, letterSpacing: "-0.01em", lineHeight: 1.2 }}
        >
          {value}
        </Typography>
        {hint ? (
          <Typography variant="caption" color="text.secondary">
            {hint}
          </Typography>
        ) : null}
      </Stack>
    </Paper>
  );
}
