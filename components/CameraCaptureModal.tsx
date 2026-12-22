"use client";

import { useCallback, useRef, useState } from "react";
import { Barcode, Camera, CheckCircle2, QrCode, RefreshCw, Upload, X } from "lucide-react";

interface DetectedBarcode {
  rawValue: string;
  format: string;
  isUrl: boolean;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string; format?: string }>>;
}

interface CameraCaptureModalProps {
  slot: "front" | "back";
  onCapture: (captured: { base64: string; mime_type: "image/jpeg"; previewUrl: string }) => void;
  onDetectedCode?: (code: { rawValue: string; format: string; isUrl: boolean }) => void;
  onFallbackUpload: () => void;
  onClose: () => void;
}

export function CameraCaptureModal({
  slot,
  onCapture,
  onDetectedCode,
  onFallbackUpload,
  onClose,
}: CameraCaptureModalProps) {
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [ready, setReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detected, setDetected] = useState<DetectedBarcode | null>(null);

  const attachCamera = useCallback(
    (video: HTMLVideoElement | null) => {
      videoElRef.current = video;
      if (!video) return;
      let cancelled = false;
      let activeStream: MediaStream | null = null;
      let detectTimer: ReturnType<typeof setTimeout> | undefined;

      if (!navigator.mediaDevices?.getUserMedia) {
        queueMicrotask(() => {
          if (!cancelled) setCameraError("Live camera is not supported in this browser. Upload a photo instead.");
        });
        return () => {
          cancelled = true;
        };
      }

      const startBarcodeLoop = () => {
        const Ctor = (
          window as unknown as {
            BarcodeDetector?: new (opts: { formats: string[] }) => BarcodeDetectorLike;
          }
        ).BarcodeDetector;
        if (!Ctor) return;
        let detector: BarcodeDetectorLike;
        try {
          detector = new Ctor({
            formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "itf", "qr_code", "data_matrix"],
          });
        } catch {
          return;
        }
        const poll = async () => {
          if (cancelled) return;
          if (video.readyState >= 2 && video.videoWidth > 0) {
            try {
              const hits = await detector.detect(video);
              const first = hits.find((h) => typeof h.rawValue === "string" && h.rawValue.trim().length >= 6);
              if (first?.rawValue && !cancelled) {
                const rawValue = first.rawValue.trim();
                const isUrl = /^https?:\/\//i.test(rawValue);
                setDetected((prev) =>
                  prev?.rawValue === rawValue
                    ? prev
                    : { rawValue, format: String(first.format || "barcode").toUpperCase(), isUrl }
                );
              }
            } catch {
              void 0;
            }
          }
          if (!cancelled) {
            detectTimer = setTimeout(poll, 450);
          }
        };
        detectTimer = setTimeout(poll, 500);
      };

      navigator.mediaDevices
        .getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
          audio: false,
        })
        .then((stream) => {
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          activeStream = stream;
          video.srcObject = stream;
          return video.play().then(() => {
            if (!cancelled) {
              setReady(true);
              setCameraError(null);
              startBarcodeLoop();
            }
          });
        })
        .catch(() => {
          if (!cancelled) {
            setReady(false);
            setCameraError("Camera access was blocked or unavailable. You can choose a photo from your device instead.");
          }
        });

      return () => {
        cancelled = true;
        if (detectTimer) clearTimeout(detectTimer);
        if (activeStream) {
          activeStream.getTracks().forEach((t) => t.stop());
        }
        video.srcObject = null;
      };
    },
    [facing]
  );

  function handleSnap() {
    const video = videoElRef.current;
    if (!video || !ready || video.videoWidth === 0 || video.videoHeight === 0) return;
    const maxSide = 1280;
    let width = video.videoWidth;
    let height = video.videoHeight;
    if (width > maxSide || height > maxSide) {
      const ratio = Math.min(maxSide / width, maxSide / height);
      width = Math.round(width * ratio);
      height = Math.round(height * ratio);
    }
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if ("filter" in ctx) {
      ctx.filter = "contrast(1.08) brightness(1.02)";
    }
    ctx.drawImage(video, 0, 0, width, height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.86);
    const base64 = dataUrl.split(",")[1] || "";
    onCapture({ base64, mime_type: "image/jpeg", previewUrl: dataUrl });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Live camera capture for ${slot} panel`}
      data-testid="camera-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm motion-safe:animate-tab"
    >
      <div className="w-full max-w-lg overflow-hidden rounded-panel border border-line-strong bg-card shadow-panel">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <div>
            <p className="text-sm font-semibold text-ink">
              {slot === "front" ? "Capture front of product pack" : "Capture back, barcode, or code panel"}
            </p>
            <p className="text-[11px] text-ink-3">
              {slot === "front"
                ? "Frame the product name, brand, and seal clearly"
                : "Frame the NAFDAC / SON mark, EAN barcode, QR code, batch, and expiry"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-raised text-ink-2 hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="relative aspect-[4/3] w-full overflow-hidden bg-black">
          {cameraError ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-white">
              <Camera className="h-7 w-7 text-white/70" strokeWidth={1.5} />
              <p className="max-w-xs text-xs leading-relaxed text-white/90">{cameraError}</p>
              <button
                type="button"
                onClick={onFallbackUpload}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-fill px-4 text-xs font-medium text-on-fill hover:bg-brand-fill-hover"
              >
                <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
                Upload photo from device
              </button>
            </div>
          ) : (
            <>
              <video
                key={facing}
                ref={attachCamera}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                <div className="relative h-full w-full rounded-2xl border-2 border-dashed border-white/70 shadow-[0_0_0_9999px_rgba(0,0,0,0.32)]">
                  <span className="absolute left-3 top-3 rounded-md bg-black/70 px-2 py-0.5 text-[10.5px] font-medium text-white">
                    {slot === "front" ? "Align front pack or label" : "Align barcode, QR, NAFDAC or SON mark"}
                  </span>
                  {ready && (
                    <span className="absolute inset-x-4 top-1/2 h-0.5 rounded-full bg-white/40 motion-safe:animate-scan" />
                  )}
                </div>
              </div>
              {detected && (
                <div className="absolute inset-x-4 bottom-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-400/50 bg-black/85 px-3 py-2 text-white backdrop-blur-md">
                  <div className="flex min-w-0 items-center gap-2">
                    {detected.isUrl ? (
                      <QrCode className="h-4 w-4 shrink-0 text-emerald-400" strokeWidth={1.5} />
                    ) : (
                      <Barcode className="h-4 w-4 shrink-0 text-emerald-400" strokeWidth={1.5} />
                    )}
                    <div className="min-w-0">
                      <p className="text-[10px] font-medium uppercase tracking-wider text-emerald-300">
                        Live {detected.format} detected
                      </p>
                      <p className="truncate font-mono-tabular text-xs text-white">{detected.rawValue}</p>
                    </div>
                  </div>
                  {onDetectedCode && (
                    <button
                      type="button"
                      onClick={() => onDetectedCode(detected)}
                      className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-emerald-500 px-3 text-[11px] font-semibold text-black hover:bg-emerald-400"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                      Verify now
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-rail px-4 py-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onFallbackUpload}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line-strong bg-card px-3 text-xs font-medium text-ink hover:border-brand"
            >
              <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
              Upload file
            </button>
            {!cameraError && (
              <button
                type="button"
                onClick={() => {
                  setReady(false);
                  setDetected(null);
                  setFacing((f) => (f === "environment" ? "user" : "environment"));
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-line-strong bg-card px-3 text-xs font-medium text-ink hover:border-brand"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
                Flip
              </button>
            )}
          </div>

          <button
            type="button"
            disabled={!ready || Boolean(cameraError)}
            onClick={handleSnap}
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-brand-fill px-5 text-xs font-semibold text-on-fill hover:bg-brand-fill-hover disabled:opacity-45"
          >
            <Camera className="h-4 w-4" strokeWidth={1.5} />
            Capture {slot}
          </button>
        </div>
      </div>
    </div>
  );
}
