import assert from "node:assert/strict";
import test from "node:test";
import {
  CALENDAR_WEEKDAY_LABELS,
  composeTimeValue,
  createLocalPickupDate,
  formatCalendarMonth,
  formatPickupDate,
  formatTimeLabel,
  getCalendarMonthGrid,
  getCalendarView,
  getDefaultTimeValue,
  getEarliestAvailableTimeSlot,
  isTimeAvailableForPickup,
  isTimeSlotAvailable,
  localDateString,
  MINUTE_OPTIONS,
  parseLocalDate,
  parseTimeValue,
  pickupDateToISOString,
  PICKUP_TIME_INTERVAL_MINUTES,
  PICKUP_TIME_SLOTS,
  revalidatePickupTime,
  shiftCalendarMonth,
  splitTimeParts,
  validatePickupDateTime,
} from "./bookingDateTime.js";

const localDateTime = (year, month, day, hours = 0, minutes = 0) =>
  new Date(year, month - 1, day, hours, minutes, 0, 0);

test("pickup dates format in readable local form and reject invalid dates", () => {
  assert.equal(formatPickupDate("2026-12-19"), "Saturday, December 19, 2026");
  assert.equal(formatPickupDate("2026-12-20"), "Sunday, December 20, 2026");
  assert.equal(formatPickupDate("2027-01-01"), "Friday, January 1, 2027");
  assert.equal(formatPickupDate(""), "");
  assert.equal(formatPickupDate("2026-02-30"), "");
  assert.equal(parseLocalDate("2026-13-01"), null);
  assert.equal(localDateString(localDateTime(2026, 12, 19, 23, 59)), "2026-12-19");
});

test("calendar month navigation rolls over years", () => {
  assert.deepEqual(shiftCalendarMonth(2026, 11, 1), { year: 2027, month: 0 });
  assert.deepEqual(shiftCalendarMonth(2026, 0, -1), { year: 2025, month: 11 });
  assert.equal(formatCalendarMonth(2026, 11), "December 2026");
  assert.deepEqual(getCalendarView("", "2026-12-19"), { year: 2026, month: 11 });
  assert.deepEqual(getCalendarView("2027-02-05", "2026-12-19"), {
    year: 2027,
    month: 1,
  });
});

test("calendar grid disables past dates and marks today and selection", () => {
  const cells = getCalendarMonthGrid(2026, 11, "2026-12-19", "2026-12-22");

  assert.equal(CALENDAR_WEEKDAY_LABELS.length, 7);
  assert.equal(cells.length, 42);
  assert.equal(cells[0].dateString, "2026-11-29");
  assert.equal(cells[0].isDisabled, true);
  assert.equal(cells[2].dateString, "2026-12-01");
  assert.equal(cells[2].isCurrentMonth, true);
  assert.equal(cells[2].isDisabled, true);

  const todayCell = cells.find((cell) => cell.dateString === "2026-12-19");
  assert.equal(todayCell.isToday, true);
  assert.equal(todayCell.isDisabled, false);

  const tomorrowCell = cells.find((cell) => cell.dateString === "2026-12-20");
  assert.equal(tomorrowCell.isDisabled, false);

  const selectedCell = cells.find((cell) => cell.dateString === "2026-12-22");
  assert.equal(selectedCell.isSelected, true);
  assert.equal(selectedCell.isDisabled, false);

  const nextYearCell = cells.find((cell) => cell.dateString === "2027-01-05");
  assert.equal(nextYearCell.isCurrentMonth, false);
  assert.equal(nextYearCell.isDisabled, false);
});

test("time slots cover the full day at 15-minute intervals in 12-hour labels", () => {
  assert.equal(PICKUP_TIME_INTERVAL_MINUTES, 15);
  assert.equal(PICKUP_TIME_SLOTS.length, 96);
  assert.equal(PICKUP_TIME_SLOTS[0].value, "00:00");
  assert.equal(PICKUP_TIME_SLOTS[0].label, "12:00 AM");
  assert.equal(PICKUP_TIME_SLOTS[1].value, "00:15");
  assert.equal(PICKUP_TIME_SLOTS[3].value, "00:45");
  assert.equal(PICKUP_TIME_SLOTS[48].value, "12:00");
  assert.equal(PICKUP_TIME_SLOTS[48].label, "12:00 PM");
  assert.equal(PICKUP_TIME_SLOTS[95].value, "23:45");
  assert.equal(PICKUP_TIME_SLOTS[95].label, "11:45 PM");
  assert.ok(PICKUP_TIME_SLOTS.every((slot) => slot.minutes % 15 === 0));
  assert.deepEqual([...MINUTE_OPTIONS], [0, 15, 30, 45]);
  assert.equal(formatTimeLabel("14:05"), "2:05 PM");
  assert.equal(formatTimeLabel("00:00"), "12:00 AM");
  assert.equal(formatTimeLabel("not-a-time"), "");
});

