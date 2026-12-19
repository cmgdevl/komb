import { KombMark } from "@/components/KombMark";

/**
 * The scanner lens: the Barcode K inside a ticked bezel, like the window of a barcode reader.
 * While a pack is being read (`active`), a scan line sweeps across the bars. Decorative only.
 */
export function KombLens({ active = false, className = "" }: { active?: boolean; className?: string }) {
  return (
    <div className={`relative aspect-square w-full ${className}`} aria-hidden="true">
      <div className="komb-lens-light absolute -inset-1/4" />
      <svg viewBox="0 0 200 200" fill="none" className="absolute inset-0 h-full w-full text-ink">
        <circle cx="100" cy="100" r="97" stroke="currentColor" strokeOpacity="0.08" />
        <circle
          cx="100"
          cy="100"
          r="86"
          stroke="currentColor"
          strokeOpacity="0.22"
          strokeWidth="5"
          strokeDasharray="1.2 6.3"
        />
        <circle cx="100" cy="100" r="74" stroke="currentColor" strokeOpacity="0.1" />
      </svg>
      <div className="absolute inset-[24%] overflow-hidden rounded-full border border-line bg-card shadow-float">
        <div className="flex h-full w-full items-center justify-center">
          <KombMark className="h-[44%] w-auto text-brand" />
        </div>
        {active && (
          <div className="absolute inset-0 motion-safe:animate-scan">
            <div className="absolute inset-x-[14%] top-1/2 h-0.5 rounded-full bg-brand" />
          </div>
        )}
      </div>
    </div>
  );
}
