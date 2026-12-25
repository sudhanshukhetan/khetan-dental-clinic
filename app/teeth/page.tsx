"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { SmileSaathi } from "@/components/SmileSaathi";

const JawViewer = dynamic(() => import("@/components/JawViewer"), {
  ssr: false,
  loading: () => (
    <div role="status" aria-live="polite" className="rounded-2xl border border-line bg-white/60 p-16 text-center text-sm opacity-80 space-y-3">
      <span className="mx-auto block size-8 rounded-full border-2 border-line border-t-brass animate-spin" aria-hidden />
      <p>Loading the 3D jaw model… this can take a few seconds on slower connections.</p>
      <p className="text-xs">If it does not load, you can still <a className="underline" href="/#book">book a check-up</a> or call the clinic.</p>
    </div>
  ),
});

export default function Teeth() {
  return (
    <main className="max-w-7xl mx-auto px-5 py-7 pb-16">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <Link href="/" className="pill !py-1.5 !px-4 !text-xs">
          ← Khetan Dental Care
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
      <div className="mt-10"><SmileSaathi /></div>
      <p className="text-center text-xs opacity-70 mt-6">
        Model v18 · 3D jaw: &ldquo;Dental Jaw Model&rdquo; by vinish.dev
        (https://vinish.dev/free-3d-models/), CC BY 4.0, modified (bases removed,
        gums reshaped/recoloured, wisdom teeth derived). Educational model only — not a diagnosis. Questions about a tooth?{" "}
        <Link href="/#ask" className="underline">Ask the Doctor</Link> or{" "}
        <Link href="/#book" className="underline">book a check-up</Link>.
      </p>
    </main>
  );
}
