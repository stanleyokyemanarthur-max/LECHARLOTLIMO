import React, { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import {
  CALENDAR_WEEKDAY_LABELS,
  formatCalendarMonth,
  formatPickupDate,
  getCalendarMonthGrid,
  getCalendarView,
  localDateString,
  shiftCalendarMonth,
} from "../utils/bookingDateTime";

function BookingDateField({ id, value, minDate, onChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const [today, setToday] = useState(minDate || "");
  const [view, setView] = useState(() =>
    getCalendarView(value || "", minDate || localDateString(new Date())),
  );
  const containerRef = useRef(null);
  const triggerRef = useRef(null);

  useEffect(() => {
    setToday(localDateString(new Date()));
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handlePointerDown = (event) => {
      if (!containerRef.current?.contains(event.target)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const effectiveToday = today || localDateString(new Date());
  const todayView = getCalendarView("", effectiveToday);
  const canGoPrev =
    view.year > todayView.year ||
    (view.year === todayView.year && view.month > todayView.month);
  const cells = isOpen
    ? getCalendarMonthGrid(view.year, view.month, effectiveToday, value || "")
    : [];

  const openCalendar = () => {
    const currentToday = localDateString(new Date());
    setToday(currentToday);
    setView(getCalendarView(value || "", currentToday));
    setIsOpen(true);
  };

  const handleToggle = () => {
    if (isOpen) {
      setIsOpen(false);
    } else {
      openCalendar();
    }
  };

  const handlePrevMonth = () => {
    if (!canGoPrev) return;
    setView((previous) => shiftCalendarMonth(previous.year, previous.month, -1));
  };

  const handleNextMonth = () => {
    setView((previous) => shiftCalendarMonth(previous.year, previous.month, 1));
  };

  const handleSelectDate = (cell) => {
    if (cell.isDisabled) return;
    onChange(cell.dateString);
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const panelId = `${id}-calendar`;

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={panelId}
        data-booking-date-trigger="true"
        onClick={handleToggle}
        className="flex min-h-[3.25rem] w-full items-center gap-2 rounded-lg border border-white/15 bg-[#121212] px-3 py-3.5 text-left text-[13px] text-white transition hover:border-[#D4AF37]/45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] sm:text-sm xl:text-[13px]"
      >
        <CalendarDays
          size={17}
          className="pointer-events-none shrink-0 text-[#D4AF37]"
          aria-hidden="true"
        />
        <span
          className={`min-w-0 flex-1 truncate ${
            value ? "text-white" : "text-white/40"
          }`}
          title={value ? formatPickupDate(value) : undefined}
        >
          {value ? formatPickupDate(value) : "Select pickup date"}
        </span>
        <ChevronDown
          size={16}
          className={`shrink-0 text-white/50 transition-transform ${
            isOpen ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          id={panelId}
          role="dialog"
          aria-label="Choose pickup date"
          data-booking-date-panel="true"
          className="absolute left-0 top-full z-50 mt-2 w-[min(19.5rem,calc(100vw-4.5rem))] rounded-xl border border-[#D4AF37]/40 bg-[#121212] p-3 shadow-[0_24px_60px_rgba(0,0,0,0.7)]"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handlePrevMonth}
              disabled={!canGoPrev}
              aria-label="Previous month"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-[#D4AF37] transition hover:border-[#D4AF37]/50 hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:border-white/10 disabled:hover:bg-transparent"
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <p
              aria-live="polite"
              className="text-sm font-semibold tracking-wide text-[#FFF8E1]"
            >
              {formatCalendarMonth(view.year, view.month)}
            </p>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next month"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-[#D4AF37] transition hover:border-[#D4AF37]/50 hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>

          <div className="mb-1 grid grid-cols-7 gap-1">
            {CALENDAR_WEEKDAY_LABELS.map((label) => (
              <span
                key={label}
                aria-hidden="true"
                className="flex h-7 items-center justify-center text-[10px] font-semibold uppercase tracking-wider text-[#D4AF37]/80"
              >
                {label}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((cell) => {
              const stateClasses = cell.isSelected
                ? "bg-[#D4AF37] text-[#0B0B0B] font-semibold shadow-[0_4px_14px_rgba(212,175,55,0.3)]"
                : cell.isDisabled
                  ? "text-white/20 cursor-not-allowed"
                  : cell.isToday
                    ? "border border-[#D4AF37]/60 text-[#FFF8E1] hover:bg-[#D4AF37]/15"
                    : cell.isCurrentMonth
                      ? "text-white/85 hover:bg-white/10 hover:text-white"
                      : "text-white/35 hover:bg-white/10 hover:text-white";

              return (
                <button
                  key={cell.dateString}
                  type="button"
                  disabled={cell.isDisabled}
                  aria-label={`${formatPickupDate(cell.dateString)}${
                    cell.isToday ? ", today" : ""
                  }`}
                  aria-pressed={cell.isSelected}
                  aria-current={cell.isToday ? "date" : undefined}
                  onClick={() => handleSelectDate(cell)}
                  className={`flex h-9 w-full items-center justify-center rounded-lg text-[13px] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#D4AF37] ${stateClasses}`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {value && (
            <p className="mt-2 border-t border-white/10 pt-2 text-center text-[11px] text-white/55">
              Selected: <span className="text-[#E5D2A7]">{formatPickupDate(value)}</span>
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default BookingDateField;
