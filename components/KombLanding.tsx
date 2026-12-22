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
  const footerVideoRef = useCallback((el: HTMLVideoElement | null) => attachMotionVideo(el), []);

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

      <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-[#050505]/72 backdrop-blur-2xl">
        <div className="flex h-16 w-full items-center justify-between gap-3 px-5 sm:px-8 lg:px-12">
          <Link href="/" className="flex h-9 items-center gap-2.5 rounded-full">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2f3a8f] text-white shadow-[0_0_20px_rgba(73,85,201,0.55)]">
              <KombMark className="h-3.5 w-auto" />
            </span>
            <span className="text-[16px] font-semibold tracking-[-0.02em] text-white">Komb</span>
          </Link>

          <nav aria-label="Landing navigation" className="hidden items-center gap-1 md:flex">
            <a
              href="#products"
              className="rounded-full px-4 py-2 text-[13px] font-medium text-white/75 transition-colors hover:bg-white/5 hover:text-white"
            >
              Products
            </a>
            <a
              href="#engine"
              className="rounded-full px-4 py-2 text-[13px] font-medium text-white/75 transition-colors hover:bg-white/5 hover:text-white"
            >
              Verification
            </a>
            <Link
              href="/pharmacy"
              className="rounded-full px-4 py-2 text-[13px] font-medium text-white/75 transition-colors hover:bg-white/5 hover:text-white"
            >
              Stock intake
            </Link>
            <Link
              href="/alerts"
              className="rounded-full px-4 py-2 text-[13px] font-medium text-white/75 transition-colors hover:bg-white/5 hover:text-white"
            >
              Records
            </Link>
            <Link
              href="/radar"
              className="rounded-full px-4 py-2 text-[13px] font-medium text-white/75 transition-colors hover:bg-white/5 hover:text-white"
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
          <div className="w-full border-t border-white/10 bg-[#050505]/95 px-5 py-3 backdrop-blur-2xl md:hidden">
            <div className="grid grid-cols-2 gap-1.5 text-sm">
              <a
                href="#products"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-xl px-3.5 py-2.5 font-medium text-white/85 hover:bg-white/10"
              >
                Products
              </a>
              <a
                href="#engine"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-xl px-3.5 py-2.5 font-medium text-white/85 hover:bg-white/10"
              >
                Verification
              </a>
              <Link href="/pharmacy" className="rounded-xl px-3.5 py-2.5 font-medium text-white/85 hover:bg-white/10">
                Stock intake
              </Link>
              <Link href="/alerts" className="rounded-xl px-3.5 py-2.5 font-medium text-white/85 hover:bg-white/10">
                Records &amp; MAS
              </Link>
              <Link href="/radar" className="rounded-xl px-3.5 py-2.5 font-medium text-white/85 hover:bg-white/10">
                Kwara radar
              </Link>
              <Link href="/review" className="rounded-xl px-3.5 py-2.5 font-medium text-white/85 hover:bg-white/10">
                Review queue
              </Link>
            </div>
          </div>
        )}
      </header>

      <section className="relative flex min-h-[100svh] w-full flex-col justify-between overflow-hidden bg-[#050505] pb-0 pt-24 sm:pt-28">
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

        <div className="relative z-10 flex w-full flex-1 flex-col items-center justify-center px-5 py-12 text-center sm:px-8 lg:px-12">
          <div className="komb-glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] font-medium tracking-[0.14em] text-white/85 uppercase motion-safe:animate-[komb-hero-in_650ms_var(--ease-out-expo)_both]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#9aa4ff] shadow-[0_0_8px_#9aa4ff]" />
            <span className="font-mono-tabular">NAFDAC · SON · GS1 · QR Shield</span>
          </div>

          <h1 className="mt-6 max-w-[14ch] text-[clamp(44px,6.8vw,96px)] font-semibold leading-[0.98] tracking-[-0.035em] text-balance text-white motion-safe:animate-[komb-hero-in_760ms_var(--ease-out-expo)_80ms_both]">
            Verify any product before you{" "}
            <span className="font-editorial font-normal italic text-[#b4bcff]">trust</span> it.
          </h1>

          <p className="mt-5 max-w-[52ch] text-[clamp(15px,1.35vw,19px)] leading-[1.58] text-pretty text-white/72 motion-safe:animate-[komb-hero-in_760ms_var(--ease-out-expo)_160ms_both]">
            Scan medicines, packaged foods, cosmetics, electronics, or barcodes. AI reads the label; deterministic
            code checks official alerts, GS1 math, SON marks, and spoofed QR domains.
          </p>

          <form
            onSubmit={handleQuickVerify}
            data-testid="landing-quick-form"
            className="komb-glass komb-glass-strong mt-8 flex w-full max-w-2xl items-center gap-2 rounded-full p-1.5 pl-4 motion-safe:animate-[komb-hero-in_760ms_var(--ease-out-expo)_240ms_both]"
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

        <div className="relative z-10 w-full border-t border-white/10 bg-[#050505]/55 backdrop-blur-md">
          <div className="flex w-full flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4 font-mono-tabular text-[11px] tracking-[0.06em] text-white/55 uppercase sm:px-8 lg:px-12">
            <span>{catalog.counts.nafdac_alerts} verified NAFDAC alerts</span>
            <span>{catalog.counts.blacklisted_manufacturers} blacklisted makers</span>
            <span>6 product categories</span>
            <span>{catalog.kwara_lgas.length} Kwara LGA radar zones</span>
          </div>
        </div>
      </section>

      <section id="products" className="relative z-10 w-full border-t border-white/10 bg-[#050505] py-20 sm:py-24">
        <div className="w-full px-5 sm:px-8 lg:px-12">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div>
              <p className="font-mono-tabular text-[11px] font-medium tracking-[0.16em] text-[#9aa4ff] uppercase">
                01 / Universal counterfeit defense
              </p>
              <h2 className="mt-3 max-w-[16ch] text-[clamp(30px,4vw,54px)] font-semibold leading-[1.04] tracking-[-0.03em] text-white">
                Every product counterfeiters{" "}
                <span className="font-editorial font-normal italic text-[#b4bcff]">target.</span>
              </h2>
            </div>
            <p className="max-w-lg text-[14.5px] leading-relaxed text-white/65">
              Counterfeiting goes far beyond pharmacy shelves. Select any category to apply its exact regulatory
              syntax, barcode math, and physical seal checks.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {PRODUCT_CATEGORIES.map((cat) => {
              const Icon = CATEGORY_ICONS[cat.id];
              return (
                <Link
                  key={cat.id}
                  href={`/scan?category=${cat.id}`}
                  data-testid={`category-card-${cat.id}`}
                  className="komb-glass group flex min-h-[250px] flex-col justify-between rounded-[20px] p-6 transition-[transform,box-shadow] duration-300 hover:-translate-y-1 hover:shadow-[inset_0_1px_1px_rgba(180,188,255,0.28),0_16px_40px_-16px_rgba(73,85,201,0.35)]"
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

      <section id="engine" className="relative z-10 w-full border-t border-white/10 bg-[#050505] py-20 sm:py-24">
        <div className="grid w-full grid-cols-1 gap-10 px-5 sm:px-8 lg:grid-cols-12 lg:items-start lg:px-12">
          <div className="space-y-6 lg:sticky lg:top-24 lg:col-span-5">
            <p className="font-mono-tabular text-[11px] font-medium tracking-[0.16em] text-[#9aa4ff] uppercase">
              02 / Deterministic architecture
            </p>
            <h2 className="text-[clamp(30px,3.8vw,50px)] font-semibold leading-[1.05] tracking-[-0.03em] text-white">
              AI reads the label. Plain code{" "}
              <span className="font-editorial font-normal italic text-[#b4bcff]">decides.</span>
            </h2>
            <p className="max-w-xl text-[14.5px] leading-relaxed text-white/68">
              The vision model never invents safety verdicts. Every stop or pause signal comes from inspectable
              records, Mod-10 checksums, and domain rules that even work offline.
            </p>

            <div className="relative aspect-[16/10] w-full overflow-hidden rounded-[20px] border border-white/10 bg-[#050505]">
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

          <div className="komb-glass rounded-[22px] p-2 sm:p-4 lg:col-span-7">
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

      <section className="relative z-10 w-full border-t border-white/10 bg-[#050505] py-20 sm:py-24">
        <div className="w-full px-5 sm:px-8 lg:px-12">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <Link
              href="/pharmacy"
              className="komb-glass group flex flex-col justify-between rounded-[20px] p-6 transition-transform duration-300 hover:-translate-y-1"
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
              className="komb-glass group flex flex-col justify-between rounded-[20px] p-6 transition-transform duration-300 hover:-translate-y-1"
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
              className="komb-glass group flex flex-col justify-between rounded-[20px] p-6 transition-transform duration-300 hover:-translate-y-1"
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
        </div>
      </section>

      <footer className="relative z-10 w-full overflow-hidden border-t border-white/10 bg-[#050505]">
        <video
          ref={footerVideoRef}
          src={HERO_VIDEO_URL}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-hidden="true"
          className="komb-video-settle pointer-events-none absolute inset-0 h-full w-full -scale-y-100 object-cover object-bottom opacity-60 brightness-75"
        />
        <div className="komb-footer-scrim pointer-events-none absolute inset-0" aria-hidden="true" />

        <div className="relative z-10 w-full">
          <div className="grid w-full grid-cols-1 gap-8 px-5 py-16 sm:px-8 lg:grid-cols-12 lg:items-end lg:px-12 lg:py-20">
            <div className="lg:col-span-7">
              <div className="komb-glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 font-mono-tabular text-[11px] tracking-[0.14em] text-white/80 uppercase">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                <span>Works online &amp; offline · Zero account required</span>
              </div>
              <h2 className="mt-5 max-w-[16ch] text-[clamp(32px,4.4vw,62px)] font-semibold leading-[1.01] tracking-[-0.035em] text-white">
                Check what is in your hand before you{" "}
                <span className="font-editorial font-normal italic text-[#b4bcff]">buy</span> it.
              </h2>
            </div>

            <div className="flex flex-col items-start gap-4 lg:col-span-5 lg:items-end">
              <div className="flex flex-wrap items-center gap-3">
                <Link href="/scan" className="komb-halo-btn h-12 px-7 text-[14px]">
                  <ScanLine className="h-4 w-4" strokeWidth={1.75} />
                  <span>Launch live scanner</span>
                </Link>
                <Link
                  href="/pharmacy"
                  className="komb-glass inline-flex h-12 items-center gap-2 rounded-full px-6 text-[13.5px] font-medium text-white transition-transform hover:scale-[1.02]"
                >
                  <span>Screen stock manifest</span>
                  <ArrowUpRight className="h-4 w-4 text-[#9aa4ff]" strokeWidth={1.5} />
                </Link>
              </div>
              <p className="font-mono-tabular text-[11.5px] text-white/55 lg:text-right">
                NAFDAC Toll-Free:{" "}
                <a href={`tel:${catalog.nafdac_contacts.complaints_toll_free}`} className="text-white/85 underline-offset-4 hover:underline">
                  {catalog.nafdac_contacts.complaints_toll_free}
                </a>{" "}
                · Adverse reaction SMS:{" "}
                <span className="text-white/85">PRASCOR {catalog.nafdac_contacts.adr_sms_shortcode}</span>
              </p>
            </div>
          </div>

          <div className="grid w-full grid-cols-1 divide-y divide-white/10 border-y border-white/10 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-12">
            <div className="flex flex-col justify-between gap-6 px-5 py-8 sm:border-b sm:border-r sm:border-white/10 sm:px-8 lg:col-span-4 lg:border-b-0 lg:px-12">
              <div>
                <Link href="/" className="inline-flex h-9 items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#2f3a8f] text-white shadow-[0_0_20px_rgba(73,85,201,0.55)]">
                    <KombMark className="h-3.5 w-auto" />
                  </span>
                  <span className="text-[17px] font-semibold tracking-[-0.02em] text-white">Komb</span>
                </Link>
                <p className="mt-4 max-w-sm text-[13.5px] leading-relaxed text-white/62">
                  AI reads packaging labels, barcodes, and QR links. Deterministic code checks official NAFDAC
                  alerts, Greenbook records, SON certification syntax, and GS1 check digits.
                </p>
              </div>
              <p className="font-mono-tabular text-[11px] uppercase tracking-[0.12em] text-white/42">
                Never certifies chemical purity · Built for Nigeria
              </p>
            </div>

            <div className="px-5 py-8 sm:border-b sm:border-white/10 sm:px-8 lg:col-span-3 lg:border-b-0 lg:border-r lg:border-white/10">
              <p className="font-mono-tabular text-[11px] font-medium tracking-[0.16em] text-[#9aa4ff] uppercase">
                Scannable categories
              </p>
              <ul className="mt-4 space-y-1 text-[13.5px] text-white/70">
                {PRODUCT_CATEGORIES.map((cat) => (
                  <li key={cat.id}>
                    <Link
                      href={`/scan?category=${cat.id}`}
                      className="inline-flex h-9 items-center gap-2 transition-colors hover:text-white"
                    >
                      <span>{cat.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="px-5 py-8 sm:border-r sm:border-white/10 sm:px-8 lg:col-span-2">
              <p className="font-mono-tabular text-[11px] font-medium tracking-[0.16em] text-[#9aa4ff] uppercase">
                Platform
              </p>
              <ul className="mt-4 space-y-1 text-[13.5px] text-white/70">
                <li>
                  <Link href="/scan" className="inline-flex h-9 items-center transition-colors hover:text-white">
                    Live scanner
                  </Link>
                </li>
                <li>
                  <Link href="/pharmacy" className="inline-flex h-9 items-center transition-colors hover:text-white">
                    Bulk stock intake
                  </Link>
                </li>
                <li>
                  <Link href="/alerts" className="inline-flex h-9 items-center transition-colors hover:text-white">
                    Records &amp; MAS hub
                  </Link>
                </li>
                <li>
                  <Link href="/radar" className="inline-flex h-9 items-center transition-colors hover:text-white">
                    Kwara 48h radar
                  </Link>
                </li>
                <li>
                  <Link href="/review" className="inline-flex h-9 items-center transition-colors hover:text-white">
                    Human review queue
                  </Link>
                </li>
              </ul>
            </div>

            <div className="px-5 py-8 sm:px-8 lg:col-span-3 lg:pr-12">
              <p className="font-mono-tabular text-[11px] font-medium tracking-[0.16em] text-[#9aa4ff] uppercase">
                Official sources
              </p>
              <ul className="mt-4 space-y-1 text-[13.5px] text-white/70">
                <li>
                  <a
                    href={catalog.nafdac_contacts.greenbook_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 transition-colors hover:text-white"
                  >
                    <span>NAFDAC Greenbook</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-white/40" strokeWidth={1.5} />
                  </a>
                </li>
                <li>
                  <a
                    href="https://nafdac.gov.ng/category/recalls-and-alerts/"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 transition-colors hover:text-white"
                  >
                    <span>NAFDAC Recalls &amp; Alerts</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-white/40" strokeWidth={1.5} />
                  </a>
                </li>
                <li>
                  <a
                    href="https://son.gov.ng/"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 transition-colors hover:text-white"
                  >
                    <span>SON MANCAP / SONCAP</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-white/40" strokeWidth={1.5} />
                  </a>
                </li>
                <li>
                  <a
                    href={catalog.nafdac_contacts.med_safety_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 transition-colors hover:text-white"
                  >
                    <span>Med Safety App</span>
                    <ArrowUpRight className="h-3.5 w-3.5 text-white/40" strokeWidth={1.5} />
                  </a>
                </li>
                <li>
                  <a
                    href={`mailto:${catalog.nafdac_contacts.sf_alert_email}`}
                    className="font-mono-tabular inline-flex h-9 items-center text-[12.5px] text-white/75 transition-colors hover:text-white"
                  >
                    {catalog.nafdac_contacts.sf_alert_email}
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="relative w-full overflow-hidden px-3 pt-4 sm:px-6 lg:px-10">
            <div
              aria-hidden="true"
              className="komb-footer-wordmark pointer-events-none select-none text-center font-bold uppercase leading-[0.82] tracking-[-0.055em]"
              style={{ fontSize: "clamp(84px, 24.5vw, 370px)" }}
            >
              KOMB
            </div>
          </div>

          <div className="flex w-full flex-col items-start justify-between gap-2 border-t border-white/10 px-5 py-4 font-mono-tabular text-[11px] tracking-[0.08em] text-white/45 uppercase sm:flex-row sm:items-center sm:px-8 lg:px-12">
            <span>Komb Verification · Kwara State, Nigeria</span>
            <span>Dataset {catalog.dataset_version} · {catalog.counts.nafdac_alerts} alerts · {catalog.counts.greenbook_records} Greenbook records</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
