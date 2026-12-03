import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import { Box, Button, Divider, Link, Paper, Stack, Typography } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import { loginUrl } from "../../shared/api";
import { BrandMark } from "../../shared/ui";

const BULLETS = [
  "احراز هویت امن با Keycloak",
  "جداسازی کامل داده بین سازمان‌ها",
  "دسترسی مبتنی بر نقش (مدیر، فروش، انبار، مشاهده)",
] as const;

export function LoginPage() {
  return (
    <Box
      component="main"
      sx={{
        minHeight: "100vh",
        display: "grid",
        gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" },
        bgcolor: "background.default",
      }}
    >
      <Box
        sx={{
          position: "relative",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          gap: 4,
          p: { xs: 3, md: 6 },
          color: "#fff",
          background: "var(--sp-brand-gradient)",
          minHeight: { xs: 220, md: "100vh" },
        }}
      >
        <Box
          aria-hidden
          sx={{
            position: "absolute",
            inset: 0,
            backgroundImage:
              "radial-gradient(circle at 20% 110%, rgba(255,255,255,0.18) 0, transparent 45%), radial-gradient(circle at 100% 0%, rgba(255,255,255,0.12) 0, transparent 40%)",
          }}
        />
        <Box sx={{ position: "relative" }}>
          <BrandMark inverted size={34} />
        </Box>
        <Stack spacing={2.5} sx={{ position: "relative", maxWidth: 440 }}>
          <Typography component="p" sx={{ fontWeight: 800, fontSize: { xs: "1.6rem", md: "2.2rem" }, lineHeight: 1.35 }}>
            سامانه مدیریت سفارش و موجودی برای شرکت‌های پخش
          </Typography>
          <Stack spacing={1.5} sx={{ display: { xs: "none", sm: "flex" } }}>
            {BULLETS.map((text) => (
              <Stack key={text} direction="row" spacing={1.25} alignItems="center">
                <CheckCircleRoundedIcon fontSize="small" aria-hidden sx={{ opacity: 0.95 }} />
                <Typography sx={{ opacity: 0.95 }}>{text}</Typography>
              </Stack>
            ))}
          </Stack>
        </Stack>
        <Typography variant="caption" sx={{ position: "relative", opacity: 0.8, display: { xs: "none", md: "block" } }}>
          همهٔ زمان‌ها به وقت تهران · رابط کاملاً فارسی و راست‌به‌چپ
        </Typography>
      </Box>

      <Box sx={{ display: "flex", alignItems: "center", justifyContent: "center", p: { xs: 3, sm: 5 } }}>
        <Paper variant="outlined" sx={{ p: { xs: 3, sm: 5 }, width: "100%", maxWidth: 440, borderRadius: 4 }}>
          <Box
            aria-hidden
            sx={(t) => ({
              width: 48,
              height: 48,
              borderRadius: 3,
              display: "grid",
              placeItems: "center",
              mb: 2.5,
              color: "primary.main",
              bgcolor: t.palette.mode === "light" ? "rgba(79,70,229,0.1)" : "rgba(165,180,252,0.16)",
            })}
          >
            <LockOutlinedIcon />
          </Box>
          <Typography component="h1" variant="h4" sx={{ fontWeight: 800, mb: 1 }}>
            ورود
          </Typography>
          <Typography color="text.secondary" sx={{ mb: 3.5, lineHeight: 1.8 }}>
            برای ادامه وارد حساب کاربری شوید. احراز هویت توسط Keycloak انجام می‌شود.
          </Typography>
          <Button
            variant="contained"
            size="large"
            fullWidth
            onClick={() => {
              window.location.href = loginUrl();
            }}
            sx={{ fontWeight: 700, py: 1.4 }}
          >
            ورود
          </Button>
          <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 2, textAlign: "center" }}>
            پس از ورود، سازمانی را که عضو آن هستید انتخاب می‌کنید.
          </Typography>
          <Divider sx={{ my: 3 }} />
          <Link
            component={RouterLink}
            to="/"
            variant="body2"
            sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}
          >
            <ArrowForwardIcon fontSize="small" aria-hidden />
            بازگشت به صفحهٔ اصلی
          </Link>
        </Paper>
      </Box>
    </Box>
  );
}
