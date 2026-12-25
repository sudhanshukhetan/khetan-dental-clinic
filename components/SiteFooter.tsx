import Link from "next/link";
import { CLINIC, whatsappUrl } from "@/lib/clinic";

/** Shared footer for sub-pages (home page has its own richer footer). */
export default function SiteFooter() {
  return (
    <footer className="max-w-4xl mx-auto px-4 sm:px-5 pb-24 pt-4 text-center text-xs text-ink/70 space-y-2">
      <p>
        © {CLINIC.name} · {CLINIC.addressLine} · {CLINIC.hoursDisplay}
      </p>
      <p className="flex flex-wrap justify-center gap-x-3 gap-y-1">
        <a href={CLINIC.phoneHref} className="underline hover:text-brass-dark">
          Call {CLINIC.phoneDisplay}
        </a>
        <a
          href={whatsappUrl()}
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-brass-dark"
        >
          WhatsApp
        </a>
        <a
          href={CLINIC.googleMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="underline hover:text-brass-dark"
        >
          Directions
        </a>
        <Link href="/privacy" className="underline hover:text-brass-dark">
          Privacy
        </Link>
        <Link href="/cancellation" className="underline hover:text-brass-dark">
          Cancellation policy
        </Link>
        <Link href="/admin" className="underline hover:text-brass-dark">
          Doctor Portal
        </Link>
      </p>
    </footer>
  );
}
