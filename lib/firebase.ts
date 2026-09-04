"use client";

import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import { getFirestore, type Firestore } from "firebase/firestore";

/**
 * Firebase client, used ONLY as a realtime delivery channel for support chat.
 *
 * Postgres is the source of truth for tickets and messages (see SupportTicket
 * / SupportMessage in prisma/schema.prisma, and docs/Features_V2.md §2 which
 * is explicit that Firebase must not become the commerce database). Firestore
 * carries a mirror of the message stream so an open conversation updates
 * without polling; if it is unconfigured or unreachable, chat still works
 * because every read and write goes through server actions regardless.
 *
 * These values are public by design — a Firebase web config is shipped to
 * every browser, and access control comes from Firestore security rules, not
 * from hiding this. They live in env vars rather than inline so the project
 * can be swapped without touching code.
 *
 * KNOWN LIMITATION: without a Firebase service account we cannot mint custom
 * tokens, so Firestore has no way to identify our NextAuth users. Rules can
 * therefore only be "open" or "closed", not per-user. Until a service account
 * exists, the realtime mirror carries no message bodies — only a change
 * counter that tells the client to refetch from the authenticated server
 * action. See docs/firestore.rules.
 */
const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  databaseURL: process.env.NEXT_PUBLIC_FIREBASE_DATABASE_URL,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export function isFirebaseConfigured(): boolean {
  return Boolean(firebaseConfig.apiKey && firebaseConfig.projectId);
}

let app: FirebaseApp | null = null;
let db: Firestore | null = null;

/** The initialised app, for callers that need messaging rather than Firestore. */
export function getFirebaseApp(): FirebaseApp | null {
  if (!isFirebaseConfigured()) return null;
  try {
    app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    return app;
  } catch (error) {
    console.warn("[firebase] init failed", error);
    return null;
  }
}

/**
 * Returns null when Firebase is not configured, so every caller has to handle
 * the unconfigured case — which is also the fallback path when the realtime
 * mirror is unavailable.
 */
export function getFirestoreClient(): Firestore | null {
  if (!isFirebaseConfigured()) return null;

  try {
    app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    if (!db) db = getFirestore(app);
    return db;
  } catch (error) {
    console.warn("[firebase] init failed; chat falls back to polling", error);
    return null;
  }
}
