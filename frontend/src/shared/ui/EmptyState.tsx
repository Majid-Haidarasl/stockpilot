import { Box, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { StateIllustration, type StateIllustrationKind } from "./StateIllustration";

type EmptyStateProps = {
  message: string;
  /** Optional illustration; defaults to "empty". Pass `false` to hide. */
  illustration?: StateIllustrationKind | false;
  action?: ReactNode;
  /** Optional short heading above the message. */
  title?: string;
};

export function EmptyState({ message, illustration = "empty", action, title }: EmptyStateProps) {
  return (
    <Box
      sx={{
        border: 1,
        borderStyle: "dashed",
        borderColor: "divider",
        borderRadius: 3,
        bgcolor: "background.paper",
        py: { xs: 4, md: 6 },
        px: 2,
      }}
    >
      <Stack spacing={1.25} alignItems="center" role="status" sx={{ textAlign: "center" }}>
        {illustration ? <StateIllustration kind={illustration} /> : null}
        {title ? (
          <Typography variant="subtitle1" component="p" sx={{ fontWeight: 700 }}>
            {title}
          </Typography>
        ) : null}
        <Typography color="text.secondary" sx={{ maxWidth: 440 }}>
          {message}
        </Typography>
        {action ? <Box sx={{ pt: 0.5 }}>{action}</Box> : null}
      </Stack>
    </Box>
  );
}
