import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import BusinessOutlinedIcon from "@mui/icons-material/BusinessOutlined";
import CheckCircleRoundedIcon from "@mui/icons-material/CheckCircleRounded";
import CloudSyncOutlinedIcon from "@mui/icons-material/CloudSyncOutlined";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import Inventory2OutlinedIcon from "@mui/icons-material/Inventory2Outlined";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import ManageSearchOutlinedIcon from "@mui/icons-material/ManageSearchOutlined";
import NotificationsActiveOutlinedIcon from "@mui/icons-material/NotificationsActiveOutlined";
import ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";
import ShieldOutlinedIcon from "@mui/icons-material/ShieldOutlined";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Button,
  Chip,
  Container,
  Paper,
  Stack,
  Typography,
  useTheme,
} from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useState, type ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { transition } from "../../theme/shape";
import { MarketingLayout, SectionHeading } from "./MarketingLayout";
import { goToLogin } from "./marketing";

type Feature = { title: string; body: string; icon: ReactNode };

const FEATURES: Feature[] = [
  {
    title: "چرخهٔ کامل سفارش",
    body: "پیش‌نویس، رزرو، تأیید، ارسال، لغو و انقضا با قوانین روشن و جلوگیری از ویرایش هم‌زمان.",
    icon: <ReceiptLongOutlinedIcon />,
  },
  {
    title: "رزرو هوشمند موجودی",
    body: "رزرو همه‌یا‌هیچ با مهلت ۳۰ دقیقه؛ موجودی قابل فروش هیچ‌وقت منفی نمی‌شود.",
    icon: <Inventory2OutlinedIcon />,
  },
  {
    title: "هشدار کمبود",
    body: "برای هر کالا آستانه تعیین کنید و کالاهای رو به اتمام را در داشبورد ببینید.",
    icon: <NotificationsActiveOutlinedIcon />,
  },
  {
    title: "چندسازمانی واقعی",
    body: "هر سازمان داده، اعضا و انبار خودش را دارد و یک کاربر می‌تواند عضو چند سازمان باشد.",
    icon: <BusinessOutlinedIcon />,
  },
  {
    title: "گزارش ممیزی",
    body: "هر تغییر مهم با انجام‌دهنده و زمان ثبت می‌شود و مدیر آن را با فیلتر مرور می‌کند.",
    icon: <ManageSearchOutlinedIcon />,
  },
  {
    title: "پردازش پس‌زمینهٔ مطمئن",
    body: "Outbox، صف پیام و تلاش مجدد با فاصلهٔ افزایشی؛ هیچ رویدادی گم نمی‌شود.",
    icon: <CloudSyncOutlinedIcon />,
  },
];

const STEPS = [
  { title: "ثبت پیش‌نویس", body: "مشتری و اقلام را انتخاب کنید؛ جمع سفارش به ریال محاسبه می‌شود." },
  { title: "رزرو موجودی", body: "همهٔ اقلام یک‌جا رزرو می‌شوند و مهلت ۳۰ دقیقه‌ای شروع می‌شود." },
  { title: "تأیید", body: "پیش از پایان مهلت، سفارش تأیید و موجودی برای ارسال تخصیص می‌یابد." },
  { title: "ارسال و اعلان", body: "با ارسال، موجودی کسر و برای تیم اعلان درون‌برنامه‌ای ساخته می‌شود." },
];

const STATS = [
  { value: "۴", label: "نقش دسترسی" },
  { value: "۳۰ دقیقه", label: "مهلت رزرو موجودی" },
  { value: "۶", label: "وضعیت شفاف سفارش" },
  { value: "۱۰۰٪", label: "جداسازی دادهٔ سازمان‌ها" },
];

const SECURITY_POINTS = [
  "جداسازی دادهٔ سازمان‌ها در خود پایگاه‌داده با Row-Level Security",
  "ورود از طریق Keycloak؛ رمز عبور در پایگاه‌دادهٔ محصول ذخیره نمی‌شود",
  "نشست سمت سرور با کوکی HttpOnly، محافظت CSRF و تعویض شناسهٔ نشست",
  "نقش‌های مدیر، فروش، انبار و ناظر با کنترل دسترسی در سرور",
  "Idempotency-Key برای همهٔ دستورها و محدودیت ۶۰ درخواست در دقیقه",
  "گزارش ممیزی برای تغییرات مهم و قفل حساب پس از تلاش‌های ناموفق",
];

