import { LeafMark } from "@/components/shared/leaf-mark";

/**
 * The shared shape behind 404, error and other dead ends.
 *
 * Guide §22 of the asset prompt: errors stay calm and botanical, never
 * aggressive. So this is the same arch used everywhere else with the sun
 * behind it — the page has gone wrong, the brand has not.
 */
export function StatusScreen({
  eyebrow,
  title,
  body,
  children,
}: {
  eyebrow: string;
  title: string;
  body: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="pn-container flex min-h-[65vh] max-w-lg flex-col items-center justify-center py-16 text-center">
      <div className="relative">
        <span aria-hidden className="pn-sun -top-4 -right-3 size-16" />
        <span className="pn-arch relative flex size-24 items-center justify-center bg-pn-sage-100 text-pn-green-700">
          <LeafMark className="size-9" strokeWidth={1.4} />
        </span>
      </div>

      <p className="pn-eyebrow mt-8 text-pn-green-700">{eyebrow}</p>
      <h1 className="mt-3">{title}</h1>
      <p className="mt-4 text-muted-foreground">{body}</p>

      {children && (
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          {children}
        </div>
      )}
    </div>
  );
}
