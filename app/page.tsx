"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import { WA, clean, IS_FIREBASE_CONFIGURED } from "@/lib/firebase";
import { SERVICES } from "@/lib/data";
import { validateIndianPhone } from "@/lib/phone";
import PhoneInput from "@/components/PhoneInput";
import GoogleAuthButton from "@/components/GoogleAuthButton";
import PatientInbox from "@/components/PatientInbox";
import {
  type Slot,
  bookAppointment,
  friendlyFirestoreError,
  submitQuery,
  subscribeCollection,
  subscribeOpenDates,
  subscribeOpenSlotsForDate,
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
            <span className="text-brass font-semibold tracking-wider uppercase whitespace-nowrap">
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
        <p className="text-brass tracking-widest text-xs uppercase">
          Raha New Chariali · Nagaon, Assam 782103
        </p>
        <h1 className="font-display text-4xl sm:text-6xl font-semibold mt-3 tracking-tight">
          Khetan Dental Care
        </h1>
        <p className="mt-3 text-sm sm:text-base opacity-80">
          Led by Dr. Prachi Khetan, BDS · Near Assam Gramin Vikas Bank, Raha New Chariali
        </p>
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-brass/35 bg-white/80 px-3.5 py-1 text-xs font-medium text-ink">
          <span className="size-1.5 rounded-full bg-emerald-600" aria-hidden />
          Open all days · 10:00 AM – 7:00 PM
        </p>
        <div className="mt-6 flex flex-col sm:flex-row gap-2.5 sm:gap-3 justify-center">
          <a href="#book" className="cta w-full sm:w-auto">
            Book appointment
          </a>
          <Link href="/teeth" className="pill w-full sm:w-auto">
            Interactive 3D Teeth Guide
          </Link>
          <Link href="/xray" className="pill w-full sm:w-auto">
            AI X-Ray Checker
          </Link>
          <a href="tel:+919387601866" className="pill w-full sm:w-auto">
            Call 9387601866
          </a>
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
        <p className="text-sm opacity-70 mb-5">
          Personalised dental care — treatment plan is confirmed after clinical examination.
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          {services.map(([n]) => (
            <div
              key={n}
              className="card p-4 flex items-center gap-3"
            >
              <span className="size-2 rounded-full bg-brass shrink-0" aria-hidden />
              <span className="text-sm sm:text-base font-medium">{n}</span>
            </div>
          ))}
        </div>
        <p className="text-sm mt-3 opacity-80">
          Implants &amp; impaction: Fellowship-trained.
        </p>
        <div className="grid sm:grid-cols-2 gap-4 mt-6">
          <div className="card p-5 flex flex-col justify-between gap-4 bg-sage/25 border-brass/30">
            <div>
              <p className="text-brass uppercase tracking-widest text-[11px] font-medium">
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
              <p className="text-brass uppercase tracking-widest text-[11px] font-medium">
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
              alt="Dr. Prachi Khetan"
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

      <Booking services={services} user={user} />

      <Divider />

      <Ask user={user} />

      <Divider />

      <PatientInbox user={user} embedded />

      <Divider />

      <VisitAndReviews />

      <footer className="mt-16 text-center text-xs opacity-60 space-y-1">
        <p>
          © Khetan Dental Care · Raha New Chariali, Near Assam Gramin Vikas Bank, Raha, Nagaon, Assam 782103 · Open all days, 10:00 AM – 7:00 PM
        </p>
        <p>
          <a
            href="https://maps.app.goo.gl/H1EUvF9p2M2Lp4po9"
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
            href={`https://wa.me/${WA}`}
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
}: {
  services: [string, string][];
  user: User | null;
}) {
  const [minDate, setMinDate] = useState("");
  const [f, setF] = useState({
    name: "",
    phone: "",
    date: "",
    service: SERVICES[0][0],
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

  const [slotsErr, setSlotsErr] = useState("");

  useEffect(() => {
    setSel(null);
    setSlotsErr("");
    if (!f.date) {
      setSlots([]);
      return;
    }
    return subscribeOpenSlotsForDate(
      f.date,
      (res) => {
        setSlotsErr("");
        setSlots(res);
      },
      (err) => {
        setSlotsErr(err);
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
      const text = `Khetan Dental Care booking\nID: ${id}\nName: ${name}\nPhone: ${phone}\nService: ${f.service}\nDate: ${f.date} at ${sel.time}`;
      const waUrl = `https://wa.me/${WA}?text=${encodeURIComponent(text)}`;
      const smsBody = `Khetan Dental Care Booking\nID: ${id}\nDate: ${f.date} at ${sel.time}\nService: ${f.service}\nCheck/Cancel/Reschedule: https://khetan-dental-clinic.vercel.app/status?id=${id}`;
      const smsUrl = `sms:?&body=${encodeURIComponent(smsBody)}`;
      setBookedInfo({ id, waUrl, smsUrl });
      setMsg(`Appointment requested! Save your Booking ID: ${id}`);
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
        friendlyFirestoreError(
          err,
          "Booking failed. Please try again or call us."
        )
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="book">
      <h2 className="font-display text-3xl font-semibold mb-4">
        Book an appointment
      </h2>
      <form onSubmit={submit} noValidate className="card p-5 sm:p-6 grid gap-3.5">
        <div className="grid sm:grid-cols-2 gap-3.5">
          <div>
            <input
              className={`inp ${fieldErrs.name ? "border-red-500" : ""}`}
              placeholder="Full name"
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
              value={f.phone}
              onChange={(phone) => {
                setF({ ...f, phone });
                if (fieldErrs.phone) setFieldErrs({ ...fieldErrs, phone: undefined });
              }}
              placeholder="Phone (10-digit mobile)"
            />
            {fieldErrs.phone && validateIndianPhone(f.phone).status === "empty" && (
              <p role="alert" className="mt-1 text-xs text-red-600">
                {fieldErrs.phone}
              </p>
            )}
          </div>
        </div>
        <div className="grid sm:grid-cols-2 gap-3.5">
          <select
            className="inp"
            value={f.service}
            onChange={(e) => setF({ ...f, service: e.target.value })}
          >
            {services.map(([n]) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <input
            className="inp"
            type="date"
            min={minDate}
            value={f.date}
            onChange={(e) => setF({ ...f, date: e.target.value })}
          />
        </div>
        <div>
          {openDates.length > 0 && (
            <div className="mb-3">
              <p className="text-xs font-medium opacity-70 mb-1.5">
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
                    {d.date} · {d.count} open
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="text-xs font-medium opacity-70 mb-2">
            Available time slots
          </p>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
            {slotsErr && (
              <span className="col-span-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-1.5">
                {slotsErr}
              </span>
            )}
            {f.date && !slotsErr && !slots.length && (
              <span className="col-span-2 text-sm opacity-70">
                No open slots on this date.
              </span>
            )}
            {slots.map((s) => (
              <button
                type="button"
                key={s.id}
                className="pill w-full sm:w-auto"
                aria-pressed={sel?.id === s.id}
                onClick={() => {
                  setSel(s);
                  if (fieldErrs.slot) setFieldErrs({ ...fieldErrs, slot: undefined });
                }}
              >
                {s.time} · {s.capacity - s.booked} left
              </button>
            ))}
          </div>
          {fieldErrs.slot && (
            <p role="alert" className="mt-1.5 text-xs text-red-600">
              {fieldErrs.slot}
            </p>
          )}
        </div>
        <textarea
          className="inp"
          rows={3}
          maxLength={500}
          placeholder="Chief complaint / notes (optional)"
          value={f.notes}
          onChange={(e) => setF({ ...f, notes: e.target.value })}
        />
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

  useEffect(() => {
    if (user?.displayName) {
      setQ((prev) => (prev.name ? prev : { ...prev, name: user.displayName || "" }));
    }
  }, [user]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setM("");
    const phoneCheck = validateIndianPhone(q.phone);
    if (phoneCheck.status !== "valid") {
      return setM(phoneCheck.message || "Please enter a valid 10-digit mobile number.");
    }
    setBusy(true);
    try {
      const qid = await submitQuery({
        name: q.name,
        phone: phoneCheck.normalized,
        question: q.question,
        uid: user?.uid,
      });
      setM(
        `Sent (ID ${qid}). Check replies anytime on the Status page with your ID and phone number.`
      );
      setQ({ name: "", phone: "", question: "" });
    } catch (err: any) {
      setM(
        friendlyFirestoreError(
          err,
          "Could not send. Please check your details or call us."
        )
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="ask">
      <h2 className="font-display text-3xl font-semibold mb-4">
        Ask the Doctor
      </h2>
      <form onSubmit={send} className="card p-5 sm:p-6 grid gap-3.5">
        <div className="grid sm:grid-cols-2 gap-3.5">
          <input
            className="inp"
            placeholder="Name"
            maxLength={80}
            value={q.name}
            onChange={(e) => setQ({ ...q, name: e.target.value })}
            required
          />
          <PhoneInput
            value={q.phone}
            onChange={(phone) => setQ({ ...q, phone })}
            placeholder="Phone (10-digit mobile)"
          />
        </div>
        <textarea
          className="inp"
          rows={3}
          maxLength={1000}
          placeholder="Your question"
          value={q.question}
          onChange={(e) => setQ({ ...q, question: e.target.value })}
          required
        />
        <div className="flex gap-3 flex-wrap items-center">
          <button className="cta" disabled={busy}>
            {busy ? "Sending..." : "Send query"}
          </button>
          <a
            className="pill"
            href={`https://wa.me/${WA}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            WhatsApp
          </a>
          <a className="pill" href="tel:+919387601866">
            Call
          </a>
        </div>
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
  const mapUrl = "https://maps.app.goo.gl/H1EUvF9p2M2Lp4po9";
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
              <p className="text-brass uppercase tracking-widest text-xs font-medium">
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
                href={`https://wa.me/${WA}`}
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
