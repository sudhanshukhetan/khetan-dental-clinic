import type { Metadata } from "next";
import Link from "next/link";
import SiteFooter from "@/components/SiteFooter";
import { CLINIC, whatsappUrl } from "@/lib/clinic";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "How Khetan Dental Care handles appointment, query and X-ray information submitted through this website.",
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <>
      <main className="max-w-3xl mx-auto px-4 sm:px-5 py-10 space-y-5 text-sm leading-relaxed">
        <Link href="/" className="pill !py-1.5 !px-4 !text-xs">← {CLINIC.name}</Link>
        <h1 className="font-display text-4xl font-semibold">Privacy policy</h1>
        <p className="opacity-80">
          This page explains, in plain language, what happens to information you submit on the {CLINIC.name} website
          ({CLINIC.siteUrl.replace("https://", "")}). It describes how this website works today; the clinic may update it as services change.
        </p>
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-semibold">What we collect</h2>
          <ul className="list-disc ml-5 space-y-1">
            <li><b>Appointment requests:</b> your name, mobile number, chosen service, date/time slot, and any note you write about your complaint.</li>
            <li><b>Ask the Doctor queries:</b> your name, mobile number and question.</li>
            <li><b>Optional Google sign-in:</b> if you sign in, bookings made while signed in are linked to your Google account so you can see them on the status page.</li>
            <li><b>AI X-Ray Checker:</b> the X-ray photo you upload, plus any age/symptoms you type. See below.</li>
          </ul>
          <p>We do not ask for payment details on this website.</p>
        </section>
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-semibold">How it is used</h2>
          <p>
            Booking and query details are used only to manage your appointment, reply to your question, and contact you about
            that appointment or query (for example by phone or WhatsApp). They are stored in the clinic&apos;s database
            (Google Firebase/Firestore) and are visible to the clinic through the Doctor Portal. They are not sold or used for advertising.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-semibold">Checking your booking status</h2>
          <p>
            To view, reschedule or cancel a booking on this website you must enter <b>both</b> your Booking/Query ID
            <b> and</b> the mobile number used for that booking. Please keep your Booking ID private, like a reference number.
            If you lose it, call or WhatsApp the clinic and we will help after verifying your details.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-semibold">AI X-Ray Checker</h2>
          <p>
            If you use the X-Ray Checker and tick the consent box, your uploaded X-ray photo is sent to an external AI
            provider (Groq) to generate an educational explanation. This website does not permanently store the uploaded
            image. The AI output is not a diagnosis. Please do not upload images containing other people&apos;s personal
            information, and crop out any names or IDs visible on the X-ray film where possible.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-semibold">Your choices</h2>
          <p>
            You can ask the clinic to correct or delete the details you submitted through this website by calling{" "}
            <a className="underline" href={CLINIC.phoneHref}>{CLINIC.phoneDisplay}</a>, messaging on{" "}
            <a className="underline" href={whatsappUrl()} target="_blank" rel="noopener noreferrer">WhatsApp</a>, or emailing{" "}
            <a className="underline" href={`mailto:${CLINIC.email}`}>{CLINIC.email}</a>. Clinical records the clinic is
            required to keep for treatment may need to be retained.
          </p>
        </section>
        <p className="opacity-75">
          {CLINIC.name}, {CLINIC.addressLine}. {CLINIC.hoursDisplay}. See also our{" "}
          <Link className="underline" href="/cancellation">cancellation &amp; rescheduling policy</Link>.
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
