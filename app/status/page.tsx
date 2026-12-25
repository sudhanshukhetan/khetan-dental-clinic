"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import GoogleAuthButton from "@/components/GoogleAuthButton";
import PatientInbox from "@/components/PatientInbox";
import SiteFooter from "@/components/SiteFooter";

export default function StatusPage() {
  const [user, setUser] = useState<User | null>(null);
  const [initialId, setInitialId] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get("id");
    if (id) setInitialId(id);
  }, []);

  return (
    <>
    <main className="max-w-3xl mx-auto px-4 sm:px-5 py-7 pb-16 space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <Link href="/" className="pill !py-1.5 !px-4 !text-xs">
          ← Khetan Dental Care
        </Link>
        <div className="flex items-center gap-2">
          <GoogleAuthButton onUserChange={setUser} />
          <Link href="/#book" className="cta !py-1.5 !px-4 !text-xs">
            Book appointment
          </Link>
        </div>
      </div>

      <PatientInbox user={user} initialId={initialId} />
    </main>
    <SiteFooter />
    </>
  );
}
