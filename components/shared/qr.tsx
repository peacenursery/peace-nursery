import { renderSVG } from "uqr";

/** A QR code drawn as SVG. The markup is only squares made from `value`, never `value` itself. */
export function Qr({ value, label, className }: { value: string; label: string; className?: string }) {
  return <div role="img" aria-label={label} className={className} dangerouslySetInnerHTML={{ __html: renderSVG(value, { border: 2, ecc: "M" }) }} />;
}
