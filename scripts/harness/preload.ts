/**
 * Loaded before every test file (see bunfig.toml).
 *
 * `server-only` is a marker package Next resolves itself — it is not in
 * node_modules, so any module importing it ("Cannot find package 'server-only'")
 * cannot be imported by a plain bun process at all. That covers
 * lib/inventory-reservation.ts, lib/loyalty.ts, lib/gift-cards.ts,
 * lib/bundles.ts and lib/plant-care.ts: exactly the stateful money-and-stock
 * logic most worth testing directly.
 *
 * Stubbing it to an empty module is safe here because the guarantee the marker
 * exists to provide — "this never reaches the browser bundle" — is enforced at
 * build time by Next, not at runtime, and these tests are a server-side process
 * by definition. It changes nothing about how the app itself builds or runs.
 *
 * This does NOT stub `next/headers` or auth: anything needing a request context
 * is still driven over HTTP, because faking a session in-process would test a
 * fiction rather than the real guard path.
 */

import { mock } from "bun:test";

mock.module("server-only", () => ({}));
