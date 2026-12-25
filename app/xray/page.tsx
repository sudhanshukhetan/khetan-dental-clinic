"use client";

import Link from "next/link";
import XrayAnalyzer from "@/components/XrayAnalyzer";

export default function XrayPage() {
  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-5 py-7 pb-16 overflow-x-hidden">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <Link href="/" className="pill !py-1.5 !px-4 !text-xs">
          ← Khetan Dental Care
        </Link>
        <div className="flex gap-2">
          <Link href="/teeth" className="pill !py-1.5 !px-4 !text-xs">
            3D Teeth Guide
          </Link>
          <Link href="/#book" className="cta !py-1.5 !px-4 !text-xs">
            Book appointment
          </Link>
        </div>
      </div>

      <header className="text-center my-7 max-w-2xl mx-auto">
        <p className="text-brass tracking-widest text-xs uppercase font-medium">
          Groq Vision AI · Patients &amp; Doctors
        </p>
        <h1 className="font-display text-4xl sm:text-5xl font-semibold mt-2">
          AI Dental X-Ray Checker
        </h1>
        <p className="mt-2 text-sm sm:text-base opacity-80">
          Upload a clear photo of a dental X-ray (OPG, IOPA, or bitewing). Get an
          instant plain-language explanation for the <b>patient</b> and structured
          clinical notes for the <b>doctor</b>.
        </p>
      </header>

      <XrayAnalyzer defaultView="both" />
    </main>
  );
}
