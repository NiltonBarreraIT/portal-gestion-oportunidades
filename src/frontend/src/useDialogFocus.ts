import { useLayoutEffect, useRef } from "react";

const focusables =
  "button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],summary,[tabindex='0']";
export function useDialogFocus(open = true) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const previous = document.activeElement;
    const controls = () =>
      Array.from(dialog.querySelectorAll<HTMLElement>(focusables)).filter(
        (el) => el.getClientRects().length && el.tabIndex >= 0,
      );
    const tab = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || e.defaultPrevented) return;
      const dialogs = document.querySelectorAll(
        '[role="dialog"][aria-modal="true"]',
      );
      if (dialogs[dialogs.length - 1] !== dialog) return;
      const nodes = controls();
      const current = document.activeElement as HTMLElement;
      if (!nodes.length) {
        e.preventDefault();
        dialog.focus();
        return;
      }
      if (
        !nodes.includes(current) ||
        (e.shiftKey
          ? current === nodes[0]
          : current === nodes[nodes.length - 1])
      ) {
        e.preventDefault();
        nodes[e.shiftKey ? nodes.length - 1 : 0].focus();
      }
    };
    if (!dialog.contains(previous))
      (controls()[0] ?? dialog).focus({ preventScroll: true });
    document.addEventListener("keydown", tab);
    return () => {
      document.removeEventListener("keydown", tab);
      if (previous instanceof HTMLElement && previous.isConnected)
        previous.focus({ preventScroll: true });
    };
  }, [open]);
  return ref;
}
