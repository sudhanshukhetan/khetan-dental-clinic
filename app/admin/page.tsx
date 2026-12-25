"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import XrayAnalyzer from "@/components/XrayAnalyzer";
import {
  auth,
  HOST_EMAIL,
  IS_FIREBASE_CONFIGURED,
  clean,
  friendlyAuthError,
  handleGoogleRedirect,
  signInWithGoogle,
} from "@/lib/firebase";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
import { mergeSlotsForDate } from "@/lib/schedule";
import { SERVICES } from "@/lib/data";
import { validateIndianPhone } from "@/lib/phone";
import { formatDateIN, formatTime12h } from "@/lib/format";
import {
  type Row,
  subscribeCollection,
  friendlyFirestoreError,
  isSlotExpired,
  isPastBooking,
  addSlot,
  toggleSlotOpen,
  removeSlot,
  updateAppointment,
  setAppointmentStatus,
  registerWalkIn,
  subscribeOpenSlotsForDate,
  SCHEDULE_START,
  SCHEDULE_END,
  SCHEDULE_TIMES,
  TOTAL_GENERATED_SLOTS,
  isGeneratedDate,
  addMedicine,
  updateMedicine,
  seedDefaultServices,
  updateService,
  updateQuery,
} from "@/lib/store";

function getLocalTodayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

const useCol = (
  name: "slots" | "appointments" | "medicines" | "services" | "queries",
  order?: string
) => {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    setError("");
    return subscribeCollection(
      name,
      (data) => {
        setError("");
        setRows(data);
      },
      order,
      (msg) => setError(msg)
    );
  }, [name, order]);
  return { rows, error };
};

