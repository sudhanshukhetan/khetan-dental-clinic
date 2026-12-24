"use client";

import { useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";
import { validateIndianPhone } from "@/lib/phone";
import PhoneInput from "@/components/PhoneInput";
import {
  type Row,
  type Slot,
  cancelPatientAppointment,
  friendlyFirestoreError,
  reschedulePatientAppointment,
  subscribeOpenDates,
  subscribeOpenSlotsForDate,
  subscribeRecordById,
  subscribeUserRecordsByUid,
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
      setActionMsg(friendlyFirestoreError(e, "Could not cancel appointment."));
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
      setActionMsg(`Rescheduled to ${newDate} at ${newSlot.time} (Pending confirmation).`);
    } catch (e) {
      setActionMsg(friendlyFirestoreError(e, "Could not reschedule appointment."));
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <div className="card p-4 space-y-2.5">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <p className="text-[11px] uppercase tracking-wider text-brass font-medium">
            {isApt ? "Appointment" : "Doctor Query"} · ID{" "}
            <code className="font-mono text-[10px] bg-cream px-1.5 py-0.5 rounded">
              {row.id}
            </code>
          </p>
          <p className="font-medium text-sm mt-0.5">
            {isApt
              ? `${row.service} — ${row.date} at ${row.time}`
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
        <p className="text-xs opacity-65">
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
                  {d.date} · {d.count} open
                </button>
              ))}
            </div>
          )}
          <input
            type="date"
            className="inp sm:w-auto"
            value={newDate}
            onChange={(e) => setNewDate(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            {!slots.length && (
              <span className="text-xs opacity-70">No open slots on this date.</span>
            )}
            {slots.map((s) => (
              <button
                type="button"
                key={s.id}
                className="pill !py-1 !px-3 !text-xs !min-h-[32px]"
                aria-pressed={newSlot?.id === s.id}
                onClick={() => setNewSlot(s)}
              >
                {s.time} · {s.capacity - s.booked} left
              </button>
            ))}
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
}: {
  user?: User | null;
  initialId?: string;
}) {
  const [uidData, setUidData] = useState<{ appointments: Row[]; queries: Row[] }>({
    appointments: [],
    queries: [],
  });

  const [lookupId, setLookupId] = useState(initialId);
  const [lookupPhone, setLookupPhone] = useState("");
  const [lookupKind, setLookupKind] = useState<"appointment" | "query">("appointment");
  const [activeLookup, setActiveLookup] = useState<{
    id: string;
    phone: string;
    kind: "appointment" | "query";
  } | null>(null);
  const [lookupRow, setLookupRow] = useState<Row | null | undefined>(undefined);
  const [lookupErr, setLookupErr] = useState("");

  useEffect(() => {
    if (initialId) setLookupId(initialId);
  }, [initialId]);

  useEffect(() => {
    return subscribeUserRecordsByUid(user?.uid, setUidData);
  }, [user?.uid]);

  useEffect(() => {
    if (!activeLookup) return;
    setLookupErr("");
    setLookupRow(undefined);
    return subscribeRecordById(
      activeLookup.kind,
      activeLookup.id,
      (row) => {
        if (!row || row.phone !== activeLookup.phone) {
          setLookupRow(null);
        } else {
          setLookupRow(row);
        }
      },
      (msg) => setLookupErr(msg)
    );
  }, [activeLookup]);

  const signedInRecords = useMemo(() => {
    const list: { kind: "appointment" | "query"; row: Row }[] = [];
    for (const a of uidData.appointments) list.push({ kind: "appointment", row: a });
    for (const q of uidData.queries) list.push({ kind: "query", row: q });
    return list;
  }, [uidData]);

  function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setLookupErr("");
    const id = lookupId.trim();
    const phoneCheck = validateIndianPhone(lookupPhone);
    if (!id) {
      return setLookupErr("Please enter your Booking ID or Query ID.");
    }
    if (phoneCheck.status !== "valid") {
      return setLookupErr(phoneCheck.message || "Enter the 10-digit phone number used when booking.");
    }
    setActiveLookup({ id, phone: phoneCheck.normalized, kind: lookupKind });
  }

  return (
    <section id="status" className="space-y-4">
      <div>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold">
          My Bookings &amp; Doctor Messages
        </h1>
        <p className="text-sm opacity-75 mt-1">
          For privacy, enter both your <b>Booking / Query ID</b> and the <b>10-digit phone number</b> you used when booking to check status, read messages from Dr. Prachi, reschedule, or cancel.
          {user ? ` Signed-in bookings for ${user.email} also appear below.` : ""}
        </p>
      </div>

      {/* Private Lookup: ID + Phone Number required */}
      <form onSubmit={handleLookup} noValidate className="card p-4 sm:p-5 grid gap-3">
        <div className="grid sm:grid-cols-3 gap-3">
          <select
            className="inp"
            value={lookupKind}
            onChange={(e) => setLookupKind(e.target.value as "appointment" | "query")}
            aria-label="Record type"
          >
            <option value="appointment">Appointment ID</option>
            <option value="query">Query ID</option>
          </select>
          <input
            className="inp sm:col-span-2"
            placeholder="Paste your Booking or Query ID…"
            value={lookupId}
            onChange={(e) => setLookupId(e.target.value)}
          />
        </div>
        <div className="grid sm:grid-cols-[1fr_auto] gap-3 items-start">
          <PhoneInput
            value={lookupPhone}
            onChange={setLookupPhone}
            placeholder="10-digit phone number used for booking"
          />
          <button type="submit" className="cta w-full sm:w-auto whitespace-nowrap">
            Verify &amp; Check Status
          </button>
        </div>
      </form>

      {lookupErr && (
        <p role="alert" className="text-xs rounded-xl bg-red-50 border border-red-200 px-3.5 py-2 text-red-700">
          {lookupErr}
        </p>
      )}

      {activeLookup && lookupRow === null && !lookupErr && (
        <p className="text-xs rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-amber-900">
          No matching {activeLookup.kind} found for that ID and phone number. Double-check both fields or switch between Appointment ID and Query ID.
        </p>
      )}

      {activeLookup && lookupRow && (
        <RecordCard
          kind={activeLookup.kind}
          row={lookupRow}
          verifiedPhone={activeLookup.phone}
        />
      )}

      {signedInRecords.length > 0 && (
        <div className="space-y-3 pt-2">
          <h2 className="font-display text-2xl font-semibold">
            Your Google Account Bookings &amp; Queries
          </h2>
          {signedInRecords.map(({ kind, row }) => (
            <RecordCard key={`${kind}:${row.id}`} kind={kind} row={row} />
          ))}
        </div>
      )}
    </section>
  );
}
