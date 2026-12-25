/** Generated booking schedule for Khetan Dental Care.
 *
 * Owner request (25 Dec 2026): slots from 27 January, 10 AM-7 PM,
 * for 365 days, 1 slot every half hour; if the doctor cancels an
 * appointment the slot reopens.
 *
 * Interpretation: 27 Jan 2027 (next 27 Jan) through 26 Jan 2028
 * inclusive = 365 consecutive days. Slot starts 10:00, 10:30, ...,
 * 18:30 (18 slots/day, last ends 19:00), capacity 1 each.
 * Total generated slots: 365 * 18 = 6,570.
 *
 * Slots are VIRTUAL: no 6,570 Firestore docs are written. A slot doc
 * (id `${date}_${time}`, same as manual slots) is created only when
 * the slot is booked or blocked by the doctor, and acts as the
 * transaction lock / override. Availability = generated slots minus
 * booked (booked >= capacity) minus blocked (open == false) docs,
 * plus any manual extra slots the doctor added.
 */

export const SCHEDULE_START = "2027-01-27";
export const SCHEDULE_END = "2028-01-26"; // inclusive, 365th day
export const SCHEDULE_DAYS = 365;
export const SLOT_CAPACITY = 1;

/** 18 half-hour start times, 10:00 .. 18:30 (24h storage format). */
export const SCHEDULE_TIMES: string[] = Array.from({ length: 18 }, (_, i) => {
  const mins = 10 * 60 + i * 30;
  const h = String(Math.floor(mins / 60)).padStart(2, "0");
  const m = String(mins % 60).padStart(2, "0");
  return `${h}:${m}`;
});

export const TOTAL_GENERATED_SLOTS = SCHEDULE_DAYS * SCHEDULE_TIMES.length; // 6570

export type SlotState = "open" | "booked" | "blocked" | "past";

export type ScheduleSlot = {
  id: string;
  date: string;
  time: string;
  capacity: number;
  booked: number;
  open: boolean;
  /** True when this slot comes from the generated 365-day schedule. */
  auto?: boolean;
  state?: SlotState;
};

export function slotIdFor(date: string, time: string): string {
  return `${date}_${time}`;
}

export function isGeneratedDate(date: string): boolean {
  return !!date && date >= SCHEDULE_START && date <= SCHEDULE_END;
}

export function isGeneratedSlot(date: string, time: string): boolean {
  return isGeneratedDate(date) && SCHEDULE_TIMES.includes(time);
}

/** Add days to an ISO date (YYYY-MM-DD), timezone-safe via UTC noon. */
export function addDaysISO(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function stateOf(slot: ScheduleSlot, now: number): SlotState {
  const dt = new Date(`${slot.date}T${slot.time}:00`).getTime();
  if (!Number.isNaN(dt) && dt <= now) return "past";
  if (!slot.open) return "blocked";
  if (slot.booked >= slot.capacity) return "booked";
  return "open";
}

/**
 * Merge generated slots for a date with stored slot docs (overrides /
 * manual slots) for that date.
 *
 * - Generated date: all 18 half-hour slots, overridden by any stored
 *   doc with the same id; manual extra times are appended.
 * - Non-generated date: stored manual slots only (existing behaviour).
 * Each returned slot carries `state`: open | booked | blocked | past.
 */
export function mergeSlotsForDate(
  date: string,
  stored: ScheduleSlot[],
  now = Date.now()
): ScheduleSlot[] {
  const byId = new Map(stored.filter((s) => s.date === date).map((s) => [s.id, s]));
  const out: ScheduleSlot[] = [];

  if (isGeneratedDate(date)) {
    for (const time of SCHEDULE_TIMES) {
      const id = slotIdFor(date, time);
      const doc = byId.get(id);
      const slot: ScheduleSlot = doc
        ? { ...doc, auto: true }
        : { id, date, time, capacity: SLOT_CAPACITY, booked: 0, open: true, auto: true };
      out.push({ ...slot, state: stateOf(slot, now) });
      byId.delete(id);
    }
  }
  // Manual slots (all of them outside the generated range; extras inside it).
  for (const doc of Array.from(byId.values())) {
    out.push({ ...doc, state: stateOf(doc, now) });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}

/** Count of bookable (open, not past) slots in a merged list. */
export function countOpen(slots: ScheduleSlot[]): number {
  return slots.filter((s) => s.state === "open").length;
}
