"use client";

import type React from "react";
import { KombMark } from "@/components/KombMark";
import type { ImagePayloadItem } from "@/lib/schemas";
export interface CapturedPhoto extends ImagePayloadItem {
  previewUrl: string;
  slot: "front" | "back";
}

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function scrollIntoViewEnd(el: HTMLElement | null) {
  el?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "end" });
}

export function stagger(ms: number): React.CSSProperties {
  return { animationDelay: `${ms}ms` };
}

export interface Ask {
  id: number;
  kind: "photos" | "typed" | "correction";
  text: string;
  photos?: CapturedPhoto[];
}

export const PENDING_STEPS = [
  "Safety alerts",
  "Blacklisted companies",
  "Registry 3-way check",
  "Expiry & label compliance",
  "48h Kwara LGA radar",
];

export function AssistantAvatar({ thinking = false }: { thinking?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-brand-deep text-white"
    >
      <KombMark className="h-4 w-auto" />
      {thinking && (
        <span className="absolute inset-0 motion-safe:animate-scan">
          <span className="absolute inset-x-1.5 top-1/2 h-0.5 rounded-full bg-white/90" />
        </span>
      )}
    </span>
  );
}

export function UserBubble({ ask }: { ask: Ask }) {
  return (
    <div className="flex justify-end">
      <div className="flex max-w-[85%] flex-col items-end gap-2 sm:max-w-[75%]">
        {ask.photos && ask.photos.length > 0 && (
          <div className="flex gap-2">
            {ask.photos.map((p) => (
              <img
                key={p.slot}
                src={p.previewUrl}
                alt={p.slot === "front" ? "Front of the pack you sent" : "Back of the pack you sent"}
                className="h-28 w-28 rounded-2xl border border-line object-cover sm:h-32 sm:w-32"
              />
            ))}
          </div>
        )}
        <p className="rounded-2xl rounded-br-md bg-brand-fill px-4 py-2.5 text-sm leading-relaxed text-on-fill shadow-float">
          {ask.text}
        </p>
      </div>
    </div>
  );
}

export function ThinkingBubble({
  photo,
  seconds,
  onCancel,
}: {
  photo: boolean;
  seconds: number;
  onCancel: () => void;
}) {
  return (
    <div ref={scrollIntoViewEnd} className="flex gap-3" role="status" aria-live="polite">
      <AssistantAvatar thinking />
      <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-line bg-card px-4 py-3.5 shadow-float motion-safe:animate-rise">
        <p className="flex items-center gap-2 text-sm font-medium text-ink">
          {photo ? "Reading the label" : "Running the checks"}
          <span className="inline-flex gap-1" aria-hidden="true">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className="h-1.5 w-1.5 rounded-full bg-brand motion-safe:animate-dot"
                style={stagger(i * 160)}
              />
            ))}
          </span>
          {photo && seconds > 0 && (
            <span className="font-mono-tabular text-xs font-normal text-ink-3">{seconds}s</span>
          )}
        </p>
        {photo && (
          <p className="mt-1 text-xs leading-relaxed text-ink-2">
            The AI is reading the printed name, registration number, batch, expiry and maker. Small print
            can take a few seconds.
          </p>
        )}
        <ol className="mt-3 space-y-1.5">
          {PENDING_STEPS.map((s) => (
            <li key={s} className="flex items-center gap-2 text-xs text-ink-3">
              <span className="h-1.5 w-1.5 rounded-full bg-line-strong" />
              {s}
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={onCancel}
          className="mt-3 rounded-md text-xs font-medium text-ink-2 underline underline-offset-2 hover:text-ink"
        >
          Cancel check
        </button>
      </div>
    </div>
  );
}
