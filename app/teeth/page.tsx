"use client";
import dynamic from "next/dynamic";
import Link from "next/link";

const JawViewer = dynamic(() => import("@/components/JawViewer"), {
  ssr: false,
  loading: () => (
    <div className="rounded-2xl border border-line bg-white/60 p-16 text-center text-sm opacity-75">
      Preparing realistic 3D jaw &amp; teeth model…
    </div>
  ),
});

export default function Teeth() {
  return (
    <main className="max-w-7xl mx-auto px-5 py-7 pb-16">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <Link href="/" className="pill !py-1.5 !px-4 !text-xs">
          ← Khetan Dental Clinic
        </Link>
        <Link href="/#book" className="cta !py-1.5 !px-4 !text-xs">
          Book appointment
        </Link>
      </div>
      <header className="text-center my-7 max-w-2xl mx-auto">
        <p className="text-brass tracking-widest text-xs uppercase font-medium">
          Interactive 3D Dental Anatomy
        </p>
        <h1 className="font-display text-4xl sm:text-5xl font-semibold mt-2">
          Know your teeth
        </h1>
        <p className="mt-2 text-sm sm:text-base opacity-80">
          Tap any tooth to highlight it inside the jaw, switch to{" "}
          <b>Inspect Tooth</b> to examine its crown and branching roots up close,
          and preview how common dental conditions affect each individual tooth.
        </p>
      </header>
      <JawViewer />
    </main>
  );
}
