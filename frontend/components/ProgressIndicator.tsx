/**
 * T054: Generic Progress Indicator Component
 * Displays progress bar, percentage, and status text
 */

'use client';

/**
 * Progress payload interface for tracking operation progress
 * Shared across backup, restore, and sync operations
 */
export interface ProgressPayload {
  progress: {
    current: number;
    total: number;
    percentage: number;
  };
  currentStep?: string;
  details?: Record<string, any>;
  status?: string;
  estimatedTimeRemaining?: number;
}

interface ProgressIndicatorProps {
  current: number;
  total: number;
  percentage: number;
  status: string;
  label?: string;
  showNumbers?: boolean;
  className?: string;
}

export default function ProgressIndicator({
  current,
  total,
  percentage,
  status,
  label,
  showNumbers = true,
  className = '',
}: ProgressIndicatorProps) {
  const normalizedPercentage = Math.min(Math.max(percentage, 0), 100);

  return (
    <div className={`space-y-2.5 ${className}`}>
      <div className="flex items-center justify-between gap-3 text-[13px]">
        <span className="font-semibold text-ink">{label || status}</span>
        {showNumbers && (
          <span className="tabular text-xs text-ink-subtle">
            {current.toLocaleString()} / {total.toLocaleString()}
          </span>
        )}
      </div>

      <div className="progress-track h-2">
        <div
          className="progress-fill h-full"
          style={{ width: `${normalizedPercentage}%` }}
        />
      </div>

      <div className="tabular text-right text-xs text-ink-subtle">
        {normalizedPercentage.toFixed(1)}%
      </div>
    </div>
  );
}