const FAQ = [
  {
    q: "StockPilot برای چه کسب‌وکاری ساخته شده است؟",
    a: "برای شرکت‌های پخش کوچک و متوسط که سفارش مشتری، رزرو موجودی و ارسال را در یک جا و به زبان فارسی می‌خواهند.",
  },
  {
    q: "اگر سفارش رزرو شود ولی تأیید نشود چه می‌شود؟",
    a: "پس از ۳۰ دقیقه، زمان‌بند رزرو را منقضی می‌کند و موجودی خودکار به حالت قابل فروش برمی‌گردد.",
  },
  {
    q: "آیا داده‌های سازمان‌ها از هم جداست؟",
    a: "بله. علاوه بر کنترل در API، پایگاه‌داده با RLS اجباری فقط ردیف‌های سازمان فعال را برمی‌گرداند.",
  },
  {
    q: "چه کسی می‌تواند عضو اضافه کند یا نقش تغییر دهد؟",
    a: "فقط مدیر سازمان. آخرین مدیر فعال را نمی‌توان حذف یا تنزل داد و تغییر نقش، نشست‌های آن کاربر را باطل می‌کند.",
  },
  {
    q: "اگر اینترنت قطع شود و دکمه دوبار زده شود؟",
    a: "هر دستور با کلید Idempotency ارسال می‌شود؛ تکرار همان درخواست نتیجهٔ قبلی را برمی‌گرداند و کاری دوبار انجام نمی‌شود.",
  },
];

function BrowserFrame({ children }: { children: ReactNode }) {
  return (
    <Paper
      variant="outlined"
      sx={(t) => ({
        borderRadius: 3,
        overflow: "hidden",
        boxShadow:
          t.palette.mode === "light"
            ? "0 30px 60px -20px rgba(30, 27, 75, 0.25), 0 12px 24px -12px rgba(30, 27, 75, 0.18)"
            : "0 30px 60px -20px rgba(0, 0, 0, 0.6)",
      })}
    >
      <Stack
        direction="row"
        spacing={0.75}
        sx={{ px: 1.5, py: 1, borderBottom: 1, borderColor: "divider", bgcolor: "action.hover" }}
        aria-hidden
      >
        {["#F87171", "#FBBF24", "#34D399"].map((c) => (
          <Box key={c} sx={{ width: 10, height: 10, borderRadius: "50%", bgcolor: c }} />
        ))}
        <Box sx={{ flex: 1, mx: 2, height: 10, borderRadius: 5, bgcolor: "divider", maxWidth: 260 }} />
      </Stack>
      {children}
    </Paper>
  );
}

function ProductShot() {
  const theme = useTheme();
  const [failed, setFailed] = useState(false);
  const src = `/landing/dashboard-${theme.palette.mode}.png`;
  return (
    <BrowserFrame>
      {failed ? (
        <Box sx={{ aspectRatio: "16 / 10", display: "grid", placeItems: "center", bgcolor: "background.default" }}>
          <Typography color="text.secondary">پیش‌نمایش داشبورد</Typography>
        </Box>
      ) : (
        <Box
          component="img"
          src={src}
          alt="نمای داشبورد StockPilot با شاخص‌های سفارش، نمودار وضعیت‌ها و کالاهای کم‌موجودی"
          onError={() => setFailed(true)}
          sx={{ display: "block", width: "100%", height: "auto", aspectRatio: "16 / 10", objectFit: "cover", objectPosition: "top" }}
        />
      )}
    </BrowserFrame>
  );
}

