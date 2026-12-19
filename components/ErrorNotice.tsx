"use client";

import { forwardRef } from "react";
import { AlertTriangle, Camera, Clock, Keyboard, RefreshCw, WifiOff, X } from "lucide-react";
import { formatWait, type ScanErrorKind, type ScanUiError } from "@/lib/scan-errors";

const ICONS: Record<ScanErrorKind, typeof AlertTriangle> = {
  offline: WifiOff,
  timeout: Clock,
  rate_limited: Clock,
  photo_reading_down: AlertTriangle,
  not_medicine_pack: Camera,
  photo_unreadable: Camera,
  photo_too_large: Camera,
  bad_request: AlertTriangle,
  server: AlertTriangle,
  photo_file: Camera,
  sample_photo: AlertTriangle,
};

interface ErrorNoticeProps {
  error: ScanUiError;
  /** Seconds left before retrying is allowed (rate limit). */
  secondsLeft?: number;
  onRetry?: () => void;
  onManual?: () => void;
  onRetake?: () => void;
  onDismiss: () => void;
}

/**
 * Neutral on purpose: red and amber mean "Stop" and "Pause" verdicts in Komb, and a failed check
 * is neither. The "Not checked" line makes clear that no verdict exists for this pack.
 */
export const ErrorNotice = forwardRef<HTMLDivElement, ErrorNoticeProps>(function ErrorNotice(
  { error, secondsLeft = 0, onRetry, onManual, onRetake, onDismiss },
  ref
) {
  const Icon = ICONS[error.kind];
  const waiting = secondsLeft > 0;
  const showRetry = error.canRetry && onRetry;
  const showRetake = error.canRetake && onRetake;
  const showManual = error.canUseManual && onManual;

  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      className="rounded-tile border border-line-strong bg-card p-4 shadow-float outline-none focus-visible:ring-2 focus-visible:ring-brand motion-safe:animate-rise sm:p-5"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-raised text-ink-2">
          <Icon className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-ink-3">
            Not checked
          </p>
          <h2 className="mt-0.5 text-sm font-semibold text-ink">{error.title}</h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">{error.body}</p>
          {waiting && (
            <p className="font-mono-tabular mt-2 text-xs text-ink" aria-live="off">
              Photo checks open again in {formatWait(secondsLeft)}
            </p>
          )}

          {(showRetry || showRetake || showManual) && (
            <div className="mt-3 flex flex-wrap gap-2">
              {showRetake && (
                <button
                  type="button"
                  onClick={onRetake}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-fill px-3.5 py-2.5 text-xs font-medium text-on-fill transition-colors hover:bg-brand-fill-hover"
                >
                  <Camera className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  Retake photo
                </button>
              )}
              {showRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  disabled={waiting}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                    showRetake
                      ? "border border-line-strong bg-canvas text-ink hover:border-brand"
                      : "bg-brand-fill text-on-fill hover:bg-brand-fill-hover"
                  }`}
                >
                  <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  {waiting ? `Try again in ${Math.ceil(secondsLeft)}s` : "Try again"}
                </button>
              )}
              {showManual && (
                <button
                  type="button"
                  onClick={onManual}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-line-strong bg-raised px-3.5 py-2.5 text-xs font-medium text-ink transition-colors hover:border-brand"
                >
                  <Keyboard className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  Type the details instead
                </button>
              )}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss this message"
          className="-m-1 rounded-lg p-1 text-ink-3 transition-colors hover:bg-canvas hover:text-ink"
        >
          <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
});
