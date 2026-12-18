/**
 * Komb mark — Barcode K, "Bold bars".
 * Same geometry as scripts/generate-brand-assets.mjs; it takes its colour from `currentColor`.
 */
export function KombMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 44.5 48"
      className={className}
      fill="currentColor"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <rect x="0" y="0" width="9" height="48" />
      <rect x="12.75" y="0" width="3.5" height="48" />
      <rect x="20.5" y="16" width="6" height="16" />
      <rect x="29.5" y="6" width="6" height="13" />
      <rect x="29.5" y="29" width="6" height="13" />
      <rect x="38.5" y="0" width="6" height="10" />
      <rect x="38.5" y="38" width="6" height="10" />
    </svg>
  );
}
