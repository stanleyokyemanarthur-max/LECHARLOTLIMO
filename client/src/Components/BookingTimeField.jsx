import React, { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Clock } from "lucide-react";
import {
  composeTimeValue,
  formatTimeLabel,
  getDefaultTimeValue,
  getEarliestAvailableTimeSlot,
  HOUR12_OPTIONS,
  isTimeAvailableForPickup,
  localDateString,
  MINUTE_OPTIONS,
  PERIOD_OPTIONS,
  revalidatePickupTime,
  splitTimeParts,
} from "../utils/bookingDateTime";

const FALLBACK_PARTS = { hour12: 12, minute: 0, period: "PM" };

const optionClass = (isSelected, isDisabled) =>
  `flex h-9 w-full items-center justify-center rounded-lg text-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#D4AF37] ${
    isSelected
      ? "bg-[#D4AF37] font-semibold text-[#0B0B0B]"
      : isDisabled
        ? "cursor-not-allowed text-white/20"
        : "text-white/80 hover:bg-white/10 hover:text-white"
  }`;

function BookingTimeField({ id, value, pickupDate, onChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const containerRef = useRef(null);
  const triggerRef = useRef(null);

  const todayString = localDateString(now);
  const isToday =
    Boolean(pickupDate) && pickupDate === todayString;
  const noTimesLeftToday =
    isToday && !getEarliestAvailableTimeSlot(pickupDate, now);

  const refreshNow = useCallback(() => {
    const current = new Date();
    setNow(current);
    return current;
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handlePointerDown = (event) => {
      if (!containerRef.current?.contains(event.target)) {
        setIsOpen(false);
        const currentNow = new Date();
        const nextTime = revalidatePickupTime(pickupDate, value, currentNow);
        if (value && !nextTime) onChange("");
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
    const refreshTimer = window.setInterval(() => setNow(new Date()), 30000);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.clearInterval(refreshTimer);
    };
  }, [isOpen, onChange, pickupDate, value]);

  const defaultTime = getDefaultTimeValue(pickupDate, now);
  const currentParts =
    splitTimeParts(value) ||
    splitTimeParts(defaultTime) ||
    FALLBACK_PARTS;

  const canSelect = (candidateValue) =>
    isTimeAvailableForPickup(candidateValue, pickupDate, now);

  const handleToggle = () => {
    if (isOpen) {
      setIsOpen(false);
      return;
    }
    const currentNow = refreshNow();
    const nextTime = revalidatePickupTime(pickupDate, value, currentNow);
    if (value && !nextTime) {
      onChange("");
    }
    setIsOpen(true);
  };

  const closePicker = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const handleSelectPart = (part, partValue) => {
    const activeNow = refreshNow();
    const nextParts = { ...currentParts, [part]: partValue };
    const candidate = composeTimeValue(nextParts);
    if (!isTimeAvailableForPickup(candidate, pickupDate, activeNow)) return;
    onChange(candidate);
  };

  const panelId = `${id}-time-panel`;
  const selectedLabel = value ? formatTimeLabel(value) : "";

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={panelId}
        data-booking-time-trigger="true"
        onClick={handleToggle}
        className="flex min-h-[3.25rem] w-full items-center gap-2 rounded-lg border border-white/15 bg-[#121212] px-3 py-3.5 text-left text-[13px] text-white transition hover:border-[#D4AF37]/45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] sm:text-sm xl:text-[13px]"
      >
        <Clock
          size={17}
          className="pointer-events-none shrink-0 text-[#D4AF37]"
          aria-hidden="true"
        />
        <span
          className={`min-w-0 flex-1 truncate ${
            value ? "text-white" : "text-white/40"
          }`}
        >
          {selectedLabel || "Select pickup time"}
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
          aria-label="Choose pickup time"
          data-booking-time-panel="true"
          className="absolute left-0 top-full z-50 mt-2 w-[min(18rem,calc(100vw-4.5rem))] rounded-xl border border-[#D4AF37]/40 bg-[#121212] p-3 shadow-[0_24px_60px_rgba(0,0,0,0.7)]"
        >
          {isToday && (
            <p
              className={`mb-2 rounded-lg border px-2.5 py-2 text-[11px] leading-4 ${
                noTimesLeftToday
                  ? "border-red-400/40 bg-red-950/30 text-red-100"
                  : "border-[#D4AF37]/25 bg-[#D4AF37]/5 text-[#E5D2A7]"
              }`}
            >
              {noTimesLeftToday
                ? "No pickup times remain today. Please choose a later date."
                : "Today's pickups require at least 1 hour notice. Passed times are unavailable."}
            </p>
          )}

          <div className="grid grid-cols-[1fr_1fr_1.15fr] gap-2">
            <div>
              <p className="mb-1.5 text-center text-[10px] font-semibold uppercase tracking-wider text-[#D4AF37]/80">
                Hour
              </p>
              <div
                role="group"
                aria-label="Pickup hour"
                className="lc-booking-time-scroll max-h-56 space-y-1 overflow-y-auto pr-1"
              >
                {HOUR12_OPTIONS.map((hour) => {
                  const candidate = composeTimeValue({
                    ...currentParts,
                    hour12: hour,
                  });
                  const isDisabled = !canSelect(candidate);
                  return (
                    <button
                      key={hour}
                      type="button"
                      disabled={isDisabled}
                      aria-pressed={currentParts.hour12 === hour}
                      onClick={() => handleSelectPart("hour12", hour)}
                      className={optionClass(
                        currentParts.hour12 === hour,
                        isDisabled,
                      )}
                    >
                      {hour}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-center text-[10px] font-semibold uppercase tracking-wider text-[#D4AF37]/80">
                Min
              </p>
              <div
                role="group"
                aria-label="Pickup minute"
                className="lc-booking-time-scroll max-h-56 space-y-1 overflow-y-auto pr-1"
              >
                {MINUTE_OPTIONS.map((minute) => {
                  const candidate = composeTimeValue({
                    ...currentParts,
                    minute,
                  });
                  const isDisabled = !canSelect(candidate);
                  return (
                    <button
                      key={minute}
                      type="button"
                      disabled={isDisabled}
                      aria-pressed={currentParts.minute === minute}
                      onClick={() => handleSelectPart("minute", minute)}
                      className={optionClass(
                        currentParts.minute === minute,
                        isDisabled,
                      )}
                    >
                      {String(minute).padStart(2, "0")}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-center text-[10px] font-semibold uppercase tracking-wider text-[#D4AF37]/80">
                Period
              </p>
              <div
                role="group"
                aria-label="Pickup AM or PM"
                className="space-y-1"
              >
                {PERIOD_OPTIONS.map((period) => {
                  const candidate = composeTimeValue({
                    ...currentParts,
                    period,
                  });
                  const isDisabled = !canSelect(candidate);
                  return (
                    <button
                      key={period}
                      type="button"
                      disabled={isDisabled}
                      aria-pressed={currentParts.period === period}
                      onClick={() => handleSelectPart("period", period)}
                      className={optionClass(
                        currentParts.period === period,
                        isDisabled,
                      )}
                    >
                      {period}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
            <span className="min-w-0 truncate text-xs text-white/60">
              {selectedLabel ? (
                <>
                  Selected:{" "}
                  <span className="font-medium text-[#E5D2A7]">
                    {selectedLabel}
                  </span>
                </>
              ) : (
                "Choose hour, minute and AM/PM"
              )}
            </span>
            <button
              type="button"
              onClick={closePicker}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#D4AF37]/45 px-3 py-1.5 text-xs font-semibold text-[#E5D2A7] transition hover:bg-[#D4AF37] hover:text-[#0B0B0B] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
            >
              <Check size={14} aria-hidden="true" />
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default BookingTimeField;