function Hero() {
  return (
    <Box
      sx={(t) => ({
        position: "relative",
        overflow: "hidden",
        pt: { xs: 6, md: 10 },
        pb: { xs: 6, md: 8 },
        backgroundImage:
          t.palette.mode === "light"
            ? `radial-gradient(60% 50% at 85% 0%, ${alpha("#4F46E5", 0.14)} 0%, transparent 70%), radial-gradient(40% 40% at 0% 30%, ${alpha("#0E7490", 0.1)} 0%, transparent 70%)`
            : `radial-gradient(60% 50% at 85% 0%, ${alpha("#6366F1", 0.25)} 0%, transparent 70%), radial-gradient(40% 40% at 0% 30%, ${alpha("#0891B2", 0.16)} 0%, transparent 70%)`,
      })}
    >
      <Container maxWidth="lg">
        <Box
          sx={{
            display: "grid",
            gap: { xs: 5, md: 6 },
            gridTemplateColumns: { xs: "1fr", md: "0.95fr 1.05fr" },
            alignItems: "center",
          }}
        >
          <Stack spacing={2.5} alignItems="flex-start">
            <Chip
              label="ویژهٔ شرکت‌های پخش کوچک و متوسط"
              color="primary"
              variant="outlined"
              sx={{ fontWeight: 600, bgcolor: "background.paper" }}
            />
            <Typography
              component="h1"
              sx={{
                fontWeight: 800,
                fontSize: { xs: "2.1rem", md: "3rem" },
                lineHeight: 1.25,
                letterSpacing: "-0.03em",
              }}
            >
              از پیش‌نویس سفارش تا ارسال،{" "}
              <Box
                component="span"
                sx={{
                  background: "var(--sp-brand-gradient)",
                  WebkitBackgroundClip: "text",
                  backgroundClip: "text",
                  color: "transparent",
                }}
              >
                موجودی همیشه درست است
              </Box>
            </Typography>
            <Typography color="text.secondary" sx={{ fontSize: "1.1rem", maxWidth: 520, lineHeight: 1.8 }}>
              StockPilot سامانهٔ فارسی مدیریت سفارش و موجودی است: رزرو خودکار موجودی، هشدار کمبود،
              اعلان رویدادها و جداسازی کامل دادهٔ هر سازمان — در یک محیط امن و سریع.
            </Typography>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ pt: 1, width: { xs: "100%", sm: "auto" } }}>
              <Button variant="contained" size="large" onClick={goToLogin} endIcon={<ArrowBackIcon />} sx={{ fontWeight: 700 }}>
                ورود به سامانه
              </Button>
              <Button component={RouterLink} to="/features" variant="outlined" size="large" sx={{ bgcolor: "background.paper" }}>
                مشاهدهٔ امکانات
              </Button>
            </Stack>
            <Stack direction="row" spacing={2.5} useFlexGap flexWrap="wrap" sx={{ pt: 1 }}>
              {["ورود امن با Keycloak", "RLS برای هر سازمان", "رابط کاملاً فارسی"].map((t) => (
                <Stack key={t} direction="row" spacing={0.75} alignItems="center">
                  <CheckCircleRoundedIcon sx={{ fontSize: 18, color: "success.main" }} aria-hidden />
                  <Typography variant="body2" color="text.secondary">
                    {t}
                  </Typography>
                </Stack>
              ))}
            </Stack>
          </Stack>
          <ProductShot />
        </Box>
      </Container>
    </Box>
  );
}

function StatsStrip() {
  return (
    <Container maxWidth="lg">
      <Paper
        variant="outlined"
        component="section"
        aria-label="StockPilot در یک نگاه"
        sx={{
          borderRadius: 3,
          display: "grid",
          gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" },
          "& > *:not(:last-of-type)": { borderInlineEnd: { md: 1 }, borderColor: "divider" },
        }}
      >
        {STATS.map((s) => (
          <Stack key={s.label} spacing={0.5} alignItems="center" sx={{ py: 3, px: 2, borderColor: "divider" }}>
            <Typography sx={{ fontWeight: 800, fontSize: "1.8rem", color: "primary.main" }}>{s.value}</Typography>
            <Typography variant="body2" color="text.secondary">
              {s.label}
            </Typography>
          </Stack>
        ))}
      </Paper>
    </Container>
  );
}

