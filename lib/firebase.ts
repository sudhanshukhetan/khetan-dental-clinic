import { initializeApp, getApps, getApp, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  type Auth,
  type UserCredential,
} from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";

export const WA = "919101616156";
export const HOST_EMAIL = "dr.prachikhetan.bds18@gmail.com";

export function clean(v: unknown, max: number): string {
  return String(v ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .trim()
    .slice(0, max);
}

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const IS_FIREBASE_CONFIGURED = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId
);

let app: FirebaseApp | null = null;
let authInstance: Auth | null = null;
let dbInstance: Firestore | null = null;

if (IS_FIREBASE_CONFIGURED) {
  app = getApps().length ? getApp() : initializeApp(firebaseConfig);
  authInstance = getAuth(app);
  dbInstance = getFirestore(app);
}

export const auth = authInstance as Auth;
export const db = dbInstance as Firestore;
export const google = new GoogleAuthProvider();
google.setCustomParameters({ prompt: "select_account" });

const REDIRECT_FALLBACK_CODES = new Set([
  "auth/popup-blocked",
  "auth/operation-not-supported-in-this-environment",
]);

/** Sign in with Google, falling back to redirect when popups are blocked or unsupported. */
export async function signInWithGoogle(preferRedirect = false): Promise<UserCredential | null> {
  if (!IS_FIREBASE_CONFIGURED) {
    throw new Error("firebase_not_configured");
  }
  if (preferRedirect) {
    await signInWithRedirect(auth, google);
    return null;
  }
  try {
    return await signInWithPopup(auth, google);
  } catch (err: any) {
    if (REDIRECT_FALLBACK_CODES.has(err?.code)) {
      await signInWithRedirect(auth, google);
      return null;
    }
    throw err;
  }
}

export async function handleGoogleRedirect(): Promise<UserCredential | null> {
  if (!IS_FIREBASE_CONFIGURED) return null;
  return getRedirectResult(auth);
}

export function friendlyAuthError(err: any): string {
  const code = err?.code || err?.message || "";
  switch (code) {
    case "firebase_not_configured":
      return "Firebase is not configured yet. Add NEXT_PUBLIC_FIREBASE_* values in .env.local.";
    case "auth/configuration-not-found":
      return "Firebase Authentication is not enabled yet in Firebase Console. Open Firebase Console → Authentication → Get started → enable Google Sign-In.";
    case "auth/popup-closed-by-user":
      return "Sign-in was closed before finishing. Try again or use Redirect Sign-In.";
    case "auth/cancelled-popup-request":
      return "Sign-in request was cancelled. Please try again.";
    case "auth/unauthorized-domain":
      return "This domain is not authorized in Firebase Console → Authentication → Settings → Authorized domains.";
    case "auth/operation-not-allowed":
      return "Google sign-in provider is disabled in Firebase Console → Authentication → Sign-in method.";
    case "auth/network-request-failed":
      return "Network error while contacting Google Sign-In. Check your connection.";
    default:
      return code
        ? `Could not sign in with Google (${code}).`
        : "Could not sign in with Google. Please try again.";
  }
}
