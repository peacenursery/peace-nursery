"use client";
import { errorReference } from "@/lib/user-error";

/**
 * Last resort: this replaces the root layout, so none of the theme, the fonts
 * or any component is available here. Everything is inline, and the palette is
 * written out by hand rather than through tokens that will not have loaded.
 *
 * Keep it small and dependency-free — this file runs precisely when everything
 * else has failed.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "2rem",
          background: "#F8F5ED",
          color: "#202722",
          fontFamily:
            "'Plus Jakarta Sans', ui-sans-serif, system-ui, sans-serif",
        }}
      >
        <main style={{ maxWidth: "26rem", textAlign: "center" }}>
          <div
            style={{
              width: "4rem",
              height: "4rem",
              margin: "0 auto",
              borderRadius: "50% 50% 1rem 1rem / 34% 34% 1rem 1rem",
              background: "#EAF1E7",
            }}
            aria-hidden
          />
          <h1
            style={{
              margin: "1.5rem 0 0",
              fontSize: "1.75rem",
              lineHeight: 1.15,
              fontWeight: 600,
            }}
          >
            Peace Nursery is having a moment
          </h1>
          <p style={{ margin: "0.75rem 0 0", color: "#6E6A62" }}>
            Something broke badly enough that we could not draw the page.
            Reloading is worth a try.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: "1.5rem",
              minHeight: "2.75rem",
              padding: "0 1.25rem",
              borderRadius: "0.75rem",
              border: "none",
              background: "#245C45",
              color: "#FFFFFF",
              font: "inherit",
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            Reload
          </button>
          {errorReference(error) && (
            <p style={{ marginTop: "1.5rem", fontSize: "0.75rem", color: "#6E6A62" }}>
              Reference {errorReference(error)}
            </p>
          )}
        </main>
      </body>
    </html>
  );
}
