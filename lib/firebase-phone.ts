/**
 * Browser half of the "send by SMS" fallback (see lib/phone-otp.ts).
 * Firebase sends and checks the SMS; we only want its ID token as proof, so
 * nothing is persisted and the Firebase user is signed out straight after.
 * Imported dynamically, so the Firebase SDK loads only when someone asks
 * for an SMS.
 */

export const firebaseSmsEnabled = Boolean(
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
);

/**
 * Sends the SMS to `phone` (+91…) and resolves to a function that checks the
 * typed code and returns Firebase's ID token. `container` hosts the invisible
 * reCAPTCHA Firebase requires.
 */
export async function sendFirebaseSms(
  phone: string,
  container: HTMLElement
): Promise<(code: string) => Promise<string>> {
  const { initializeApp, getApps } = await import("firebase/app");
  const { getAuth, inMemoryPersistence, RecaptchaVerifier, setPersistence, signInWithPhoneNumber, signOut } =
    await import("firebase/auth");

  const app =
    getApps()[0] ??
    initializeApp({
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
      authDomain:
        process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ??
        `${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}.firebaseapp.com`,
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    });
  const auth = getAuth(app);
  await setPersistence(auth, inMemoryPersistence);
  auth.languageCode = "en";

  const verifier = new RecaptchaVerifier(auth, container, { size: "invisible" });
  try {
    const confirmation = await signInWithPhoneNumber(auth, phone, verifier);
    return async (code: string) => {
      const credential = await confirmation.confirm(code);
      const token = await credential.user.getIdToken();
      await signOut(auth);
      return token;
    };
  } finally {
    verifier.clear();
  }
}

/** Firebase error codes in plain words. */
export function firebaseSmsError(error: unknown): string {
  const code = (error as { code?: string })?.code ?? "";
  if (code.includes("invalid-verification-code")) return "That code is wrong. Check the SMS and try again.";
  if (code.includes("code-expired")) return "That code has expired. Request a new SMS.";
  if (code.includes("too-many-requests") || code.includes("quota-exceeded"))
    return "Too many SMS requests. Please wait a while, or use your email instead.";
  if (code.includes("invalid-phone-number")) return "That mobile number doesn't look right.";
  return "We couldn't send the SMS. Please try again, or use your email instead.";
}
