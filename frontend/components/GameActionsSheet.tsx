'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

interface GameActionsSheetProps {
  title: string;
  isHidden?: boolean;
  onEdit: () => void;
  onHide: () => void;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function GameActionsSheet({
  title,
  isHidden = false,
  onEdit,
  onHide,
  onClose,
}: GameActionsSheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    previouslyFocusedRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusFrame = window.requestAnimationFrame(() => {
      editButtonRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key !== 'Tab' || !panelRef.current) return;

      const focusable = Array.from(
        panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
      ).filter((element) => element.getClientRects().length > 0);

      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      previouslyFocusedRef.current?.focus();
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-[100]">
      <button
        type="button"
        aria-label="Close game actions"
        onClick={onClose}
        className="absolute inset-0 h-full w-full bg-black/75 backdrop-blur-sm"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-actions-title"
        className="absolute inset-x-0 bottom-0 mx-auto max-h-[85dvh] max-w-lg overflow-y-auto rounded-t-[24px] border-t border-white/[0.1] bg-[#11141c] px-4 pt-2.5 shadow-2xl animate-sheet-up"
        style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom))' }}
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/20"
        />

        <div className="mb-4 px-1">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink-subtle">
            Game options
          </p>
          <h2
            id="game-actions-title"
            className="mt-1 truncate text-lg font-[680] tracking-[-0.02em] text-ink"
          >
            {title}
          </h2>
        </div>

        <div className="space-y-2">
          <button
            ref={editButtonRef}
            type="button"
            onClick={onEdit}
            className="flex min-h-[52px] w-full items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.035] px-4 text-left text-sm font-semibold text-ink transition-colors hover:bg-white/[0.065] active:bg-white/[0.08]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.055] text-ink-muted">
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </span>
            <span>Edit game</span>
          </button>

          <button
            type="button"
            onClick={onHide}
            className="flex min-h-[52px] w-full items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.035] px-4 text-left text-sm font-semibold text-ink transition-colors hover:bg-white/[0.065] active:bg-white/[0.08]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/[0.055] text-ink-muted">
              <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                {isHidden ? (
                  <>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                  </>
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.75} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.878 9.878L3 3m6.878 6.878L21 21" />
                )}
              </svg>
            </span>
            <span>{isHidden ? 'Unhide game' : 'Hide game'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="btn btn-ghost min-h-[48px] w-full text-[13px] font-semibold"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