function FeaturesGrid() {
  return (
    <Container maxWidth="lg" component="section" aria-labelledby="features-heading" id="features" sx={{ py: { xs: 8, md: 11 }, scrollMarginTop: 80 }}>
      <SectionHeading
        id="features-heading"
        eyebrow="امکانات"
        title="هرچه تیم فروش و انبار هر روز لازم دارد"
        lead="الگوی کار از سامانه‌هایی مثل Zoho Inventory و inFlow گرفته شده، ولی ساده‌تر و ویژهٔ نیاز شرکت‌های پخش ایرانی."
      />
      <Box sx={{ display: "grid", gap: 2.5, gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", md: "repeat(3, 1fr)" } }}>
        {FEATURES.map((f) => (
          <Paper
            key={f.title}
            variant="outlined"
            sx={{
              p: 3,
              borderRadius: 3,
              transition: transition(["transform", "box-shadow", "border-color"]),
              "&:hover": { transform: "translateY(-3px)", borderColor: "primary.main" },
            }}
          >
            <Box
              aria-hidden
              sx={(t) => ({
                width: 44,
                height: 44,
                borderRadius: 2.5,
                display: "grid",
                placeItems: "center",
                mb: 2,
                color: "primary.main",
                bgcolor: alpha(t.palette.primary.main, t.palette.mode === "light" ? 0.1 : 0.18),
              })}
            >
              {f.icon}
            </Box>
            <Typography variant="h6" component="h3" sx={{ fontWeight: 700, mb: 0.75 }}>
              {f.title}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.8 }}>
              {f.body}
            </Typography>
          </Paper>
        ))}
      </Box>
    </Container>
  );
}

function HowItWorks() {
  return (
    <Box component="section" id="how" aria-labelledby="how-heading" sx={{ py: { xs: 8, md: 11 }, bgcolor: "background.paper", borderBlock: 1, borderColor: "divider", scrollMarginTop: 64 }}>
      <Container maxWidth="lg">
        <SectionHeading id="how-heading" eyebrow="روش کار" title="چهار قدم تا یک ارسال بی‌خطا" lead="هر قدم در سرور اعتبارسنجی می‌شود و تاریخچه‌اش در خط زمانی سفارش باقی می‌ماند." />
        <Box component="ol" sx={{ listStyle: "none", p: 0, m: 0, display: "grid", gap: 3, gridTemplateColumns: { xs: "1fr", md: "repeat(4, 1fr)" }, position: "relative" }}>
          {STEPS.map((step, i) => (
            <Box component="li" key={step.title} sx={{ position: "relative" }}>
              <Stack spacing={1.5}>
                <Stack direction="row" alignItems="center" spacing={1.5}>
                  <Box
                    aria-hidden
                    sx={{
                      width: 40,
                      height: 40,
                      borderRadius: "50%",
                      display: "grid",
                      placeItems: "center",
                      fontWeight: 800,
                      color: "#fff",
                      background: "var(--sp-brand-gradient)",
                      flexShrink: 0,
                    }}
                  >
                    {["۱", "۲", "۳", "۴"][i]}
                  </Box>
                  {i < STEPS.length - 1 ? (
                    <Box aria-hidden sx={{ flex: 1, height: 2, bgcolor: "divider", display: { xs: "none", md: "block" } }} />
                  ) : null}
                </Stack>
                <Typography variant="h6" component="h3" sx={{ fontWeight: 700 }}>
                  {step.title}
                </Typography>
                <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.8 }}>
                  {step.body}
                </Typography>
              </Stack>
            </Box>
          ))}
        </Box>
      </Container>
    </Box>
  );
}

function TenantDiagram() {
  const orgs = [
    { name: "پخش آفتاب", items: ["۱۲ سفارش باز", "۸۴ کالا"] },
    { name: "پخش البرز", items: ["۵ سفارش باز", "۳۱ کالا"] },
  ];
  return (
    <Paper variant="outlined" sx={{ p: 3, borderRadius: 3 }} aria-hidden>
      <Stack spacing={2}>
        <Stack direction="row" alignItems="center" spacing={1}>
          <ShieldOutlinedIcon color="primary" />
          <Typography sx={{ fontWeight: 700 }}>PostgreSQL · FORCE RLS</Typography>
        </Stack>
        <Box sx={{ display: "grid", gap: 2, gridTemplateColumns: "1fr 1fr" }}>
          {orgs.map((o, idx) => (
            <Box
              key={o.name}
              sx={(t) => ({
                p: 2,
                borderRadius: 2,
                border: 1,
                borderColor: idx === 0 ? "primary.main" : "divider",
                bgcolor: idx === 0 ? alpha(t.palette.primary.main, 0.06) : "background.default",
              })}
            >
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  {o.name}
                </Typography>
                <LockOutlinedIcon sx={{ fontSize: 16, color: "text.secondary" }} />
              </Stack>
              {o.items.map((it) => (
                <Typography key={it} variant="caption" color="text.secondary" component="p">
                  {it}
                </Typography>
              ))}
            </Box>
          ))}
        </Box>
        <Typography variant="caption" color="text.secondary">
          هر درخواست فقط با شناسهٔ سازمان فعال اجرا می‌شود؛ ردیف سازمان دیگر حتی با خطای برنامه‌نویسی هم برنمی‌گردد.
        </Typography>
      </Stack>
    </Paper>
  );
}

