/**
 * Backup Download Progress Modal
 * Shows download progress when downloading a backup file from the server
 */

'use client';

import { useState, useEffect } from 'react';
import ProgressIndicator, { ProgressPayload } from './ProgressIndicator';

interface BackupProgressModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentProgress?: ProgressPayload;
}

export default function BackupProgressModal({
  isOpen,
  onClose,
  currentProgress,
}: BackupProgressModalProps) {
  const [elapsedTime, setElapsedTime] = useState(0);
  const [startTime, setStartTime] = useState<number | null>(null);

  // Lock body scroll when modal is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }

    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  // Track elapsed time - don't reset on complete
  useEffect(() => {
    if (!isOpen) {
      setElapsedTime(0);
      setStartTime(null);
      return;
    }

    if (!startTime) {
      setStartTime(Date.now());
    }

    const interval = setInterval(() => {
      if (startTime) {
        setElapsedTime(Math.floor((Date.now() - startTime) / 1000));
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [isOpen, startTime]);

  if (!isOpen) return null;

  const progress = currentProgress?.progress || { current: 0, total: 0, percentage: 0 };

  // Format file size as human-readable
  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  };

  // Format time
  const formatTime = (seconds: number): string => {
    if (seconds < 60) return `${seconds}s`;
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}m ${secs}s`;
  };

  return (
    <div 
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
      onClick={(e) => e.target === e.currentTarget && e.preventDefault()}
    >
      <div 
        className="panel w-full max-w-lg overflow-hidden !rounded-[24px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="border-b border-white/[0.06] px-5 py-4 sm:px-6">
          <h2 className="section-title text-lg">Download Backup</h2>
        </div>

        {/* Content */}
        <div className="space-y-5 p-5 sm:p-6">
          {/* Status Icon */}
          <div className="flex flex-col items-center text-center space-y-3">
            <svg className="w-16 h-16 text-page-accent animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
            </svg>
            <div className="text-base font-semibold text-ink">
              Downloading backup file...
            </div>
            {currentProgress?.currentStep && (
              <div className="text-[13px] text-ink-muted">{currentProgress.currentStep}</div>
            )}
          </div>

          {/* Progress Bar */}
          <ProgressIndicator
            current={progress.current}
            total={progress.total}
            percentage={progress.percentage}
            status="downloading"
            label="Downloaded"
            showNumbers={false}
          />

          {/* Stats */}
          <div className="grid grid-cols-2 gap-4">
            {/* File Size */}
            {progress.total > 0 && (
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-3.5">
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-subtle">File Size</div>
                <div className="section-title text-lg">
                  {formatFileSize(progress.total)}
                </div>
              </div>
            )}

            {/* Downloaded */}
            {progress.current > 0 && (
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-3.5">
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-subtle">Downloaded</div>
                <div className="section-title text-lg">
                  {formatFileSize(progress.current)}
                </div>
              </div>
            )}

            {/* Elapsed Time */}
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-3.5">
              <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-subtle">Elapsed Time</div>
              <div className="section-title text-lg font-mono">
                {formatTime(elapsedTime)}
              </div>
            </div>

            {/* Speed */}
            {elapsedTime > 0 && progress.current > 0 && (
              <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] p-3.5">
                <div className="mb-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-ink-subtle">Speed</div>
                <div className="section-title text-lg">
                  {formatFileSize(progress.current / elapsedTime)}/s
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
