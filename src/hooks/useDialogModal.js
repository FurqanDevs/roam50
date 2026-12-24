import { useEffect, useRef } from 'react';

const FOCUSABLE_SELECTOR =
  'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([type="hidden"]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])';

let activeScrollLocks = 0;
let savedBodyOverflow = '';

function acquireScrollLock() {
  if (activeScrollLocks === 0) {
    savedBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  activeScrollLocks++;
}

function releaseScrollLock() {
  activeScrollLocks = Math.max(0, activeScrollLocks - 1);
  if (activeScrollLocks === 0) {
    document.body.style.overflow = savedBodyOverflow;
  }
}

/**
 * Shared accessible modal behavior: ref-counted body scroll lock, Escape to close,
 * Tab focus trapping inside dialogRef, initial focus, and safe focus restoration.
 */
export function useDialogModal({
  isOpen,
  onClose,
  dialogRef,
  initialFocusRef,
  fallbackFocusRef,
  preventEscape = false,
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const preventEscapeRef = useRef(Boolean(preventEscape));
  preventEscapeRef.current = Boolean(preventEscape);
  const previouslyFocusedRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;

    const active = document.activeElement;
    previouslyFocusedRef.current =
      active instanceof HTMLElement &&
      active !== document.body &&
      active !== document.documentElement
        ? active
        : null;
    acquireScrollLock();

    const target = initialFocusRef?.current || dialogRef?.current;
    if (target && typeof target.focus === 'function') {
      target.focus();
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (!preventEscapeRef.current) {
          onCloseRef.current?.();
        }
        return;
      }

      if (e.key === 'Tab' && dialogRef?.current) {
        const focusables = dialogRef.current.querySelectorAll(FOCUSABLE_SELECTOR);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !dialogRef.current.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      releaseScrollLock();
      const prev = previouslyFocusedRef.current;
      if (
        prev &&
        prev !== document.body &&
        prev !== document.documentElement &&
        prev.isConnected &&
        typeof prev.focus === 'function'
      ) {
        prev.focus();
      } else if (
        fallbackFocusRef?.current?.isConnected &&
        typeof fallbackFocusRef.current.focus === 'function'
      ) {
        fallbackFocusRef.current.focus();
      }
      previouslyFocusedRef.current = null;
    };
  }, [isOpen, dialogRef, initialFocusRef, fallbackFocusRef]);
}
