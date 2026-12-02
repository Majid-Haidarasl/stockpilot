import { useMemo, useRef } from "react";
import { newKey } from "./idempotentAction";

/**
 * One Idempotency-Key per user action (spec §10.1).
 *
 * - `keyFor(payload)` returns the same key while the user re-submits the very
 *   same payload (e.g. retry after a network error or a double click) and mints
 *   a new key as soon as the payload changes (a different action).
 * - Call `reset()` after a successful response so the next submit is a new action.
 */
export type ActionKey = {
  keyFor: (payload: unknown) => string;
  reset: () => void;
};

export function createActionKey(): ActionKey {
  let current: { key: string; fingerprint: string } | null = null;
  return {
    keyFor(payload) {
      const fingerprint = JSON.stringify(payload ?? null);
      if (!current || current.fingerprint !== fingerprint) {
        current = { key: newKey(), fingerprint };
      }
      return current.key;
    },
    reset() {
      current = null;
    },
  };
}

export function useActionKey(): ActionKey {
  const ref = useRef<ActionKey | null>(null);
  if (ref.current === null) ref.current = createActionKey();
  const controller = ref.current;
  return useMemo(() => controller, [controller]);
}
