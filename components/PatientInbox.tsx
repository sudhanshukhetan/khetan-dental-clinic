"use client";

import { useEffect, useMemo, useState } from "react";
import type { User } from "firebase/auth";
import {
  type Row,
  type SavedRecordRef,
  getSavedRecords,
  saveRecordRef,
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

function RecordCard({ kind, row }: { kind: "appointment" | "query"; row: Row }) {
  const isApt = kind === "appointment";
  const status = String(row.status || (isApt ? "Pending" : "New"));
  const badgeCls = STATUS_BADGE[status] ?? "bg-cream text-ink border-line";
  const docMsg = isApt ? row.patientMessage : row.reply;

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
                : "No additional message from the doctor."
            : "Dr. Prachi has not replied on the portal yet. Replies appear here live."}
        </p>
      )}
    </div>
  );
}

export default function PatientInbox({
  user,
  initialId = "",
  compact = false,
}: {
  user?: User | null;
  initialId?: string;
  compact?: boolean;
}) {
  const [savedRefs, setSavedRefs] = useState<SavedRecordRef[]>([]);
  const [savedMap, setSavedMap] = useState<Record<string, Row>>({});
  const [uidData, setUidData] = useState<{ appointments: Row[]; queries: Row[] }>({
    appointments: [],
    queries: [],
  });

  const [lookupId, setLookupId] = useState(initialId);
  const [lookupKind, setLookupKind] = useState<"appointment" | "query">("appointment");
  const [activeLookup, setActiveLookup] = useState<{
    id: string;
    kind: "appointment" | "query";
  } | null>(initialId ? { id: initialId, kind: "appointment" } : null);
  const [lookupRow, setLookupRow] = useState<Row | null | undefined>(undefined);
  const [lookupErr, setLookupErr] = useState("");

  useEffect(() => {
    const syncRefs = () => setSavedRefs(getSavedRecords());
    syncRefs();
    window.addEventListener("khetan-dental-store-update", syncRefs);
    window.addEventListener("storage", syncRefs);
    return () => {
      window.removeEventListener("khetan-dental-store-update", syncRefs);
      window.removeEventListener("storage", syncRefs);
    };
  }, []);

  useEffect(() => {
    return subscribeUserRecordsByUid(user?.uid, setUidData);
  }, [user?.uid]);

  useEffect(() => {
    if (!savedRefs.length) return;
    const unsubs = savedRefs.map((ref) =>
      subscribeRecordById(ref.kind, ref.id, (row) => {
        setSavedMap((prev) => {
          const key = `${ref.kind}:${ref.id}`;
          if (!row) {
            const copy = { ...prev };
            delete copy[key];
            return copy;
          }
          return { ...prev, [key]: row };
        });
      })
    );
    return () => unsubs.forEach((u) => u());
  }, [savedRefs]);

  useEffect(() => {
    if (!activeLookup) return;
    setLookupErr("");
    setLookupRow(undefined);
    return subscribeRecordById(
      activeLookup.kind,
      activeLookup.id,
      (row) => {
        setLookupRow(row);
        if (row) {
          saveRecordRef({ id: row.id, kind: activeLookup.kind });
        }
      },
      (msg) => setLookupErr(msg)
    );
  }, [activeLookup]);

  const combined = useMemo(() => {
    const seen = new Set<string>();
    const list: { kind: "appointment" | "query"; row: Row }[] = [];

    for (const a of uidData.appointments) {
      const k = `appointment:${a.id}`;
      if (!seen.has(k)) {
        seen.add(k);
        list.push({ kind: "appointment", row: a });
      }
    }
    for (const q of uidData.queries) {
      const k = `query:${q.id}`;
      if (!seen.has(k)) {
        seen.add(k);
        list.push({ kind: "query", row: q });
      }
    }
    for (const ref of savedRefs) {
      const k = `${ref.kind}:${ref.id}`;
      const row = savedMap[k];
      if (row && !seen.has(k)) {
        seen.add(k);
        list.push({ kind: ref.kind, row });
      }
    }
    return list;
  }, [uidData, savedRefs, savedMap]);

  function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    const id = lookupId.trim();
    if (!id) return;
    setActiveLookup({ id, kind: lookupKind });
  }

  return (
    <section id="status" className="space-y-4">
      <div>
        <h2 className="font-display text-3xl font-semibold">
          My Appointments &amp; Doctor Messages
        </h2>
        <p className="text-sm opacity-75 mt-1">
          Live confirmation status and replies from Dr. Prachi Khetan appear here automatically on this device
          {user ? ` (and for ${user.email})` : ""}. You can also check any booking or query by its ID.
        </p>
      </div>

      {/* Lookup by ID */}
      <form onSubmit={handleLookup} className="card p-4 flex flex-col sm:flex-row gap-2.5">
        <select
          className="inp w-full sm:w-40"
          value={lookupKind}
          onChange={(e) => setLookupKind(e.target.value as "appointment" | "query")}
          aria-label="Record type"
        >
          <option value="appointment">Appointment ID</option>
          <option value="query">Query ID</option>
        </select>
        <input
          className="inp flex-1"
          placeholder="Paste your Booking or Query ID…"
          value={lookupId}
          onChange={(e) => setLookupId(e.target.value)}
        />
        <button type="submit" className="cta w-full sm:w-auto whitespace-nowrap">
          Check status
        </button>
      </form>

      {lookupErr && (
        <p className="text-xs rounded-xl bg-red-50 border border-red-200 px-3.5 py-2 text-red-700">
          {lookupErr}
        </p>
      )}

      {activeLookup && lookupRow === null && !lookupErr && (
        <p className="text-xs rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2 text-amber-900">
          No {activeLookup.kind} found with ID <code className="font-mono">{activeLookup.id}</code>. Double-check the ID or switch between Appointment ID and Query ID.
        </p>
      )}

      {combined.length > 0 ? (
        <div className="grid gap-3">
          {(compact ? combined.slice(0, 5) : combined).map(({ kind, row }) => (
            <RecordCard key={`${kind}:${row.id}`} kind={kind} row={row} />
          ))}
        </div>
      ) : (
        <div className="card p-5 text-sm opacity-75">
          No recent bookings or queries on this device yet. When you book an appointment or send a question, its live status and any message from Dr. Prachi will appear here automatically.
        </div>
      )}
    </section>
  );
}
