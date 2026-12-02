import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppThemeProvider } from "../../theme";
import { AuditLogPage } from "./AuditLogPage";

const fetchMock = vi.fn();
let role = "admin";

vi.mock("../../shared/api", async () => {
  const actual = await vi.importActual<typeof import("../../shared/api")>("../../shared/api");
  return { ...actual, apiFetch: (...args: unknown[]) => fetchMock(...args) };
});

vi.mock("../../shared/tenant", () => ({
  getTenant: () => ({ tenantId: "ten-1", name: "Org", role }),
}));

vi.mock("../../shared/ui/TenantShell", () => ({
  TenantShell: ({ title, children }: { title: string; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <AppThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/t/ten-1/audit"]}>
          <Routes>
            <Route path="/t/:tenantId/audit" element={<AuditLogPage />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </AppThemeProvider>,
  );
}

describe("AuditLogPage", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    role = "admin";
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
  });

  it("shows forbidden state for non-admins without calling the API", () => {
    role = "sales";
    renderPage();
    expect(
      screen.getByText("فقط مدیر سازمان می‌تواند گزارش ممیزی را ببیند."),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renders rows with Persian labels for admins", async () => {
    fetchMock.mockResolvedValue({
      items: [
        {
          id: "a1",
          seq: 1,
          created_at: "2026-12-01T10:00:00Z",
          action_type: "order.shipped",
          entity_type: "order",
          entity_id: "abcdef12-0000-0000-0000-000000000000",
          actor_user_id: "u1",
          actor_email: "a@x.test",
          actor_display_name: "Aftab Admin",
          payload: { order_number: "SO-1" },
        },
      ],
      page: 1,
      page_size: 25,
      total: 1,
      action_types: ["order.shipped"],
    });
    renderPage();
    expect(await screen.findByText("Aftab Admin")).toBeInTheDocument();
    expect(screen.getAllByText("ارسال سفارش").length).toBeGreaterThan(0);
    expect(screen.getByRole("search", { name: "فیلتر گزارش ممیزی" })).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/tenants/ten-1/audit-log?page=1&page_size=25");
  });

  it("shows empty state when there are no events", async () => {
    fetchMock.mockResolvedValue({ items: [], page: 1, page_size: 25, total: 0, action_types: [] });
    renderPage();
    expect(await screen.findByText("هنوز رویدادی ثبت نشده است.")).toBeInTheDocument();
  });
});
