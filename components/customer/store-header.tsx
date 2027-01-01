import { MapPin, Store } from "lucide-react";

/**
 * The top of a nursery's store page: banner, logo, name, where it is. Shared
 * by the store page and the outlet's profile form preview. `meta` adds the
 * store page's live extras (rating, how long on Peace Nursery).
 */
export function StoreHeader({
  name,
  logo,
  banner,
  own,
  city,
  state,
  meta,
  preview = false,
}: {
  name: string;
  logo: string | null;
  banner: string | null;
  own: boolean;
  city: string;
  state: string;
  meta?: React.ReactNode;
  /** Shown inside another page (the shop's profile form), whose own title is the h1. */
  preview?: boolean;
}) {
  const Title = preview ? "h2" : "h1";
  return (
    <section className="relative isolate overflow-hidden bg-pn-sage-100">
      {banner && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={banner} alt="" className="absolute inset-0 -z-10 size-full object-cover opacity-30" />
      )}
      <div className="pn-container flex flex-col gap-4 py-10 sm:flex-row sm:items-center">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="" className="size-20 shrink-0 rounded-full bg-pn-ivory object-cover ring-4 ring-pn-neutral-0" />
        ) : (
          <span className="flex size-20 shrink-0 items-center justify-center rounded-full bg-pn-ivory ring-4 ring-pn-neutral-0">
            <Store className="size-8 text-pn-green-700" aria-hidden />
          </span>
        )}
        <div className="min-w-0">
          <p className="pn-eyebrow text-pn-green-700">{own ? "Peace Nursery's own nursery" : "Partner nursery"}</p>
          <Title className={preview ? "mt-1 text-3xl" : "mt-1"}>{name}</Title>
          <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-4" aria-hidden />
              {city}, {state}
            </span>
            {meta}
          </p>
        </div>
      </div>
    </section>
  );
}
