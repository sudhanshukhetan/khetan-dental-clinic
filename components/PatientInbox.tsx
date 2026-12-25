"use client";

import { useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";
import { validateIndianPhone } from "@/lib/phone";
import PhoneInput from "@/components/PhoneInput";
import { IS_FIREBASE_CONFIGURED } from "@/lib/firebase";
import { formatDateIN, formatDateTimeIN, formatTime12h } from "@/lib/format";
import {
  type Row,
  type Slot,
  cancelPatientAppointment,
  patientFriendlyError,
  isPastBooking,
  reschedulePatientAppointment,
  subscribeOpenDates,
  subscribeOpenSlotsForDate,
  subscribeRecordById,
  subscribeRecordsByPhone,
  subscribeUserRecordsByUid,
  SCHEDULE_END,
} from "@/lib/store";

const STATUS_BADGE: Record<string, string> = {
  Pending: "bg-amber-50 text-amber-900 border-amber-200",
  Confirmed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  Completed: "bg-sage/70 text-ink border-sage",
  Cancelled: "bg-red-50 text-red-700 border-red-200",
  New: "bg-amber-50 text-amber-900 border-amber-200",
  Replied: "bg-emerald-50 text-emerald-800 border-emerald-200",
};

function RecordCard({
  kind,
  row,
  verifiedPhone,
}: {
  kind: "appointment" | "query";
  row: Row;
  verifiedPhone?: string;
}) {
  const isApt = kind === "appointment";
  const status = String(row.status || (isApt ? "Pending" : "New"));
  const badgeCls = STATUS_BADGE[status] ?? "bg-cream text-ink border-line";
  const docMsg = isApt ? row.patientMessage : row.reply;
  const canModify = isApt && (status === "Pending" || status === "Confirmed");
  const phoneForAction = verifiedPhone || String(row.phone || "");

  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [newDate, setNewDate] = useState(String(row.date || ""));
  const [openDates, setOpenDates] = useState<{ date: string; count: number }[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [newSlot, setNewSlot] = useState<Slot | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMsg, setActionMsg] = useState("");

  useEffect(() => {
    if (!rescheduleOpen) return;
    const today = new Date();
    const min = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(today.getDate()).padStart(2, "0")}`;
    return subscribeOpenDates(min, setOpenDates);
  }, [rescheduleOpen]);

  useEffect(() => {
    if (!rescheduleOpen || !newDate) return;
    setNewSlot(null);
    return subscribeOpenSlotsForDate(newDate, setSlots);
  }, [rescheduleOpen, newDate]);

  async function doCancel() {
    setActionMsg("");
    setActionBusy(true);
    try {
      await cancelPatientAppointment(row.id, phoneForAction);
      setConfirmCancel(false);
      setActionMsg("Appointment cancelled and slot released.");
    } catch (e) {
      setActionMsg(patientFriendlyError(e, "Could not cancel right now. Please call or WhatsApp the clinic."));
    } finally {
      setActionBusy(false);
    }
  }

  async function doReschedule() {
    if (!newSlot || !newDate) return;
    setActionMsg("");
    setActionBusy(true);
    try {
      await reschedulePatientAppointment(row.id, phoneForAction, newDate, newSlot);
      setRescheduleOpen(false);
      setNewSlot(null);
      setActionMsg(`Rescheduled to ${formatDateTimeIN(newDate, newSlot.time)} (Pending confirmation).`);
    } catch (e) {
      setActionMsg(patientFriendlyError(e, "Could not reschedule right now. Please call or WhatsApp the clinic."));
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <div className="card p-4 space-y-2.5">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <p className="text-[11px] uppercase tracking-wider text-brass-dark font-medium">
            {isApt ? "Appointment" : "Doctor Query"} · ID{" "}
            <code className="font-mono text-[10px] bg-cream px-1.5 py-0.5 rounded">
              {row.id}
            </code>
          </p>
          <p className="font-medium text-sm mt-0.5">
            {isApt
              ? `${row.service} — ${formatDateTimeIN(String(row.date || ""), String(row.time || ""))}`
              : row.question}
          </p>
        </div>
        <span
          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${badgeCls}`}
        >
          {status}
        </span>
      </div>

      {isApt && row.notes && (
        <p className="text-xs opacity-75">
          <b>Your note:</b> {row.notes}
        </p>
      )}

      {docMsg ? (
        <div className="rounded-xl border border-brass/35 bg-sage/25 p-3 text-sm space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-brass-dark">
            Message from Dr. Prachi Khetan
          </p>
          <p className="leading-relaxed">{docMsg}</p>
        </div>
      ) : (
        <p className="text-xs text-ink/70">
          {isApt
            ? status === "Confirmed"
              ? "Your slot is confirmed. Please arrive 10 minutes early."
              : status === "Pending"
                ? "Waiting for Dr. Prachi's confirmation. Updates appear here automatically."
                : status === "Cancelled"
                  ? "This appointment has been cancelled."
                  : "No additional message from the doctor."
            : "Dr. Prachi has not replied on the portal yet. Replies appear here live."}
        </p>
      )}

      {/* Cancel / Reschedule Actions */}
      {canModify && (
        <div className="pt-1 flex flex-wrap gap-2 items-center">
          <button
            type="button"
            className="pill !py-1 !px-3 !text-xs !min-h-[34px]"
            onClick={() => {
              setRescheduleOpen((o) => !o);
              setConfirmCancel(false);
              setActionMsg("");
            }}
          >
            {rescheduleOpen ? "Close reschedule" : "Reschedule"}
          </button>
          {!confirmCancel ? (
            <button
              type="button"
              className="pill !py-1 !px-3 !text-xs !min-h-[34px] !border-red-200 !text-red-700 hover:!bg-red-50"
              onClick={() => {
                setConfirmCancel(true);
                setRescheduleOpen(false);
              }}
            >
              Cancel booking
            </button>
          ) : (
            <div className="flex gap-1.5 items-center flex-wrap">
              <span className="text-xs text-red-700 font-medium">Cancel this slot?</span>
              <button
                type="button"
                disabled={actionBusy}
                onClick={doCancel}
                className="rounded-full bg-red-600 text-white px-3 py-1 text-xs font-medium hover:bg-red-700 disabled:opacity-50"
              >
                {actionBusy ? "Cancelling…" : "Yes, cancel"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmCancel(false)}
                className="pill !py-1 !px-2.5 !text-xs !min-h-[30px]"
              >
                Keep
              </button>
            </div>
          )}
        </div>
      )}

      {/* Reschedule Picker */}
      {canModify && rescheduleOpen && (
        <div className="rounded-xl border border-line bg-cream/70 p-3.5 space-y-2.5">
          <p className="text-xs font-semibold">Pick a new date &amp; open slot</p>
          {openDates.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {openDates.map((d) => (
                <button
                  type="button"
                  key={d.date}
                  className="pill !py-1 !px-2.5 !text-[11px] !min-h-[30px]"
                  aria-pressed={newDate === d.date}
                  onClick={() => setNewDate(d.date)}
                >
                  {formatDateIN(d.date, false)}
                </button>
              ))}
            </div>
          )}
          <div>
            <label htmlFor={`reschedule-date-${row.id}`} className="block text-xs font-medium text-ink/80 mb-1">
              New date{newDate ? <span className="font-normal opacity-80"> · {formatDateIN(newDate)}</span> : null}
            </label>
            <input
              id={`reschedule-date-${row.id}`}
              type="date"
              className="inp sm:w-auto"
              max={SCHEDULE_END}
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {!slots.some((s) => s.state === "open" || !s.state) && (
              <span className="text-xs opacity-70">No open slots on this date.</span>
            )}
            {slots.map((s) => {
              const unavailable = s.state === "booked" || s.state === "blocked";
              return (
                <button
                  type="button"
                  key={s.id}
                  disabled={unavailable}
                  className={`pill !py-1 !px-3 !text-xs !min-h-[32px] ${unavailable ? "opacity-45 line-through cursor-not-allowed" : ""}`}
                  aria-pressed={newSlot?.id === s.id}
                  onClick={() => setNewSlot(s)}
                >
                  {formatTime12h(s.time)}
                  {s.state === "booked" ? " · Booked" : s.state === "blocked" ? " · Blocked" : ""}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={!newSlot || actionBusy}
            onClick={doReschedule}
            className="cta !py-1.5 !px-4 !text-xs"
          >
            {actionBusy ? "Rescheduling…" : "Confirm new slot"}
          </button>
        </div>
      )}

      {actionMsg && (
        <p role="status" className="text-xs rounded-xl bg-sage/45 px-3 py-2">
          {actionMsg}
        </p>
      )}
    </div>
  );
}

export default function PatientInbox({
  user,
  initialId = "",
  embedded = false,
}: {
  user?: User | null;
  initialId?: string;
  embedded?: boolean;
}) {
  const [uidData, setUidData] = useState<{ appointments: Row[]; queries: Row[] }>({
    appointments: [],
    queries: [],
  });

  const [mode, setMode] = useState<"phone" | "id">(initialId ? "id" : "phone");
  const [lookupId, setLookupId] = useState(initialId);
  const [lookupPhone, setLookupPhone] = useState("");
  const [lookupKind, setLookupKind] = useState<"appointment" | "query">("appointment");
  const [activeIdLookup, setActiveIdLookup] = useState<{
    id: string;
    kind: "appointment" | "query";
  } | null>(initialId ? { id: initialId, kind: "appointment" } : null);
  const [activePhoneLookup, setActivePhoneLookup] = useState<string>("");
  const [idRow, setIdRow] = useState<Row | null | undefined>(undefined);
  const [phoneData, setPhoneData] = useState<{ appointments: Row[]; queries: Row[] } | null>(null);
  const [lookupErr, setLookupErr] = useState("");

  useEffect(() => {
    if (initialId) {
      setMode("id");
      setLookupId(initialId);
      setActiveIdLookup({ id: initialId, kind: "appointment" });
    }
  }, [initialId]);

  useEffect(() => {
    return subscribeUserRecordsByUid(user?.uid, setUidData);
  }, [user?.uid]);

  useEffect(() => {
    if (!activeIdLookup) return;
    setLookupErr("");
    setIdRow(undefined);
    return subscribeRecordById(
      activeIdLookup.kind,
      activeIdLookup.id,
      (row) => setIdRow(row),
      (msg) => setLookupErr(msg)
    );
  }, [activeIdLookup]);

  useEffect(() => {
    if (!activePhoneLookup) return;
    setLookupErr("");
    setPhoneData(null);
    return subscribeRecordsByPhone(
      activePhoneLookup,
      (data) => setPhoneData(data),
      (msg) => setLookupErr(msg)
    );
  }, [activePhoneLookup]);

  const signedInRecords = useMemo(() => {
    const list: { kind: "appointment" | "query"; row: Row }[] = [];
    for (const a of uidData.appointments) list.push({ kind: "appointment", row: a });
    for (const q of uidData.queries) list.push({ kind: "query", row: q });
    return list;
  }, [uidData]);

  function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setLookupErr("");
    if (mode === "phone") {
      const phoneCheck = validateIndianPhone(lookupPhone);
      if (phoneCheck.status !== "valid") {
        return setLookupErr(phoneCheck.message || "Enter a valid 10-digit mobile number.");
      }
      setActiveIdLookup(null);
      setActivePhoneLookup(phoneCheck.normalized);
    } else {
      const id = lookupId.trim();
      if (!id) {
        return setLookupErr("Please enter your Booking ID or Query ID.");
      }
      setActivePhoneLookup("");
      setActiveIdLookup({ id, kind: lookupKind });
    }
  }

  return (
    <section id="status" className="space-y-4">
      <div>
        {embedded ? (
          <h2 className="font-display text-3xl font-semibold">
            My Bookings &amp; Doctor Messages
          </h2>
        ) : (
          <h1 className="font-display text-3xl sm:text-4xl font-semibold">
            My Bookings &amp; Doctor Messages
          </h1>
        )}
        <p className="text-sm opacity-75 mt-1">
          Check your appointment status, read messages from Dr. Prachi, reschedule, or cancel using <b>either</b> your 10-digit phone number or your Booking / Query ID.
          {user ? ` Signed-in bookings for ${user.email} also appear below.` : ""}
        </p>
        <p className="mt-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1 text-[11px] font-medium text-ink/80">
            <span className={`size-1.5 rounded-full ${IS_FIREBASE_CONFIGURED ? "bg-emerald-600 animate-pulse" : "bg-amber-500"}`} aria-hidden />
            {IS_FIREBASE_CONFIGURED
              ? "Live updates on — status and doctor replies appear here automatically"
              : "Local preview — updates saved in this browser appear here automatically"}
          </span>
        </p>
      </div>

      {/* Mode Switcher: By Phone Number OR By Booking/Query ID */}
      <div className="inline-flex rounded-full border border-line bg-white p-1 shadow-sm">
        <button
          type="button"
          className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
            mode === "phone" ? "bg-brass text-white shadow-sm" : "opacity-75 hover:opacity-100"
          }`}
          onClick={() => {
            setMode("phone");
            setLookupErr("");
          }}
        >
          By Phone Number
        </button>
        <button
          type="button"
          className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
            mode === "id" ? "bg-brass text-white shadow-sm" : "opacity-75 hover:opacity-100"
          }`}
          onClick={() => {
            setMode("id");
            setLookupErr("");
          }}
        >
          By Booking / Query ID
        </button>
      </div>

      <form onSubmit={handleLookup} noValidate className="card p-4 sm:p-5 grid gap-3">
        {mode === "phone" ? (
          <div className="grid sm:grid-cols-[1fr_auto] gap-3 items-end">
            <PhoneInput
              label="Mobile number (10-digit)"
              value={lookupPhone}
              onChange={setLookupPhone}
              placeholder="Enter 10-digit mobile number"
            />
            <button type="submit" className="cta w-full sm:w-auto whitespace-nowrap">
              Check Status
            </button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-[160px_1fr_auto] gap-3 items-end">
            <div>
              <label htmlFor="lookup-kind" className="block text-xs font-medium text-ink/80 mb-1">Record type</label>
              <select
                id="lookup-kind"
                className="inp"
                value={lookupKind}
                onChange={(e) => setLookupKind(e.target.value as "appointment" | "query")}
              >
                <option value="appointment">Appointment ID</option>
                <option value="query">Query ID</option>
              </select>
            </div>
            <div>
              <label htmlFor="lookup-id" className="block text-xs font-medium text-ink/80 mb-1">Booking / Query ID</label>
              <input
                id="lookup-id"
                className="inp"
                placeholder="Paste your Booking or Query ID…"
                autoComplete="off"
                value={lookupId}
                onChange={(e) => setLookupId(e.target.value)}
              />
            </div>
            <button type="submit" className="cta w-full sm:w-auto whitespace-nowrap">
              Check Status
            </button>
          </div>
        )}
      </form>

      {lookupErr && (
        <p role="alert" className="text-xs rounded-xl bg-red-50 border border-red-200 px-3.5 py-2 text-red-700">
          {lookupErr}
        </p>
      )}

      {/* Result for ID lookup */}
      {activeIdLookup && idRow === undefined && !lookupErr && (
        <p role="status" className="text-xs text-ink/70">Checking…</p>
      )}
      {activePhoneLookup && phoneData === null && !lookupErr && (
        <p role="status" className="text-xs text-ink/70">Checking…</p>
      )}
      {activeIdLookup && idRow === null && !lookupErr && (
        <p className="text-xs rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-amber-900">
          No {activeIdLookup.kind} found with ID <code className="font-mono">{activeIdLookup.id}</code>.
        </p>
      )}

      {activeIdLookup && idRow && (
        <RecordCard kind={activeIdLookup.kind} row={idRow} />
      )}

      {/* Results for Phone lookup */}
      {activePhoneLookup && phoneData && !phoneData.appointments.length && !phoneData.queries.length && !lookupErr && (
        <p className="text-xs rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-amber-900">
          No appointments or queries found for <b>{activePhoneLookup}</b>.
        </p>
      )}

      {activePhoneLookup && phoneData && (phoneData.appointments.length > 0 || phoneData.queries.length > 0) && (
        <div className="space-y-4">
          {phoneData.appointments.filter((a) => !isPastBooking(a)).map((a) => (
            <RecordCard key={`apt:${a.id}`} kind="appointment" row={a} verifiedPhone={activePhoneLookup} />
          ))}
          {phoneData.queries.map((q) => (
            <RecordCard key={`qry:${q.id}`} kind="query" row={q} verifiedPhone={activePhoneLookup} />
          ))}
          {phoneData.appointments.some((a) => isPastBooking(a)) && (
            <div className="space-y-2.5 pt-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink/70">
                Past Bookings
              </p>
              {phoneData.appointments.filter((a) => isPastBooking(a)).map((a) => (
                <RecordCard key={`past:${a.id}`} kind="appointment" row={a} verifiedPhone={activePhoneLookup} />
              ))}
            </div>
          )}
        </div>
      )}

      {signedInRecords.length > 0 && (
        <div className="space-y-3 pt-2">
          <h2 className="font-display text-2xl font-semibold">
            Your Google Account Bookings &amp; Queries
          </h2>
          {signedInRecords
            .filter(({ kind, row }) => kind !== "appointment" || !isPastBooking(row))
            .map(({ kind, row }) => (
              <RecordCard key={`${kind}:${row.id}`} kind={kind} row={row} />
            ))}
          {signedInRecords.some(({ kind, row }) => kind === "appointment" && isPastBooking(row)) && (
            <div className="space-y-2.5 pt-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink/70">
                Past Bookings
              </p>
              {signedInRecords
                .filter(({ kind, row }) => kind === "appointment" && isPastBooking(row))
                .map(({ kind, row }) => (
                  <RecordCard key={`past:${kind}:${row.id}`} kind={kind} row={row} />
                ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
