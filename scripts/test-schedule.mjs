// Logic tests for lib/schedule.ts. Run:
//   npx tsc lib/schedule.ts --outDir /tmp/sched-test --module nodenext --target es2022
//   node scripts/test-schedule.mjs /tmp/sched-test/schedule.js
import assert from "node:assert";

const mod = await import(process.argv[2] || "/tmp/sched-test/schedule.js");
const {
  SCHEDULE_START, SCHEDULE_END, SCHEDULE_TIMES, TOTAL_GENERATED_SLOTS,
  isGeneratedDate, isGeneratedSlot, mergeSlotsForDate, countOpen, addDaysISO,
} = mod;

const NOW = new Date("2026-12-25T12:00:00").getTime();

// Range: 365 days, 27 Jan 2027 .. 26 Jan 2028 inclusive.
assert.equal(SCHEDULE_START, "2027-01-27");
assert.equal(SCHEDULE_END, "2028-01-26");
assert.equal(addDaysISO(SCHEDULE_START, 364), SCHEDULE_END);
assert.equal(addDaysISO(SCHEDULE_START, 365), "2028-01-27");
assert.equal(TOTAL_GENERATED_SLOTS, 6570);

// Boundaries.
assert.equal(isGeneratedDate("2027-01-26"), false);
assert.equal(isGeneratedDate("2027-01-27"), true);
assert.equal(isGeneratedDate("2028-01-26"), true);
assert.equal(isGeneratedDate("2028-01-27"), false);

// Half-hour times 10:00..18:30, 18/day.
assert.equal(SCHEDULE_TIMES.length, 18);
assert.equal(SCHEDULE_TIMES[0], "10:00");
assert.equal(SCHEDULE_TIMES[1], "10:30");
assert.equal(SCHEDULE_TIMES[17], "18:30");
assert.equal(isGeneratedSlot("2027-06-15", "10:15"), false);
assert.equal(isGeneratedSlot("2027-06-15", "19:00"), false);
assert.equal(isGeneratedSlot("2027-06-15", "18:30"), true);

// Generated day: 18 open slots with no stored docs.
let day = mergeSlotsForDate("2027-01-27", [], NOW);
assert.equal(day.length, 18);
assert.equal(countOpen(day), 18);
assert.equal(day[0].id, "2027-01-27_10:00");
assert.equal(day[0].capacity, 1);

// Booked override -> booked; doctor cancel (booked back to 0) -> reopened.
const bookedDoc = { id: "2027-01-27_10:00", date: "2027-01-27", time: "10:00", capacity: 1, booked: 1, open: true, auto: true };
day = mergeSlotsForDate("2027-01-27", [bookedDoc], NOW);
assert.equal(day[0].state, "booked");
assert.equal(countOpen(day), 17);
day = mergeSlotsForDate("2027-01-27", [{ ...bookedDoc, booked: 0 }], NOW);
assert.equal(day[0].state, "open");
assert.equal(countOpen(day), 18);

// Blocked override stays blocked until reopened.
const blockedDoc = { ...bookedDoc, booked: 0, open: false };
day = mergeSlotsForDate("2027-01-27", [blockedDoc], NOW);
assert.equal(day[0].state, "blocked");
day = mergeSlotsForDate("2027-01-27", [{ ...blockedDoc, open: true }], NOW);
assert.equal(day[0].state, "open");

// Manual extra slot inside generated range is appended; manual-only
// date outside range returns stored slots only.
const extra = { id: "2027-01-27_19:30", date: "2027-01-27", time: "19:30", capacity: 1, booked: 0, open: true };
assert.equal(mergeSlotsForDate("2027-01-27", [extra], NOW).length, 19);
const manual = { id: "2027-01-26_10:00", date: "2027-01-26", time: "10:00", capacity: 2, booked: 0, open: true };
assert.equal(mergeSlotsForDate("2027-01-26", [manual], NOW).length, 1);
assert.equal(mergeSlotsForDate("2028-01-27", [], NOW).length, 0);
assert.equal(mergeSlotsForDate("2028-01-26", [], NOW).length, 18);

console.log("schedule tests: all passed");