function Security() {
  return (
    <Container maxWidth="lg" component="section" id="security" aria-labelledby="security-heading" sx={{ py: { xs: 8, md: 11 }, scrollMarginTop: 80 }}>
      <Box sx={{ display: "grid", gap: { xs: 4, md: 8 }, gridTemplateColumns: { xs: "1fr", md: "1fr 1fr" }, alignItems: "center" }}>
        <Box>
          <SectionHeading center={false} id="security-heading" eyebrow="امنیت و چندسازمانی" title="امنیت از پایگاه‌داده شروع می‌شود" lead="ایزوله‌سازی فقط در رابط کاربری نیست؛ در API و خود پایگاه‌داده هم اعمال می‌شود." />
          <Stack component="ul" spacing={1.5} sx={{ listStyle: "none", p: 0, m: 0 }}>
            {SECURITY_POINTS.map((p) => (
              <Stack component="li" key={p} direction="row" spacing={1.25} alignItems="flex-start">
                <CheckCircleRoundedIcon sx={{ fontSize: 20, color: "primary.main", mt: 0.25 }} aria-hidden />
                <Typography>{p}</Typography>
              </Stack>
            ))}
          </Stack>
        </Box>
        <TenantDiagram />
      </Box>
    </Container>
  );
}

function Faq() {
  return (
    <Box component="section" id="faq" aria-labelledby="faq-heading" sx={{ py: { xs: 8, md: 11 }, bgcolor: "background.paper", borderTop: 1, borderColor: "divider", scrollMarginTop: 64 }}>
      <Container maxWidth="md">
        <SectionHeading id="faq-heading" eyebrow="پرسش‌های رایج" title="پاسخ پرسش‌هایی که معمولاً می‌پرسند" />
        <Stack spacing={1.5}>
          {FAQ.map((item, i) => (
            <Accordion
              key={item.q}
              disableGutters
              defaultExpanded={i === 0}
              variant="outlined"
              sx={{ borderRadius: "12px !important", "&::before": { display: "none" } }}
            >
              <AccordionSummary expandIcon={<ExpandMoreIcon />} aria-controls={`faq-${i}-body`} id={`faq-${i}-head`}>
                <Typography sx={{ fontWeight: 600 }}>{item.q}</Typography>
              </AccordionSummary>
              <AccordionDetails id={`faq-${i}-body`}>
                <Typography color="text.secondary" sx={{ lineHeight: 1.9 }}>
                  {item.a}
                </Typography>
              </AccordionDetails>
            </Accordion>
          ))}
        </Stack>
      </Container>
    </Box>
  );
}

function FinalCta() {
  return (
    <Container maxWidth="lg" sx={{ py: { xs: 8, md: 10 } }}>
      <Box
        sx={{
          borderRadius: 4,
          p: { xs: 4, md: 6 },
          color: "#fff",
          background: "var(--sp-brand-gradient)",
          display: "flex",
          flexDirection: { xs: "column", md: "row" },
          alignItems: { md: "center" },
          justifyContent: "space-between",
          gap: 3,
        }}
      >
        <Box>
          <Typography component="h2" sx={{ fontWeight: 800, fontSize: { xs: "1.5rem", md: "1.9rem" }, mb: 1 }}>
            آماده‌اید سفارش بعدی را بدون خطا ارسال کنید؟
          </Typography>
          <Typography sx={{ opacity: 0.9 }}>با حساب سازمانی وارد شوید؛ داده‌های نمونهٔ دو سازمان آماده است.</Typography>
        </Box>
        <Button
          size="large"
          onClick={goToLogin}
          sx={{ bgcolor: "#fff", color: "#312E81", fontWeight: 700, flexShrink: 0, "&:hover": { bgcolor: "#EEF2FF" } }}
        >
          ورود به سامانه
        </Button>
      </Box>
    </Container>
  );
}

export function HomePage() {
  return (
    <MarketingLayout>
      <Hero />
      <StatsStrip />
      <FeaturesGrid />
      <HowItWorks />
      <Security />
      <Faq />
      <FinalCta />
    </MarketingLayout>
  );
}
