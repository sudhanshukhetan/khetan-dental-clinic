"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import {
  auth,
  HOST_EMAIL,
  IS_FIREBASE_CONFIGURED,
  friendlyAuthError,
  handleGoogleRedirect,
  signInWithGoogle,
} from "@/lib/firebase";

const GoogleIcon = () => (
  <svg viewBox="0 0 24 24" className="size-3.5 shrink-0" aria-hidden>
    <path
      fill="#4285F4"
      d="M23.52 12.27c0-.85-.08-1.68-.22-2.48H12v4.69h6.46a5.52 5.52 0 0 1-2.4 3.62v3h3.88c2.27-2.09 3.58-5.17 3.58-8.83z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.71-4.95H1.28v3.1A12 12 0 0 0 12 24z"
    />
    <path
      fill="#FBBC05"
      d="M5.29 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.28a12 12 0 0 0 0 10.8l4.01-3.1z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.76 0 3.34.61 4.58 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.6l4.01 3.1C6.23 6.86 8.88 4.75 12 4.75z"
    />
  </svg>
);

export default function GoogleAuthButton({
  onUserChange,
}: {
  onUserChange?: (user: User | null) => void;
}) {
  const [user, setUser] = useState<User | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!IS_FIREBASE_CONFIGURED) return;
    handleGoogleRedirect().catch((err) => setNotice(friendlyAuthError(err)));
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      onUserChange?.(u);
    });
  }, [onUserChange]);

  async function handleSignIn() {
    setNotice("");
    if (!IS_FIREBASE_CONFIGURED) {
      setNotice(
        "To enable live Google Sign-In, add your Firebase keys to .env.local and enable Google in Firebase Console."
      );
      return;
    }
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setNotice(friendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  }

  if (user) {
    const firstName = user.displayName?.split(" ")[0] || user.email?.split("@")[0] || "Account";
    const isDoctor = user.email === HOST_EMAIL && user.emailVerified;
    return (
      <div className="flex items-center gap-2">
        {isDoctor && (
          <Link
            href="/admin"
            className="rounded-full bg-sage/70 px-3 py-1 text-xs font-medium hover:bg-sage transition"
          >
            Dashboard
          </Link>
        )}
        <button
          type="button"
          onClick={() => signOut(auth)}
          className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1 text-xs hover:border-brass transition"
          title={`Signed in as ${user.email}`}
        >
          <span className="size-4 rounded-full bg-brass text-white grid place-items-center text-[10px] font-semibold">
            {firstName[0]?.toUpperCase()}
          </span>
          <span>{firstName}</span>
          <span className="opacity-60">· Sign out</span>
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleSignIn}
        disabled={busy}
        className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1 text-xs font-medium hover:border-brass transition disabled:opacity-60"
      >
        <GoogleIcon />
        <span>{busy ? "Signing in…" : "Sign in"}</span>
      </button>
      {notice && (
        <div
          role="status"
          className="absolute right-0 top-9 z-30 w-64 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] leading-relaxed text-amber-950 shadow-md"
        >
          <div className="flex justify-between gap-2 items-start">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice("")}
              className="opacity-60 hover:opacity-100 font-bold"
              aria-label="Dismiss"
            >
              ×
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