test("12-hour parts compose back to the exact 24-hour value", () => {
  assert.deepEqual(parseTimeValue("13:45"), { hours: 13, minutes: 45 });
  assert.equal(parseTimeValue("24:00"), null);
  assert.deepEqual(splitTimeParts("13:45"), {
    hour12: 1,
    minute: 45,
    period: "PM",
  });
  assert.deepEqual(splitTimeParts("00:00"), {
    hour12: 12,
    minute: 0,
    period: "AM",
  });
  assert.deepEqual(splitTimeParts("12:00"), {
    hour12: 12,
    minute: 0,
    period: "PM",
  });
  assert.equal(composeTimeValue({ hour12: 12, minute: 0, period: "AM" }), "00:00");
  assert.equal(composeTimeValue({ hour12: 12, minute: 0, period: "PM" }), "12:00");
  assert.equal(composeTimeValue({ hour12: 1, minute: 45, period: "PM" }), "13:45");
  for (const slot of PICKUP_TIME_SLOTS) {
    const parts = splitTimeParts(slot.value);
    assert.equal(composeTimeValue(parts), slot.value);
  }
});

test("same-day slots respect the existing one-hour lead time", () => {
  const now = localDateTime(2026, 12, 19, 10, 20);

  assert.equal(isTimeSlotAvailable("10:30", "2026-12-19", now), false);
  assert.equal(isTimeSlotAvailable("11:15", "2026-12-19", now), false);
  assert.equal(isTimeSlotAvailable("11:20", "2026-12-19", now), true);
  assert.equal(isTimeSlotAvailable("11:30", "2026-12-19", now), true);
  assert.equal(isTimeSlotAvailable("00:00", "2026-12-20", now), true);
  assert.equal(isTimeSlotAvailable("23:45", "2026-12-18", now), false);
  assert.equal(isTimeSlotAvailable("11:30", "", now), false);
});

test("time revalidation clears unavailable same-day selections only", () => {
  const now = localDateTime(2026, 12, 19, 10, 20);

  assert.equal(isTimeAvailableForPickup("10:30", "2026-12-19", now), false);
  assert.equal(isTimeAvailableForPickup("11:30", "2026-12-19", now), true);
  assert.equal(isTimeAvailableForPickup("00:00", "", now), true);
  assert.equal(revalidatePickupTime("2026-12-19", "10:30", now), "");
  assert.equal(revalidatePickupTime("2026-12-19", "11:30", now), "11:30");
  assert.equal(revalidatePickupTime("2026-12-20", "00:00", now), "00:00");
  assert.equal(revalidatePickupTime("", "10:30", now), "10:30");
  assert.equal(revalidatePickupTime("2026-12-19", "", now), "");
});

test("earliest and default slots round forward in 15-minute steps", () => {
  const morning = localDateTime(2026, 12, 19, 10, 20);
  assert.equal(getEarliestAvailableTimeSlot("2026-12-19", morning), "11:30");
  assert.equal(getDefaultTimeValue("2026-12-19", morning), "11:30");
  assert.equal(getDefaultTimeValue("", morning), "10:30");
  assert.equal(getDefaultTimeValue("2026-12-20", morning), "10:30");

  const exact = localDateTime(2026, 12, 19, 10, 30);
  assert.equal(getEarliestAvailableTimeSlot("2026-12-19", exact), "11:30");

  const lateNight = localDateTime(2026, 12, 19, 23, 30);
  assert.equal(getEarliestAvailableTimeSlot("2026-12-19", lateNight), "");
  assert.equal(getDefaultTimeValue("2026-12-19", lateNight), "");
  assert.equal(getDefaultTimeValue("", localDateTime(2026, 12, 19, 23, 50)), "00:00");
});

test("pickup ISO conversion preserves local wall-clock time", () => {
  const createdAt = createLocalPickupDate("2026-12-20", "09:15");
  assert.equal(createdAt.getFullYear(), 2026);
  assert.equal(createdAt.getMonth(), 11);
  assert.equal(createdAt.getDate(), 20);
  assert.equal(createdAt.getHours(), 9);
  assert.equal(createdAt.getMinutes(), 15);
  assert.equal(
    pickupDateToISOString("2026-12-20", "09:15"),
    new Date(2026, 11, 20, 9, 15, 0, 0).toISOString(),
  );
  assert.equal(pickupDateToISOString("", "09:15"), null);
  assert.equal(pickupDateToISOString("2026-12-20", "9:15"), null);
});

test("pickup validation matches the existing booking rules", () => {
  const now = localDateTime(2026, 12, 19, 10, 20);
  assert.equal(
    validatePickupDateTime("2026-12-19", "11:15", now),
    "Pickup date and time must be at least 1 hour from now.",
  );
  assert.equal(validatePickupDateTime("2026-12-19", "11:30", now), "");
  assert.equal(validatePickupDateTime("2026-12-20", "09:00", now), "");
  assert.equal(
    validatePickupDateTime("2026-12-18", "12:00", now),
    "Pickup date and time must be at least 1 hour from now.",
  );
  assert.equal(
    validatePickupDateTime("2026-12-20", "25:00", now),
    "Enter a valid pickup date and time.",
  );
});
