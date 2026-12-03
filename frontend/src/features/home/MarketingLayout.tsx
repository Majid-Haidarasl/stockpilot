import DarkModeOutlinedIcon from "@mui/icons-material/DarkModeOutlined";
import GitHubIcon from "@mui/icons-material/GitHub";
import LightModeOutlinedIcon from "@mui/icons-material/LightModeOutlined";
import {
  Box,
  Button,
  Container,
  IconButton,
  Link,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import type { ReactNode } from "react";
import { Link as RouterLink } from "react-router-dom";
import { BrandMark } from "../../shared/ui";
import { useColorMode } from "../../theme";
import { goToLogin, REPO_URL } from "./marketing";

type NavLink = { label: string; href: string; route?: boolean };

const NAV: NavLink[] = [
  { label: "امکانات", href: "/#features" },
  { label: "روش کار", href: "/#how" },
  { label: "امنیت", href: "/#security" },
  { label: "پرسش‌های رایج", href: "/#faq" },
  { label: "جزئیات امکانات", href: "/features", route: true },
];

function SiteHeader() {
  const { mode, toggleColorMode } = useColorMode();
  return (
    <Box
      component="header"
      sx={{
        position: "sticky",
        top: 0,
        zIndex: (t) => t.zIndex.appBar,
        backdropFilter: "saturate(180%) blur(12px)",
        bgcolor: (t) =>
          t.palette.mode === "light" ? "rgba(255,255,255,0.78)" : "rgba(11,16,32,0.72)",
        borderBottom: 1,
        borderColor: "divider",
      }}
    >
      <Container maxWidth="lg">
        <Stack direction="row" alignItems="center" spacing={2} sx={{ height: 64 }}>
          <Box
            component={RouterLink}
            to="/"
            aria-label="StockPilot — صفحه اصلی"
            sx={{ display: "inline-flex", textDecoration: "none", color: "inherit", borderRadius: 1 }}
          >
            <BrandMark size={30} />
          </Box>
          <Stack
            component="nav"
            aria-label="پیمایش سایت"
            direction="row"
            spacing={0.5}
            sx={{ display: { xs: "none", md: "flex" }, mx: 2 }}
          >
            {NAV.map((item) =>
              item.route ? (
                <Button key={item.href} component={RouterLink} to={item.href} color="inherit" size="small" sx={{ color: "text.secondary", fontWeight: 500 }}>
                  {item.label}
                </Button>
              ) : (
                <Button key={item.href} href={item.href} color="inherit" size="small" sx={{ color: "text.secondary", fontWeight: 500 }}>
                  {item.label}
                </Button>
              ),
            )}
          </Stack>
          <Box sx={{ flex: 1 }} />
          <Tooltip title={mode === "light" ? "حالت تاریک" : "حالت روشن"}>
            <IconButton
              onClick={toggleColorMode}
              aria-label={mode === "light" ? "فعال‌سازی حالت تاریک" : "فعال‌سازی حالت روشن"}
            >
              {mode === "light" ? <DarkModeOutlinedIcon /> : <LightModeOutlinedIcon />}
            </IconButton>
          </Tooltip>
          <Button variant="contained" onClick={goToLogin} sx={{ fontWeight: 700 }}>
            ورود به سامانه
          </Button>
        </Stack>
      </Container>
    </Box>
  );
}

function FooterColumn({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack spacing={1}>
      <Typography variant="subtitle2" component="p" sx={{ fontWeight: 700 }}>
        {title}
      </Typography>
      {children}
    </Stack>
  );
}

function SiteFooter() {
  return (
    <Box
      component="footer"
      sx={{ mt: "auto", borderTop: 1, borderColor: "divider", bgcolor: "background.paper" }}
    >
      <Container maxWidth="lg" sx={{ py: { xs: 4, md: 5 } }}>
        <Box
          sx={{
            display: "grid",
            gap: 4,
            gridTemplateColumns: { xs: "1fr", md: "2fr 1fr 1fr 1fr" },
          }}
        >
          <Stack spacing={1.5}>
            <BrandMark size={28} />
            <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 340 }}>
              سامانهٔ فارسی مدیریت سفارش و موجودی برای شرکت‌های پخش کوچک و متوسط؛ چندسازمانی، امن و
              قابل ممیزی.
            </Typography>
          </Stack>
          <FooterColumn title="محصول">
            <Link component={RouterLink} to="/features" color="text.secondary" variant="body2">
              امکانات
            </Link>
            <Link href="/#how" color="text.secondary" variant="body2">
              روش کار
            </Link>
            <Link href="/#security" color="text.secondary" variant="body2">
              امنیت و چندسازمانی
            </Link>
          </FooterColumn>
          <FooterColumn title="شروع">
            <Link component={RouterLink} to="/login" color="text.secondary" variant="body2">
              صفحهٔ ورود
            </Link>
            <Link href="/#faq" color="text.secondary" variant="body2">
              پرسش‌های رایج
            </Link>
          </FooterColumn>
          <FooterColumn title="کد منبع">
            <Link
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              color="text.secondary"
              variant="body2"
              sx={{ display: "inline-flex", alignItems: "center", gap: 0.75 }}
            >
              <GitHubIcon fontSize="small" aria-hidden />
              GitHub
            </Link>
            <Typography variant="body2" color="text.secondary">
              پروژهٔ دانشجویی
            </Typography>
          </FooterColumn>
        </Box>
        <Typography
          variant="caption"
          color="text.secondary"
          component="p"
          sx={{ mt: 4, pt: 2, borderTop: 1, borderColor: "divider" }}
        >
          © ۱۴۰۵ StockPilot — همه زمان‌ها به وقت تهران نمایش داده می‌شوند.
        </Typography>
      </Container>
    </Box>
  );
}

/** Public marketing shell: sticky translucent header, content, footer pinned to the bottom. */
export function MarketingLayout({ children }: { children: ReactNode }) {
  return (
    <Box sx={{ minHeight: "100vh", display: "flex", flexDirection: "column", bgcolor: "background.default" }}>
      <Box
        component="a"
        href="#main-content"
        sx={{
          position: "absolute",
          insetInlineStart: -9999,
          top: 8,
          zIndex: 2000,
          bgcolor: "background.paper",
          px: 2,
          py: 1,
          borderRadius: 1,
          "&:focus": { insetInlineStart: 8 },
        }}
      >
        پرش به محتوا
      </Box>
      <SiteHeader />
      <Box component="main" id="main-content" tabIndex={-1} sx={{ flex: 1, outline: "none" }}>
        {children}
      </Box>
      <SiteFooter />
    </Box>
  );
}

export function SectionHeading({
  id,
  eyebrow,
  title,
  lead,
  center = true,
}: {
  id: string;
  eyebrow: string;
  title: string;
  lead?: string;
  center?: boolean;
}) {
  return (
    <Stack spacing={1.25} sx={{ textAlign: center ? "center" : "start", alignItems: center ? "center" : "flex-start", mb: { xs: 4, md: 5 } }}>
      <Typography variant="overline" color="primary" sx={{ fontWeight: 700, fontSize: "0.8rem" }}>
        {eyebrow}
      </Typography>
      <Typography id={id} component="h2" sx={{ fontWeight: 800, fontSize: { xs: "1.6rem", md: "2.1rem" }, letterSpacing: "-0.02em", lineHeight: 1.3 }}>
        {title}
      </Typography>
      {lead ? (
        <Typography color="text.secondary" sx={{ maxWidth: 640, fontSize: "1.02rem" }}>
          {lead}
        </Typography>
      ) : null}
    </Stack>
  );
}
