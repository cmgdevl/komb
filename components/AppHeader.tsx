"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ClipboardCheck,
  PackageCheck,
  Radio,
  ScanLine,
  ShieldCheck,
  Wifi,
  WifiOff,
} from "lucide-react";
import { KombMark } from "@/components/KombMark";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useOnline } from "@/lib/client-stores";

const NAV_ITEMS = [
  { href: "/scan", label: "Scanner", shortLabel: "Scan", Icon: ScanLine },
  { href: "/pharmacy", label: "Stock intake", shortLabel: "Intake", Icon: PackageCheck },
  { href: "/alerts", label: "Records & MAS", shortLabel: "Records", Icon: ShieldCheck },
  { href: "/radar", label: "Kwara radar", shortLabel: "Radar", Icon: Radio },
  { href: "/review", label: "Review queue", shortLabel: "Review", Icon: ClipboardCheck },
] as const;

export function AppHeader({ extraAction }: { extraAction?: React.ReactNode }) {
  const pathname = usePathname();
  const isOnline = useOnline();

  return (
    <header className="sticky top-0 z-30 shrink-0 bg-canvas/85 backdrop-blur-xl shadow-[0_1px_0_var(--color-line)]">
      <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
        <div className="flex min-w-0 items-center gap-6">
          <Link href="/" className="flex h-9 shrink-0 items-center gap-2.5 rounded-xl" aria-label="Komb home">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-deep text-white shadow-[0_6px_18px_-6px_rgba(47,58,143,0.65)] transition-transform duration-150 hover:scale-[1.04]">
              <KombMark className="h-4 w-auto" />
            </span>
            <span className="text-[16px] font-semibold tracking-[-0.025em] text-ink">Komb</span>
          </Link>

          <div className="hidden md:block">
          <nav aria-label="Primary" className="komb-segment">
            {NAV_ITEMS.map(({ href, label, Icon }) => {
              const active = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-[12.5px] font-medium transition-all duration-200 ${
                    active
                      ? "bg-card text-ink shadow-float"
                      : "text-ink-2 hover:text-ink"
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? "text-brand" : ""}`} strokeWidth={1.6} />
                  {label}
                </Link>
              );
            })}
          </nav>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          <span
            data-testid="online-status"
            className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors duration-200 ${
              isOnline ? "komb-inset text-ink" : "bg-caution-tint text-caution"
            }`}
          >
            {isOnline ? (
              <Wifi className="h-3.5 w-3.5 text-brand" strokeWidth={1.6} />
            ) : (
              <WifiOff className="h-3.5 w-3.5 text-caution" strokeWidth={1.6} />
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
        className="grid grid-cols-5 bg-rail/70 px-1 shadow-[inset_0_1px_0_var(--color-line)] md:hidden"
      >
        {NAV_ITEMS.map(({ href, shortLabel, Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`relative flex h-11 items-center justify-center gap-1 text-[11px] font-medium transition-colors duration-200 ${
                active ? "text-brand" : "text-ink-2 hover:text-ink"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
              <span className="truncate">{shortLabel}</span>
              <span
                aria-hidden="true"
                className={`absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-brand transition-transform duration-200 ${
                  active ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0"
                }`}
              />
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
