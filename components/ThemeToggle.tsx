"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { setThemeChoice, useThemeChoice } from "@/lib/client-stores";
import type { ThemeChoice } from "@/lib/theme";

const OPTIONS: Array<{ value: ThemeChoice; label: string; Icon: typeof Sun }> = [
  { value: "light", label: "Light theme", Icon: Sun },
  { value: "dark", label: "Dark theme", Icon: Moon },
  { value: "system", label: "Match this device", Icon: Monitor },
];

export function ThemeToggle({ className = "" }: { className?: string }) {
  const choice = useThemeChoice();

  function onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const i = OPTIONS.findIndex((o) => o.value === choice);
    const next = OPTIONS[(i + (e.key === "ArrowRight" ? 1 : OPTIONS.length - 1)) % OPTIONS.length];
    setThemeChoice(next.value);
    const target = e.currentTarget.querySelector<HTMLButtonElement>(`[data-theme-option="${next.value}"]`);
    target?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label="Theme"
      onKeyDown={onKeyDown}
      className={`inline-flex items-center gap-0.5 rounded-xl border border-line bg-card p-0.5 ${className}`}
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const selected = choice === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={label}
            title={label}
            tabIndex={selected ? 0 : -1}
            data-theme-option={value}
            onClick={() => setThemeChoice(value)}
            className={`flex h-7 w-7 items-center justify-center rounded-[0.6rem] transition-colors sm:h-8 sm:w-8 ${
              selected ? "bg-brand-tint text-brand" : "text-ink-3 hover:text-ink"
            }`}
          >
            <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        );
      })}
    </div>
  );
}
