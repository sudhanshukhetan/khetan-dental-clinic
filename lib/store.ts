"use client";

import {
  collection,
  doc,
  getDocs,
  query,
  where,
  limit,
  runTransaction,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";
import { db, IS_FIREBASE_CONFIGURED, clean } from "@/lib/firebase";
import { SERVICES } from "@/lib/data";
import {
  SCHEDULE_START,
  SCHEDULE_END,
  addDaysISO,
  countOpen,
  isGeneratedDate,
  isGeneratedSlot,
  mergeSlotsForDate,
  type ScheduleSlot,
} from "@/lib/schedule";

export {
  SCHEDULE_START,
  SCHEDULE_END,
  SCHEDULE_TIMES,
  TOTAL_GENERATED_SLOTS,
  isGeneratedDate,
  isGeneratedSlot,
} from "@/lib/schedule";
import { validateIndianPhone } from "@/lib/phone";

export type Row = { id: string; [k: string]: any };

export type Slot = ScheduleSlot;

type CollectionName = "slots" | "appointments" | "medicines" | "services" | "queries";

const LOCAL_PREFIX = "khetan_dental_";
const LOCAL_EVENT = "khetan-dental-store-update";
const MY_RECORDS_KEY = `${LOCAL_PREFIX}my_records_v1`;
const SEED_FLAG = `${LOCAL_PREFIX}seeded_v1`;
const FEES_VERSION_FLAG = `${LOCAL_PREFIX}fees_v2`;
const WRITE_TIMEOUT_MS = 12000;

export type SavedRecordRef = {
  id: string;
  kind: "appointment" | "query";
};

export function getSavedRecords(): SavedRecordRef[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(MY_RECORDS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRecordRef(ref: SavedRecordRef) {
  if (typeof window === "undefined") return;
  const existing = getSavedRecords().filter(
    (x) => !(x.id === ref.id && x.kind === ref.kind)
  );
  const next = [ref, ...existing].slice(0, 15);
  window.localStorage.setItem(MY_RECORDS_KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent(LOCAL_EVENT, { detail: { name: "my_records" } }));
}

export function isSlotExpired(date: string, time: string, now = Date.now()): boolean {
  if (!date || !time) return false;
  const dt = new Date(`${date}T${time}:00`);
  if (Number.isNaN(dt.getTime())) return false;
  return dt.getTime() <= now;
}

/** Returns true when a Completed or Cancelled booking is older than 1 day (24 hours). */
export function isPastBooking(apt: Row, now = Date.now()): boolean {
  if (apt.status !== "Completed" && apt.status !== "Cancelled") return false;
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  if (typeof apt.statusUpdatedAt === "number") {
    return now - apt.statusUpdatedAt >= ONE_DAY_MS;
  }
  if (apt.statusUpdatedAt?.seconds) {
    return now - apt.statusUpdatedAt.seconds * 1000 >= ONE_DAY_MS;
  }
  if (apt.date && apt.time) {
    const dt = new Date(`${apt.date}T${apt.time}:00`);
    if (!Number.isNaN(dt.getTime())) {
      return now - dt.getTime() >= ONE_DAY_MS;
    }
  }
  return false;
}

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new Error(
          `${label} timed out. Check your internet connection and verify Firestore Database is created & enabled in Firebase Console.`
        )
      );
    }, WRITE_TIMEOUT_MS);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

export const SLOTS_LOAD_ERROR =
  "Online slots couldn't load right now. Please call or WhatsApp the clinic to book.";

/** Patient-facing error: never leaks Firestore/rules/config jargon. */
export function patientFriendlyError(err: any, fallback: string): string {
  if (err?.message === "full") return "That slot just filled up — pick another.";
  if (err?.message === "slot_taken") return "That slot is already booked. Please pick another slot.";
  if (err?.message === "invalid_phone") return "Please enter a valid 10-digit mobile number.";
  if (typeof err?.message === "string" && err.message.includes("already passed"))
    return "That slot time has already passed — please pick a later slot.";
  return fallback;
}

export function friendlyFirestoreError(err: any, fallback = "Operation failed."): string {
  const code = err?.code || "";
  if (code === "permission-denied") {
    return "Permission denied by Firestore rules. Make sure firestore.rules is deployed and (for Doctor Portal) you are signed in as dr.prachikhetan.bds18@gmail.com.";
  }
  if (code === "unavailable" || code === "failed-precondition") {
    return "Firestore database is currently unreachable or not initialized in Firebase Console.";
  }
  if (err?.message === "full") return "That slot just filled up — pick another.";
  if (err?.message === "slot_taken") return "That slot is already booked. Pick the next free slot or confirm overbook/waiting.";
  if (err?.message === "invalid_phone") return "Please enter a valid 10-digit mobile number.";
  return err?.message || fallback;
}

function todayOffsetISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function makeId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function readLocal(name: CollectionName): Row[] {
  if (typeof window === "undefined") return [];
  ensureLocalSeed();
  try {
    const raw = window.localStorage.getItem(`${LOCAL_PREFIX}${name}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocal(name: CollectionName, rows: Row[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(`${LOCAL_PREFIX}${name}`, JSON.stringify(rows));
  window.dispatchEvent(new CustomEvent(LOCAL_EVENT, { detail: { name } }));
}

function ensureLocalSeed() {
  if (typeof window === "undefined") return;
  if (!window.localStorage.getItem(SEED_FLAG)) {
    const sampleSlots: Slot[] = [];
    const defaultTimes = ["10:00", "11:30", "15:30", "17:00"];
    for (let i = 0; i < 7; i++) {
      const date = todayOffsetISO(i);
      for (const time of defaultTimes) {
        sampleSlots.push({
          id: `${date}_${time}`,
          date,
          time,
          capacity: 2,
          booked: 0,
          open: true,
        });
      }
    }

    const sampleServices: Row[] = SERVICES.map(([name, fee], i) => ({
      id: String(i),
      name,
      fee,
    }));

    const sampleMedicines: Row[] = [
      { id: "med_1", name: "Amoxicillin 500mg (10 caps)", price: 95, stock: 24, available: true },
      { id: "med_2", name: "Chlorhexidine Mouthwash 150ml", price: 140, stock: 4, available: true },
    ];

    window.localStorage.setItem(`${LOCAL_PREFIX}slots`, JSON.stringify(sampleSlots));
    window.localStorage.setItem(`${LOCAL_PREFIX}services`, JSON.stringify(sampleServices));
    window.localStorage.setItem(`${LOCAL_PREFIX}medicines`, JSON.stringify(sampleMedicines));
    window.localStorage.setItem(`${LOCAL_PREFIX}appointments`, JSON.stringify([]));
    window.localStorage.setItem(`${LOCAL_PREFIX}queries`, JSON.stringify([]));
    window.localStorage.setItem(SEED_FLAG, "1");
    window.localStorage.setItem(FEES_VERSION_FLAG, "1");
    return;
  }

  // Upgrade default fees once without touching user appointments, slots, or queries
  if (!window.localStorage.getItem(FEES_VERSION_FLAG)) {
    const updatedServices: Row[] = SERVICES.map(([name, fee], i) => ({
      id: String(i),
      name,
      fee,
    }));
    window.localStorage.setItem(`${LOCAL_PREFIX}services`, JSON.stringify(updatedServices));
    window.localStorage.setItem(FEES_VERSION_FLAG, "1");
  }
}

function sortRows(rows: Row[], order?: string): Row[] {
  if (!order) return rows;
  return [...rows].sort((a, b) => {
    const av = a[order];
    const bv = b[order];
    if (typeof av === "number" && typeof bv === "number") return av - bv;
    if (av?.seconds !== undefined && bv?.seconds !== undefined) return av.seconds - bv.seconds;
    return String(av ?? "").localeCompare(String(bv ?? ""));
  });
}

export function subscribeCollection(
  name: CollectionName,
  cb: (rows: Row[]) => void,
  order?: string,
  onError?: (msg: string) => void
): () => void {
  if (IS_FIREBASE_CONFIGURED) {
    const ref = order
      ? query(collection(db, name), orderBy(order))
      : collection(db, name);
    return onSnapshot(
      ref,
      (snap) => {
        cb(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      (err) => {
        onError?.(friendlyFirestoreError(err, `Could not load ${name}.`));
      }
    );
  }

  const emit = () => cb(sortRows(readLocal(name), order));
  emit();

  const onLocal = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (!detail?.name || detail.name === name) emit();
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === `${LOCAL_PREFIX}${name}` || e.key === null) emit();
  };

  window.addEventListener(LOCAL_EVENT, onLocal);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(LOCAL_EVENT, onLocal);
    window.removeEventListener("storage", onStorage);
  };
}

/** Real-time slots for a date, merged with the generated 365-day
 * schedule (27 Jan 2027 - 26 Jan 2028, half-hourly 10:00-18:30).
 * Generated dates return all 18 slots with state open/booked/blocked
 * (past ones filtered out); other dates return manual open slots.
 * Doctor cancel/block/unblock updates appear immediately. */
export function subscribeOpenSlotsForDate(
  date: string,
  cb: (slots: Slot[]) => void,
  onError?: (msg: string) => void
): () => void {
  if (!date) {
    cb([]);
    return () => {};
  }
  const present = (stored: Slot[]) => {
    const merged = mergeSlotsForDate(date, stored);
    cb(
      isGeneratedDate(date)
        ? merged.filter((x) => x.state !== "past")
        : merged.filter((x) => x.state === "open")
    );
  };

  if (IS_FIREBASE_CONFIGURED) {
    const ref = query(collection(db, "slots"), where("date", "==", date));
    return onSnapshot(
      ref,
      (snap) => present(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Slot, "id">) }))),
      (err) => {
        onError?.(patientFriendlyError(err, SLOTS_LOAD_ERROR));
      }
    );
  }

  const emit = () => present(readLocal("slots") as Slot[]);
  emit();
  const onLocal = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (!detail?.name || detail.name === "slots" || detail.name === "appointments") emit();
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === `${LOCAL_PREFIX}slots` || e.key === null) emit();
  };
  window.addEventListener(LOCAL_EVENT, onLocal);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(LOCAL_EVENT, onLocal);
    window.removeEventListener("storage", onStorage);
  };
}

/** Real-time list of upcoming dates that have at least 1 open slot.
 * Includes generated-schedule dates (from 27 Jan 2027) with live counts. */
export function subscribeOpenDates(
  minDate: string,
  cb: (dates: { date: string; count: number }[]) => void
): () => void {
  const aggregate = (rows: Slot[]) => {
    const counts = new Map<string, number>();
    for (const s of rows) {
      if (isGeneratedDate(s.date)) continue; // handled via merge below
      if (!s.open || s.booked >= s.capacity || isSlotExpired(s.date, s.time)) continue;
      if (minDate && s.date < minDate) continue;
      counts.set(s.date, (counts.get(s.date) ?? 0) + (s.capacity - s.booked));
    }
    // Generated dates: next 21 days from max(minDate, schedule start).
    const genStart = minDate && minDate > SCHEDULE_START ? minDate : SCHEDULE_START;
    for (let i = 0; i < 21; i++) {
      const date = addDaysISO(genStart, i);
      if (date > SCHEDULE_END) break;
      if (minDate && date < minDate) continue;
      const open = countOpen(mergeSlotsForDate(date, rows));
      if (open > 0) counts.set(date, open);
    }
    cb(
      Array.from(counts.entries())
        .filter(([date]) => !minDate || date >= minDate)
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(0, 7)
        .map(([date, count]) => ({ date, count }))
    );
  };

  if (IS_FIREBASE_CONFIGURED) {
    return onSnapshot(
      collection(db, "slots"),
      (snap) => {
        aggregate(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Slot, "id">) })));
      },
      () => cb([])
    );
  }

  const emit = () => aggregate(readLocal("slots") as Slot[]);
  emit();
  const onLocal = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (!detail?.name || detail.name === "slots" || detail.name === "appointments") emit();
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === `${LOCAL_PREFIX}slots` || e.key === null) emit();
  };
  window.addEventListener(LOCAL_EVENT, onLocal);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(LOCAL_EVENT, onLocal);
    window.removeEventListener("storage", onStorage);
  };
}

export async function getOpenSlotsForDate(date: string): Promise<Slot[]> {
  if (!date) return [];
  let stored: Slot[];
  if (IS_FIREBASE_CONFIGURED) {
    const s = await withTimeout(
      getDocs(query(collection(db, "slots"), where("date", "==", date))),
      "Loading slots"
    );
    stored = s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Slot, "id">) }));
  } else {
    stored = readLocal("slots") as Slot[];
  }
  const merged = mergeSlotsForDate(date, stored);
  return isGeneratedDate(date)
    ? merged.filter((x) => x.state !== "past")
    : merged.filter((x) => x.state === "open");
}

export async function bookAppointment(input: {
  name: string;
  phone: string;
  date: string;
  time: string;
  slotId: string;
  service: string;
  notes: string;
  uid?: string | null;
}): Promise<string> {
  if (isSlotExpired(input.date, input.time)) {
    throw new Error("That slot time has already passed — please pick a later slot.");
  }
  const phoneCheck = validateIndianPhone(input.phone);
  if (phoneCheck.status !== "valid") {
    throw new Error("invalid_phone");
  }
  const normalizedPhone = phoneCheck.normalized;
  const safeNotes = clean(input.notes, 500);
  if (IS_FIREBASE_CONFIGURED) {
    const aref = doc(collection(db, "appointments"));
    const sref = doc(db, "slots", input.slotId);
    await withTimeout(
      runTransaction(db, async (tx) => {
        const s = (await tx.get(sref)).data() as Slot | undefined;
        if (!s) {
          // Generated schedule slot: create its lock doc on first booking.
          if (!isGeneratedSlot(input.date, input.time)) throw new Error("full");
          tx.set(sref, {
            date: input.date,
            time: input.time,
            capacity: 1,
            booked: 1,
            open: true,
            auto: true,
          });
        } else {
          if (!s.open || s.booked >= s.capacity) throw new Error("full");
          tx.update(sref, { booked: s.booked + 1 });
        }
        const docData: Record<string, any> = {
          name: input.name,
          phone: normalizedPhone,
          date: input.date,
          time: input.time,
          slotId: input.slotId,
          service: input.service,
          notes: safeNotes,
          consent: true,
          status: "Pending",
          createdAt: serverTimestamp(),
        };
        if (input.uid) docData.uid = input.uid;
        tx.set(aref, docData);
      }),
      "Booking appointment"
    );
    saveRecordRef({ id: aref.id, kind: "appointment" });
    return aref.id;
  }

  const slots = readLocal("slots") as Slot[];
  const idx = slots.findIndex((s) => s.id === input.slotId);
  if (idx === -1) {
    if (!isGeneratedSlot(input.date, input.time)) throw new Error("full");
    slots.push({
      id: input.slotId,
      date: input.date,
      time: input.time,
      capacity: 1,
      booked: 1,
      open: true,
      auto: true,
    });
  } else {
    if (!slots[idx].open || slots[idx].booked >= slots[idx].capacity) {
      throw new Error("full");
    }
    slots[idx] = { ...slots[idx], booked: slots[idx].booked + 1 };
  }
  writeLocal("slots", slots);

  const id = makeId("apt");
  const appts = readLocal("appointments");
  appts.push({
    id,
    name: input.name,
    phone: normalizedPhone,
    date: input.date,
    time: input.time,
    slotId: input.slotId,
    service: input.service,
    notes: safeNotes,
    consent: true,
    status: "Pending",
    uid: input.uid || undefined,
    createdAt: Date.now(),
  });
  writeLocal("appointments", appts);
  saveRecordRef({ id, kind: "appointment" });
  return id;
}


export type WalkInInput = {
  name: string;
  phone: string;
  age?: string;
  gender?: string;
  service: string;
  notes: string;
  doctor?: string;
  amountPaid?: string;
  date: string; // today ISO
  time: string; // slot start HH:MM (current/next half hour)
  occupySlot: boolean;
  allowOverbook?: boolean;
};

/**
 * Register a walk-in patient (Doctor Portal). Stored in appointments
 * with source:"walk-in" so history/status stay unified. Gets a daily
 * token number (transactional counter). Optionally occupies the
 * current/next half-hour slot so online patients cannot double-book;
 * if that slot is already booked, throws "slot_taken" unless
 * allowOverbook is set (then slotHeld:false, cancelling the walk-in
 * does not free the other patient's slot). Cancelling a slot-holding
 * walk-in reopens the slot via setAppointmentStatus.
 */
export async function registerWalkIn(
  input: WalkInInput
): Promise<{ id: string; token: number; slotHeld: boolean; overbook: boolean }> {
  const phoneCheck = validateIndianPhone(input.phone);
  if (phoneCheck.status !== "valid") throw new Error("invalid_phone");
  const slotId = `${input.date}_${input.time}`;
  const base: Record<string, any> = {
    name: clean(input.name, 80),
    phone: phoneCheck.normalized,
    age: clean(input.age || "", 10),
    gender: clean(input.gender || "", 20),
    date: input.date,
    time: input.time,
    slotId: input.occupySlot ? slotId : "",
    service: clean(input.service, 80),
    notes: clean(input.notes, 500),
    doctor: clean(input.doctor || "Dr. Prachi Khetan", 80),
    amountPaid: clean(input.amountPaid || "", 40),
    source: "walk-in",
    consent: true,
    status: "Waiting",
  };
  if (!base.name) throw new Error("invalid");

  if (IS_FIREBASE_CONFIGURED) {
    const aref = doc(collection(db, "appointments"));
    const cref = doc(db, "counters", `walkin-${input.date}`);
    const sref = doc(db, "slots", slotId);
    let token = 0;
    let slotHeld = false;
    let overbook = false;
    await withTimeout(
      runTransaction(db, async (tx) => {
        const counter = (await tx.get(cref)).data() as Row | undefined;
        token = (typeof counter?.count === "number" ? counter.count : 0) + 1;
        if (input.occupySlot) {
          const s = (await tx.get(sref)).data() as Slot | undefined;
          if (!s) {
            tx.set(sref, {
              date: input.date, time: input.time, capacity: 1, booked: 1,
              open: true, auto: isGeneratedSlot(input.date, input.time),
            });
            slotHeld = true;
          } else if (s.open && s.booked < s.capacity) {
            tx.update(sref, { booked: s.booked + 1 });
            slotHeld = true;
          } else if (input.allowOverbook) {
            overbook = true;
          } else {
            throw new Error("slot_taken");
          }
        }
        tx.set(cref, { count: token, date: input.date });
        tx.set(aref, {
          ...base, token, slotHeld, overbook,
          createdAt: serverTimestamp(), statusUpdatedAt: Date.now(),
        });
      }),
      "Registering walk-in"
    );
    return { id: aref.id, token, slotHeld, overbook };
  }

  const appts = readLocal("appointments");
  const token =
    Math.max(
      0,
      ...appts
        .filter((x) => x.source === "walk-in" && x.date === input.date)
        .map((x) => (typeof x.token === "number" ? x.token : 0))
    ) + 1;
  let slotHeld = false;
  let overbook = false;
  if (input.occupySlot) {
    const slots = readLocal("slots") as Slot[];
    const idx = slots.findIndex((x) => x.id === slotId);
    if (idx === -1) {
      slots.push({ id: slotId, date: input.date, time: input.time, capacity: 1, booked: 1, open: true, auto: isGeneratedSlot(input.date, input.time) });
      slotHeld = true;
      writeLocal("slots", slots);
    } else if (slots[idx].open && slots[idx].booked < slots[idx].capacity) {
      slots[idx] = { ...slots[idx], booked: slots[idx].booked + 1 };
      slotHeld = true;
      writeLocal("slots", slots);
    } else if (input.allowOverbook) {
      overbook = true;
    } else {
      throw new Error("slot_taken");
    }
  }
  const id = makeId("walkin");
  appts.push({ id, ...base, token, slotHeld, overbook, createdAt: Date.now(), statusUpdatedAt: Date.now() });
  writeLocal("appointments", appts);
  return { id, token, slotHeld, overbook };
}

export async function submitQuery(input: {
  name: string;
  phone: string;
  question: string;
  uid?: string | null;
}): Promise<string> {
  const phoneCheck = validateIndianPhone(input.phone);
  const payload: Record<string, any> = {
    name: clean(input.name, 80),
    phone: phoneCheck.normalized,
    question: clean(input.question, 1000),
    status: "New",
  };
  if (input.uid) payload.uid = input.uid;
  if (!payload.name || phoneCheck.status !== "valid" || !payload.question) {
    throw new Error("invalid");
  }

  if (IS_FIREBASE_CONFIGURED) {
    const ref = await withTimeout(
      addDoc(collection(db, "queries"), {
        ...payload,
        createdAt: serverTimestamp(),
      }),
      "Sending query"
    );
    saveRecordRef({ id: ref.id, kind: "query" });
    return ref.id;
  }

  const id = makeId("qry");
  const rows = readLocal("queries");
  rows.push({ id, ...payload, createdAt: Date.now() });
  writeLocal("queries", rows);
  saveRecordRef({ id, kind: "query" });
  return id;
}

/** Subscribe to a single appointment or query by ID in real time. */
export function subscribeRecordById(
  kind: "appointment" | "query",
  id: string,
  cb: (row: Row | null) => void,
  onError?: (msg: string) => void
): () => void {
  const col: CollectionName = kind === "appointment" ? "appointments" : "queries";
  const cleanId = id.trim();
  if (!cleanId) {
    cb(null);
    return () => {};
  }

  if (IS_FIREBASE_CONFIGURED) {
    return onSnapshot(
      doc(db, col, cleanId),
      (snap) => {
        cb(snap.exists() ? { id: snap.id, ...snap.data() } : null);
      },
      (err) => {
        onError?.(patientFriendlyError(err, "We couldn't load your status right now. Please call or WhatsApp the clinic."));
      }
    );
  }

  const emit = () => {
    const found = readLocal(col).find((x) => x.id === cleanId) ?? null;
    cb(found);
  };
  emit();

  const onLocal = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (!detail?.name || detail.name === col) emit();
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === `${LOCAL_PREFIX}${col}` || e.key === null) emit();
  };

  window.addEventListener(LOCAL_EVENT, onLocal);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(LOCAL_EVENT, onLocal);
    window.removeEventListener("storage", onStorage);
  };
}

/** Subscribe to all appointments & queries belonging to a signed-in Google user (uid). */
export function subscribeUserRecordsByUid(
  uid: string | null | undefined,
  cb: (data: { appointments: Row[]; queries: Row[] }) => void
): () => void {
  if (!uid) {
    cb({ appointments: [], queries: [] });
    return () => {};
  }

  let appts: Row[] = [];
  let queries: Row[] = [];
  const push = () => cb({ appointments: appts, queries });

  if (IS_FIREBASE_CONFIGURED) {
    const u1 = onSnapshot(
      query(collection(db, "appointments"), where("uid", "==", uid)),
      (s) => {
        appts = s.docs.map((d) => ({ id: d.id, ...d.data() }));
        push();
      },
      () => {}
    );
    const u2 = onSnapshot(
      query(collection(db, "queries"), where("uid", "==", uid)),
      (s) => {
        queries = s.docs.map((d) => ({ id: d.id, ...d.data() }));
        push();
      },
      () => {}
    );
    return () => {
      u1();
      u2();
    };
  }

  const emit = () => {
    appts = readLocal("appointments").filter((x) => x.uid === uid);
    queries = readLocal("queries").filter((x) => x.uid === uid);
    push();
  };
  emit();
  const onLocal = () => emit();
  window.addEventListener(LOCAL_EVENT, onLocal);
  return () => window.removeEventListener(LOCAL_EVENT, onLocal);
}

/** Subscribe to appointments & queries matching a 10-digit phone number in real time. */
export function subscribeRecordsByPhone(
  phone: string,
  cb: (data: { appointments: Row[]; queries: Row[] }) => void,
  onError?: (msg: string) => void
): () => void {
  const phoneCheck = validateIndianPhone(phone);
  if (phoneCheck.status !== "valid") {
    cb({ appointments: [], queries: [] });
    return () => {};
  }
  const normalized = phoneCheck.normalized;

  let appts: Row[] = [];
  let queries: Row[] = [];
  const push = () => cb({ appointments: appts, queries });

  if (IS_FIREBASE_CONFIGURED) {
    const u1 = onSnapshot(
      query(collection(db, "appointments"), where("phone", "==", normalized), limit(15)),
      (s) => {
        appts = s.docs.map((d) => ({ id: d.id, ...d.data() }));
        push();
      },
      (err) => onError?.(patientFriendlyError(err, "We couldn't look up appointments right now. Please call or WhatsApp the clinic."))
    );
    const u2 = onSnapshot(
      query(collection(db, "queries"), where("phone", "==", normalized), limit(15)),
      (s) => {
        queries = s.docs.map((d) => ({ id: d.id, ...d.data() }));
        push();
      },
      (err) => onError?.(patientFriendlyError(err, "We couldn't look up questions right now. Please call or WhatsApp the clinic."))
    );
    return () => {
      u1();
      u2();
    };
  }

  const emit = () => {
    appts = readLocal("appointments").filter((x) => x.phone === normalized);
    queries = readLocal("queries").filter((x) => x.phone === normalized);
    push();
  };
  emit();
  const onLocal = () => emit();
  window.addEventListener(LOCAL_EVENT, onLocal);
  window.addEventListener("storage", onLocal);
  return () => {
    window.removeEventListener(LOCAL_EVENT, onLocal);
    window.removeEventListener("storage", onLocal);
  };
}

export async function addSlot(date: string, time: string, capacity: number) {
  const id = `${date}_${time}`;
  if (IS_FIREBASE_CONFIGURED) {
    // Preserve booked count if the slot doc already exists (never reset
    // a booked slot back to 0 by re-adding it).
    await withTimeout(
      runTransaction(db, async (tx) => {
        const ref = doc(db, "slots", id);
        const existing = (await tx.get(ref)).data() as Slot | undefined;
        tx.set(ref, {
          date,
          time,
          capacity: Math.max(1, capacity, existing?.booked ?? 0),
          booked: existing?.booked ?? 0,
          open: true,
          ...(isGeneratedSlot(date, time) ? { auto: true } : {}),
        });
      }),
      "Saving slot"
    );
    return;
  }
  const rows = readLocal("slots") as Slot[];
  const existing = rows.find((x) => x.id === id);
  const data: Slot = {
    id,
    date,
    time,
    capacity: Math.max(1, capacity, existing?.booked ?? 0),
    booked: existing?.booked ?? 0,
    open: true,
    ...(isGeneratedSlot(date, time) ? { auto: true } : {}),
  };
  writeLocal("slots", [...rows.filter((x) => x.id !== id), data]);
}

/** Block/unblock a slot. Blocking a generated slot with no doc yet
 * creates its override doc (open:false); unblocking reopens it.
 * A blocked slot stays blocked until the doctor reopens it — this is
 * separate from cancelling an appointment, which reopens its slot. */
export async function toggleSlotOpen(id: string, open: boolean) {
  const m = /^(\d{4}-\d{2}-\d{2})_(\d{2}:\d{2})$/.exec(id);
  if (IS_FIREBASE_CONFIGURED) {
    await withTimeout(
      runTransaction(db, async (tx) => {
        const ref = doc(db, "slots", id);
        const existing = (await tx.get(ref)).data() as Slot | undefined;
        if (existing) {
          tx.update(ref, { open });
        } else if (!open && m) {
          tx.set(ref, {
            date: m[1],
            time: m[2],
            capacity: 1,
            booked: 0,
            open: false,
            auto: isGeneratedSlot(m[1], m[2]),
          });
        }
      }),
      "Updating slot"
    );
    return;
  }
  const rows = readLocal("slots") as Slot[];
  if (rows.some((x) => x.id === id)) {
    writeLocal("slots", rows.map((x) => (x.id === id ? { ...x, open } : x)));
  } else if (!open && m) {
    writeLocal("slots", [
      ...rows,
      { id, date: m[1], time: m[2], capacity: 1, booked: 0, open: false, auto: isGeneratedSlot(m[1], m[2]) },
    ]);
  }
}

export async function removeSlot(id: string) {
  if (IS_FIREBASE_CONFIGURED) {
    await withTimeout(deleteDoc(doc(db, "slots", id)), "Deleting slot");
    return;
  }
  writeLocal(
    "slots",
    readLocal("slots").filter((x) => x.id !== id)
  );
}

const SLOT_HOLDING_STATUSES = ["Pending", "Confirmed", "Completed", "Waiting", "In treatment"];

/**
 * Doctor changes an appointment status. Cancelling REOPENS the slot
 * (booked count decremented in the same transaction) so another
 * patient can book it immediately. Un-cancelling re-books the slot
 * if it is still free, otherwise throws "full".
 */
export async function setAppointmentStatus(id: string, status: string) {
  const patch: Record<string, any> = { status, statusUpdatedAt: Date.now() };
  if (IS_FIREBASE_CONFIGURED) {
    const aref = doc(db, "appointments", id);
    await withTimeout(
      runTransaction(db, async (tx) => {
        const snap = await tx.get(aref);
        if (!snap.exists()) throw new Error("not_found");
        const apt = snap.data() as Row;
        const held = apt.slotHeld ?? SLOT_HOLDING_STATUSES.includes(apt.status);
        const willHold = SLOT_HOLDING_STATUSES.includes(status) && apt.overbook !== true;
        if (apt.slotId && held !== willHold) {
          const sref = doc(db, "slots", apt.slotId);
          const ssnap = await tx.get(sref);
          if (held && !willHold) {
            // Doctor cancelled -> reopen the slot.
            if (ssnap.exists()) {
              const sdata = ssnap.data() as Slot;
              if (sdata.booked > 0) tx.update(sref, { booked: sdata.booked - 1 });
            }
          } else {
            // Un-cancel -> take the slot again if still free.
            if (!ssnap.exists()) {
              if (!isGeneratedSlot(apt.date, apt.time)) throw new Error("full");
              tx.set(sref, { date: apt.date, time: apt.time, capacity: 1, booked: 1, open: true, auto: true });
            } else {
              const sdata = ssnap.data() as Slot;
              if (!sdata.open || sdata.booked >= sdata.capacity) throw new Error("full");
              tx.update(sref, { booked: sdata.booked + 1 });
            }
          }
        }
        tx.update(aref, { ...patch, slotHeld: willHold });
      }),
      "Updating appointment"
    );
    return;
  }
  const appts = readLocal("appointments");
  const apt = appts.find((x) => x.id === id);
  if (!apt) throw new Error("not_found");
  const held = apt.slotHeld ?? SLOT_HOLDING_STATUSES.includes(apt.status);
  const willHold = SLOT_HOLDING_STATUSES.includes(status) && apt.overbook !== true;
  if (apt.slotId && held !== willHold) {
    const slots = readLocal("slots") as Slot[];
    const idx = slots.findIndex((x) => x.id === apt.slotId);
    if (held && !willHold) {
      if (idx >= 0 && slots[idx].booked > 0) {
        slots[idx] = { ...slots[idx], booked: slots[idx].booked - 1 };
        writeLocal("slots", slots);
      }
    } else if (idx === -1) {
      if (!isGeneratedSlot(apt.date, apt.time)) throw new Error("full");
      writeLocal("slots", [...slots, { id: apt.slotId, date: apt.date, time: apt.time, capacity: 1, booked: 1, open: true, auto: true }]);
    } else {
      if (!slots[idx].open || slots[idx].booked >= slots[idx].capacity) throw new Error("full");
      slots[idx] = { ...slots[idx], booked: slots[idx].booked + 1 };
      writeLocal("slots", slots);
    }
  }
  writeLocal("appointments", appts.map((x) => (x.id === id ? { ...x, ...patch, slotHeld: willHold } : x)));
}

export async function updateAppointment(id: string, patch: Record<string, any>) {
  if (IS_FIREBASE_CONFIGURED) {
    await withTimeout(updateDoc(doc(db, "appointments", id), patch), "Updating appointment");
    return;
  }
  writeLocal(
    "appointments",
    readLocal("appointments").map((x) => (x.id === id ? { ...x, ...patch } : x))
  );
}

export async function addMedicine(name: string, price: number, stock: number) {
  const data = { name: clean(name, 80), price, stock, available: true };
  if (IS_FIREBASE_CONFIGURED) {
    await withTimeout(addDoc(collection(db, "medicines"), data), "Adding medicine");
    return;
  }
  const rows = readLocal("medicines");
  rows.push({ id: makeId("med"), ...data });
  writeLocal("medicines", rows);
}

export async function updateMedicine(id: string, patch: Record<string, any>) {
  if (IS_FIREBASE_CONFIGURED) {
    await withTimeout(updateDoc(doc(db, "medicines", id), patch), "Updating medicine");
    return;
  }
  writeLocal(
    "medicines",
    readLocal("medicines").map((x) => (x.id === id ? { ...x, ...patch } : x))
  );
}

export async function seedDefaultServices() {
  if (IS_FIREBASE_CONFIGURED) {
    await withTimeout(
      Promise.all(
        SERVICES.map(([name, fee], i) => setDoc(doc(db, "services", String(i)), { name, fee }))
      ),
      "Seeding services"
    );
    return;
  }
  writeLocal(
    "services",
    SERVICES.map(([name, fee], i) => ({ id: String(i), name, fee }))
  );
}

export async function updateService(id: string, fee: string) {
  const safe = clean(fee, 40);
  if (IS_FIREBASE_CONFIGURED) {
    await withTimeout(updateDoc(doc(db, "services", id), { fee: safe }), "Updating service");
    return;
  }
  writeLocal(
    "services",
    readLocal("services").map((x) => (x.id === id ? { ...x, fee: safe } : x))
  );
}

export async function updateQuery(id: string, patch: Record<string, any>) {
  if (IS_FIREBASE_CONFIGURED) {
    await withTimeout(updateDoc(doc(db, "queries", id), patch), "Updating query");
    return;
  }
  writeLocal(
    "queries",
    readLocal("queries").map((x) => (x.id === id ? { ...x, ...patch } : x))
  );
}

/** Cancel a patient appointment after verifying Booking ID + 10-digit phone number. */
export async function cancelPatientAppointment(id: string, phone: string): Promise<void> {
  const phoneCheck = validateIndianPhone(phone);
  if (phoneCheck.status !== "valid") throw new Error("invalid_phone");
  const cleanId = id.trim();

  if (IS_FIREBASE_CONFIGURED) {
    const aref = doc(db, "appointments", cleanId);
    await withTimeout(
      runTransaction(db, async (tx) => {
        const snap = await tx.get(aref);
        if (!snap.exists()) throw new Error("not_found");
        const apt = snap.data() as Row;
        if (apt.phone !== phoneCheck.normalized) throw new Error("phone_mismatch");
        if (apt.status === "Completed" || apt.status === "Cancelled") {
          throw new Error("cannot_cancel");
        }
        if (apt.slotId) {
          const sref = doc(db, "slots", apt.slotId);
          const ssnap = await tx.get(sref);
          if (ssnap.exists()) {
            const sdata = ssnap.data() as Slot;
            if (typeof sdata.booked === "number" && sdata.booked > 0) {
              tx.update(sref, { booked: sdata.booked - 1 });
            }
          }
        }
        tx.update(aref, { status: "Cancelled" });
      }),
      "Cancelling appointment"
    );
    return;
  }

  const appts = readLocal("appointments");
  const apt = appts.find((x) => x.id === cleanId);
  if (!apt) throw new Error("not_found");
  if (apt.phone !== phoneCheck.normalized) throw new Error("phone_mismatch");
  if (apt.status === "Completed" || apt.status === "Cancelled") throw new Error("cannot_cancel");

  if (apt.slotId) {
    writeLocal(
      "slots",
      readLocal("slots").map((s) =>
        s.id === apt.slotId && s.booked > 0 ? { ...s, booked: s.booked - 1 } : s
      )
    );
  }
  writeLocal(
    "appointments",
    appts.map((x) => (x.id === cleanId ? { ...x, status: "Cancelled" } : x))
  );
}

/** Reschedule a patient appointment to a new open slot after verifying Booking ID + phone. */
export async function reschedulePatientAppointment(
  id: string,
  phone: string,
  newDate: string,
  newSlot: Slot
): Promise<void> {
  const phoneCheck = validateIndianPhone(phone);
  if (phoneCheck.status !== "valid") throw new Error("invalid_phone");
  const cleanId = id.trim();

  if (IS_FIREBASE_CONFIGURED) {
    const aref = doc(db, "appointments", cleanId);
    const newSref = doc(db, "slots", newSlot.id);
    await withTimeout(
      runTransaction(db, async (tx) => {
        const snap = await tx.get(aref);
        if (!snap.exists()) throw new Error("not_found");
        const apt = snap.data() as Row;
        if (apt.phone !== phoneCheck.normalized) throw new Error("phone_mismatch");
        if (apt.status === "Completed" || apt.status === "Cancelled") {
          throw new Error("cannot_reschedule");
        }
        const newSnap = await tx.get(newSref);
        const newData = newSnap.data() as Slot | undefined;
        if (apt.slotId !== newSlot.id) {
          if (!newData) {
            if (!isGeneratedSlot(newDate, newSlot.time)) throw new Error("full");
          } else if (!newData.open || newData.booked >= newData.capacity) {
            throw new Error("full");
          }
          // Free the old slot (reopens it), take the new one — atomically.
          if (apt.slotId) {
            const oldSref = doc(db, "slots", apt.slotId);
            const oldSnap = await tx.get(oldSref);
            if (oldSnap.exists()) {
              const oldData = oldSnap.data() as Slot;
              if (typeof oldData.booked === "number" && oldData.booked > 0) {
                tx.update(oldSref, { booked: oldData.booked - 1 });
              }
            }
          }
          if (!newData) {
            tx.set(newSref, { date: newDate, time: newSlot.time, capacity: 1, booked: 1, open: true, auto: true });
          } else {
            tx.update(newSref, { booked: newData.booked + 1 });
          }
        }
        tx.update(aref, {
          date: newDate,
          time: newSlot.time,
          slotId: newSlot.id,
          status: "Pending",
        });
      }),
      "Rescheduling appointment"
    );
    return;
  }

  const appts = readLocal("appointments");
  const apt = appts.find((x) => x.id === cleanId);
  if (!apt) throw new Error("not_found");
  if (apt.phone !== phoneCheck.normalized) throw new Error("phone_mismatch");

  const slots = readLocal("slots") as Slot[];
  const target = slots.find((s) => s.id === newSlot.id);
  if (!target && !isGeneratedSlot(newDate, newSlot.time)) throw new Error("full");
  if (target && (!target.open || target.booked >= target.capacity)) throw new Error("full");
  const withTarget = target
    ? slots
    : [...slots, { id: newSlot.id, date: newDate, time: newSlot.time, capacity: 1, booked: 0, open: true, auto: true }];

  writeLocal(
    "slots",
    withTarget.map((s) => {
      if (s.id === apt.slotId && apt.slotId !== newSlot.id && s.booked > 0) {
        return { ...s, booked: s.booked - 1 };
      }
      if (s.id === newSlot.id && apt.slotId !== newSlot.id) {
        return { ...s, booked: s.booked + 1 };
      }
      return s;
    })
  );
  writeLocal(
    "appointments",
    appts.map((x) =>
      x.id === cleanId
        ? { ...x, date: newDate, time: newSlot.time, slotId: newSlot.id, status: "Pending" }
        : x
    )
  );
}