export default function Admin() {
  const [state, setState] = useState<
    "loading" | "out" | "denied" | "ok" | "local"
  >(IS_FIREBASE_CONFIGURED ? "loading" : "out");
  const [authEmail, setAuthEmail] = useState("");
  const [deniedEmail, setDeniedEmail] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  useEffect(() => {
    if (!IS_FIREBASE_CONFIGURED) return;
    handleGoogleRedirect().catch((err) => setAuthError(friendlyAuthError(err)));
    return onAuthStateChanged(auth, async (u: User | null) => {
      if (!u) {
        setAuthEmail("");
        return setState("out");
      }
      const t = await u.getIdTokenResult(true);
      const ok =
        u.email === HOST_EMAIL &&
        u.emailVerified &&
        t.signInProvider === "google.com";
      if (!ok) {
        setDeniedEmail(u.email || "");
        await signOut(auth);
        setAuthEmail("");
        return setState("denied");
      }
      setDeniedEmail("");
      setAuthEmail(u.email || "");
      setAuthError("");
      setState("ok");
    });
  }, []);

  async function doGoogleLogin(preferRedirect = false) {
    setAuthError("");
    setAuthBusy(true);
    try {
      await signInWithGoogle(preferRedirect);
    } catch (err) {
      setAuthError(friendlyAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }

  if (state === "loading") {
    return <p className="p-10 text-center opacity-70">Loading…</p>;
  }

  if (state === "denied") {
    return (
      <main className="p-6 sm:p-10 text-center max-w-md mx-auto mt-8">
        <div className="card p-6 space-y-3">
          <h1 className="font-display text-3xl font-semibold">Access Denied</h1>
          <p className="text-sm opacity-80 leading-relaxed">
            {deniedEmail ? (
              <>
                Signed in as <b className="break-all">{deniedEmail}</b>, but the
                Doctor Portal is restricted to{" "}
                <b className="break-all">{HOST_EMAIL}</b>.
              </>
            ) : (
              "This Google account is not authorised to access the clinic dashboard."
            )}
          </p>
          <div className="pt-2 flex gap-3 justify-center flex-wrap">
            <button className="cta" onClick={() => setState("out")}>
              Try another account
            </button>
            <Link href="/" className="pill">
              Website
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (state === "out") {
    return (
      <main className="px-4 py-8 sm:p-10 text-center max-w-lg mx-auto mt-6 sm:mt-12">
        <div className="card p-6 sm:p-8 space-y-4">
          <p className="text-brass uppercase tracking-widest text-xs">
            Khetan Dental Care
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold">Doctor Portal</h1>

          {IS_FIREBASE_CONFIGURED ? (
            <div className="space-y-3">
              <button
                className="cta mt-2 w-full"
                disabled={authBusy}
                onClick={() => doGoogleLogin(false)}
              >
                {authBusy ? "Opening Google Sign-In…" : "Sign in with Google"}
              </button>
              <button
                type="button"
                className="pill w-full !text-xs"
                disabled={authBusy}
                onClick={() => doGoogleLogin(true)}
              >
                Use Redirect Sign-In (best for mobile)
              </button>
              {authError && (
                <p
                  role="alert"
                  className="text-xs rounded-xl border border-red-200 bg-red-50 p-3 text-red-700 text-left leading-relaxed"
                >
                  {authError}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-4 text-sm">
              <div className="rounded-xl border border-amber-300/70 bg-amber-50 p-3.5 text-left text-amber-950">
                <p className="font-medium">Local preview mode</p>
                <p className="mt-1 text-xs leading-relaxed opacity-90">
                  Firebase credentials are not configured in{" "}
                  <code className="font-mono">.env.local</code>, so clinic data
                  is stored locally in your browser. Configure Firebase before
                  deploying to enable real Google Sign-In and Firestore security
                  rules.
                </p>
              </div>
              <button className="cta w-full" onClick={() => setState("local")}>
                Open Local Preview Dashboard
              </button>
            </div>
          )}

          <div className="pt-2">
            <Link href="/" className="text-xs underline opacity-70 hover:opacity-100">
              ← Back to clinic website
            </Link>
          </div>
        </div>
      </main>
    );
  }

  return (
    <Dash
      isLocal={state === "local"}
      authEmail={authEmail}
      onExit={() =>
        state === "local" ? setState("out") : signOut(auth)
      }
    />
  );
}

function Dash({
  isLocal,
  authEmail,
  onExit,
}: {
  isLocal: boolean;
  authEmail: string;
  onExit: () => void;
}) {
  const tabs = [
    "Appointments",
    "Walk-ins",
    "Slots",
    "Queries & Services",
    "Medicines",
    "AI X-Ray",
  ] as const;
  const [t, setT] = useState<(typeof tabs)[number]>("Appointments");

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-5 pb-20">
      <div className="sticky top-0 z-30 -mx-4 sm:-mx-5 px-4 sm:px-5 pt-3 pb-2 bg-cream/95 backdrop-blur-md border-b border-line/70 mb-4 space-y-2.5">
        <div className="flex justify-between items-center gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display text-2xl sm:text-3xl font-semibold truncate">
                Clinic Dashboard
              </h1>
              <span className="rounded-full bg-sage px-2 py-0.5 text-[10px] font-medium shrink-0">
                {isLocal ? "Local Preview" : "Live"}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] opacity-75 truncate">
              <Link href="/" className="underline hover:opacity-100">
                ← Website
              </Link>
              {authEmail && <span className="truncate">· {authEmail}</span>}
            </div>
          </div>
          <button className="pill !min-h-[38px] !py-1.5 !px-3.5 !text-xs shrink-0" onClick={onExit}>
            {isLocal ? "Lock" : "Sign out"}
          </button>
        </div>

        <div className="flex gap-1.5 overflow-x-auto sm:flex-wrap pb-1">
          {tabs.map((x) => (
            <button
              key={x}
              className="pill !min-h-[38px] !py-1.5 !px-3.5 !text-xs whitespace-nowrap shrink-0"
              aria-pressed={t === x}
              onClick={() => setT(x)}
            >
              {x}
            </button>
          ))}
        </div>
      </div>

      {t === "Appointments" && <Appts />}
      {t === "Walk-ins" && <WalkIns />}
      {t === "Slots" && <Slots />}
      {t === "Queries & Services" && <SvcQ />}
      {t === "Medicines" && <Meds />}
      {t === "AI X-Ray" && <XrayAnalyzer defaultView="doctor" compact />}
    </main>
  );
}


function currentHalfHour(): string {
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const floored = Math.max(10 * 60, Math.min(18 * 60 + 30, Math.floor(mins / 30) * 30));
  return `${String(Math.floor(floored / 60)).padStart(2, "0")}:${String(floored % 60).padStart(2, "0")}`;
}

function WalkIns() {
  const { rows: appts, error } = useCol("appointments", "createdAt");
  const today = getLocalTodayISO();
  const [f, setF] = useState({
    name: "", phone: "", age: "", gender: "", service: SERVICES[0][0],
    notes: "", doctor: "Dr. Prachi Khetan", amountPaid: "",
    time: currentHalfHour(), occupySlot: true,
  });
  const [todaySlots, setTodaySlots] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [errs, setErrs] = useState<{ name?: string; phone?: string }>({});
  const [q, setQ] = useState("");

  useEffect(() => subscribeOpenSlotsForDate(today, setTodaySlots), [today]);

  const nextFree = todaySlots.find(
    (s) => s.state === "open" && s.time >= currentHalfHour()
  );
  const chosen = todaySlots.find((s) => s.time === f.time);
  const chosenTaken = f.occupySlot && chosen && chosen.state !== "open";

  const todays = appts
    .filter((x) => x.source === "walk-in" && x.date === today)
    .sort((a, b) => (a.token ?? 0) - (b.token ?? 0));
  const queue = todays.filter((x) =>
    `${x.name ?? ""} ${x.phone ?? ""}`.toLowerCase().includes(q.toLowerCase())
  );
  const history = q.replace(/\D/g, "").length >= 10
    ? appts.filter((x) => x.phone === q.replace(/\D/g, "").slice(-10) && x.date !== today)
    : [];

  async function submit(allowOverbook = false) {
    const phoneCheck = validateIndianPhone(f.phone);
    const next: typeof errs = {};
    if (!f.name.trim()) next.name = "Enter patient name.";
    if (phoneCheck.status !== "valid") next.phone = phoneCheck.message || "Enter a valid 10-digit mobile.";
    setErrs(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    setMsg("");
    try {
      const res = await registerWalkIn({
        name: f.name, phone: f.phone, age: f.age, gender: f.gender,
        service: f.service, notes: f.notes, doctor: f.doctor,
        amountPaid: f.amountPaid, date: today, time: f.time,
        occupySlot: f.occupySlot, allowOverbook,
      });
      setMsg(
        `Registered ✓ Token #${res.token} — ${f.name.trim()} (${formatTime12h(f.time)})` +
          (res.slotHeld ? " · slot occupied" : res.overbook ? " · waiting (overbook)" : " · waiting list")
      );
      setF((prev) => ({ ...prev, name: "", phone: "", age: "", gender: "", notes: "", amountPaid: "" }));
    } catch (err: any) {
      if (err?.message === "slot_taken") {
        setMsg(
          `Slot ${formatTime12h(f.time)} is already booked. ` +
            (nextFree ? `Next free slot is ${formatTime12h(nextFree.time)}. ` : "") +
            "Use \u201CRegister as waiting (overbook)\u201D only if the doctor agrees."
        );
      } else {
        setMsg(friendlyFirestoreError(err, "Could not register walk-in."));
      }
    } finally {
      setBusy(false);
    }
  }

  const act = (x: Row, status: string) =>
    setAppointmentStatus(x.id, status)
      .then(() =>
        setMsg(
          status === "Cancelled"
            ? `Token #${x.token} cancelled${x.slotHeld ? " — slot reopened" : ""}.`
            : `Token #${x.token} → ${status}.`
        )
      )
      .catch((e) => setMsg(friendlyFirestoreError(e)));

  const printSummary = (x: Row) => {
    const w = window.open("", "_blank", "width=420,height=600");
    if (!w) return;
    w.document.write(
      `<title>Khetan Dental Care — Token #${x.token}</title>` +
        `<div style="font-family:sans-serif;padding:24px">` +
        `<h2>Khetan Dental Care, Raha</h2>` +
        `<p><b>Token #${x.token}</b> · ${formatDateIN(x.date)} · ${formatTime12h(x.time)}</p>` +
        `<p>${x.name} · ${x.phone}</p><p>${x.service}</p>` +
        (x.amountPaid ? `<p>Paid: ${x.amountPaid}</p>` : "") +
        `<p>Status: ${x.status}</p></div>`
    );
    w.document.close();
    w.print();
  };

  return (
    <div className="space-y-4">
      <form
        className="card p-4 sm:p-5 grid gap-3.5"
        noValidate
        onSubmit={(e) => { e.preventDefault(); submit(false); }}
      >
        <h2 className="font-display text-xl font-semibold">Walk-in patient registration</h2>
        <div className="grid sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="wi-name" className="block text-xs font-medium text-ink/80 mb-1">Patient name *</label>
            <input id="wi-name" className={`inp ${errs.name ? "border-red-500" : ""}`} value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Full name" maxLength={80} />
            {errs.name && <p role="alert" className="mt-1 text-xs text-red-600">{errs.name}</p>}
          </div>
          <div>
            <label htmlFor="wi-phone" className="block text-xs font-medium text-ink/80 mb-1">Mobile (10-digit) *</label>
            <input id="wi-phone" className={`inp ${errs.phone ? "border-red-500" : ""}`} value={f.phone}
              inputMode="tel" onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="e.g. 93876 01866" />
            {errs.phone && <p role="alert" className="mt-1 text-xs text-red-600">{errs.phone}</p>}
          </div>
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="wi-age" className="block text-xs font-medium text-ink/80 mb-1">Age</label>
              <input id="wi-age" className="inp" value={f.age} inputMode="numeric"
                onChange={(e) => setF({ ...f, age: e.target.value })} placeholder="Years" />
            </div>
            <div>
              <label htmlFor="wi-gender" className="block text-xs font-medium text-ink/80 mb-1">Gender</label>
              <select id="wi-gender" className="inp" value={f.gender}
                onChange={(e) => setF({ ...f, gender: e.target.value })}>
                <option value="">—</option><option>Female</option><option>Male</option><option>Other</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="wi-service" className="block text-xs font-medium text-ink/80 mb-1">Treatment</label>
            <select id="wi-service" className="inp" value={f.service}
              onChange={(e) => setF({ ...f, service: e.target.value })}>
              {SERVICES.map(([n]) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="wi-notes" className="block text-xs font-medium text-ink/80 mb-1">Chief complaint / notes</label>
            <input id="wi-notes" className="inp" value={f.notes} maxLength={500}
              onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="e.g. Pain lower right tooth" />
          </div>
          <div className="grid grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="wi-doctor" className="block text-xs font-medium text-ink/80 mb-1">Doctor</label>
              <input id="wi-doctor" className="inp" value={f.doctor}
                onChange={(e) => setF({ ...f, doctor: e.target.value })} />
            </div>
            <div>
              <label htmlFor="wi-paid" className="block text-xs font-medium text-ink/80 mb-1">Amount paid (optional)</label>
              <input id="wi-paid" className="inp" value={f.amountPaid}
                onChange={(e) => setF({ ...f, amountPaid: e.target.value })} placeholder="₹" />
            </div>
          </div>
          <div>
            <label htmlFor="wi-time" className="block text-xs font-medium text-ink/80 mb-1">
              Slot time (today, {formatDateIN(today)})
            </label>
            <input id="wi-time" type="time" step={1800} className="inp" value={f.time}
              onChange={(e) => setF({ ...f, time: e.target.value })} />
          </div>
          <label className="text-sm flex gap-2 items-center cursor-pointer self-end pb-2">
            <input type="checkbox" className="size-5 accent-[#B68D40]" checked={f.occupySlot}
              onChange={(e) => setF({ ...f, occupySlot: e.target.checked })} />
            Occupy this slot (block online booking)
          </label>
        </div>
        {chosenTaken && (
          <p role="alert" className="text-xs rounded-xl bg-amber-50 border border-amber-200 text-amber-900 px-3.5 py-2">
            {formatTime12h(f.time)} is already {chosen.state}.
            {nextFree && <> Next free slot: <b>{formatTime12h(nextFree.time)}</b>.</>}
          </p>
        )}
        <div className="flex gap-2 flex-wrap">
          <button className="cta" disabled={busy}>
            {busy ? "Registering…" : "Register walk-in"}
          </button>
          {nextFree && nextFree.time !== f.time && (
            <button type="button" className="pill" disabled={busy}
              onClick={() => setF({ ...f, time: nextFree.time, occupySlot: true })}>
              Use next free slot {formatTime12h(nextFree.time)}
            </button>
          )}
          {chosenTaken && (
            <button type="button" className="pill !border-amber-400" disabled={busy}
              onClick={() => submit(true)}>
              Register as waiting (overbook)
            </button>
          )}
        </div>
        {(error || msg) && (
          <p role="status" className={`text-xs rounded-xl px-3.5 py-2 border ${
            error || msg.includes("already booked") || msg.includes("Could not")
              ? "bg-amber-50 border-amber-200 text-amber-900"
              : "bg-sage/50 border-sage text-ink"}`}>
            {error || msg}
          </p>
        )}
      </form>

      <div className="space-y-2.5">
        <div className="flex gap-2 flex-wrap items-center justify-between">
          <h3 className="font-display text-lg font-semibold">
            Today&apos;s walk-in queue ({todays.filter((x) => x.status === "Waiting").length} waiting)
          </h3>
          <input className="inp sm:w-64" placeholder="Search name / mobile (history)"
            value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search walk-ins by name or mobile" />
        </div>
        {!queue.length && <p className="text-sm opacity-70">No walk-ins registered today yet.</p>}
        {queue.map((x) => (
          <div key={x.id} className="card p-4 space-y-2">
            <div className="flex justify-between flex-wrap gap-2">
              <b>Token #{x.token} · {x.name}</b>
              <span className="text-sm opacity-80">
                {formatTime12h(x.time)} · {x.status}{x.overbook ? " · overbook" : ""}
              </span>
            </div>
            <p className="text-sm">
              {x.phone}{x.age ? ` · ${x.age} yrs` : ""}{x.gender ? ` · ${x.gender}` : ""} · {x.service}
              {x.notes ? ` — ${x.notes}` : ""}{x.amountPaid ? ` · Paid ${x.amountPaid}` : ""}
            </p>
            <div className="flex gap-2 flex-wrap">
              {x.status === "Waiting" && (
                <button className="pill" onClick={() => act(x, "In treatment")}>Start treatment</button>
              )}
              {x.status !== "Completed" && x.status !== "Cancelled" && (
                <button className="pill" onClick={() => act(x, "Completed")}>Complete</button>
              )}
              {x.status !== "Cancelled" && x.status !== "Completed" && (
                <button className="pill" onClick={() => act(x, "Cancelled")}>Cancel (reopen slot)</button>
              )}
              <a className="pill" href={`tel:+91${x.phone}`}>Call</a>
              <a className="pill" target="_blank" rel="noopener noreferrer"
                href={`https://wa.me/91${x.phone}?text=${encodeURIComponent(`Khetan Dental Care: your token number is #${x.token}. Please wait at the clinic.`)}`}>
                WhatsApp
              </a>
              <button className="pill" onClick={() => printSummary(x)}>Print token</button>
            </div>
          </div>
        ))}
        {history.length > 0 && (
          <div className="card p-4 space-y-1.5">
            <p className="text-sm font-semibold">Past visits for this mobile</p>
            {history.slice(0, 10).map((x) => (
              <p key={x.id} className="text-sm opacity-85">
                {formatDateIN(x.date)} {formatTime12h(x.time)} · {x.service} · {x.status}
                {x.source === "walk-in" ? " · walk-in" : ""}
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Slots() {
  const { rows: slots, error } = useCol("slots", "date");
  const { rows: appts } = useCol("appointments", "createdAt");
  const [d, setD] = useState("");
  const [tm, setTm] = useState("10:00");
  const [cap, setCap] = useState(1);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    setD((prev) => prev || getLocalTodayISO());
  }, []);

  // Automatically remove manual slot docs whose date/time has passed.
  // Generated-schedule docs are kept as booking/block history.
  useEffect(() => {
    const expired = slots.filter(
      (s) => !s.auto && !isGeneratedDate(s.date) && isSlotExpired(s.date, s.time)
    );
    expired.forEach((s) => removeSlot(s.id).catch(() => {}));
  }, [slots]);

  const daySlots = d ? mergeSlotsForDate(d, slots as any) : [];
  const dayStats = {
    total: daySlots.length,
    open: daySlots.filter((x) => x.state === "open").length,
    booked: daySlots.filter((x) => x.state === "booked").length,
    blocked: daySlots.filter((x) => x.state === "blocked").length,
  };
  const rangeBooked = slots.filter(
    (s) => isGeneratedDate(s.date) && s.booked > 0
  ).length;
  const patientFor = (slotId: string) =>
    appts.find(
      (a) =>
        a.slotId === slotId &&
        ["Pending", "Confirmed", "Completed"].includes(a.status)
    );

  async function handleAdd() {
    if (!d) return setMsg("Please select a date first.");
    setMsg("");
    setBusy(true);
    try {
      await addSlot(d, tm, cap);
      setMsg(`Added slot ${formatDateIN(d)} at ${formatTime12h(tm)}.`);
    } catch (err) {
      setMsg(friendlyFirestoreError(err, "Could not add slot."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="card p-4 bg-sage/40 border border-brass/30">
        <p className="text-sm font-semibold">
          Half-hour schedule active {formatDateIN(SCHEDULE_START)} –{" "}
          {formatDateIN(SCHEDULE_END)}
        </p>
        <p className="text-xs opacity-80 mt-1">
          365 days · {SCHEDULE_TIMES.length} slots/day (10:00 AM – 6:30 PM starts,
          last ends 7:00 PM) · {TOTAL_GENERATED_SLOTS.toLocaleString("en-IN")} slots ·
          1 patient per slot. Cancelling an appointment reopens its slot
          automatically. Blocked slots stay blocked until you reopen them.
          {rangeBooked > 0 && <> {rangeBooked} generated slot(s) currently booked.</>}
        </p>
      </div>

      <div className="card p-4 grid grid-cols-1 sm:flex gap-2.5 flex-wrap items-center">
        <label className="text-xs font-medium">
          Date
          <input
            type="date"
            className="inp w-full sm:w-auto block mt-1"
            value={d}
            onChange={(e) => setD(e.target.value)}
          />
        </label>
        <label className="text-xs font-medium">
          Extra slot time
          <input
            type="time"
            className="inp w-full sm:w-auto block mt-1"
            value={tm}
            onChange={(e) => setTm(e.target.value)}
          />
        </label>
        <label className="text-xs font-medium">
          Capacity
          <input
            type="number"
            min={1}
            className="inp w-full sm:w-24 block mt-1"
            value={cap}
            onChange={(e) => setCap(Math.max(1, +e.target.value || 1))}
          />
        </label>
        <button className="cta w-full sm:w-auto self-end" disabled={busy} onClick={handleAdd}>
          {busy ? "Saving…" : "Add extra slot"}
        </button>
      </div>

      {(error || msg) && (
        <p
          role="status"
          className={`text-xs rounded-xl px-3.5 py-2 border ${
            error || msg.startsWith("Could not") || msg.startsWith("Permission")
              ? "bg-red-50 border-red-200 text-red-700"
              : "bg-sage/50 border-sage text-ink"
          }`}
        >
          {error || msg}
        </p>
      )}

      {d && (
        <p className="text-sm">
          <b>{formatDateIN(d)}</b>
          {isGeneratedDate(d) ? " · generated schedule" : " · manual slots"} —{" "}
          {dayStats.total} slots · {dayStats.open} open · {dayStats.booked} booked ·{" "}
          {dayStats.blocked} blocked
        </p>
      )}
      {d && !daySlots.length && !error && (
        <p className="text-sm opacity-70">
          No slots on this date. Add an extra slot above
          {d < SCHEDULE_START
            ? `, or pick a date from ${formatDateIN(SCHEDULE_START)} for the half-hour schedule.`
            : "."}
        </p>
      )}

      <div className="grid gap-2">
        {daySlots.map((s) => {
          const patient = s.state === "booked" ? patientFor(s.id) : undefined;
          return (
            <div key={s.id} className="card p-3 flex justify-between items-center gap-2 flex-wrap">
              <span className="text-sm">
                <b>{formatTime12h(s.time)}</b> · {s.booked}/{s.capacity} booked{" "}
                <span
                  className={`ml-1 rounded-full px-2 py-0.5 text-[11px] ${
                    s.state === "open"
                      ? "bg-emerald-100 text-emerald-900"
                      : s.state === "booked"
                        ? "bg-red-100 text-red-900"
                        : s.state === "blocked"
                          ? "bg-amber-100 text-amber-900"
                          : "bg-stone-200 text-stone-700"
                  }`}
                >
                  {s.state === "open" ? "Open" : s.state === "booked" ? "Booked" : s.state === "blocked" ? "Blocked" : "Past"}
                </span>
                {patient && (
                  <span className="opacity-80"> · {patient.name} ({patient.status})</span>
                )}
              </span>
              <span className="flex gap-2">
                <button
                  className="pill"
                  onClick={() =>
                    toggleSlotOpen(s.id, !s.open)
                      .then(() =>
                        setMsg(
                          s.open
                            ? `Blocked ${formatTime12h(s.time)} on ${formatDateIN(s.date)}.`
                            : `Reopened ${formatTime12h(s.time)} on ${formatDateIN(s.date)}.`
                        )
                      )
                      .catch((e) => setMsg(friendlyFirestoreError(e)))
                  }
                >
                  {s.open ? "Block" : "Reopen"}
                </button>
                {!s.auto && (
                  <button
                    className="pill"
                    onClick={() =>
                      removeSlot(s.id).catch((e) => setMsg(friendlyFirestoreError(e)))
                    }
                  >
                    Delete
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Appts() {
  const { rows: a, error } = useCol("appointments", "createdAt");
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("Active");
  const [errMsg, setErrMsg] = useState("");
  const activeRows = a.filter((x) => !isPastBooking(x));
  const pastRows = a.filter((x) => isPastBooking(x));
  const counts: Record<string, number> = {
    Active: activeRows.length,
    Pending: activeRows.filter((x) => x.status === "Pending").length,
    Confirmed: activeRows.filter((x) => x.status === "Confirmed").length,
    Completed: activeRows.filter((x) => x.status === "Completed").length,
    Cancelled: activeRows.filter((x) => x.status === "Cancelled").length,
    Past: pastRows.length,
  };
  const sourceList = statusFilter === "Past" ? pastRows : activeRows;
  const list = [...sourceList]
    .reverse()
    .filter((x) =>
      statusFilter === "Active" || statusFilter === "Past"
        ? true
        : x.status === statusFilter
    )
    .filter((x) =>
      `${x.name ?? ""} ${x.phone ?? ""} ${x.service ?? ""}`
        .toLowerCase()
        .includes(q.toLowerCase())
    );

  const csv = () => {
    const esc = (v: any) =>
      `"${String(v ?? "")
        .replace(/"/g, '""')
        .replace(/^([=+\-@])/, "'$1")}"`;
    const rows = [
      [
        "ID",
        "Name",
        "Phone",
        "Date",
        "Time",
        "Service",
        "Status",
        "Notes",
        "Clinical",
      ],
      ...list.map((x) => [
        x.id,
        x.name,
        x.phone,
        x.date,
        x.time,
        x.service,
        x.status,
        x.notes,
        x.clinical,
      ]),
    ];
    const u = URL.createObjectURL(
      new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], {
        type: "text/csv",
      })
    );
    Object.assign(document.createElement("a"), {
      href: u,
      download: "appointments.csv",
    }).click();
    URL.revokeObjectURL(u);
  };

  return (
    <div className="space-y-3">
      {(error || errMsg) && (
        <p className="text-xs rounded-xl bg-red-50 border border-red-200 px-3.5 py-2 text-red-700">
          {error || errMsg}
        </p>
      )}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(["Active", "Pending", "Confirmed", "Completed", "Cancelled", "Past"] as const).map((st) => (
          <button
            key={st}
            type="button"
            className="pill !min-h-[36px] !py-1 !px-3 !text-xs whitespace-nowrap shrink-0"
            aria-pressed={statusFilter === st}
            onClick={() => setStatusFilter(st)}
          >
            {st === "Past" ? "Past (>1d)" : st} ({counts[st]})
          </button>
        ))}
      </div>
      <div className="flex gap-2 flex-wrap sm:flex-nowrap">
        <input
          className="inp"
          placeholder="Search patient / phone / service"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button className="pill whitespace-nowrap" onClick={csv}>
          Export CSV
        </button>
      </div>

      {!list.length && !error && (
        <p className="text-sm opacity-70">
          No appointments yet. Book one from the homepage to test it.
        </p>
      )}

      {list.map((x) => (
        <div key={x.id} className="card p-4 space-y-2.5">
          <div className="flex justify-between flex-wrap gap-2">
            <b>
              {x.name} · {x.phone}
            </b>
            <span className="text-sm opacity-80">
              {x.date} {x.time}
              {x.source === "walk-in" ? ` · Walk-in Token #${x.token} · ${x.status}` : ""}
            </span>
          </div>
          <div className="text-sm">
            {x.service}
            {x.notes ? ` — ${x.notes}` : ""}
          </div>
          <div className="flex gap-2 flex-wrap items-center">
            {["Pending", "Confirmed", "Completed", "Cancelled"].map((s) => (
              <button
                key={s}
                className="pill"
                aria-pressed={x.status === s}
                onClick={() =>
                  setAppointmentStatus(x.id, s)
                    .then(() =>
                      setErrMsg(
                        s === "Cancelled"
                          ? `Cancelled — slot ${x.date} ${x.time} reopened for booking.`
                          : ""
                      )
                    )
                    .catch((e) => setErrMsg(friendlyFirestoreError(e)))
                }
              >
                {s}
              </button>
            ))}
            <a
              className="pill"
              href={`tel:+91${x.phone}`}
            >
              Call
            </a>
            <a
              className="pill !border-emerald-300 !text-emerald-800 hover:!bg-emerald-50"
              target="_blank"
              rel="noopener noreferrer"
              href={`https://wa.me/91${x.phone}?text=${encodeURIComponent(
                `Khetan Dental Care update\nBooking ID: ${x.id}\nDate: ${x.date} at ${x.time}\nStatus: ${x.status}${
                  x.patientMessage ? `\nMessage from Dr. Prachi: ${x.patientMessage}` : ""
                }\nCheck live status: https://khetan-dental-care.vercel.app/status?id=${x.id}`
              )}`}
            >
              Notify on WhatsApp
            </a>
          </div>
          <input
            className="inp"
            placeholder="Message to patient (shown live on website & WhatsApp)"
            defaultValue={x.patientMessage}
            onBlur={(e) =>
              updateAppointment(x.id, {
                patientMessage: clean(e.target.value, 500),
              }).catch((err) => setErrMsg(friendlyFirestoreError(err)))
            }
          />
          <textarea
            className="inp"
            rows={2}
            placeholder="Private clinical notes / visit history (doctor only)"
            defaultValue={x.clinical}
            onBlur={(e) =>
              updateAppointment(x.id, {
                clinical: clean(e.target.value, 2000),
              }).catch((err) => setErrMsg(friendlyFirestoreError(err)))
            }
          />
        </div>
      ))}
    </div>
  );
}

function Meds() {
  const { rows: m, error } = useCol("medicines", "name");
  const [n, setN] = useState("");
  const [p, setP] = useState("");
  const [s, setS] = useState("");
  const [errMsg, setErrMsg] = useState("");
  const [editPriceId, setEditPriceId] = useState<string | null>(null);
  const [editPriceVal, setEditPriceVal] = useState("");

  async function add() {
    if (!n.trim()) return;
    setErrMsg("");
    try {
      await addMedicine(n, Number(p) || 0, Number(s) || 0);
      setN("");
      setP("");
      setS("");
    } catch (e) {
      setErrMsg(friendlyFirestoreError(e));
    }
  }

  return (
    <div className="space-y-3">
      {(error || errMsg) && (
        <p className="text-xs rounded-xl bg-red-50 border border-red-200 px-3.5 py-2 text-red-700">
          {error || errMsg}
        </p>
      )}
      <div className="card p-4 grid grid-cols-1 sm:flex gap-2 flex-wrap items-center">
        <input
          className="inp w-full sm:w-64"
          placeholder="Medicine name"
          value={n}
          onChange={(e) => setN(e.target.value)}
        />
        <input
          type="number"
          className="inp w-full sm:w-28"
          placeholder="₹ price"
          value={p}
          onChange={(e) => setP(e.target.value)}
        />
        <input
          type="number"
          className="inp w-full sm:w-28"
          placeholder="Stock"
          value={s}
          onChange={(e) => setS(e.target.value)}
        />
        <button className="cta w-full sm:w-auto" onClick={add}>
          Add
        </button>
      </div>

      {!m.length && <p className="text-sm opacity-70">No medicines added.</p>}

      {m.map((x) => (
        <div
          key={x.id}
          className="card p-3 flex justify-between gap-2 items-center flex-wrap"
        >
          <span className="text-sm">
            <b>{x.name}</b> · ₹{x.price} · stock {x.stock}{" "}
            {x.stock <= 5 && (
              <b className="text-red-700 text-xs ml-1">LOW</b>
            )}
            {!x.available && (
              <span className="ml-2 text-xs opacity-60">(Hidden)</span>
            )}
          </span>
          <span className="flex gap-2 flex-wrap items-center w-full sm:w-auto">
            <button
              className="pill !min-h-[38px] !px-3 !text-xs"
              onClick={() =>
                updateMedicine(x.id, { stock: Math.max(0, x.stock - 1) }).catch((e) =>
                  setErrMsg(friendlyFirestoreError(e))
                )
              }
            >
              -1
            </button>
            <button
              className="pill !min-h-[38px] !px-3 !text-xs"
              onClick={() =>
                updateMedicine(x.id, { stock: x.stock + 10 }).catch((e) =>
                  setErrMsg(friendlyFirestoreError(e))
                )
              }
            >
              +10
            </button>
            {editPriceId === x.id ? (
              <span className="flex gap-1.5 items-center">
                <input
                  type="number"
                  className="inp !w-24 !py-1.5 !min-h-[36px]"
                  value={editPriceVal}
                  onChange={(e) => setEditPriceVal(e.target.value)}
                />
                <button
                  className="cta !min-h-[36px] !py-1 !px-3 !text-xs"
                  onClick={() => {
                    const num = Number(editPriceVal);
                    if (!Number.isNaN(num) && num >= 0) {
                      updateMedicine(x.id, { price: num }).catch((e) =>
                        setErrMsg(friendlyFirestoreError(e))
                      );
                    }
                    setEditPriceId(null);
                  }}
                >
                  Save
                </button>
              </span>
            ) : (
              <button
                className="pill !min-h-[38px] !px-3 !text-xs"
                onClick={() => {
                  setEditPriceId(x.id);
                  setEditPriceVal(String(x.price));
                }}
              >
                Edit ₹
              </button>
            )}
            <button
              className="pill !min-h-[38px] !px-3 !text-xs"
              onClick={() =>
                updateMedicine(x.id, { available: !x.available }).catch((e) =>
                  setErrMsg(friendlyFirestoreError(e))
                )
              }
            >
              {x.available ? "Hide" : "Show"}
            </button>
          </span>
        </div>
      ))}
    </div>
  );
}

function SvcQ() {
  const { rows: sv, error: svErr } = useCol("services");
  const { rows: qs, error: qsErr } = useCol("queries", "createdAt");
  const [errMsg, setErrMsg] = useState("");

  return (
    <div className="space-y-6">
      {(svErr || qsErr || errMsg) && (
        <p className="text-xs rounded-xl bg-red-50 border border-red-200 px-3.5 py-2 text-red-700">
          {svErr || qsErr || errMsg}
        </p>
      )}
      <div>
        <h2 className="font-display text-2xl font-semibold mb-2">
          Patient queries ({qs.length})
        </h2>
        {!qs.length && !qsErr && (
          <p className="text-sm opacity-70">
            No queries yet. Submit one from the Ask the Doctor form on the
            homepage.
          </p>
        )}
        <div className="space-y-3">
          {[...qs].reverse().map((x) => (
            <div key={x.id} className="card p-4 space-y-2.5">
              <b>
                {x.name} · {x.phone}
              </b>
              <p className="text-sm">{x.question}</p>
              <textarea
                className="inp"
                rows={2}
                placeholder="Reply note (shown on website & WhatsApp)"
                defaultValue={x.reply}
                onBlur={(e) =>
                  updateQuery(x.id, { reply: clean(e.target.value, 1000) }).catch((err) =>
                    setErrMsg(friendlyFirestoreError(err))
                  )
                }
              />
              <div className="flex gap-2 flex-wrap">
                <button
                  className="pill"
                  onClick={() =>
                    updateQuery(x.id, {
                      status: x.status === "Replied" ? "New" : "Replied",
                    }).catch((err) => setErrMsg(friendlyFirestoreError(err)))
                  }
                >
                  {x.status}
                </button>
                <a className="pill" href={`tel:+91${x.phone}`}>
                  Call
                </a>
                <a
                  className="pill"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={`https://wa.me/91${x.phone}?text=${encodeURIComponent(
                    `Khetan Dental Care — Reply from Dr. Prachi:\n${x.reply ?? ""}\nView on site: https://khetan-dental-care.vercel.app/#status`
                  )}`}
                >
                  Reply on WhatsApp
                </a>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <h2 className="font-display text-2xl font-semibold mb-2">Services</h2>
        {!sv.length && !svErr && (
          <button
            className="cta"
            onClick={() =>
              seedDefaultServices().catch((e) => setErrMsg(friendlyFirestoreError(e)))
            }
          >
            Seed default services
          </button>
        )}
        <div className="space-y-2">
          {sv.map((x) => (
            <div key={x.id} className="card p-3 flex flex-col sm:flex-row gap-2 sm:gap-3 sm:items-center">
              <span className="flex-1 text-sm">{x.name}</span>
              <input
                className="inp w-full sm:w-44"
                defaultValue={x.fee}
                onBlur={(e) =>
                  updateService(x.id, e.target.value).catch((err) =>
                    setErrMsg(friendlyFirestoreError(err))
                  )
                }
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
