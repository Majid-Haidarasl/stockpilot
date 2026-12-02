import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { AppThemeProvider } from "../../theme";
import { MoneyInput } from "./MoneyInput";

function Harness({ initial = "" }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return (
    <AppThemeProvider>
      <MoneyInput
        label="قیمت (ریال)"
        value={value}
        onValueChange={setValue}
        slotProps={{ htmlInput: { "data-testid": "money-input" } }}
      />
      <span data-testid="raw">{value}</span>
    </AppThemeProvider>
  );
}

describe("MoneyInput", () => {
  it("shows thousands separators while keeping raw digits for the API", () => {
    render(<Harness />);
    const input = screen.getByTestId("money-input");
    fireEvent.change(input, { target: { value: "5000000", selectionStart: 7, selectionEnd: 7 } });
    expect(screen.getByTestId("raw")).toHaveTextContent("5000000");
    expect(input).toHaveValue("5,000,000");
  });

  it("normalizes Persian digits from change and paste", () => {
    render(<Harness />);
    const input = screen.getByTestId("money-input") as HTMLInputElement;
    fireEvent.change(input, {
      target: { value: "۵۰۰۰", selectionStart: 4, selectionEnd: 4 },
    });
    expect(screen.getByTestId("raw")).toHaveTextContent("5000");
    expect(input).toHaveValue("5,000");

    fireEvent.paste(input, {
      clipboardData: {
        getData: () => "۱۰۰",
      },
    });
    expect(screen.getByTestId("raw")).toHaveTextContent("5000100");
    expect(input).toHaveValue("5,000,100");
  });
});
