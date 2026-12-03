import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppThemeProvider } from "../../theme";
import { FeaturesPage } from "./FeaturesPage";
import { HomePage } from "./HomePage";

function renderAt(node: React.ReactNode) {
  return render(
    <AppThemeProvider>
      <MemoryRouter>{node}</MemoryRouter>
    </AppThemeProvider>,
  );
}

describe("HomePage landing", () => {
  it("has hero, all landing sections and a footer", () => {
    renderAt(<HomePage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("موجودی همیشه درست است");
    for (const name of [
      "هرچه تیم فروش و انبار هر روز لازم دارد",
      "چهار قدم تا یک ارسال بی‌خطا",
      "امنیت از پایگاه‌داده شروع می‌شود",
      "پاسخ پرسش‌هایی که معمولاً می‌پرسند",
    ]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeInTheDocument();
    }
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByRole("link", { name: /GitHub/ })).toHaveAttribute(
      "href",
      "https://github.com/Majid-Haidarasl/stockpilot",
    );
    expect(screen.getByRole("navigation", { name: "پیمایش سایت" })).toBeInTheDocument();
  });

  it("FAQ accordions are keyboard/click toggleable", () => {
    renderAt(<HomePage />);
    const q = screen.getByRole("button", { name: /آیا داده‌های سازمان‌ها از هم جداست/ });
    expect(q).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(q);
    expect(q).toHaveAttribute("aria-expanded", "true");
  });

  it("falls back to a placeholder when the product screenshot fails", () => {
    renderAt(<HomePage />);
    const img = screen.getByRole("img", { name: /نمای داشبورد StockPilot/ });
    fireEvent.error(img);
    expect(screen.getByText("پیش‌نمایش داشبورد")).toBeInTheDocument();
  });
});

describe("FeaturesPage", () => {
  it("renders feature sections and the role matrix", () => {
    renderAt(<FeaturesPage />);
    expect(screen.getByRole("heading", { level: 1, name: "امکانات StockPilot" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "چرخه عمر سفارش" })).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getByRole("rowheader", { name: "مدیریت اعضا و گزارش ممیزی" })).toBeInTheDocument();
  });
});
