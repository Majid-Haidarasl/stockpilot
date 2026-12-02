import { TextField, type TextFieldProps } from "@mui/material";
import {
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  caretFromDigitIndex,
  digitIndexFromCaret,
  formatMoneyInputDisplay,
  normalizeMoneyDigits,
} from "../money";

export type MoneyInputProps = Omit<
  TextFieldProps,
  "value" | "onChange" | "type" | "inputMode" | "onPaste"
> & {
  /** ASCII digit string (no separators); empty string allowed. */
  value: string;
  /** Called with normalized ASCII digits only. */
  onValueChange: (digits: string) => void;
};

/**
 * Rial amount input with Latin thousands separators while typing.
 * API value remains a plain integer digit string.
 */
export function MoneyInput({
  value,
  onValueChange,
  onKeyDown,
  inputRef: inputRefProp,
  slotProps,
  inputProps,
  ...rest
}: MoneyInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const pendingCaretDigits = useRef<number | null>(null);
  const digits = normalizeMoneyDigits(value);
  const [display, setDisplay] = useState(() =>
    digits ? formatMoneyInputDisplay(digits) : "",
  );

  useEffect(() => {
    const next = digits ? formatMoneyInputDisplay(digits) : "";
    setDisplay((prev) => (prev === next ? prev : next));
  }, [digits]);

  useLayoutEffect(() => {
    const el = inputRef.current;
    const digitIdx = pendingCaretDigits.current;
    if (!el || digitIdx === null) return;
    const next = caretFromDigitIndex(el.value, digitIdx);
    el.setSelectionRange(next, next);
    pendingCaretDigits.current = null;
  });

  const applyDigits = (nextDigits: string, caretDigitIndex: number) => {
    const nextDisplay = nextDigits ? formatMoneyInputDisplay(nextDigits) : "";
    pendingCaretDigits.current = caretDigitIndex;
    setDisplay(nextDisplay);
    onValueChange(nextDigits);
  };

  const onChange = (e: ChangeEvent<HTMLInputElement>) => {
    const el = e.target;
    const caret = el.selectionStart ?? el.value.length;
    const digitsBeforeCaret = digitIndexFromCaret(el.value, caret);
    const nextDigits = normalizeMoneyDigits(el.value);
    applyDigits(nextDigits, Math.min(digitsBeforeCaret, nextDigits.length));
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const el = e.currentTarget;
    const pasted = e.clipboardData?.getData("text") ?? "";
    const currentValue = el.value ?? display;
    const start = el.selectionStart ?? currentValue.length;
    const end = el.selectionEnd ?? start;
    const before = digitIndexFromCaret(currentValue, start);
    const after = digitIndexFromCaret(currentValue, end);
    const currentDigits = normalizeMoneyDigits(currentValue);
    const inserted = normalizeMoneyDigits(pasted);
    const merged = normalizeMoneyDigits(
      currentDigits.slice(0, before) + inserted + currentDigits.slice(after),
    );
    applyDigits(merged, Math.min(before + inserted.length, merged.length));
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(e);
    if (e.defaultPrevented) return;
    if (e.key === "e" || e.key === "E" || e.key === "+" || e.key === "-" || e.key === ".") {
      e.preventDefault();
    }
  };

  return (
    <TextField
      {...rest}
      value={display}
      onChange={onChange}
      onPaste={onPaste}
      onKeyDown={handleKeyDown}
      inputMode="numeric"
      inputRef={(node: HTMLInputElement | null) => {
        inputRef.current = node;
        if (typeof inputRefProp === "function") {
          inputRefProp(node);
        } else if (inputRefProp && typeof inputRefProp === "object") {
          (inputRefProp as { current: HTMLInputElement | null }).current = node;
        }
      }}
      slotProps={{
        ...slotProps,
        htmlInput: {
          ...(inputProps ?? {}),
          ...(typeof slotProps?.htmlInput === "object" && slotProps.htmlInput
            ? slotProps.htmlInput
            : {}),
          inputMode: "numeric",
          autoComplete: "off",
          dir: "ltr",
        },
      }}
    />
  );
}
