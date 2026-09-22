/**
 * Deciding whether a page actually rendered.
 *
 * HTTP status alone lies: a route can return 200 while showing an error
 * boundary, and /shop/[slug] returns 200 for a product that does not exist.
 *
 * Searching the HTML for boundary text lies harder. The not-found boundary's
 * markup is serialised into the RSC payload of EVERY page, inside
 * `self.__next_f.push([1,"…"])`, so a substring check for it matches on "/",
 * "/shop", "/cart" — everything. Measured: 100% false positives.
 *
 * What works is decoding those flight chunks back into a string and looking for
 * error rows (`:E{…}`). Next tags them with digests we can key off:
 * NEXT_HTTP_ERROR_FALLBACK for notFound()/forbidden()
 * (http-access-fallback.js:41) and NEXT_REDIRECT for redirect()
 * (redirect-error.js:24). Anything else with an `E` row is a genuine crash.
 */

import { pnFetch, type FetchOpts } from "./net";

const FLIGHT_RE = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g;
const SCRIPT_RE = /<script\b[^>]*>[\s\S]*?<\/script>/g;

/** Concatenated RSC payload — where the truth about errors lives. */
export function decodeFlight(html: string): string {
  let out = "";
  let m: RegExpExecArray | null;
  FLIGHT_RE.lastIndex = 0;
  while ((m = FLIGHT_RE.exec(html))) {
    try {
      out += JSON.parse(m[1]!) as string;
    } catch {
      /* truncated chunk mid-stream; skip */
    }
  }
  return out;
}

/** HTML with scripts removed — safe to make content assertions against. */
export function visibleHtml(html: string): string {
  return html.replace(SCRIPT_RE, "");
}

export type Verdict =
  | { kind: "ok" }
  | { kind: "redirect"; to: string }
  | { kind: "not-found"; softened: boolean }
  | { kind: "error"; name: string; message: string; digest: string };

export type RenderResult = Verdict & {
  url: string;
  status: number;
  html: string;
  /** Scripts stripped. Empty for redirects. */
  visible: string;
};

export async function renderCheck(url: string, opts: FetchOpts = {}): Promise<RenderResult> {
  const res = await pnFetch(url, opts);
  const status = res.status;

  if (status >= 300 && status < 400) {
    // A server-component redirect() that runs before streaming starts surfaces
    // here as a 307 with a Location header.
    return { kind: "redirect", to: res.headers.get("location") ?? "", url, status, html: "", visible: "" };
  }

  const html = await res.text();
  const flight = decodeFlight(html);
  const visible = visibleHtml(html);

  for (const row of flight.matchAll(/:E(\{[\s\S]*?\})\n/g)) {
    let e: { name?: string; message?: string; digest?: string };
    try {
      e = JSON.parse(row[1]!);
    } catch {
      continue;
    }
    const digest = String(e.digest ?? "");

    if (digest.startsWith("NEXT_REDIRECT")) {
      // redirect() reached after the response began streaming — same intent,
      // different wire shape.
      return { kind: "redirect", to: digest.split(";")[2] ?? "", url, status, html, visible };
    }

    if (digest.startsWith("NEXT_HTTP_ERROR_FALLBACK")) {
      // `softened` means the not-found UI rendered but the status line still
      // said 200 — a soft 404, which search engines index as a live page.
      return { kind: "not-found", softened: status === 200, url, status, html, visible };
    }

    return {
      kind: "error",
      name: e.name ?? "Error",
      message: e.message ?? "",
      digest,
      url,
      status,
      html,
      visible,
    };
  }

  // The top-level error shell, when the failure escaped every boundary.
  if (/id="__next_error__"/.test(visible)) {
    const msg = /data-next-error-message="([^"]*)"/.exec(visible);
    return {
      kind: "error",
      name: "RenderShell",
      message: msg?.[1] ?? "(no message)",
      digest: "",
      url,
      status,
      html,
      visible,
    };
  }

  return { kind: "ok", url, status, html, visible };
}

/** One-line failure text, self-contained enough to triage from the log alone. */
export function explain(r: RenderResult): string {
  switch (r.kind) {
    case "ok":
      return `${r.url} -> ${r.status} ok`;
    case "redirect":
      return `${r.url} -> ${r.status} redirect to ${r.to}`;
    case "not-found":
      return `${r.url} -> notFound()${r.softened ? ` but HTTP ${r.status} (SOFT 404)` : ` (${r.status})`}`;
    case "error":
      return `${r.url} -> ${r.status} ${r.name}: ${r.message.slice(0, 300)}${r.digest ? ` [digest ${r.digest}]` : ""}`;
  }
}

/**
 * Rough check that a page rendered content rather than an empty shell. Tuned
 * low on purpose — this catches "the body is blank", not "the copy changed".
 */
export function hasContent(r: RenderResult, min = 500): boolean {
  const text = r.visible.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return text.length >= min;
}
