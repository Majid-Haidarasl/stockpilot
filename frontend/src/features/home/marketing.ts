import { loginUrl } from "../../shared/api";

export const REPO_URL = "https://github.com/Majid-Haidarasl/stockpilot";

export function goToLogin(): void {
  window.location.href = loginUrl();
}
