"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Barcode,
  Cpu,
  Droplets,
  Menu,
  PackageCheck,
  Pill,
  Radio,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Sprout,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { KombMark } from "@/components/KombMark";
import { PRODUCT_CATEGORIES, type ProductCategory } from "@/lib/product-codes";
import type { CatalogSummary } from "@/lib/seed-store";

const HERO_VIDEO_URL =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260508_064122_c4750c0e-7476-4b44-94a2-a85a65c63bf2.mp4";

const ENGINE_VIDEO_URL =
  "https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20260418_080021_d598092b-c4c2-4e53-8e46-94cf9064cd50.mp4";

const CATEGORY_ICONS: Record<ProductCategory, typeof Pill> = {
  medicine: Pill,
  food_beverage: UtensilsCrossed,
  cosmetics: Droplets,
  electronics: Cpu,
  agro_chemical: Sprout,
  household_general: Barcode,
};

const ENGINE_LAYERS = [
  {
    index: "01",
    title: "Official Alerts & Recalls",
    body: "Matches fabricated numbers, cloned registrations, and recalled batches from NAFDAC notices across medicines, foods, drinks, and cosmetics.",
  },
  {
    index: "02",
    title: "Blacklist & Brand Imitation",
    body: "Flags blacklisted manufacturers and local marketers, plus deterministic edit-distance detection for counterfeit spellings imitating genuine brands.",
  },
  {
    index: "03",
    title: "Greenbook 3-Way, Prefix & SON Checks",
    body: "Verifies product name, maker, and NAFDAC prefix category against the live Greenbook, alongside SON MANCAP and SONCAP certification syntax.",
  },
  {
    index: "04",
    title: "GS1 Barcode Math & QR Spoof Guard",
    body: "Computes Mod-10 check digits on EAN-8, UPC-A, EAN-13, and GTIN-14 barcodes and blocks lookalike verification QR links that imitate official regulators.",
  },
  {
    index: "05",
    title: "48-Hour Kwara LGA Outbreak Radar",
    body: "Server-deduplicated sighting radar warns communities across all 16 Kwara LGAs when three separate devices flag the same suspect batch.",
  },
] as const;

function attachMotionVideo(video: HTMLVideoElement | null) {
  if (!video) return;
  video.muted = true;
  video.playsInline = true;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const markReady = () => video.classList.add("is-ready");

  if (video.readyState >= 2) {
    markReady();
  } else {
    video.addEventListener("loadeddata", markReady, { once: true });
  }

  if (reduced) {
    video.removeAttribute("autoplay");
    video.pause();
    markReady();
    return () => {
      video.removeEventListener("loadeddata", markReady);
    };
  }

  video.play().catch(() => {
    markReady();
  });

  const observer = new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting) {
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    },
    { threshold: 0.1 }
  );
  observer.observe(video);

  return () => {
    video.removeEventListener("loadeddata", markReady);
    observer.disconnect();
  };
}

