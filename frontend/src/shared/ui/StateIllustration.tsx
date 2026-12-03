import ErrorOutlineIcon from "@mui/icons-material/ErrorOutline";
import InboxOutlinedIcon from "@mui/icons-material/InboxOutlined";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import SearchOffOutlinedIcon from "@mui/icons-material/SearchOffOutlined";
import { Box } from "@mui/material";
import { alpha } from "@mui/material/styles";
import type { ReactElement, ReactNode } from "react";

export type StateIllustrationKind = "empty" | "error" | "forbidden" | "notFound" | "inbox";

const ICONS: Record<StateIllustrationKind, ReactElement> = {
  empty: <InboxOutlinedIcon sx={{ fontSize: 30 }} aria-hidden />,
  inbox: <InboxOutlinedIcon sx={{ fontSize: 32 }} aria-hidden />,
  error: <ErrorOutlineIcon sx={{ fontSize: 30 }} aria-hidden />,
  forbidden: <LockOutlinedIcon sx={{ fontSize: 30 }} aria-hidden />,
  notFound: <SearchOffOutlinedIcon sx={{ fontSize: 30 }} aria-hidden />,
};

const TONE: Record<StateIllustrationKind, "primary" | "error" | "warning" | "secondary"> = {
  empty: "primary",
  inbox: "primary",
  error: "error",
  forbidden: "warning",
  notFound: "secondary",
};

type StateIllustrationProps = {
  kind: StateIllustrationKind;
  children?: ReactNode;
};

/** Decorative icon in a tinted ring for empty/error/forbidden/404 surfaces (aria-hidden). */
export function StateIllustration({ kind, children }: StateIllustrationProps) {
  const tone = TONE[kind];
  return (
    <Box
      aria-hidden
      sx={(theme) => ({
        width: 64,
        height: 64,
        borderRadius: "50%",
        display: "grid",
        placeItems: "center",
        color: theme.palette[tone].main,
        bgcolor: alpha(theme.palette[tone].main, theme.palette.mode === "light" ? 0.08 : 0.16),
        boxShadow: `0 0 0 8px ${alpha(theme.palette[tone].main, theme.palette.mode === "light" ? 0.04 : 0.07)}`,
        mb: 1,
      })}
    >
      {children ?? ICONS[kind]}
    </Box>
  );
}
