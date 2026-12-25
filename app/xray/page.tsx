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
          Educational AI screening · Not a diagnosis
        </p>
        <h1 className="font-display text-4xl sm:text-5xl font-semibold mt-2">
          AI Dental X-Ray Checker
        </h1>
        <p className="mt-2 text-sm sm:text-base opacity-80">
          Upload a clear photo of a dental X-ray (OPG, IOPA, or bitewing) for a
          plain-language explanation of what may be visible. Always confirm with
          Dr. Prachi in person — this tool cannot diagnose or rule out problems.
        </p>
      </header>

      <XrayAnalyzer defaultView="patient" />
      <div className="card p-5 mt-6 text-center space-y-2">
        <p className="font-display text-2xl font-semibold">Want Dr. Prachi to see your X-ray?</p>
        <p className="text-sm opacity-80">
          Khetan Dental Care, Raha New Chariali, Near Assam Gramin Vikas Bank,
          Raha, Nagaon, Assam 782103. Open all days, 10:00 AM – 7:00 PM.
        </p>
        <div className="flex flex-wrap justify-center gap-2 pt-1">
          <Link href="/#book" className="cta !py-2 !px-4 !text-xs">Book appointment</Link>
          <a href="https://wa.me/919387601866?text=Hello%20Khetan%20Dental%20Care%2C%20I%20would%20like%20Dr.%20Prachi%20to%20review%20my%20dental%20X-ray." target="_blank" rel="noopener noreferrer" className="pill !py-1.5 !px-4 !text-xs">Send on WhatsApp</a>
          <a href="tel:+919387601866" className="pill !py-1.5 !px-4 !text-xs">Call +91 93876 01866</a>
        </div>
      </div>
    </main>
  );
}
