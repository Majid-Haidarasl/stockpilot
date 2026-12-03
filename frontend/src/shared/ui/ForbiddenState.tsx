import { Box, Stack, Typography } from "@mui/material";
import { StateIllustration } from "./StateIllustration";

type ForbiddenStateProps = {
  message?: string;
  showIllustration?: boolean;
};

export function ForbiddenState({
  message = "اجازه مشاهده یا انجام این کار را ندارید.",
  showIllustration = true,
}: ForbiddenStateProps) {
  return (
    <Box
      sx={{
        border: 1,
        borderColor: "divider",
        borderRadius: 3,
        bgcolor: "background.paper",
        py: { xs: 4, md: 5 },
        px: 2,
      }}
    >
      <Stack spacing={1.25} alignItems="center" role="alert" sx={{ textAlign: "center" }}>
        {showIllustration ? <StateIllustration kind="forbidden" /> : null}
        <Typography variant="subtitle1" component="p" sx={{ fontWeight: 700 }}>
          دسترسی محدود است
        </Typography>
        <Typography color="text.secondary" sx={{ maxWidth: 520 }}>
          {message}
        </Typography>
      </Stack>
    </Box>
  );
}
