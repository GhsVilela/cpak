'use client';

import { useEffect } from 'react';
import { AlertTriangleIcon, CheckIcon, InfoIcon, XIcon } from './icons';

interface ToastProps {
  message: string;
  type?: 'success' | 'error' | 'info' | 'warning';
  onClose: () => void;
  duration?: number;
  errorCode?: string; // T069: Support for SSE error codes
}

export default function Toast({ message, type = 'info', onClose, duration, errorCode }: ToastProps) {
  const effectiveDuration = duration ?? (type === 'error' ? 10000 : 6000);

  useEffect(() => {
    if (effectiveDuration > 0) {
      const timer = setTimeout(onClose, effectiveDuration);
      return () => clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveDuration]);

  const iconBg = {
    success: 'bg-green-600',
    error: 'bg-red-600',
    info: 'bg-sky-600',
    warning: 'bg-amber-500',
  }[type];

  const icon = {
    success: <CheckIcon className="h-4 w-4 text-white" />,
    error: <XIcon className="h-4 w-4 text-white" />,
    info: <InfoIcon className="h-4 w-4 text-white" />,
    warning: <AlertTriangleIcon className="h-4 w-4 text-[#1a1303]" />,
  }[type];

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[90] animate-slide-up sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[360px]"
    >
      <div className="flex items-start gap-3 rounded-2xl border border-white/[0.1] bg-[#171b25]/95 p-3 pr-2.5 text-ink shadow-lift backdrop-blur-xl">
        <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${iconBg}`}>
          {icon}
        </span>
        <div className="min-w-0 flex-1 py-0.5">
          <span className="block text-[13px] font-medium leading-snug">{message}</span>
          {errorCode && (
            <span className="mt-1 block font-mono text-[10px] text-ink-subtle">Error Code: {errorCode}</span>
          )}
        </div>
        <button
          onClick={onClose}
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-subtle transition hover:bg-white/[0.07] hover:text-ink"
          aria-label="Close"
        >
          <XIcon className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
