"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { WA, clean, IS_FIREBASE_CONFIGURED } from "@/lib/firebase";
import { SERVICES } from "@/lib/data";
import { formatDateIN, formatDateTimeIN, formatTime12h } from "@/lib/format";
import { validateIndianPhone } from "@/lib/phone";
import PhoneInput from "@/components/PhoneInput";
import GoogleAuthButton from "@/components/GoogleAuthButton";
import PatientInbox from "@/components/PatientInbox";
import SmileSaathi from "@/components/SmileSaathi";
import {
  type Slot,
  bookAppointment,
  patientFriendlyError,
  submitQuery,
  subscribeCollection,
  subscribeRecordById,
  subscribeOpenDates,
  subscribeOpenSlotsForDate,
  SCHEDULE_START,
  SCHEDULE_END,
  isGeneratedDate,
} from "@/lib/store";

const Divider = () => (
  <svg
    viewBox="0 0 400 20"
    className="w-48 mx-auto my-10 text-brass"
    fill="none"
    stroke="currentColor"
    aria-hidden
  >
    <path d="M0 10h160M240 10h160" />
    <path d="M180 4c6-4 14-4 20 0 6-4 14-4 20 0-2 10-6 14-10 14s-4-6-10-6-6 6-10 6-8-4-10-14z" />
  </svg>
);

const waUrl = (
  text = "Hello Khetan Dental Care, I would like to book an appointment."
) => `https://wa.me/${WA}?text=${encodeURIComponent(text)}`;

function getLocalTodayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function Home() {
  const [pct, setPct] = useState(0);
  const [imgMissing, setImgMissing] = useState(false);
  const [services, setServices] = useState<[string, string][]>(SERVICES);
  const [user, setUser] = useState<User | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedService, setSelectedService] = useState(SERVICES[0][0]);

  useEffect(() => {
    const f = () =>
      setPct(
        window.scrollY /
          Math.max(1, document.body.scrollHeight - window.innerHeight)
      );
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);

  useEffect(() => {
    const unsub = subscribeCollection("services", (rows) => {
      if (rows.length) {
        setServices(rows.map((r) => [String(r.name), String(r.fee)]));
      }
    });
    return () => unsub();
  }, []);

  return (
    <>
      <nav className="sticky top-0 z-30 bg-cream/90 backdrop-blur-md border-b border-line/70">
        <div className="max-w-4xl mx-auto px-4 sm:px-5 py-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="text-brass-dark font-semibold tracking-wider uppercase whitespace-nowrap">
              Khetan Dental Care
            </span>

            {/* Desktop navigation */}
            <div className="hidden md:flex items-center gap-4">
              <a href="#services" className="opacity-75 hover:opacity-100 transition">
                Services
              </a>
              <Link href="/teeth" className="opacity-75 hover:opacity-100 transition">
                3D Teeth
              </Link>
              <Link href="/xray" className="opacity-75 hover:opacity-100 transition">
                AI X-Ray
              </Link>
              <a href="#book" className="opacity-75 hover:opacity-100 transition">
                Book
              </a>
              <a href="#ask" className="opacity-75 hover:opacity-100 transition">
                Ask
              </a>
              <a href="#status" className="opacity-75 hover:opacity-100 transition">
                Status
              </a>
              <GoogleAuthButton onUserChange={setUser} />
              <Link
                href="/admin"
                className="rounded-full border border-line bg-white px-3 py-1.5 hover:border-brass hover:text-brass-dark transition"
              >
                Doctor Portal
              </Link>
            </div>

            {/* Mobile navigation controls */}
            <div className="flex md:hidden items-center gap-2">
              <GoogleAuthButton onUserChange={setUser} />
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-expanded={menuOpen}
                aria-label="Toggle menu"
                className="inline-flex items-center justify-center rounded-full border border-line bg-white size-10 text-base"
              >
                {menuOpen ? "✕" : "☰"}
              </button>
            </div>
          </div>

          {/* Mobile slide-down menu */}
          {menuOpen && (
            <div className="md:hidden mt-3 card p-3 grid gap-1.5 text-sm shadow-lg">
              <a
                href="#services"
                onClick={() => setMenuOpen(false)}
                className="rounded-xl px-3 py-3 hover:bg-cream transition"
              >
                Services &amp; Treatments
              </a>
              <Link
                href="/teeth"
                onClick={() => setMenuOpen(false)}
                className="rounded-xl px-3 py-3 hover:bg-cream transition"
              >
                Interactive 3D Teeth Guide
              </Link>
              <Link
                href="/xray"
                onClick={() => setMenuOpen(false)}
                className="rounded-xl px-3 py-3 hover:bg-cream transition"
              >
                AI Dental X-Ray Checker
              </Link>
              <a
                href="#book"
                onClick={() => setMenuOpen(false)}
                className="rounded-xl px-3 py-3 hover:bg-cream transition"
              >
                Book Appointment
              </a>
              <a
                href="#ask"
                onClick={() => setMenuOpen(false)}
                className="rounded-xl px-3 py-3 hover:bg-cream transition"
              >
                Ask the Doctor
              </a>
              <a
                href="#status"
                onClick={() => setMenuOpen(false)}
                className="rounded-xl px-3 py-3 hover:bg-cream transition"
              >
                My Bookings &amp; Status
              </a>
              <Link
                href="/admin"
                onClick={() => setMenuOpen(false)}
                className="rounded-xl px-3 py-3 bg-sage/40 font-medium hover:bg-sage/60 transition"
              >
                Doctor Portal
              </Link>
            </div>
          )}
        </div>
      </nav>

      <main className="max-w-4xl mx-auto px-4 sm:px-5 pb-28 md:pb-24">

      <header className="py-10 sm:py-14 text-center">
        <p className="text-brass-dark tracking-widest text-xs uppercase font-medium">
          Raha New Chariali · Nagaon, Assam 782103
        </p>
        <h1 className="font-display text-4xl sm:text-6xl font-semibold mt-3 tracking-tight">
          Khetan Dental Care, Raha
        </h1>
        <p className="mt-3 text-sm sm:text-base opacity-80">
          Led by Dr. Prachi Khetan, BDS · Near Assam Gramin Vikas Bank, Raha New Chariali
        </p>
        <p className="mt-3 text-sm sm:text-base opacity-80 max-w-2xl mx-auto leading-relaxed">
          Khetan Dental Care is a dental clinic in Raha, Nagaon, Assam offering
          root canal treatment, tooth-coloured fillings, scaling &amp; polishing,
          dental implants, wisdom tooth surgery, crowns, bridges and teeth
          whitening — book online or call the clinic.
        </p>
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-brass/35 bg-white/80 px-3.5 py-1 text-xs font-medium text-ink">
          <span className="size-1.5 rounded-full bg-emerald-600" aria-hidden />
          Open all days · 10:00 AM – 7:00 PM
        </p>
        <div className="mt-6 flex flex-col items-center gap-3">
          <a href="#book" className="cta w-full sm:w-auto !px-8 !py-3.5 !text-base shadow-md">
            Book appointment
          </a>
          <div className="flex flex-wrap justify-center gap-x-4 gap-y-1 text-sm">
            <a href="tel:+919387601866" className="underline decoration-brass/60 hover:text-brass-dark py-1">
              Call +91 93876 01866
            </a>
            <a href={waUrl()} target="_blank" rel="noopener noreferrer" className="underline decoration-brass/60 hover:text-brass-dark py-1">
              WhatsApp the clinic
            </a>
            <Link href="/teeth" className="underline decoration-brass/60 hover:text-brass-dark py-1">
              3D Teeth Guide
            </Link>
            <Link href="/xray" className="underline decoration-brass/60 hover:text-brass-dark py-1">
              AI X-Ray Checker
            </Link>
          </div>
        </div>
        {!IS_FIREBASE_CONFIGURED && (
          <p className="mt-5 inline-block rounded-full bg-sage/60 px-3.5 py-1 text-[11px] text-ink/80">
            Local preview mode · bookings &amp; queries are saved in your browser
          </p>
        )}
      </header>

      <Divider />

      <section id="services">
        <h2 className="font-display text-3xl font-semibold mb-1">
          Services &amp; treatments
        </h2>
        <p className="text-sm opacity-80 mb-5">
          Tap a treatment to book it. Personalised dental care — treatment plan is confirmed after clinical examination.
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          {services.map(([n]) => (
            <button
              key={n}
              type="button"
              onClick={() => {
                setSelectedService(n);
                document.getElementById("book")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="card p-4 text-left hover:border-brass focus-visible:outline focus-visible:outline-2 focus-visible:outline-brass-dark transition group"
              aria-label={`Book ${n}`}
            >
              <span className="flex items-center gap-3">
                <span className="size-2 rounded-full bg-brass shrink-0" aria-hidden />
                <span className="text-sm sm:text-base font-medium">{n}</span>
              </span>
              <span className="block text-xs font-medium text-brass-dark mt-2 group-hover:underline">
                Book this treatment →
              </span>
            </button>
          ))}
        </div>
        <p className="text-sm mt-3 opacity-80">
          Implants &amp; impaction: Fellowship-trained.
        </p>
        <div className="grid sm:grid-cols-2 gap-4 mt-6">
          <div className="card p-5 flex flex-col justify-between gap-4 bg-sage/25 border-brass/30">
            <div>
              <p className="text-brass-dark uppercase tracking-widest text-[11px] font-medium">
                Interactive 3D guide
              </p>
              <h3 className="font-display text-2xl font-semibold mt-0.5">
                Know your teeth
              </h3>
              <p className="text-sm opacity-75 mt-1">
                Rotate a 3D jaw, tap any tooth, inspect crowns and branching roots up close, and see how common conditions affect individual teeth.
              </p>
            </div>
            <Link href="/teeth" className="cta w-fit whitespace-nowrap">
              Explore 3D jaw
            </Link>
          </div>

          <div className="card p-5 flex flex-col justify-between gap-4 bg-cream border-brass/30">
            <div>
              <p className="text-brass-dark uppercase tracking-widest text-[11px] font-medium">
                Groq Vision AI · Patients &amp; Doctors
              </p>
              <h3 className="font-display text-2xl font-semibold mt-0.5">
                AI Dental X-Ray Checker
              </h3>
              <p className="text-sm opacity-75 mt-1">
                Upload a photo of a dental X-ray to get a calm, plain-language explanation for patients and clinical observations for doctors.
              </p>
            </div>
            <Link href="/xray" className="cta w-fit whitespace-nowrap">
              Upload X-Ray
            </Link>
          </div>
        </div>
      </section>

      <Divider />

      <section className="grid sm:grid-cols-[180px_1fr] gap-6 items-center">
        <div className="relative size-40 rounded-full border-2 border-brass bg-sage grid place-items-center overflow-hidden font-display text-5xl text-ink/80 mx-auto sm:mx-0">
          {!imgMissing ? (
            <img
              src="/dr-prachi.jpg"
              alt="Dr. Prachi Khetan, BDS — dentist at Khetan Dental Care, Raha, Nagaon, Assam" width={320} height={320} loading="lazy" decoding="async"
              className="size-full object-cover"
              onError={() => setImgMissing(true)}
            />
          ) : (
            <span>PK</span>
          )}
        </div>
        <div className="space-y-2.5 text-sm leading-relaxed">
          <h2 className="font-display text-3xl font-semibold">
            Dr. Prachi Khetan, BDS
          </h2>
          <p className="opacity-85">
            Dental Surgeon · Fellowship-trained in Implantology &amp; Impaction · Endodontics &amp; CPR certified · Community oral health outreach
          </p>
          <p>
            <b>Key treatments:</b> Root Canal Treatment (RCT), Tooth-Coloured Fillings, Dental Implants, Wisdom Tooth &amp; Impaction Surgery, Ultrasonic Scaling, Teeth Whitening, Crowns &amp; Bridges
          </p>
          <p>
            <b>Clinic timings:</b> Open all days · 10:00 AM – 7:00 PM
          </p>
          <p>
            <b>Languages:</b> English, Assamese, Hindi, Marwadi
          </p>
          <p className="break-all sm:break-normal">
            <a
              className="underline decoration-brass/60 hover:text-brass-dark"
              href="mailto:dr.prachikhetan.bds18@gmail.com"
            >
              dr.prachikhetan.bds18@gmail.com
            </a>
          </p>
        </div>
      </section>

      <Divider />

      <Booking services={services} user={user} selectedService={selectedService} onServiceChange={setSelectedService} />

      <Divider />

      <Ask user={user} />

      <Divider />

      <PatientInbox user={user} embedded />

      <Divider />

      <Faqs />

      <Divider />

      <VisitAndReviews />

      <footer className="mt-16 text-center text-xs text-ink/70 space-y-1">
        <p>
          © Khetan Dental Care · Raha New Chariali, Near Assam Gramin Vikas Bank, Raha, Nagaon, Assam 782103 · Open all days, 10:00 AM – 7:00 PM
        </p>
        <p>
          <a href="tel:+919387601866" className="underline hover:opacity-100">Call +91 93876 01866</a>
          {" · "}
          <a href={waUrl()} target="_blank" rel="noopener noreferrer" className="underline hover:opacity-100">WhatsApp Khetan Dental Care</a>
          {" · "}
          <Link href="/teeth" className="underline hover:opacity-100">3D Teeth Guide</Link>
          {" · "}
          <Link href="/xray" className="underline hover:opacity-100">AI Dental X-Ray Checker</Link>
        </p>
        <p>
          <a
            href="https://maps.app.goo.gl/q45AXkT5RnoVq4KL7"
            target="_blank"
            rel="noopener noreferrer"
            className="underline hover:opacity-100"
          >
            Directions on Google Maps
          </a>
          {" · "}
          <Link href="/admin" className="underline hover:opacity-100">
            Doctor Portal
          </Link>
        </p>
      </footer>
      </main>

      {/* Sticky Bottom Thumb Bar for Mobile */}
      <div className="fixed bottom-0 inset-x-0 z-40 md:hidden bg-white/95 backdrop-blur-md border-t border-line px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(31,42,36,0.06)]">
        <div className="grid grid-cols-3 gap-2 max-w-md mx-auto">
          <a href="#book" className="cta !min-h-[42px] !px-2 !py-2 !text-xs">
            Book Slot
          </a>
          <a href="tel:+919387601866" className="pill !min-h-[42px] !px-2 !py-2 !text-xs">
            Call
          </a>
          <a
            href={waUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="pill !min-h-[42px] !px-2 !py-2 !text-xs"
          >
            WhatsApp
          </a>
        </div>
      </div>
    </>
  );
}

function Booking({
  services,
  user,
  selectedService,
  onServiceChange,
}: {
  services: [string, string][];
  user: User | null;
  selectedService: string;
  onServiceChange: (s: string) => void;
}) {
  const [minDate, setMinDate] = useState("");
  const [f, setF] = useState({
    name: "",
    phone: "",
    date: "",
    service: selectedService,
    notes: "",
    consent: false,
  });
  const [slots, setSlots] = useState<Slot[]>([]);
  const [sel, setSel] = useState<Slot | null>(null);
  const [msg, setMsg] = useState("");
  const [bookedInfo, setBookedInfo] = useState<{
    id: string;
    waUrl: string;
    smsUrl: string;
  } | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [busy, setBusy] = useState(false);
  const [openDates, setOpenDates] = useState<{ date: string; count: number }[]>([]);
  const [fieldErrs, setFieldErrs] = useState<{
    name?: string;
    phone?: string;
    slot?: string;
    consent?: string;
  }>({});

  useEffect(() => {
    const today = getLocalTodayISO();
    setMinDate(today);
    setF((prev) => (prev.date ? prev : { ...prev, date: today }));
    return subscribeOpenDates(today, setOpenDates);
  }, []);

  useEffect(() => {
    if (user?.displayName) {
      setF((prev) => (prev.name ? prev : { ...prev, name: user.displayName || "" }));
    }
  }, [user]);

  useEffect(() => {
    setF((prev) => ({ ...prev, service: selectedService }));
  }, [selectedService]);

  const [slotsErr, setSlotsErr] = useState("");
  const [slotsLoading, setSlotsLoading] = useState(true);

  useEffect(() => {
    setSel(null);
    setSlotsErr("");
    if (!f.date) {
      setSlots([]);
      setSlotsLoading(false);
      return;
    }
    setSlotsLoading(true);
    setSlots([]);
    return subscribeOpenSlotsForDate(
      f.date,
      (res) => {
        setSlotsErr("");
        setSlots(res);
        setSlotsLoading(false);
      },
      (err) => {
        setSlotsErr(err);
        setSlotsLoading(false);
      }
    );
  }, [f.date]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    setBookedInfo(null);
    const name = clean(f.name, 80);
    const phoneCheck = validateIndianPhone(f.phone);

    const nextErrs: typeof fieldErrs = {};
    if (!name) nextErrs.name = "Please enter your full name.";
    if (phoneCheck.status !== "valid") {
      nextErrs.phone = phoneCheck.message || "Enter a valid 10-digit mobile number.";
    }
    if (!sel) nextErrs.slot = "Please pick an available time slot.";
    if (!f.consent) nextErrs.consent = "Please tick the consent box to continue.";

    setFieldErrs(nextErrs);
    if (Object.keys(nextErrs).length > 0 || !sel) {
      return setMsg("Please fix the highlighted fields above.");
    }

    const phone = phoneCheck.normalized;
    setBusy(true);
    try {
      const id = await bookAppointment({
        name,
        phone,
        date: f.date,
        time: sel.time,
        slotId: sel.id,
        service: f.service,
        notes: f.notes,
        uid: user?.uid,
      });
      const when = formatDateTimeIN(f.date, sel.time);
      const text = `Hello Khetan Dental Care, I have requested an appointment.\nBooking ID: ${id}\nName: ${name}\nPhone: ${phone}\nService: ${f.service}\nWhen: ${when}\nPlease confirm.`;
      const bookingWaUrl = waUrl(text);
      const smsBody = `Khetan Dental Care Booking\nID: ${id}\n${when}\nService: ${f.service}\nCheck/Cancel/Reschedule: https://khetan-dental-clinic.vercel.app/status?id=${id}`;
      const smsUrl = `sms:?&body=${encodeURIComponent(smsBody)}`;
      setBookedInfo({ id, waUrl: bookingWaUrl, smsUrl });
      setMsg(`Appointment requested for ${when}. It is Pending until the clinic confirms. Save your Booking ID: ${id}`);
      setSel(null);
      setFieldErrs({});
      setF((prev) => ({
        ...prev,
        name: "",
        phone: "",
        notes: "",
        consent: false,
      }));
    } catch (err: any) {
      setMsg(
        patientFriendlyError(
          err,
          "Online booking couldn't go through right now. Please call or WhatsApp the clinic to book."
        )
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="book">
      <h2 className="font-display text-3xl font-semibold mb-2">
        Book an appointment
      </h2>
      <p className="text-sm opacity-80 mb-4">
        Choose a date and one of the clinic&apos;s open slot times. Your request stays <b>Pending</b> until the
        clinic confirms it. If no slot suits you,{" "}
        <a className="underline decoration-brass/60 hover:text-brass-dark" href={waUrl("Hello Khetan Dental Care, I could not find a suitable online slot. Please help me book an appointment.")} target="_blank" rel="noopener noreferrer">WhatsApp us</a>{" "}
        or call <a className="underline decoration-brass/60 hover:text-brass-dark" href="tel:+919387601866">+91 93876 01866</a>.
      </p>
      <form onSubmit={submit} noValidate className="card p-5 sm:p-6 grid gap-3.5">
        <div className="grid sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="book-name" className="block text-xs font-medium text-ink/80 mb-1">Full name</label>
            <input
              id="book-name" autoComplete="name" aria-invalid={!!fieldErrs.name}
              className={`inp ${fieldErrs.name ? "border-red-500" : ""}`}
              placeholder="e.g. Priya Sharma"
              maxLength={80}
              value={f.name}
              onChange={(e) => {
                setF({ ...f, name: e.target.value });
                if (fieldErrs.name) setFieldErrs({ ...fieldErrs, name: undefined });
              }}
            />
            {fieldErrs.name && (
              <p role="alert" className="mt-1 text-xs text-red-600">
                {fieldErrs.name}
              </p>
            )}
          </div>
          <div>
            <PhoneInput
              label="Mobile number (10-digit)"
              value={f.phone}
              onChange={(phone) => {
                setF({ ...f, phone });
                if (fieldErrs.phone) setFieldErrs({ ...fieldErrs, phone: undefined });
              }}
              placeholder="e.g. 93876 01866"
            />
            {fieldErrs.phone && validateIndianPhone(f.phone).status === "empty" && (
              <p role="alert" className="mt-1 text-xs text-red-600">
                {fieldErrs.phone}
              </p>
            )}
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="book-service" className="block text-xs font-medium text-ink/80 mb-1">Treatment</label>
            <select id="book-service" className="inp" value={f.service}
              onChange={(e) => { setF({ ...f, service: e.target.value }); onServiceChange(e.target.value); }}>
              {services.map(([n]) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="book-date" className="block text-xs font-medium text-ink/80 mb-1">
              Preferred date{f.date ? <span className="font-normal opacity-80"> · {formatDateIN(f.date)}</span> : null}
            </label>
            <input id="book-date" className="inp" type="date" min={minDate} max={SCHEDULE_END} value={f.date}
              onChange={(e) => setF({ ...f, date: e.target.value })} />
          </div>
        </div>
        <div>
          {openDates.length > 0 && (
            <div className="mb-3">
              <p className="text-xs font-medium text-ink/80 mb-1.5">
                Upcoming open dates
              </p>
              <div className="flex flex-wrap gap-1.5">
                {openDates.map((d) => (
                  <button
                    type="button"
                    key={d.date}
                    className="pill !py-1 !px-3 !text-xs !min-h-[32px]"
                    aria-pressed={f.date === d.date}
                    onClick={() => setF({ ...f, date: d.date })}
                  >
                    {formatDateIN(d.date, false)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {f.date && isGeneratedDate(f.date) && (
            <p className="text-xs opacity-75 mb-2">
              Clinic hours 10:00 AM – 7:00 PM · one appointment every 30 minutes.
              Greyed times are already booked or blocked.
            </p>
          )}
          {f.date && f.date < SCHEDULE_START && (
            <p className="text-xs opacity-75 mb-2">
              From {formatDateIN(SCHEDULE_START)}, slots open every 30 minutes,
              10:00 AM – 7:00 PM, for 365 days.
            </p>
          )}
          <p className="text-xs font-medium text-ink/80 mb-2" id="slot-label">
            Available time slots{f.date ? ` on ${formatDateIN(f.date)}` : ""}
          </p>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
            {slotsErr && (
              <span className="col-span-2 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl px-3.5 py-3" role="alert">
                <span className="block">{slotsErr}</span>
                <span className="mt-2.5 flex flex-wrap gap-2">
                  <a href="tel:+919387601866" className="pill !py-1.5 !px-3.5 !text-xs !bg-brass !text-white">
                    Call +91 93876 01866
                  </a>
                  <a
                    href={waUrl("Hello Khetan Dental Care, online slots are not loading. Please help me book an appointment.")}
                    target="_blank" rel="noopener noreferrer"
                    className="pill !py-1.5 !px-3.5 !text-xs"
                  >
                    WhatsApp the clinic
                  </a>
                </span>
              </span>
            )}
            {f.date && slotsLoading && !slotsErr && (
              <span className="col-span-2 flex items-center gap-2 text-sm opacity-80" role="status" aria-live="polite">
                <span className="inline-block size-4 animate-spin rounded-full border-2 border-brass/30 border-t-brass" aria-hidden="true" />
                Loading available slots…
              </span>
            )}
            {f.date && !slotsLoading && !slotsErr && !slots.some((s) => s.state === "open" || !s.state) && (
              <span className="col-span-2 text-sm opacity-80">
                No open online slots on {formatDateIN(f.date)}. Try another date above, or{" "}
                <a className="underline" href={waUrl(`Hello Khetan Dental Care, are there any appointments available on ${formatDateIN(f.date)}?`)} target="_blank" rel="noopener noreferrer">ask on WhatsApp</a>.
              </span>
            )}
            {slots.map((s) => {
              const unavailable = s.state === "booked" || s.state === "blocked";
              return (
                <button
                  type="button"
                  key={s.id}
                  disabled={unavailable}
                  className={`pill w-full sm:w-auto ${unavailable ? "opacity-45 line-through cursor-not-allowed" : ""}`}
                  aria-pressed={sel?.id === s.id}
                  aria-label={`${formatTime12h(s.time)}${s.state === "booked" ? " — booked" : s.state === "blocked" ? " — blocked" : ""}`}
                  onClick={() => {
                    setSel(s);
                    if (fieldErrs.slot) setFieldErrs({ ...fieldErrs, slot: undefined });
                  }}
                >
                  {formatTime12h(s.time)}
                  {s.state === "booked" ? " · Booked" : s.state === "blocked" ? " · Blocked" : ""}
                </button>
              );
            })}
          </div>
          {fieldErrs.slot && (
            <p role="alert" className="mt-1.5 text-xs text-red-600">
              {fieldErrs.slot}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="book-notes" className="block text-xs font-medium text-ink/80 mb-1">Chief complaint / notes (optional)</label>
          <textarea
            id="book-notes"
            className="inp"
            rows={3}
            maxLength={500}
            placeholder="e.g. Pain in lower right tooth since 2 days"
            value={f.notes}
            onChange={(e) => setF({ ...f, notes: e.target.value })}
          />
        </div>
        <div>
          <label className="text-sm flex gap-2 items-start cursor-pointer">
            <input
              type="checkbox"
              className="mt-0.5 size-5 shrink-0 accent-[#B68D40]"
              checked={f.consent}
              onChange={(e) => {
                setF({ ...f, consent: e.target.checked });
                if (fieldErrs.consent) setFieldErrs({ ...fieldErrs, consent: undefined });
              }}
            />
            <span>
              I consent to the clinic storing these details to manage my
              appointment.
            </span>
          </label>
          {fieldErrs.consent && (
            <p role="alert" className="mt-1 text-xs text-red-600">
              {fieldErrs.consent}
            </p>
          )}
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <button className="cta w-full sm:w-fit" disabled={busy}>
            {busy ? "Booking..." : "Confirm booking"}
          </button>
        </div>
        {msg && (
          <div
            role="status"
            className={`text-sm rounded-xl px-4 py-3 space-y-2.5 ${
              bookedInfo
                ? "bg-sage/45 border border-brass/30"
                : "bg-red-50 border border-red-200 text-red-700"
            }`}
          >
            <p className="font-medium">{msg}</p>
            {bookedInfo && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="pill !py-1.5 !px-3 !text-xs !min-h-[34px]"
                  onClick={() => {
                    navigator.clipboard?.writeText(bookedInfo.id).then(() => {
                      setCopiedId(true);
                      setTimeout(() => setCopiedId(false), 2000);
                    });
                  }}
                >
                  {copiedId ? "✓ Copied ID" : "Copy Booking ID"}
                </button>
                <a
                  className="pill !py-1.5 !px-3 !text-xs !min-h-[34px]"
                  href={bookedInfo.waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Send via WhatsApp
                </a>
                <a
                  className="pill !py-1.5 !px-3 !text-xs !min-h-[34px]"
                  href={bookedInfo.smsUrl}
                >
                  Save via SMS
                </a>
                <a
                  href="#status"
                  className="pill !py-1.5 !px-3 !text-xs !min-h-[34px]"
                >
                  Check / Reschedule / Cancel
                </a>
              </div>
            )}
          </div>
        )}
      </form>
    </section>
  );
}

function Ask({ user }: { user: User | null }) {
  const [q, setQ] = useState({ name: "", phone: "", question: "" });
  const [m, setM] = useState("");
  const [busy, setBusy] = useState(false);
  const [errs, setErrs] = useState<{ name?: string; phone?: string; question?: string }>({});
  // Optimistic/pending copy shown the moment Send is tapped, then confirmed
  // with the real ID; afterwards we subscribe to that query so the doctor's
  // status/reply appears here live (Firestore onSnapshot when configured,
  // same-browser local updates otherwise).
  const [pending, setPending] = useState<{ question: string; id?: string } | null>(null);
  const [live, setLive] = useState<{ status?: string; reply?: string } | null>(null);

  useEffect(() => {
    if (user?.displayName) {
      setQ((prev) => (prev.name ? prev : { ...prev, name: user.displayName || "" }));
    }
  }, [user]);

  useEffect(() => {
    if (!pending?.id) return;
    return subscribeRecordById("query", pending.id, (row) => {
      if (row) setLive({ status: String(row.status || "New"), reply: row.reply ? String(row.reply) : undefined });
    });
  }, [pending?.id]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setM("");
    const phoneCheck = validateIndianPhone(q.phone);
    const next: typeof errs = {};
    if (!q.name.trim()) next.name = "Please enter your name.";
    if (phoneCheck.status !== "valid") next.phone = phoneCheck.message || "Enter a valid 10-digit mobile number.";
    if (!q.question.trim()) next.question = "Please write your question.";
    setErrs(next);
    if (Object.keys(next).length) return setM("Please fix the highlighted fields above.");
    setBusy(true);
    setLive(null);
    setPending({ question: q.question.trim() });
    try {
      const qid = await submitQuery({
        name: q.name,
        phone: phoneCheck.normalized,
        question: q.question,
        uid: user?.uid,
      });
      setPending({ question: q.question.trim(), id: qid });
      setM(
        IS_FIREBASE_CONFIGURED
          ? `Sent live to the Doctor Portal (ID ${qid}). Check replies anytime on the Status page with your ID and phone number.`
          : `Saved on this device only (ID ${qid}) — the doctor will not see it here yet. Please also WhatsApp or call the clinic.`
      );
      setQ({ name: "", phone: "", question: "" });
    } catch (err: any) {
      setPending(null);
      setM(
        patientFriendlyError(
          err,
          "Your question couldn't be sent right now. Please call or WhatsApp the clinic."
        )
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="ask">
      <h2 className="font-display text-3xl font-semibold mb-2">
        Ask the Doctor
      </h2>
      <p className="text-sm opacity-80 mb-2">
        For non-urgent questions. For severe pain, swelling or bleeding, call{" "}
        <a className="underline" href="tel:+919387601866">+91 93876 01866</a> instead.
      </p>
      <p className="mb-4">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1 text-[11px] font-medium text-ink/80">
          <span className={`size-1.5 rounded-full ${IS_FIREBASE_CONFIGURED ? "bg-emerald-600 animate-pulse" : "bg-amber-500"}`} aria-hidden />
          {IS_FIREBASE_CONFIGURED
            ? "Live — sent questions appear instantly in the Doctor Portal"
            : "Local preview — questions are saved in this browser only; use WhatsApp or call to reach the clinic"}
        </span>
      </p>
      <div className="mb-5">
        <SmileSaathi />
      </div>
      <p className="text-sm font-medium mb-2">Or send your question directly to Dr. Prachi Khetan:</p>
      <form onSubmit={send} noValidate className="card p-5 sm:p-6 grid gap-3.5">
        <div className="grid sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="ask-name" className="block text-xs font-medium text-ink/80 mb-1">Your name</label>
            <input id="ask-name" autoComplete="name" aria-invalid={!!errs.name}
              className={`inp ${errs.name ? "border-red-500" : ""}`}
              placeholder="e.g. Priya Sharma" maxLength={80} value={q.name}
              onChange={(e) => { setQ({ ...q, name: e.target.value }); setErrs({ ...errs, name: undefined }); }} />
            {errs.name && <p role="alert" className="mt-1 text-xs text-red-600">{errs.name}</p>}
          </div>
          <div>
            <PhoneInput label="Mobile number (10-digit)" value={q.phone}
              onChange={(phone) => { setQ({ ...q, phone }); setErrs({ ...errs, phone: undefined }); }}
              placeholder="e.g. 93876 01866" />
            {errs.phone && validateIndianPhone(q.phone).status === "empty" && (
              <p role="alert" className="mt-1 text-xs text-red-600">{errs.phone}</p>
            )}
          </div>
        </div>
        <div>
          <label htmlFor="ask-question" className="block text-xs font-medium text-ink/80 mb-1">Your question</label>
          <textarea id="ask-question" aria-invalid={!!errs.question}
            className={`inp ${errs.question ? "border-red-500" : ""}`}
            rows={3} maxLength={1000} placeholder="e.g. My wisdom tooth hurts when I chew. Should I get it removed?"
            value={q.question}
            onChange={(e) => { setQ({ ...q, question: e.target.value }); setErrs({ ...errs, question: undefined }); }} />
          {errs.question && <p role="alert" className="mt-1 text-xs text-red-600">{errs.question}</p>}
        </div>
        <div className="flex gap-3 flex-wrap items-center">
          <button className="cta" disabled={busy}>
            {busy ? "Sending..." : "Send query"}
          </button>
          <a
            className="pill"
            href={waUrl(q.question.trim() ? `Hello Khetan Dental Care, I have a question: ${q.question.trim()}` : "Hello Khetan Dental Care, I have a question.")}
            target="_blank"
            rel="noopener noreferrer"
          >
            WhatsApp
          </a>
          <a className="pill" href="tel:+919387601866">
            Call
          </a>
        </div>
        {pending && (
          <div role="status" className="text-sm rounded-xl border border-brass/35 bg-cream px-3.5 py-2.5 space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-brass-dark">
              {pending.id
                ? `Your question · ${live?.status || "New"}${IS_FIREBASE_CONFIGURED ? " · live" : " · saved locally"}`
                : "Sending your question…"}
            </p>
            <p>{pending.question}</p>
            {live?.reply && (
              <p className="rounded-lg bg-sage/40 px-3 py-2">
                <b>Reply from Dr. Prachi Khetan:</b> {live.reply}
              </p>
            )}
          </div>
        )}
        {m && (
          <div
            role="status"
            className="text-sm rounded-xl bg-sage/50 px-3.5 py-2.5 flex items-center justify-between gap-2 flex-wrap"
          >
            <span>{m}</span>
            <a href="#status" className="underline text-xs font-medium">
              Check Status →
            </a>
          </div>
        )}
      </form>
    </section>
  );
}

const FAQS: [string, string][] = [
  ["Do I need an appointment, or can I just walk in?",
   "Booking ahead is recommended so your slot is held for you. If you are in pain, call or WhatsApp the clinic first and we will advise on the earliest option."],
  ["What should I bring to my first visit?",
   "Bring any previous dental X-rays, prescriptions, or medical reports you have, and tell the doctor about ongoing medical conditions, medicines, or allergies."],
  ["What should I do if a tooth is knocked out?",
   "General first aid: hold the tooth by the crown (not the root), rinse briefly without scrubbing if dirty, and try to place it back in the socket or keep it in milk or saliva. Reach a dentist as fast as possible — ideally within 30–60 minutes. For bleeding that will not stop, facial swelling, or difficulty breathing or swallowing, seek emergency medical care immediately."],
  ["What if I have severe tooth pain or swelling?",
   "Call the clinic on +91 93876 01866 during opening hours (10:00 AM – 7:00 PM, all days). Outside hours, or with fever, spreading swelling, or trouble opening your mouth or breathing, go to the nearest hospital emergency."],
  ["What if a filling or crown comes out, or a tooth breaks?",
   "General first aid: keep the broken piece if you can, rinse your mouth gently with lukewarm water, avoid chewing on that side, and contact a dentist promptly. Seek urgent care if there is severe pain, bleeding, or a sharp edge cutting your tongue or cheek."],
  ["How do I cancel or reschedule?",
   "Use My Bookings & Status below, or call or WhatsApp the clinic. Please tell us as early as you can so another patient can use the slot."],
];

function Faqs() {
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map(([q, a]) => ({
      "@type": "Question",
      name: q,
      acceptedAnswer: { "@type": "Answer", text: a },
    })),
  };
  return (
    <section id="faqs" className="space-y-4">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
      <h2 className="font-display text-3xl font-semibold">FAQs &amp; emergencies</h2>
      <div className="grid gap-2.5">
        {FAQS.map(([q, a]) => (
          <details key={q} className="card px-4 py-3 group">
            <summary className="cursor-pointer text-sm font-medium list-none flex justify-between gap-3">
              <span>{q}</span>
              <span aria-hidden className="text-brass-dark group-open:rotate-45 transition">+</span>
            </summary>
            <p className="text-sm opacity-80 leading-relaxed mt-2">{a}</p>
          </details>
        ))}
      </div>
      <p className="text-xs text-ink/70">
        Emergency guidance above is general information, not medical advice for your specific case.
      </p>
    </section>
  );
}

const CLINIC_HIGHLIGHTS = [
  {
    title: "Gentle, transparent care",
    quote:
      "Clear explanation of treatment options and indicative fees before any procedure begins.",
  },
  {
    title: "Open all 7 days",
    quote:
      "Convenient 10:00 AM – 7:00 PM clinic hours every day including Sundays for working families and students.",
  },
  {
    title: "Modern dental care in Raha",
    quote:
      "Fellowship-trained in implantology and wisdom tooth impaction, plus endodontic and preventive dentistry.",
  },
];

function VisitAndReviews() {
  const mapUrl = "https://maps.app.goo.gl/q45AXkT5RnoVq4KL7";
  const mapQuery = "Assam+Gramin+Vikash+Bank+Raha+Nagaon+Assam+782103";
  return (
    <section className="space-y-8">
      {/* Visit the Clinic + Google Maps Embed */}
      <div className="space-y-4">
        <h2 className="font-display text-3xl font-semibold">Visit the clinic</h2>
        <div className="card overflow-hidden grid md:grid-cols-[1.2fr_1fr]">
          <div className="min-h-[260px] bg-sage/20">
            <iframe
              title="Khetan Dental Care on Google Maps"
              src={`https://maps.google.com/maps?q=${mapQuery}&t=&z=15&ie=UTF8&iwloc=&output=embed`}
              className="w-full h-full min-h-[260px] border-0"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
          <div className="p-5 sm:p-6 flex flex-col justify-between gap-4 text-sm">
            <div className="space-y-2">
              <p className="text-brass-dark uppercase tracking-widest text-xs font-medium">
                Khetan Dental Care
              </p>
              <p className="font-medium leading-relaxed">
                Raha New Chariali, Near Assam Gramin Vikas Bank, Raha, Nagaon, Assam 782103
              </p>
              <p className="opacity-80">
                <b>Timings:</b> Open all days · 10:00 AM – 7:00 PM
              </p>
              <p className="opacity-80">
                <b>Phone:</b>{" "}
                <a href="tel:+919387601866" className="underline">
                  +91 93876 01866
                </a>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <a
                href={mapUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="cta !py-2 !px-4 !text-xs"
              >
                Open in Google Maps
              </a>
              <a
                href={waUrl("Hello Khetan Dental Care, I need directions to the clinic.")}
                target="_blank"
                rel="noopener noreferrer"
                className="pill !py-1.5 !px-4 !text-xs"
              >
                WhatsApp Clinic
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Patient Care & Google Reviews */}
      <div className="space-y-4">
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <div>
            <h2 className="font-display text-3xl font-semibold">
              Patient reviews &amp; care
            </h2>
            <p className="text-sm opacity-75 mt-1">
              What patients value at Khetan Dental Care — read or share your experience on Google Maps.
            </p>
          </div>
          <a
            href={mapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="pill !py-1.5 !px-4 !text-xs"
          >
            Read &amp; Leave a Google Review ↗
          </a>
        </div>
        <div className="grid sm:grid-cols-3 gap-3.5">
          {CLINIC_HIGHLIGHTS.map((item) => (
            <div key={item.title} className="card p-4 space-y-1.5">
              <p className="font-display text-xl font-semibold text-brass-dark">
                {item.title}
              </p>
              <p className="text-sm opacity-80 leading-relaxed">{item.quote}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
