import type { Theme } from "@mui/material/styles";
import type { Components } from "@mui/material/styles";
import { SURFACES } from "./palette";
import { MOTION, RADIUS, SHADOWS, prefersReducedMotion, transition } from "./shape";

export function createComponentOverrides(mode: "light" | "dark"): Components<Theme> {
  const focusRing = "3px solid var(--sp-focus-ring)";
  const surfaces = SURFACES[mode];
  const softShadow = mode === "light" ? SHADOWS.light[1] : "none";
  const headBg = mode === "light" ? "#F8F9FC" : "rgba(148, 163, 184, 0.06)";

  return {
    MuiCssBaseline: {
      styleOverrides: {
        ":root": {
          "--sp-focus-ring": mode === "light" ? "#4F46E5" : "#A5B4FC",
          "--sp-link": mode === "light" ? "#4338CA" : "#A5B4FC",
          "--sp-brand-gradient":
            mode === "light"
              ? "linear-gradient(135deg, #4F46E5 0%, #0E7490 100%)"
              : "linear-gradient(135deg, #6366F1 0%, #0891B2 100%)",
          "--sp-chrome": surfaces.chrome,
          "--sp-border-subtle": surfaces.borderSubtle,
          "--sp-nav-active-tint": surfaces.navActiveTint,
        },
        "*:focus-visible": {
          outline: focusRing,
          outlineOffset: "2px",
        },
        "@media (prefers-reduced-motion: reduce)": {
          "*, *::before, *::after": {
            animationDuration: "0.01ms !important",
            animationIterationCount: "1 !important",
            transitionDuration: "0.01ms !important",
            scrollBehavior: "auto !important",
          },
        },
        body: {
          transition: prefersReducedMotion()
            ? "none"
            : `background-color ${MOTION.durationMs}ms ${MOTION.easing}`,
        },
        a: {
          color: "var(--sp-link)",
          textDecorationColor: "color-mix(in srgb, var(--sp-link) 40%, transparent)",
          textUnderlineOffset: "0.15em",
          "&:hover": {
            textDecorationColor: "var(--sp-link)",
          },
        },
      },
    },
    MuiLink: {
      defaultProps: {
        underline: "hover",
      },
      styleOverrides: {
        root: {
          color: "primary.main",
          textDecorationColor: "color-mix(in srgb, currentColor 40%, transparent)",
          textUnderlineOffset: "0.15em",
        },
      },
    },
    MuiButtonBase: {
      defaultProps: {
        disableRipple: prefersReducedMotion(),
      },
      styleOverrides: {
        root: {
          "&.Mui-focusVisible": {
            outline: focusRing,
            outlineOffset: "2px",
          },
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: RADIUS.md,
          minHeight: 40,
          transition: transition(["background-color", "color", "border-color", "box-shadow"]),
        },
        contained: {
          boxShadow: "none",
          "&:hover": { boxShadow: "none" },
        },
        containedPrimary: {
          boxShadow: mode === "light" ? "0 1px 2px rgba(79, 70, 229, 0.25)" : "none",
        },
        sizeLarge: {
          minHeight: 46,
          paddingInline: 22,
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: RADIUS.lg,
          border: "1px solid",
          borderColor: "divider",
          boxShadow: "none",
        },
      },
    },
    MuiPaper: {
      defaultProps: { elevation: 0 },
      styleOverrides: {
        root: {
          backgroundImage: "none",
          borderRadius: RADIUS.md,
        },
        outlined: {
          borderColor: "divider",
          boxShadow: softShadow,
        },
      },
    },
    MuiTextField: {
      defaultProps: {
        size: "small",
        variant: "outlined",
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: RADIUS.md,
          transition: transition(["border-color", "box-shadow"]),
        },
      },
    },
    MuiSelect: {
      defaultProps: { size: "small" },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: RADIUS.lg,
        },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: {
          borderRadius: RADIUS.sm,
          fontWeight: 600,
        },
      },
    },
    MuiAlert: {
      styleOverrides: {
        root: {
          borderRadius: RADIUS.md,
        },
      },
    },
    MuiTabs: {
      styleOverrides: {
        indicator: {
          height: 3,
          borderRadius: 3,
        },
      },
    },
    MuiTooltip: {
      defaultProps: {
        arrow: true,
        enterDelay: 400,
      },
    },
    MuiSnackbar: {
      defaultProps: {
        anchorOrigin: { vertical: "bottom", horizontal: "left" },
      },
    },
    MuiTableHead: {
      styleOverrides: {
        root: {
          "& .MuiTableCell-head": {
            fontWeight: 600,
            fontSize: "0.8rem",
            color: surfaces.textSecondary,
            backgroundColor: headBg,
            whiteSpace: "nowrap",
          },
        },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: {
          transition: transition(["background-color"]),
          "&:last-of-type td": { borderBottom: 0 },
          "&.MuiTableRow-hover:hover": {
            backgroundColor: mode === "light" ? "rgba(79, 70, 229, 0.035)" : "rgba(165, 180, 252, 0.06)",
          },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          borderColor: surfaces.divider,
          paddingTop: 10,
          paddingBottom: 10,
        },
      },
    },
    MuiDrawer: {
      styleOverrides: {
        paper: {
          borderLeft: "1px solid",
          borderRight: "none",
          borderColor: "divider",
          backgroundImage: "none",
          backgroundColor: surfaces.chrome,
        },
      },
    },
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundImage: "none",
          backgroundColor: surfaces.chrome,
        },
      },
    },
    MuiListItemButton: {
      styleOverrides: {
        root: {
          borderRadius: RADIUS.md,
          marginInline: 8,
          transition: transition(["background-color", "color"]),
          "&.Mui-selected": {
            backgroundColor: surfaces.navActiveTint,
            fontWeight: 600,
            "& .MuiListItemText-primary": { fontWeight: 600 },
            "&:hover": {
              backgroundColor: surfaces.navActiveTint,
            },
          },
        },
      },
    },
  };
}
