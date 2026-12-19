// Local-time helpers for the homepage Instant Booking date and time pickers.
// Dates stay as local calendar strings (YYYY-MM-DD) and times as local 24-hour
// strings (HH:mm) so reservation and quote pages keep receiving the exact
// formats they already expect, without UTC shifting.

export const PICKUP_TIME_INTERVAL_MINUTES = 15;
export const PICKUP_MIN_LEAD_MINUTES = 60;

export const CALENDAR_WEEKDAY_LABELS = Object.freeze([
  "Su",
  "Mo",
  "Tu",
  "We",
  "Th",
  "Fr",
  "Sa",
]);

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export const MONTH_NAMES = Object.freeze([
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]);

export const HOUR12_OPTIONS = Object.freeze([
  12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11,
]);

export const MINUTE_OPTIONS = Object.freeze([0, 15, 30, 45]);

export const PERIOD_OPTIONS = Object.freeze(["AM", "PM"]);

export function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseLocalDate(dateString) {
  if (typeof dateString !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function formatPickupDate(dateString) {
  const date = parseLocalDate(dateString);
  if (!date) return "";
  return `${WEEKDAY_NAMES[date.getDay()]}, ${MONTH_NAMES[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

export function formatCalendarMonth(year, month) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 0 || month > 11) {
    return "";
  }
  return `${MONTH_NAMES[month]} ${year}`;
}

export function parseTimeValue(timeString) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeString || "");
  if (!match) return null;
  return { hours: Number(match[1]), minutes: Number(match[2]) };
}

export function toTimeValue(hours, minutes) {
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

export function formatTimeLabel(timeString) {
  const parsed = parseTimeValue(timeString);
  if (!parsed) return "";
  const period = parsed.hours >= 12 ? "PM" : "AM";
  const hour12 = parsed.hours % 12 || 12;
  return `${hour12}:${String(parsed.minutes).padStart(2, "0")} ${period}`;
}

export function splitTimeParts(timeString) {
  const parsed = parseTimeValue(timeString);
  if (!parsed) return null;
  return {
    hour12: parsed.hours % 12 || 12,
    minute: parsed.minutes,
    period: parsed.hours >= 12 ? "PM" : "AM",
  };
}

export function composeTimeValue({ hour12, minute, period }) {
  const normalizedHour = (Number(hour12) % 12) + (period === "PM" ? 12 : 0);
  return toTimeValue(normalizedHour, Number(minute));
}

export function buildTimeSlots(intervalMinutes = PICKUP_TIME_INTERVAL_MINUTES) {
  const slots = [];
  for (let total = 0; total < 24 * 60; total += intervalMinutes) {
    const hours = Math.floor(total / 60);
    const minutes = total % 60;
    const value = toTimeValue(hours, minutes);
    slots.push({
      value,
      label: formatTimeLabel(value),
      hours,
      minutes,
    });
  }
  return slots;
}

export const PICKUP_TIME_SLOTS = Object.freeze(buildTimeSlots());

export function createLocalPickupDate(dateString, timeString) {
  const date = parseLocalDate(dateString);
  const time = parseTimeValue(timeString);
  if (!date || !time) return null;
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    time.hours,
    time.minutes,
    0,
    0,
  );
}

export function pickupDateToISOString(dateString, timeString) {
  const pickup = createLocalPickupDate(dateString, timeString);
  return pickup ? pickup.toISOString() : null;
}

export function isTimeSlotAvailable(timeString, dateString, now = new Date()) {
  const pickup = createLocalPickupDate(dateString, timeString);
  const parsedDate = parseLocalDate(dateString);
  if (!pickup || !parsedDate) return false;

  const todayString = localDateString(now);
  if (dateString < todayString) return false;
  if (dateString > todayString) return true;

  const cutoff = now.getTime() + PICKUP_MIN_LEAD_MINUTES * 60 * 1000;
  return pickup.getTime() >= cutoff;
}

// Empty pickup dates stay unrestricted so a customer can choose a time first;
// once a date is chosen the time is revalidated against it.
export function isTimeAvailableForPickup(timeString, dateString, now = new Date()) {
  if (!dateString) return true;
  return isTimeSlotAvailable(timeString, dateString, now);
}

export function revalidatePickupTime(dateString, timeString, now = new Date()) {
  if (!timeString) return "";
  if (!dateString) return timeString;
  return isTimeSlotAvailable(timeString, dateString, now) ? timeString : "";
}

export function getEarliestAvailableTimeSlot(dateString, now = new Date()) {
  const first = PICKUP_TIME_SLOTS.find((slot) =>
    isTimeSlotAvailable(slot.value, dateString, now),
  );
  return first ? first.value : "";
}

export function getDefaultTimeValue(dateString, now = new Date()) {
  if (dateString && dateString === localDateString(now)) {
    return getEarliestAvailableTimeSlot(dateString, now);
  }
  const totalMinutes = now.getHours() * 60 + now.getMinutes();
  const rounded =
    Math.ceil(totalMinutes / PICKUP_TIME_INTERVAL_MINUTES) *
    PICKUP_TIME_INTERVAL_MINUTES;
  const wrapped = rounded % (24 * 60);
  return toTimeValue(Math.floor(wrapped / 60), wrapped % 60);
}

export function validatePickupDateTime(dateString, timeString, now = new Date()) {
  const pickup = createLocalPickupDate(dateString, timeString);
  if (!pickup) return "Enter a valid pickup date and time.";
  if (pickup.getTime() - now.getTime() < PICKUP_MIN_LEAD_MINUTES * 60 * 1000) {
    return "Pickup date and time must be at least 1 hour from now.";
  }
  return "";
}

export function shiftCalendarMonth(year, month, delta) {
  const next = new Date(year, month + delta, 1);
  return { year: next.getFullYear(), month: next.getMonth() };
}

export function getCalendarView(dateString, todayString) {
  const anchor =
    parseLocalDate(dateString) ||
    parseLocalDate(todayString) ||
    new Date();
  return { year: anchor.getFullYear(), month: anchor.getMonth() };
}

export function getCalendarMonthGrid(
  year,
  month,
  todayString,
  selectedDateString,
) {
  const firstOfMonth = new Date(year, month, 1);
  const startOffset = firstOfMonth.getDay();
  const gridStart = new Date(year, month, 1 - startOffset);
  const cells = [];

  for (let index = 0; index < 42; index += 1) {
    const cellDate = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + index,
    );
    const dateString = localDateString(cellDate);
    cells.push({
      dateString,
      day: cellDate.getDate(),
      isCurrentMonth:
        cellDate.getMonth() === month && cellDate.getFullYear() === year,
      isToday: Boolean(todayString) && dateString === todayString,
      isSelected: Boolean(selectedDateString) && dateString === selectedDateString,
      isDisabled: Boolean(todayString) && dateString < todayString,
    });
  }

  return cells;
}
