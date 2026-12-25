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
import { formatDateIN, formatDateTimeIN, formatTime12h } from "@/lib/format";
import { onAuthStateChanged, signOut, type User } from "firebase/auth";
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
      {t === "Slots" && <Slots />}
      {t === "Queries & Services" && <SvcQ />}
      {t === "Medicines" && <Meds />}
      {t === "AI X-Ray" && <XrayAnalyzer defaultView="doctor" compact />}
    </main>
  );
}

function Slots() {
  const { rows: slots, error } = useCol("slots", "date");
  const [d, setD] = useState("");
  const [tm, setTm] = useState("10:00");
  const [cap, setCap] = useState(1);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    setD((prev) => prev || getLocalTodayISO());
  }, []);

  // Automatically remove slots whose date/time has already passed
  const activeSlots = slots.filter((s) => !isSlotExpired(s.date, s.time));
  useEffect(() => {
    const expired = slots.filter((s) => isSlotExpired(s.date, s.time));
    if (!expired.length) return;
    expired.forEach((s) => {
      removeSlot(s.id).catch(() => {});
    });
  }, [slots]);

  async function handleAdd() {
    if (!d) return setMsg("Please select a date first.");
    setMsg("");
    setBusy(true);
    try {
      await addSlot(d, tm, cap);
      setMsg(`Added slot ${d} at ${tm}.`);
    } catch (err) {
      setMsg(friendlyFirestoreError(err, "Could not add slot."));
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickDay() {
    if (!d) return setMsg("Please select a date first.");
    setMsg("");
    setBusy(true);
    try {
      await Promise.all(
        ["10:00", "11:30", "15:30", "17:00"].map((tmSlot) => addSlot(d, tmSlot, cap))
      );
      setMsg(`Added 4 clinic slots for ${d}.`);
    } catch (err) {
      setMsg(friendlyFirestoreError(err, "Could not add day slots."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="card p-4 grid grid-cols-1 sm:flex gap-2.5 flex-wrap items-center">
        <input
          type="date"
          className="inp w-full sm:w-auto"
          value={d}
          onChange={(e) => setD(e.target.value)}
        />
        <input
          type="time"
          className="inp w-full sm:w-auto"
          value={tm}
          onChange={(e) => setTm(e.target.value)}
        />
        <input
          type="number"
          min={1}
          className="inp w-full sm:w-24"
          value={cap}
          onChange={(e) => setCap(Math.max(1, +e.target.value || 1))}
        />
        <button
          className="cta w-full sm:w-auto"
          disabled={busy}
          onClick={handleAdd}
        >
          {busy ? "Saving…" : "Add slot"}
        </button>
        <button
          type="button"
          className="pill w-full sm:w-auto !text-xs"
          disabled={busy}
          onClick={handleQuickDay}
        >
          + Add 4 slots for {d || "day"}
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

      {!activeSlots.length && !error && (
        <p className="text-sm opacity-70">No upcoming slots yet. Add one above.</p>
      )}

      <div className="grid gap-2">
        {activeSlots.map((s) => (
          <div
            key={s.id}
            className="card p-3 flex justify-between items-center gap-2 flex-wrap"
          >
            <span className="text-sm">
              <b>{formatDateIN(s.date)}</b> · {formatTime12h(s.time)} · {s.booked}/{s.capacity} booked{" "}
              {!s.open && (
                <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-900">
                  Blocked
                </span>
              )}
            </span>
            <span className="flex gap-2">
              <button
                className="pill"
                onClick={() =>
                  toggleSlotOpen(s.id, !s.open).catch((e) =>
                    setMsg(friendlyFirestoreError(e))
                  )
                }
              >
                {s.open ? "Block" : "Open"}
              </button>
              <button
                className="pill"
                onClick={() =>
                  removeSlot(s.id).catch((e) => setMsg(friendlyFirestoreError(e)))
                }
              >
                Delete
              </button>
            </span>
          </div>
        ))}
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
              {formatDateTimeIN(String(x.date||""), String(x.time||""))}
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
                  updateAppointment(x.id, {
                    status: s,
                    statusUpdatedAt: Date.now(),
                  }).catch((e) => setErrMsg(friendlyFirestoreError(e)))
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
                `Khetan Dental Care update\nBooking ID: ${x.id}\nWhen: ${formatDateTimeIN(String(x.date||""), String(x.time||""))}\nStatus: ${x.status}${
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
