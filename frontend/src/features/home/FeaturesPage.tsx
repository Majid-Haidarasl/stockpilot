import Inventory2OutlinedIcon from "@mui/icons-material/Inventory2Outlined";
import NotificationsOutlinedIcon from "@mui/icons-material/NotificationsOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import SecurityOutlinedIcon from "@mui/icons-material/SecurityOutlined";
import BusinessOutlinedIcon from "@mui/icons-material/BusinessOutlined";
import CloudSyncOutlinedIcon from "@mui/icons-material/CloudSyncOutlined";
import { Box, Button, Container, Stack, Typography } from "@mui/material";
import { Link as RouterLink } from "react-router-dom";
import { loginUrl } from "../../shared/api";

const SECTIONS = [
  {
    title: "چرخه عمر سفارش",
    body: "پیش‌نویس، رزرو موجودی، تأیید، ارسال کامل و لغو یا انقضا — با قوانین شفاف و قفل خوش‌بینانه.",
    icon: <ReceiptLongOutlinedIcon aria-hidden />,
  },
  {
    title: "رزرو و موجودی",
    body: "رزرو همه‌یا‌هیچ، مهلت ۳۰ دقیقه‌ای، رسید و تعدیل انبار، و هشدار کمبود برای کالاهای زیر آستانه.",
    icon: <Inventory2OutlinedIcon aria-hidden />,
  },
  {
    title: "ایزوله‌سازی چندسازمانی",
    body: "هر سازمان داده، اعضا و موجودی جدا دارد. دسترسی متقابل با RLS و کنترل نقش مسدود می‌شود.",
    icon: <BusinessOutlinedIcon aria-hidden />,
  },
  {
    title: "نقش‌ها و امنیت",
    body: "نقش‌های مدیر، فروش، انبار و ناظر؛ ورود از طریق Keycloak و نشست امن سمت سرور بدون ذخیره رمز در پایگاه محصول.",
    icon: <SecurityOutlinedIcon aria-hidden />,
  },
  {
    title: "اعلان‌ها",
    body: "رویدادهای مهم سفارش به‌صورت اعلان درون‌برنامه‌ای در پس‌زمینه ساخته می‌شوند تا تیم عملیاتی از تغییرات جا نماند.",
    icon: <NotificationsOutlinedIcon aria-hidden />,
  },
  {
    title: "قابلیت اطمینان",
    body: "پردازش پس‌زمینه با Outbox و Worker، پایش سلامت و متریک‌ها، و پشتیبان‌گیری مستند برای بازیابی کنترل‌شده.",
    icon: <CloudSyncOutlinedIcon aria-hidden />,
  },
] as const;

export function FeaturesPage() {
  return (
    <Box
      component="main"
      sx={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        bgcolor: "background.default",
        backgroundImage: (theme) =>
          theme.palette.mode === "light"
            ? `linear-gradient(165deg, ${theme.palette.background.default} 0%, ${theme.palette.divider}40 100%)`
            : `linear-gradient(165deg, ${theme.palette.background.default} 0%, ${theme.palette.background.paper} 100%)`,
      }}
    >
      <Container maxWidth="md" sx={{ py: { xs: 5, md: 8 }, flex: 1 }}>
        <Stack spacing={1.5} sx={{ mb: 4 }}>
          <Typography component="h1" variant="h3" sx={{ fontWeight: 800 }}>
            امکانات StockPilot
          </Typography>
          <Typography color="text.secondary" sx={{ maxWidth: 560 }}>
            خلاصه‌ای از قابلیت‌های نسخهٔ اول برای شرکت‌های پخش کوچک و متوسط.
          </Typography>
          <Stack direction="row" spacing={1.5} useFlexGap flexWrap="wrap">
            <Button component={RouterLink} to="/" variant="outlined">
              بازگشت به صفحه اصلی
            </Button>
            <Button
              variant="contained"
              onClick={() => {
                window.location.href = loginUrl();
              }}
            >
              ورود به سامانه
            </Button>
          </Stack>
        </Stack>

        <Stack spacing={2.5}>
          {SECTIONS.map((section) => (
            <Box
              key={section.title}
              component="section"
              sx={{
                p: { xs: 2, md: 2.5 },
                borderRadius: 2,
                border: 1,
                borderColor: "divider",
                bgcolor: "background.paper",
              }}
            >
              <Stack direction="row" spacing={1.5} alignItems="flex-start">
                <Box sx={{ color: "primary.main", pt: 0.25 }}>{section.icon}</Box>
                <Box>
                  <Typography variant="h6" component="h2" sx={{ fontWeight: 700, mb: 0.75 }}>
                    {section.title}
                  </Typography>
                  <Typography variant="body1" color="text.secondary">
                    {section.body}
                  </Typography>
                </Box>
              </Stack>
            </Box>
          ))}
        </Stack>
      </Container>

      <Box
        component="footer"
        sx={{
          borderTop: 1,
          borderColor: "divider",
          py: 2.5,
          mt: "auto",
          bgcolor: "background.paper",
        }}
      >
        <Container maxWidth="md">
          <Typography variant="body2" color="text.secondary">
            StockPilot — امکانات نسخهٔ اول
          </Typography>
        </Container>
      </Box>
    </Box>
  );
}
