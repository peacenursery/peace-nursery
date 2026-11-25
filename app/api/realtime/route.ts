import { auth } from "@/lib/auth";
import { subscribe } from "@/lib/realtime";

/**
 * The signed-in user's nudges as Server-Sent Events (lib/realtime.ts).
 * Only ever their own: the user comes from the session, never the URL.
 * Events: `support`, `notification`, each with no data. A comment line every
 * 25 s keeps proxies from closing an idle stream; EventSource reconnects by
 * itself if it drops.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await auth();
  if (!session) return new Response(null, { status: 401 });

  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    async start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          cleanup();
        }
      };
      let unsubscribe: () => void;
      try {
        unsubscribe = await subscribe(session.user.id, (kind) => send(`event: ${kind}\ndata: {}\n\n`));
      } catch {
        controller.close();
        return;
      }
      const ping = setInterval(() => send(": ping\n\n"), 25_000);
      cleanup = () => {
        clearInterval(ping);
        unsubscribe();
        cleanup = () => {};
      };
      request.signal.addEventListener("abort", () => {
        cleanup();
        try {
          controller.close();
        } catch {}
      });
      send("retry: 3000\n: connected\n\n");
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