export function KombLanding({ catalog }: { catalog: CatalogSummary }) {
  const router = useRouter();
  const [quickCode, setQuickCode] = useState("");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const heroVideoRef = useCallback((el: HTMLVideoElement | null) => attachMotionVideo(el), []);
  const engineVideoRef = useCallback((el: HTMLVideoElement | null) => attachMotionVideo(el), []);

  function handleQuickVerify(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = quickCode.trim();
    if (!cleaned) {
      router.push("/scan");
      return;
    }
    router.push(`/scan?code=${encodeURIComponent(cleaned)}`);
  }

  return (
    <div className="min-h-screen bg-[#050505] text-[#f5f6fa] selection:bg-[#4955c9] selection:text-white">
      <div className="komb-film-grain pointer-events-none fixed inset-0 z-40 opacity-35" aria-hidden="true" />

      <header className="fixed inset-x-0 top-0 z-50 px-4 pt-4 sm:px-6">
        <div className="komb-glass komb-glass-strong mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 rounded-full px-3 sm:px-4">
          <Link href="/" className="flex h-9 items-center gap-2.5 rounded-full pl-1 pr-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#2f3a8f] text-white shadow-[0_0_20px_rgba(73,85,201,0.55)]">
              <KombMark className="h-3.5 w-auto" />
            </span>
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-white">Komb</span>
          </Link>

          <nav aria-label="Landing navigation" className="hidden items-center gap-1 md:flex">
            <a
              href="#products"
              className="rounded-full px-3.5 py-2 text-[13px] font-medium text-white/75 transition-colors hover:bg-white/5 hover:text-white"
            >
              Products
            </a>
            <a
              href="#engine"
              className="rounded-full px-3.5 py-2 text-[13px] font-medium text-white/75 transition-colors hover:bg-white/5 hover:text-white"
            >
              Verification
            </a>
            <Link
              href="/pharmacy"
              className="rounded-full px-3.5 py-2 text-[13px] font-medium text-white/75 transition-colors hover:bg-white/5 hover:text-white"
            >
              Stock intake
            </Link>
            <Link
              href="/alerts"
              className="rounded-full px-3.5 py-2 text-[13px] font-medium text-white/75 transition-colors hover:bg-white/5 hover:text-white"
            >
              Records
            </Link>
            <Link
              href="/radar"
              className="rounded-full px-3.5 py-2 text-[13px] font-medium text-white/75 transition-colors hover:bg-white/5 hover:text-white"
            >
              Radar
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/scan"
              data-testid="landing-nav-scan"
              className="komb-halo-btn h-9 px-4 text-[13px]"
            >
              <ScanLine className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Open scanner</span>
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white md:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" strokeWidth={1.5} /> : <Menu className="h-4 w-4" strokeWidth={1.5} />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="komb-glass komb-glass-strong mx-auto mt-2 max-w-6xl rounded-3xl p-3 md:hidden">
            <div className="grid grid-cols-2 gap-1.5 text-sm">
              <a
                href="#products"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-2xl px-3.5 py-2.5 font-medium text-white/85 hover:bg-white/10"
              >
                Products
              </a>
              <a
                href="#engine"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-2xl px-3.5 py-2.5 font-medium text-white/85 hover:bg-white/10"
              >
                Verification
              </a>
              <Link href="/pharmacy" className="rounded-2xl px-3.5 py-2.5 font-medium text-white/85 hover:bg-white/10">
                Stock intake
              </Link>
              <Link href="/alerts" className="rounded-2xl px-3.5 py-2.5 font-medium text-white/85 hover:bg-white/10">
                Records &amp; MAS
              </Link>
              <Link href="/radar" className="rounded-2xl px-3.5 py-2.5 font-medium text-white/85 hover:bg-white/10">
                Kwara radar
              </Link>
              <Link href="/review" className="rounded-2xl px-3.5 py-2.5 font-medium text-white/85 hover:bg-white/10">
                Review queue
              </Link>
            </div>
          </div>
        )}
      </header>

      <section className="relative flex min-h-[100svh] flex-col justify-between overflow-hidden bg-[#050505] pb-10 pt-28 sm:pb-12 sm:pt-32">
        <video
          ref={heroVideoRef}
          src={HERO_VIDEO_URL}
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          aria-hidden="true"
          className="komb-video-settle pointer-events-none absolute inset-0 h-full w-full object-cover object-center"
        />
        <div className="komb-hero-scrim pointer-events-none absolute inset-0" aria-hidden="true" />

        <div className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-5 text-center sm:px-8">
          <div className="komb-glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] font-medium tracking-[0.14em] text-white/85 uppercase motion-safe:animate-[komb-hero-in_650ms_var(--ease-out-expo)_both]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#9aa4ff] shadow-[0_0_8px_#9aa4ff]" />
            <span className="font-mono-tabular">NAFDAC · SON · GS1 · QR Shield</span>
          </div>

          <h1 className="mt-6 max-w-[14ch] text-[clamp(44px,6.4vw,86px)] font-semibold leading-[0.99] tracking-[-0.035em] text-balance text-white motion-safe:animate-[komb-hero-in_760ms_var(--ease-out-expo)_80ms_both]">
            Verify any product before you{" "}
            <span className="font-editorial font-normal italic text-[#b4bcff]">trust</span> it.
          </h1>

          <p className="mt-5 max-w-[50ch] text-[clamp(15px,1.35vw,18px)] leading-[1.58] text-pretty text-white/72 motion-safe:animate-[komb-hero-in_760ms_var(--ease-out-expo)_160ms_both]">
            Scan medicines, packaged foods, cosmetics, electronics, or barcodes. AI reads the label; deterministic
            code checks official alerts, GS1 math, SON marks, and spoofed QR domains.
          </p>

          <form
            onSubmit={handleQuickVerify}
            data-testid="landing-quick-form"
            className="komb-glass komb-glass-strong mt-8 flex w-full max-w-xl items-center gap-2 rounded-full p-1.5 pl-4 motion-safe:animate-[komb-hero-in_760ms_var(--ease-out-expo)_240ms_both]"
          >
            <Barcode className="h-4 w-4 shrink-0 text-[#9aa4ff]" strokeWidth={1.5} />
            <input
              type="text"
              data-testid="landing-quick-input"
              value={quickCode}
              onChange={(e) => setQuickCode(e.target.value)}
              placeholder="NAFDAC, barcode, SON, or QR"
              aria-label="Enter a NAFDAC number, EAN barcode, SON mark, or QR verification URL"
              className={`min-w-0 flex-1 bg-transparent py-2.5 text-[14px] text-white placeholder:text-white/50 outline-none ${
                quickCode ? "font-mono-tabular" : ""
              }`}
            />
            <button
              type="submit"
              data-testid="landing-quick-submit"
              className="komb-halo-btn h-10 shrink-0 px-5 text-[13px]"
            >
              <span>Verify</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </form>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-3 motion-safe:animate-[komb-hero-in_760ms_var(--ease-out-expo)_310ms_both]">
            <Link
              href="/scan"
              data-testid="landing-hero-cta"
              className="komb-glass inline-flex h-10 items-center gap-2 rounded-full px-5 text-[13px] font-medium text-white transition-transform hover:scale-[1.02]"
            >
              <ScanLine className="h-4 w-4 text-[#9aa4ff]" strokeWidth={1.5} />
              <span>Launch camera &amp; barcode scanner</span>
            </Link>
            <Link
              href="/pharmacy"
              className="inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[13px] font-medium text-white/70 transition-colors hover:text-white"
            >
              <span>Screen bulk delivery manifest</span>
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.5} />
            </Link>
          </div>
        </div>

        <div className="relative z-10 mx-auto mt-10 w-full max-w-5xl px-5 sm:px-8">
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 border-t border-white/10 pt-5 font-mono-tabular text-[11px] tracking-[0.06em] text-white/50 uppercase">
            <span>{catalog.counts.nafdac_alerts} verified NAFDAC alerts</span>
            <span className="hidden text-white/25 sm:inline">/</span>
            <span>{catalog.counts.blacklisted_manufacturers} blacklisted makers</span>
            <span className="hidden text-white/25 sm:inline">/</span>
            <span>6 product categories</span>
            <span className="hidden text-white/25 sm:inline">/</span>
            <span>{catalog.kwara_lgas.length} Kwara LGA radar zones</span>
          </div>
        </div>
      </section>

      <section id="products" className="relative z-10 border-t border-white/10 bg-[#050505] py-20 sm:py-28">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div>
              <p className="font-mono-tabular text-[11px] font-medium tracking-[0.16em] text-[#9aa4ff] uppercase">
                01 / Universal counterfeit defense
              </p>
              <h2 className="mt-3 max-w-[16ch] text-[clamp(30px,4vw,52px)] font-semibold leading-[1.04] tracking-[-0.03em] text-white">
                Every product counterfeiters{" "}
                <span className="font-editorial font-normal italic text-[#b4bcff]">target.</span>
              </h2>
            </div>
            <p className="max-w-md text-[14.5px] leading-relaxed text-white/65">
              Counterfeiting goes far beyond pharmacy shelves. Select any category to apply its exact regulatory
              syntax, barcode math, and physical seal checks.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {PRODUCT_CATEGORIES.map((cat) => {
              const Icon = CATEGORY_ICONS[cat.id];
              return (
                <Link
                  key={cat.id}
                  href={`/scan?category=${cat.id}`}
                  data-testid={`category-card-${cat.id}`}
                  className="komb-glass group flex min-h-[250px] flex-col justify-between rounded-[22px] p-6 transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[inset_0_1px_1px_rgba(180,188,255,0.28),0_16px_40px_-16px_rgba(73,85,201,0.35)]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <span className="komb-glass flex h-11 w-11 items-center justify-center rounded-xl text-[#b4bcff]">
                        <Icon className="h-5 w-5" strokeWidth={1.5} />
                      </span>
                      <span className="font-mono-tabular rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[10.5px] text-white/75">
                        {cat.regulator}
                      </span>
                    </div>

                    <h3 className="mt-6 text-[20px] font-semibold tracking-[-0.02em] text-white">
                      {cat.label}
                    </h3>
                    <p className="mt-2 text-[13.5px] leading-relaxed text-white/65">{cat.examples}</p>
                  </div>

                  <div className="mt-6 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
                    <span className="font-mono-tabular truncate text-[11px] text-white/48">{cat.identifiers}</span>
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition-transform duration-200 group-hover:translate-x-0.5 group-hover:bg-white group-hover:text-black">
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      <section id="engine" className="relative z-10 border-t border-white/10 bg-[#050505] py-20 sm:py-28">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-12 px-5 sm:px-8 lg:grid-cols-12 lg:items-start">
          <div className="space-y-6 lg:sticky lg:top-24 lg:col-span-5">
            <p className="font-mono-tabular text-[11px] font-medium tracking-[0.16em] text-[#9aa4ff] uppercase">
              02 / Deterministic architecture
            </p>
            <h2 className="text-[clamp(30px,3.8vw,48px)] font-semibold leading-[1.05] tracking-[-0.03em] text-white">
              AI reads the label. Plain code{" "}
              <span className="font-editorial font-normal italic text-[#b4bcff]">decides.</span>
            </h2>
            <p className="text-[14.5px] leading-relaxed text-white/68">
              The vision model never invents safety verdicts. Every stop or pause signal comes from inspectable
              records, Mod-10 checksums, and domain rules that even work offline.
            </p>

            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[22px] border border-white/10 bg-[#050505]">
              <video
                ref={engineVideoRef}
                src={ENGINE_VIDEO_URL}
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
                aria-hidden="true"
                className="komb-video-settle h-full w-full object-cover"
              />
              <div
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050505]/85 via-transparent to-[#050505]/30"
                aria-hidden="true"
              />
              <div className="absolute inset-x-4 bottom-4 flex items-center justify-between gap-2">
                <span className="font-mono-tabular rounded-full border border-white/15 bg-black/65 px-3 py-1 text-[10.5px] text-white/85 backdrop-blur-md">
                  LIVE BARCODE + VISION OCR
                </span>
                <span className="font-mono-tabular text-[11px] text-[#b4bcff]">5 LAYERS · &lt;5MS RULES</span>
              </div>
            </div>
          </div>

          <div className="komb-glass rounded-[24px] p-2 sm:p-4 lg:col-span-7">
            <ol className="divide-y divide-white/10">
              {ENGINE_LAYERS.map((layer) => (
                <li key={layer.index} className="flex gap-4 px-4 py-5 sm:gap-6 sm:px-5 sm:py-6">
                  <span className="font-mono-tabular pt-1 text-xs font-medium tracking-[0.14em] text-[#9aa4ff]">
                    {layer.index}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-[17px] font-semibold tracking-[-0.015em] text-white">{layer.title}</h3>
                    <p className="mt-1.5 text-[14px] leading-relaxed text-white/65">{layer.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section className="relative z-10 border-t border-white/10 bg-[#050505] py-20 sm:py-24">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Link
              href="/pharmacy"
              className="komb-glass group flex flex-col justify-between rounded-[22px] p-6 transition-transform duration-300 hover:-translate-y-1"
            >
              <div>
                <PackageCheck className="h-5 w-5 text-[#9aa4ff]" strokeWidth={1.5} />
                <h3 className="mt-4 text-lg font-semibold text-white">Wholesale &amp; Retail Stock Intake</h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-white/65">
                  Import up to 100 cartons via CSV to quarantine alerts, expired batches, and broken barcodes before
                  paying a supplier.
                </p>
              </div>
              <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-[#b4bcff]">
                Open stock intake <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" strokeWidth={1.5} />
              </span>
            </Link>

            <Link
              href="/alerts"
              className="komb-glass group flex flex-col justify-between rounded-[22px] p-6 transition-transform duration-300 hover:-translate-y-1"
            >
              <div>
                <ShieldCheck className="h-5 w-5 text-[#9aa4ff]" strokeWidth={1.5} />
                <h3 className="mt-4 text-lg font-semibold text-white">Official Records &amp; MAS Hub</h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-white/65">
                  Search {catalog.counts.nafdac_alerts} verified NAFDAC alerts, {catalog.counts.greenbook_records}{" "}
                  indexed Greenbook records, blacklisted makers, and all {catalog.counts.mas_vendors} MAS shortcodes.
                </p>
              </div>
              <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-[#b4bcff]">
                Browse records <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" strokeWidth={1.5} />
              </span>
            </Link>

            <Link
              href="/radar"
              className="komb-glass group flex flex-col justify-between rounded-[22px] p-6 transition-transform duration-300 hover:-translate-y-1"
            >
              <div>
                <Radio className="h-5 w-5 text-[#9aa4ff]" strokeWidth={1.5} />
                <h3 className="mt-4 text-lg font-semibold text-white">Kwara 48-Hour Outbreak Radar</h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-white/65">
                  Monitor active counterfeit clusters across all {catalog.kwara_lgas.length} Kwara State LGAs and
                  subscribe your pharmacy or clinic to local alerts.
                </p>
              </div>
              <span className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-[#b4bcff]">
                View live radar <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" strokeWidth={1.5} />
              </span>
            </Link>
          </div>

          <div className="komb-glass mt-10 flex flex-col items-start justify-between gap-6 rounded-[28px] px-6 py-10 sm:flex-row sm:items-center sm:px-10">
            <div>
              <p className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] tracking-[0.14em] text-[#9aa4ff] uppercase">
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
                Works online &amp; offline
              </p>
              <h2 className="mt-2 text-[clamp(24px,3vw,36px)] font-semibold tracking-[-0.025em] text-white">
                Got a product in your hand right now?
              </h2>
            </div>
            <Link href="/scan" className="komb-halo-btn h-12 shrink-0 px-7 text-[14px]">
              <ScanLine className="h-4 w-4" strokeWidth={1.75} />
              <span>Start instant check</span>
            </Link>
          </div>

          <footer className="mt-14 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 text-xs text-white/48 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#2f3a8f] text-white">
                <KombMark className="h-3 w-auto" />
              </span>
              <span className="font-medium text-white/80">Komb</span>
              <span>·</span>
              <span>AI reads packaging; deterministic code checks official records and GS1 math.</span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <Link href="/scan" className="inline-flex h-9 items-center rounded-lg px-2.5 hover:text-white">
                Scanner
              </Link>
              <Link href="/pharmacy" className="inline-flex h-9 items-center rounded-lg px-2.5 hover:text-white">
                Stock intake
              </Link>
              <Link href="/alerts" className="inline-flex h-9 items-center rounded-lg px-2.5 hover:text-white">
                Records
              </Link>
              <Link href="/radar" className="inline-flex h-9 items-center rounded-lg px-2.5 hover:text-white">
                Radar
              </Link>
              <Link href="/review" className="inline-flex h-9 items-center rounded-lg px-2.5 hover:text-white">
                Review
              </Link>
            </div>
          </footer>
        </div>
      </section>
    </div>
  );
}
