import BusinessOutlinedIcon from "@mui/icons-material/BusinessOutlined";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import CloudSyncOutlinedIcon from "@mui/icons-material/CloudSyncOutlined";
import Inventory2OutlinedIcon from "@mui/icons-material/Inventory2Outlined";
import NotificationsOutlinedIcon from "@mui/icons-material/NotificationsOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import RemoveRoundedIcon from "@mui/icons-material/RemoveRounded";
import SecurityOutlinedIcon from "@mui/icons-material/SecurityOutlined";
import {
  Box,
  Button,
  Container,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { MarketingLayout, SectionHeading } from "./MarketingLayout";
import { goToLogin } from "./marketing";

type Section = { id: string; title: string; body: string; icon: ReactNode; points: string[] };

const SECTIONS: Section[] = [
  {
    id: "orders",
    title: "چرخه عمر سفارش",
    body: "پیش‌نویس، رزرو موجودی، تأیید، ارسال کامل و لغو یا انقضا — با قوانین شفاف و قفل خوش‌بینانه.",
    icon: <ReceiptLongOutlinedIcon />,
    points: [
      "شمارهٔ سفارش ترتیبی برای هر سازمان",
      "خط زمانی کامل هر سفارش",
      "شمارش معکوس مهلت رزرو در صفحهٔ سفارش",
      "جلوگیری از ویرایش هم‌زمان با نسخه",
    ],
  },
  {
    id: "inventory",
    title: "رزرو و موجودی",
    body: "رزرو همه‌یا‌هیچ، مهلت ۳۰ دقیقه‌ای، رسید و تعدیل انبار، و هشدار کمبود برای کالاهای زیر آستانه.",
    icon: <Inventory2OutlinedIcon />,
    points: ["موجودی فیزیکی، رزروشده و قابل فروش", "رسید و اصلاح با دلیل", "تاریخچهٔ حرکات انبار", "آستانهٔ هشدار برای هر کالا"],
  },
  {
    id: "tenants",
    title: "ایزوله‌سازی چندسازمانی",
    body: "هر سازمان داده، اعضا و موجودی جدا دارد. دسترسی متقابل با RLS و کنترل نقش مسدود می‌شود.",
    icon: <BusinessOutlinedIcon />,
    points: ["RLS اجباری روی همهٔ جدول‌های تجاری", "انتخاب و جابه‌جایی امن سازمان", "حذف کش سازمان قبلی در مرورگر", "یک کاربر، چند سازمان"],
  },
  {
    id: "security",
    title: "نقش‌ها و امنیت",
    body: "نقش‌های مدیر، فروش، انبار و ناظر؛ ورود از طریق Keycloak و نشست امن سمت سرور بدون ذخیره رمز در پایگاه محصول.",
    icon: <SecurityOutlinedIcon />,
    points: ["کوکی HttpOnly و توکن CSRF", "محدودیت نرخ و قفل پس از ورود ناموفق", "باطل شدن نشست پس از تغییر نقش یا رمز", "گزارش ممیزی برای مدیر"],
  },
  {
    id: "notifications",
    title: "اعلان‌ها",
    body: "رویدادهای مهم سفارش به‌صورت اعلان درون‌برنامه‌ای در پس‌زمینه ساخته می‌شوند تا تیم عملیاتی از تغییرات جا نماند.",
    icon: <NotificationsOutlinedIcon />,
    points: ["نشان خوانده‌نشده در نوار بالا", "فیلتر خوانده‌نشده‌ها", "پیوند مستقیم به سفارش", "بدون اعلان تکراری (Inbox)"],
  },
  {
    id: "reliability",
    title: "قابلیت اطمینان",
    body: "پردازش پس‌زمینه با Outbox و Worker، پایش سلامت و متریک‌ها، و پشتیبان‌گیری مستند برای بازیابی کنترل‌شده.",
    icon: <CloudSyncOutlinedIcon />,
    points: ["تا ۵ تلاش با فاصلهٔ افزایشی", "صف کارهای ناموفق و اجرای دوباره", "لاگ JSON با شناسهٔ درخواست و trace", "Prometheus و Grafana"],
  },
];

type Cap = { label: string; roles: [boolean, boolean, boolean, boolean] };

const MATRIX: Cap[] = [
  { label: "مشاهدهٔ داشبورد، سفارش‌ها و موجودی", roles: [true, true, true, true] },
  { label: "ایجاد و ویرایش کالا و مشتری", roles: [true, true, false, false] },
  { label: "ثبت، رزرو، تأیید و لغو سفارش", roles: [true, true, false, false] },
  { label: "ارسال سفارش", roles: [true, false, true, false] },
  { label: "رسید و اصلاح موجودی", roles: [true, false, true, false] },
  { label: "مدیریت اعضا و گزارش ممیزی", roles: [true, false, false, false] },
];

const ROLE_NAMES = ["مدیر", "فروش", "انبار", "ناظر"];

export function FeaturesPage() {
  return (
    <MarketingLayout>
      <Box
        sx={(t) => ({
          py: { xs: 6, md: 9 },
          borderBottom: 1,
          borderColor: "divider",
          backgroundImage: `radial-gradient(50% 60% at 80% 0%, ${alpha(t.palette.primary.main, t.palette.mode === "light" ? 0.12 : 0.22)} 0%, transparent 70%)`,
        })}
      >
        <Container maxWidth="md">
          <Stack spacing={2} alignItems="center" sx={{ textAlign: "center" }}>
            <Typography variant="overline" color="primary" sx={{ fontWeight: 700, fontSize: "0.8rem" }}>
              نسخهٔ ۱٫۰
            </Typography>
            <Typography component="h1" sx={{ fontWeight: 800, fontSize: { xs: "2rem", md: "2.6rem" }, letterSpacing: "-0.02em" }}>
              امکانات StockPilot
            </Typography>
            <Typography color="text.secondary" sx={{ maxWidth: 600, fontSize: "1.05rem" }}>
              خلاصه‌ای از قابلیت‌های نسخهٔ اول برای شرکت‌های پخش کوچک و متوسط.
            </Typography>
            <Stack direction="row" spacing={1.5} useFlexGap flexWrap="wrap" justifyContent="center">
              <Button variant="contained" size="large" onClick={goToLogin}>
                ورود به سامانه
              </Button>
              <Button component={RouterLink} to="/" variant="outlined" size="large">
                بازگشت به صفحه اصلی
              </Button>
            </Stack>
          </Stack>
        </Container>
      </Box>

      <Container maxWidth="lg" sx={{ py: { xs: 6, md: 9 } }}>
        <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" } }}>
          {SECTIONS.map((s) => (
            <Paper key={s.id} component="section" aria-labelledby={`sec-${s.id}`} variant="outlined" sx={{ p: { xs: 2.5, md: 3.5 }, borderRadius: 3 }}>
              <Stack direction="row" spacing={2} alignItems="flex-start">
                <Box
                  aria-hidden
                  sx={(t) => ({
                    width: 48,
                    height: 48,
                    flexShrink: 0,
                    borderRadius: 2.5,
                    display: "grid",
                    placeItems: "center",
                    color: "primary.main",
                    bgcolor: alpha(t.palette.primary.main, t.palette.mode === "light" ? 0.1 : 0.18),
                  })}
                >
                  {s.icon}
                </Box>
                <Box sx={{ minWidth: 0 }}>
                  <Typography id={`sec-${s.id}`} variant="h6" component="h2" sx={{ fontWeight: 700, mb: 0.75 }}>
                    {s.title}
                  </Typography>
                  <Typography color="text.secondary" sx={{ lineHeight: 1.8, mb: 2 }}>
                    {s.body}
                  </Typography>
                  <Box component="ul" sx={{ listStyle: "none", p: 0, m: 0, display: "grid", gap: 1, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" } }}>
                    {s.points.map((p) => (
                      <Stack component="li" key={p} direction="row" spacing={0.75} alignItems="flex-start">
                        <CheckRoundedIcon sx={{ fontSize: 18, color: "success.main", mt: 0.3 }} aria-hidden />
                        <Typography variant="body2">{p}</Typography>
                      </Stack>
                    ))}
                  </Box>
                </Box>
              </Stack>
            </Paper>
          ))}
        </Box>
      </Container>

      <Box component="section" aria-labelledby="matrix-heading" sx={{ py: { xs: 6, md: 9 }, bgcolor: "background.paper", borderTop: 1, borderColor: "divider" }}>
        <Container maxWidth="md">
          <SectionHeading id="matrix-heading" eyebrow="نقش‌ها" title="چه کسی چه کاری می‌تواند بکند؟" lead="دسترسی‌ها در سرور اعمال می‌شوند؛ رابط کاربری فقط دکمه‌های مجاز را نشان می‌دهد." />
          <TableContainer component={Paper} variant="outlined" sx={{ borderRadius: 3 }}>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>قابلیت</TableCell>
                  {ROLE_NAMES.map((r) => (
                    <TableCell key={r} align="center">
                      {r}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {MATRIX.map((row) => (
                  <TableRow key={row.label}>
                    <TableCell component="th" scope="row">
                      {row.label}
                    </TableCell>
                    {row.roles.map((ok, i) => (
                      <TableCell key={ROLE_NAMES[i]} align="center">
                        {ok ? (
                          <CheckRoundedIcon sx={{ color: "success.main" }} titleAccess="دارد" />
                        ) : (
                          <RemoveRoundedIcon sx={{ color: "text.disabled" }} titleAccess="ندارد" />
                        )}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Container>
      </Box>
    </MarketingLayout>
  );
}
