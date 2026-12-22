"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardCheck, Radio, ScanLine, ShieldCheck, Wifi, WifiOff } from "lucide-react";
import { KombMark } from "@/components/KombMark";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useOnline } from "@/lib/client-stores";

const NAV_ITEMS = [
  { href: "/", label: "Check pack", shortLabel: "Check", Icon: ScanLine },
  { href: "/alerts", label: "NAFDAC records", shortLabel: "Records", Icon: ShieldCheck },
  { href: "/radar", label: "Kwara radar", shortLabel: "Radar", Icon: Radio },
  { href: "/review", label: "Review queue", shortLabel: "Review", Icon: ClipboardCheck },
] as const;

export function AppHeader({ extraAction }: { extraAction?: React.ReactNode }) {
  const pathname = usePathname();
  const isOnline = useOnline();

  return (
    <header className="shrink-0 border-b border-line bg-rail/95 backdrop-blur-md">
      <div className="flex h-14 items-center justify-between gap-2 px-4 sm:gap-3 lg:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-xl" aria-label="Komb home">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-deep text-white">
              <KombMark className="h-4 w-auto" />
            </span>
            <span className="text-base font-semibold tracking-tight text-ink">Komb</span>
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map(({ href, label, Icon }) => {
              const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "bg-brand-tint text-brand"
                      : "text-ink-2 hover:bg-card hover:text-ink"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeToggle />
          <span
            data-testid="online-status"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
              isOnline ? "border-line bg-card text-ink" : "border-caution-line bg-caution-tint text-caution"
            }`}
          >
            {isOnline ? (
              <Wifi className="h-3.5 w-3.5 text-brand" strokeWidth={1.5} />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-caution" strokeWidth={1.5} />
            )}
            <span>
              {isOnline ? (
                "Online"
              ) : (
                <>
                  Offline<span className="hidden sm:inline"> manual mode</span>
                </>
              )}
            </span>
          </span>
          {extraAction}
        </div>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="flex items-center gap-1 overflow-x-auto border-t border-line/70 px-3 py-1.5 md:hidden"
      >
        {NAV_ITEMS.map(({ href, shortLabel, Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                active
                  ? "bg-brand-tint text-brand"
                  : "text-ink-2 hover:bg-card hover:text-ink"
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
              {shortLabel}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
