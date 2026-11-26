import { useEffect, useRef } from 'react';

/**
 * Module-level stack of open overlays (modals, dialogs, context menus).
 *
 * Why: every overlay used to register its own document-level Escape listener,
 * so Escape on a ConfirmDialog stacked over a form modal closed BOTH — the
 * confirm and the form underneath, discarding whatever was typed. With the
 * stack, only the most recently opened overlay responds.
 */
const stack = [];
// The keydown event the topmost layer already consumed. Guards against a
// lower layer becoming "topmost" mid-dispatch (React can flush the top
// layer's unmount before the remaining document listeners run).
let handledEvent = null;

/**
 * Close on Escape, but only when this overlay is the topmost one.
 *
 * @param {boolean} isOpen
 * @param {function} onClose
 */
export function useEscapeToClose(isOpen, onClose) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    const token = {};
    stack.push(token);

    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (handledEvent === e) return;
      if (stack[stack.length - 1] !== token) return;
      handledEvent = e;
      onCloseRef.current?.();
    };
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      const i = stack.indexOf(token);
      if (i !== -1) stack.splice(i, 1);
    };
  }, [isOpen]);
}

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Minimal focus management for hand-rolled dialogs/panels: move focus into
 * the container on open (first focusable, else the container itself — give it
 * tabIndex={-1}), and restore the previously focused element on close.
 *
 * @param {boolean} isOpen
 * @param {React.RefObject<HTMLElement>} containerRef
 */
export function useDialogFocus(isOpen, containerRef) {
  useEffect(() => {
    if (!isOpen) return;
    const container = containerRef.current;
    if (!container) return;
    const previouslyFocused = document.activeElement;
    if (!container.contains(previouslyFocused)) {
      const first = container.querySelector(FOCUSABLE);
      (first || container).focus?.({ preventScroll: true });
    }
    return () => {
      // Only restore if focus would otherwise be lost — never steal it back
      // from wherever the closing action deliberately sent it.
      const active = document.activeElement;
      if (!active || active === document.body || container.contains(active)) {
        previouslyFocused?.focus?.({ preventScroll: true });
      }
    };
  }, [isOpen, containerRef]);
}
