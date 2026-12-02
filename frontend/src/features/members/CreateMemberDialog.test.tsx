import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppThemeProvider } from "../../theme";
import { CreateMemberDialog } from "./CreateMemberDialog";

const fetchMock = vi.fn();
vi.mock("../../shared/api", async () => {
  const actual = await vi.importActual<typeof import("../../shared/api")>("../../shared/api");
  return { ...actual, apiFetch: (...args: unknown[]) => fetchMock(...args) };
});

const ROLES = [
  { value: "sales", label: "فروش" },
  { value: "viewer", label: "ناظر" },
] as const;

function renderDialog(onCreated = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <AppThemeProvider>
      <QueryClientProvider client={client}>
        <CreateMemberDialog
          open
          tenantId="ten-1"
          roles={ROLES}
          onClose={vi.fn()}
          onCreated={onCreated}
        />
      </QueryClientProvider>
    </AppThemeProvider>,
  );
  return onCreated;
}

function fill(label: RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

describe("CreateMemberDialog", () => {
  beforeEach(() => {
    fetchMock.mockReset();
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

  it("shows Zod errors and does not call the API for invalid input", async () => {
    renderDialog();
    fill(/ایمیل/, "bad");
    fill(/رمز اولیه/, "short");
    fireEvent.click(screen.getByRole("button", { name: "ایجاد" }));
    expect(await screen.findByText("ایمیل معتبر نیست")).toBeInTheDocument();
    expect(screen.getByText("نام نمایشی الزامی است")).toBeInTheDocument();
    expect(screen.getByText("رمز باید حداقل ۸ کاراکتر باشد")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts with an Idempotency-Key and reveals the temporary password once", async () => {
    fetchMock.mockResolvedValue({ id: "m1", user_id: "u1", role: "sales" });
    const onCreated = renderDialog();
    fill(/ایمیل/, "new@example.com");
    fill(/نام نمایشی/, "عضو تازه");
    fill(/رمز اولیه/, "Passw0rd!");
    fireEvent.click(screen.getByRole("button", { name: "ایجاد" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [path, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(path).toBe("/api/v1/tenants/ten-1/members");
    expect((init.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
    expect(JSON.parse(String(init.body))).toMatchObject({
      email: "new@example.com",
      display_name: "عضو تازه",
      role: "sales",
    });
    expect(await screen.findByText("Passw0rd!")).toBeInTheDocument();
    expect(onCreated).toHaveBeenCalled();
  });
});
