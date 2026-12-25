import type { Metadata } from "next";
import Link from "next/link";
import SiteFooter from "@/components/SiteFooter";
import { CLINIC, whatsappUrl } from "@/lib/clinic";

export const metadata: Metadata = {
  title: "Cancellation & Rescheduling Policy",
  description: "How to cancel or reschedule an appointment at Khetan Dental Care, Raha — online, by phone or on WhatsApp.",
  alternates: { canonical: "/cancellation" },
};

export default function CancellationPage() {
  return (
    <>
      <main className="max-w-3xl mx-auto px-4 sm:px-5 py-10 space-y-5 text-sm leading-relaxed">
        <Link href="/" className="pill !py-1.5 !px-4 !text-xs">← {CLINIC.name}</Link>
        <h1 className="font-display text-4xl font-semibold">Cancellation &amp; rescheduling</h1>
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-semibold">How online booking works</h2>
          <p>
            When you book on this website, your request is marked <b>Pending</b> until the clinic confirms it. The slot is
            held for you while it is pending. Please wait for confirmation (shown on the status page, or by phone/WhatsApp)
            before travelling, especially from far away.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-semibold">Rescheduling or cancelling</h2>
          <ul className="list-disc ml-5 space-y-1">
            <li>Online: open <Link className="underline" href="/status">My Bookings &amp; Status</Link> and enter your Booking ID <b>and</b> mobile number, then choose Reschedule or Cancel.</li>
            <li>By phone: <a className="underline" href={CLINIC.phoneHref}>{CLINIC.phoneDisplay}</a> ({CLINIC.hoursDisplay.toLowerCase()}).</li>
            <li>On <a className="underline" href={whatsappUrl("Hello Khetan Dental Care, I need to reschedule/cancel my appointment. My Booking ID is: ")} target="_blank" rel="noopener noreferrer">WhatsApp</a> — please include your Booking ID.</li>
          </ul>
          <p>
            If you cannot attend, please let us know as early as you can so the slot can be offered to another patient.
            Rescheduled appointments return to <b>Pending</b> until the clinic confirms the new time.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-semibold">Fees and payments</h2>
          <p>
            Fees shown on this website are indicative; the final treatment plan and fee are confirmed after clinical
            examination. This website does not collect online payment, so there is no online refund process — for any
            payment question, please contact the clinic directly.
          </p>
        </section>
        <section className="space-y-2">
          <h2 className="font-display text-2xl font-semibold">Running late or in pain?</h2>
          <p>
            Call us on <a className="underline" href={CLINIC.phoneHref}>{CLINIC.phoneDisplay}</a> and we will advise.
            For severe swelling, uncontrolled bleeding, difficulty breathing/swallowing, or a serious injury, seek
            emergency medical care immediately rather than waiting for a dental slot.
          </p>
        </section>
        <p className="opacity-75">{CLINIC.name}, {CLINIC.addressLine}.</p>
      </main>
      <SiteFooter />
    </>
  );
}
