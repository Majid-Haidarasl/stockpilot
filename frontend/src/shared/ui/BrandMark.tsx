import { Box, Stack, Typography } from "@mui/material";

type BrandMarkProps = {
  /** Show the wordmark next to the logo square. */
  withName?: boolean;
  size?: number;
  /** Light text for use on dark/gradient backgrounds. */
  inverted?: boolean;
};

/** StockPilot logo: gradient square with a stylised stacked-boxes glyph + wordmark. */
export function BrandMark({ withName = true, size = 32, inverted = false }: BrandMarkProps) {
  return (
    <Stack direction="row" spacing={1.25} alignItems="center" sx={{ flexShrink: 0 }}>
      <Box
        aria-hidden
        sx={{
          width: size,
          height: size,
          borderRadius: size / 4,
          background: inverted ? "rgba(255,255,255,0.16)" : "var(--sp-brand-gradient)",
          border: inverted ? "1px solid rgba(255,255,255,0.35)" : "none",
          display: "grid",
          placeItems: "center",
          boxShadow: inverted ? "none" : "0 4px 12px rgba(79, 70, 229, 0.28)",
        }}
      >
        <svg width={size * 0.6} height={size * 0.6} viewBox="0 0 24 24" fill="none">
          <path d="M12 3 20 7.5 12 12 4 7.5 12 3Z" fill="#fff" fillOpacity="0.95" />
          <path d="M4 12l8 4.5 8-4.5" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" />
          <path d="M4 16.5 12 21l8-4.5" stroke="#fff" strokeOpacity="0.7" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      </Box>
      {withName ? (
        <Typography
          component="span"
          sx={{
            fontWeight: 800,
            fontSize: size * 0.56,
            letterSpacing: "-0.02em",
            color: inverted ? "#fff" : "text.primary",
          }}
        >
          StockPilot
        </Typography>
      ) : null}
    </Stack>
  );
}
