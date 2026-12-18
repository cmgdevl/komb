/**
 * Turns every way a check can fail into one plain-language message with the right next steps.
 *
 * The server's own `message` is written for developers (it can mention API keys or limits),
 * so the UI never shows it. It shows the copy below, chosen by `error_code` and HTTP status.
 */

export type ScanMode = "image" | "manual" | "fixture";

export type ScanErrorKind =
  | "offline"
  | "timeout"
  | "rate_limited"
  | "photo_reading_down"
  | "not_medicine_pack"
  | "photo_unreadable"
  | "photo_too_large"
  | "bad_request"
  | "server"
  | "photo_file"
  | "sample_photo";

export interface ScanUiError {
  kind: ScanErrorKind;
  title: string;
  body: string;
  /** Show "Try again" (re-runs the same check). */
  canRetry: boolean;
  /** Show "Type the details instead" (opens the manual form). */
  canUseManual: boolean;
  /** Show "Retake photo" (clears the photos and opens the camera). */
  canRetake: boolean;
  /** Seconds before "Try again" and photo checks are allowed again. */
  retryAfterSeconds?: number;
}

export interface ScanFailure {
  mode: ScanMode;
  /** HTTP status, when the server answered. */
  status?: number;
  /** `error_code` from a JSON error body, when there was one. */
  errorCode?: string;
  /** Seconds from the Retry-After header. */
  retryAfterSeconds?: number;
  /** fetch() itself failed: no connection, DNS, CORS, connection reset. */
  networkFailure?: boolean;
  /** Our own client-side timer aborted the request. */
  timedOut?: boolean;
}

const MANUAL_HINT = "type the details from the pack instead. The same NAFDAC checks run.";

function make(
  kind: ScanErrorKind,
  title: string,
  body: string,
  opts: Partial<Pick<ScanUiError, "canRetry" | "canUseManual" | "canRetake" | "retryAfterSeconds">>
): ScanUiError {
  return {
    kind,
    title,
    body,
    canRetry: opts.canRetry ?? false,
    canUseManual: opts.canUseManual ?? false,
    canRetake: opts.canRetake ?? false,
    retryAfterSeconds: opts.retryAfterSeconds,
  };
}

export function describeScanFailure(f: ScanFailure): ScanUiError {
  const isPhoto = f.mode === "image";
  const offerManual = isPhoto; // manual and fixture checks are already the fallback

  if (f.timedOut) {
    return make(
      "timeout",
      "This is taking too long",
      isPhoto
        ? `Komb didn't get an answer in time, so the connection may be slow. Try again, or ${MANUAL_HINT}`
        : "Komb didn't get an answer in time, so the connection may be slow. Try again in a moment.",
      { canRetry: true, canUseManual: offerManual }
    );
  }

  if (f.networkFailure) {
    return make(
      "offline",
      "No internet connection",
      isPhoto
        ? `Reading a photo needs the internet. You can still ${MANUAL_HINT}`
        : "Komb couldn't reach its server. Check your connection and try again.",
      { canRetry: true, canUseManual: offerManual }
    );
  }

  const code = f.errorCode;

  if (code === "VISION_RATE_LIMITED" || code === "RATE_LIMITED" || f.status === 429) {
    const wait = f.retryAfterSeconds && f.retryAfterSeconds > 0 ? Math.ceil(f.retryAfterSeconds) : undefined;
    return make(
      "rate_limited",
      "Too many photo checks for now",
      wait
        ? "Wait a moment before checking another photo. Typing the details from the pack has no limit."
        : "Photo reading is busy. Wait a minute, or type the details from the pack. That has no limit.",
      { canRetry: true, canUseManual: offerManual, retryAfterSeconds: wait ?? 60 }
    );
  }

  if (code === "NOT_MEDICINE_PACK") {
    return make(
      "not_medicine_pack",
      "This doesn't look like a medicine pack",
      "Take a photo of the box or blister strip with the printed side facing the camera.",
      { canRetake: true, canUseManual: offerManual }
    );
  }

  if (code === "IMAGE_UNREADABLE") {
    return make(
      "photo_unreadable",
      "The label is too hard to read",
      "Retake the photo in good light. Hold the phone steady and fill the frame with the printed side, away from glare.",
      { canRetake: true, canUseManual: offerManual }
    );
  }

  if (code === "IMAGE_TOO_LARGE" || f.status === 413) {
    return make(
      "photo_too_large",
      "That photo is too large",
      "Take the photo again with the camera, or choose a smaller one.",
      { canRetake: true, canUseManual: offerManual }
    );
  }

  if (
    code === "MISSING_API_KEY" ||
    code === "UPSTREAM_ERROR" ||
    code === "INVALID_OUTPUT" ||
    code === "VISION_UNAVAILABLE" ||
    code === "TIMEOUT"
  ) {
    return make(
      "photo_reading_down",
      "Photo reading isn't working right now",
      `Komb couldn't read the label this time. This isn't caused by your pack. Please ${MANUAL_HINT}`,
      // A missing key won't fix itself, so don't offer a retry that can only fail again.
      { canRetry: code !== "MISSING_API_KEY", canUseManual: true }
    );
  }

  if (code === "INVALID_REQUEST" || (f.status !== undefined && f.status >= 400 && f.status < 500)) {
    return make(
      "bad_request",
      "Komb couldn't check that",
      isPhoto
        ? "Something about this request wasn't accepted. Retake the photo, or type the details from the pack."
        : "Something in the details wasn't accepted. Check what you entered and try again.",
      { canRetake: isPhoto, canUseManual: offerManual }
    );
  }

  return make(
    "server",
    "Komb's server had a problem",
    isPhoto
      ? `This isn't caused by your pack or your phone. Try again in a moment, or ${MANUAL_HINT}`
      : "This isn't caused by your pack or your phone. Try again in a moment.",
    { canRetry: true, canUseManual: offerManual }
  );
}

export function photoFileError(): ScanUiError {
  return make(
    "photo_file",
    "That file couldn't be opened",
    "Choose a JPG or PNG photo of the pack, or take a new one with the camera.",
    { canRetake: true }
  );
}

export function samplePhotoError(): ScanUiError {
  return make(
    "sample_photo",
    "The sample photo didn't load",
    "Check your connection and try again, or use one of the test cases below. They work offline.",
    { canRetry: true }
  );
}

export function formatWait(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  if (s < 60) return `${s} second${s === 1 ? "" : "s"}`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return rest === 0 ? `${m} minute${m === 1 ? "" : "s"}` : `${m} min ${rest} s`;
}

/** Retry-After is either delta-seconds or an HTTP date. */
export function parseRetryAfter(header: string | null, now = Date.now()): number | undefined {
  if (!header) return undefined;
  const secs = Number(header);
  if (Number.isFinite(secs) && secs >= 0) return secs;
  const at = Date.parse(header);
  if (Number.isFinite(at)) return Math.max(0, Math.round((at - now) / 1000));
  return undefined;
}

/** Reads a response body as JSON without throwing on HTML error pages or empty bodies. */
export async function readJsonSafely(res: Response): Promise<unknown | undefined> {
  const text = await res.text().catch(() => "");
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
