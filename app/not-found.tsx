import Link from "next/link";
import { CLINIC, whatsappUrl } from "@/lib/clinic";
export default function NotFound() {
  return (
    <main className="max-w-2xl mx-auto px-5 py-20 text-center space-y-4">
      <p className="text-brass-dark tracking-widest text-xs uppercase font-medium">{CLINIC.name}</p>
      <h1 className="font-display text-5xl font-semibold">Page not found</h1>
      <p className="text-sm opacity-80">That page may have moved. You can book an appointment, explore the 3D teeth guide, or contact the clinic directly.</p>
      <div className="flex flex-wrap justify-center gap-2 pt-2">
        <Link href="/" className="cta">Go to homepage</Link>
        <Link href="/#book" className="pill">Book appointment</Link>
        <Link href="/teeth" className="pill">3D Teeth Guide</Link>
        <a href={CLINIC.phoneHref} className="pill">Call {CLINIC.phoneDisplay}</a>
        <a href={whatsappUrl()} target="_blank" rel="noopener noreferrer" className="pill">WhatsApp</a>
      </div>
      <p className="text-xs opacity-70 pt-4">{CLINIC.addressLine} · {CLINIC.hoursDisplay}</p>
    </main>
  );
}
