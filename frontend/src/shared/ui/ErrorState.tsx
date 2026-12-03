import RefreshIcon from "@mui/icons-material/Refresh";
import { Box, Button, Stack, Typography } from "@mui/material";
import { StateIllustration } from "./StateIllustration";

type ErrorStateProps = {
  message: string;
  onRetry?: () => void;
  /** Hide decorative illustration when nested tightly. */
  showIllustration?: boolean;
};

export function ErrorState({ message, onRetry, showIllustration = true }: ErrorStateProps) {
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
        {showIllustration ? <StateIllustration kind="error" /> : null}
        <Typography variant="subtitle1" component="p" sx={{ fontWeight: 700 }}>
          مشکلی پیش آمد
        </Typography>
        <Typography color="text.secondary" sx={{ maxWidth: 520 }}>
          {message}
        </Typography>
        {onRetry ? (
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={onRetry}>
            تلاش دوباره
          </Button>
        ) : null}
      </Stack>
    </Box>
  );
}
