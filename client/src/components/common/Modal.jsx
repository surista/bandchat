import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useEscapeToClose } from '../../hooks/useModalStack';

/**
 * Reusable modal base component with portal, ARIA, focus trapping, and ESC/backdrop close.
 */
function Modal({ isOpen, onClose, title, maxWidth = 'max-w-md', children, className = '', ariaLabelledBy, ariaDescribedBy }) {
  const titleId = useId();
  const modalRef = useRef(null);
  const previouslyFocused = useRef(null);
  // True only while a press that STARTED on the backdrop is in progress.
  const pressStartedOnBackdrop = useRef(false);

  // Focus first focusable element on open; restore focus on close
  useEffect(() => {
    if (!isOpen || !modalRef.current) return;
    previouslyFocused.current = document.activeElement;
    const focusable = modalRef.current.querySelectorAll(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    if (focusable.length > 0) focusable[0].focus();
    return () => {
      previouslyFocused.current?.focus?.();
    };
  }, [isOpen]);

  // ESC to close — only the topmost open overlay responds, so Escape on a
  // ConfirmDialog stacked over a form modal doesn't close the form too.
  useEscapeToClose(isOpen, onClose);

  // Focus trapping
  useEffect(() => {
    if (!isOpen || !modalRef.current) return;
    const handleTab = (e) => {
      if (e.key !== 'Tab') return;
      const focusable = modalRef.current.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleTab);
    return () => document.removeEventListener('keydown', handleTab);
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={ariaLabelledBy || titleId}
      aria-describedby={ariaDescribedBy}
      // Close only when the press both starts and ends on the backdrop. A
      // text-selection drag that starts in an input and is released over the
      // backdrop still dispatches `click` on the backdrop (the common
      // ancestor) — that used to close the modal and discard the form.
      onMouseDown={(e) => { pressStartedOnBackdrop.current = e.target === e.currentTarget; }}
      onClick={(e) => {
        const startedHere = pressStartedOnBackdrop.current;
        pressStartedOnBackdrop.current = false;
        if (startedHere && e.target === e.currentTarget) onClose?.();
      }}
    >
      <div ref={modalRef} className={`modal-content ${maxWidth} ${className}`}>
        {title && (
          <div className="modal-header">
            <h3 id={titleId}>{title}</h3>
            <button
              type="button"
              onClick={onClose}
              className="text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] text-2xl leading-none min-w-[44px] min-h-[44px] -my-2 -mr-2 flex items-center justify-center rounded-lg"
              aria-label="Close"
            >
              &times;
            </button>
          </div>
        )}
        {children}
      </div>
    </div>,
    document.body
  );
}

export default Modal;
