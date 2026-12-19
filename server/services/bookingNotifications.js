// server/services/bookingNotifications.js
// Lifecycle notifications for booking creation, cancellation and payment
// failures. Email uses the existing Resend sender; SMS is optional and gated
// by environment configuration. Every provider failure is caught and logged so
// notifications can never break booking or payment flows.
import mongoose from "mongoose";
import Booking from "../models/Booking.js";
import { sendEmail } from "../lib/sendEmail.js";
import { emailShell } from "../lib/emailShell.js";
import { escapeHtml, getBookingContact } from "../utils/bookingContact.js";
import { getBookingServiceLabel } from "../config/bookingServices.js";
import { adminSmsRecipients, sendSms } from "./smsNotifications.js";
import { INITIAL_BOOKING_HOLD_MS, CHECKOUT_PAYMENT_WINDOW_MS } from "./bookingDeadlines.js";
import {
  notifyBookingCancelledInApp,
  notifyBookingCreatedInApp,
  notifyPaymentFailedInApp,
} from "./inAppNotifications.js";

const adminRecipients = () =>
  (process.env.ADMIN_EMAIL || "")
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean);

const minutes = (ms) => Math.round(ms / 60000);

// Notifications are skipped in automated tests and whenever there is no live
// database connection (e.g. isolated unit tests that mock model statics).
const notificationsDisabled = () =>
  process.env.NODE_ENV === "test" || mongoose.connection?.readyState !== 1;

export const getBookingReference = (booking) =>
  booking?.bookingNumber || booking?._id?.toString?.() || "your reservation";

const formatPickupDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleString() : "N/A";
};

const formatMoney = (value) => {
  const amount = Number(value);
  return Number.isFinite(amount) ? `$${amount.toFixed(2)}` : "N/A";
};

const bookingSummaryRows = (booking, contact) => {
  const serviceLabel = getBookingServiceLabel(booking.serviceType);
  const vehicle = booking.carSnapshot?.name || booking.car?.name || "N/A";
  return `
    <tr><td><strong>Booking:</strong></td><td>${escapeHtml(getBookingReference(booking))}</td></tr>
    <tr><td><strong>Service:</strong></td><td>${escapeHtml(serviceLabel)}</td></tr>
    <tr><td><strong>Vehicle:</strong></td><td>${escapeHtml(vehicle)}</td></tr>
    <tr><td><strong>Customer:</strong></td><td>${escapeHtml(contact.name || "Guest")}</td></tr>
    <tr><td><strong>Email:</strong></td><td>${escapeHtml(contact.email || "N/A")}</td></tr>
    <tr><td><strong>Phone:</strong></td><td>${escapeHtml(contact.phone || "N/A")}</td></tr>
    <tr><td><strong>Pickup:</strong></td><td>${escapeHtml(booking.pickupLocation || "N/A")}</td></tr>
    <tr><td><strong>Dropoff:</strong></td><td>${escapeHtml(booking.dropoffLocation || "N/A")}</td></tr>
    <tr><td><strong>Pickup Time:</strong></td><td>${escapeHtml(formatPickupDate(booking.pickupDate))}</td></tr>
    ${
      booking.tripType === "roundTrip" && booking.returnTrip?.pickupDate
        ? `<tr><td><strong>Return:</strong></td><td>${escapeHtml(formatPickupDate(booking.returnTrip.pickupDate))}</td></tr>`
        : ""
    }
    <tr><td><strong>Total:</strong></td><td>${escapeHtml(formatMoney(booking.totalPrice))}</td></tr>
  `;
};

const claimFlag = async (booking, flag) => {
  if (booking?.notificationFlags?.[flag]) return false;
  try {
    const result = await Booking.updateOne(
      { _id: booking._id, [`notificationFlags.${flag}`]: { $ne: true } },
      { $set: { [`notificationFlags.${flag}`]: true } }
    );
    if (!result || !((result.matchedCount || 0) > 0 || (result.modifiedCount || 0) > 0)) {
      return false;
    }
    if (!booking.notificationFlags) booking.notificationFlags = {};
    booking.notificationFlags[flag] = true;
    return true;
  } catch (error) {
    console.error(`Notification flag update failed (${flag}):`, error.message);
    return false;
  }
};

/**
 * New booking created (pending payment). Sends a customer reminder that the
 * hold is active and still requires payment, plus an admin heads-up.
 */
export const notifyBookingCreated = async (booking, { inApp = {} } = {}) => {
  if (!booking) return;

  // In-app notification is created first and independently of email/SMS.
  try {
    await notifyBookingCreatedInApp(booking, inApp || {});
  } catch (inAppError) {
    console.error("Booking-created in-app notification failed:", inAppError.message);
  }

  if (notificationsDisabled()) return;

  const contact = getBookingContact(booking);
  const serviceLabel = getBookingServiceLabel(booking.serviceType);
  const bookingRef = getBookingReference(booking);

  try {
    if (
      (contact.email || contact.phone) &&
      (await claimFlag(booking, "bookingCreatedNotifiedUser"))
    ) {
      if (contact.email) {
        try {
          await sendEmail({
            to: contact.email,
            subject: `Complete your payment — Le Charlot Limousine (${bookingRef})`,
            html: emailShell(`
              <h2 style="color:#f2d27a;margin-top:0;">Reservation Started</h2>
              <p>Dear ${escapeHtml(contact.name || "Valued Client")},</p>
              <p>Thank you for starting your ${escapeHtml(serviceLabel.toLowerCase())} reservation. Your vehicle is being held for you, but the reservation is <strong>not confirmed until full payment is received</strong>.</p>
              <table style="width:100%;border-collapse:collapse;">
                ${bookingSummaryRows(booking, contact)}
              </table>
              <p style="margin-top:20px;">Your initial hold lasts ${minutes(INITIAL_BOOKING_HOLD_MS)} minutes. Once online checkout is started you have ${minutes(CHECKOUT_PAYMENT_WINDOW_MS)} minutes to complete full payment. After that the hold expires automatically.</p>
              <p>If you have already paid, no further action is needed and you will receive a separate payment confirmation.</p>
            `),
          });
        } catch (emailError) {
          console.error("Booking-created customer email failed:", emailError.message);
        }
      }

      if (contact.phone) {
        await sendSms({
          to: contact.phone,
          body: `Le Charlot Limousine: reservation ${bookingRef} started for ${serviceLabel}. Not confirmed until payment is received.`,
        });
      }
    }
  } catch (error) {
    console.error("Booking-created customer notification failed:", error.message);
  }

  try {
    const admins = adminRecipients();
    const adminPhones = adminSmsRecipients();
    if (
      (admins.length || adminPhones.length) &&
      (await claimFlag(booking, "bookingCreatedNotifiedAdmin"))
    ) {
      if (admins.length) {
        try {
          await sendEmail({
            to: admins,
            subject: `New reservation started — awaiting payment (${bookingRef})`,
            html: emailShell(`
              <h2 style="color:#f2d27a;margin-top:0;">New Reservation Started</h2>
              <p>A customer has started a reservation. It is <strong>pending payment</strong> and is not confirmed yet.</p>
              <table style="width:100%;border-collapse:collapse;">
                ${bookingSummaryRows(booking, contact)}
              </table>
            `),
          });
        } catch (emailError) {
          console.error("Booking-created admin email failed:", emailError.message);
        }
      }

      const smsBody = `Le Charlot Limousine: new ${serviceLabel} reservation pending payment (${bookingRef}). Pickup ${formatPickupDate(booking.pickupDate)}.`;
      for (const to of adminPhones) {
        await sendSms({ to, body: smsBody });
      }
    }
  } catch (error) {
    console.error("Booking-created admin notification failed:", error.message);
  }
};

/**
 * Booking cancelled (customer, guest or admin). Sends confirmation to the
 * customer and an operational alert to the admin inbox.
 */
export const notifyBookingCancelled = async (
  booking,
  { cancelledBy, inApp = {} } = {}
) => {
  if (!booking) return;
  const actor = cancelledBy || (booking.user ? "customer" : "guest");

  // In-app notification is created first and independently of email/SMS.
  try {
    await notifyBookingCancelledInApp(booking, {
      cancelledBy: actor,
      ...(inApp || {}),
    });
  } catch (inAppError) {
    console.error("Cancellation in-app notification failed:", inAppError.message);
  }

  if (notificationsDisabled()) return;

  const contact = getBookingContact(booking);
  const serviceLabel = getBookingServiceLabel(booking.serviceType);
  const bookingRef = getBookingReference(booking);

  try {
    if (
      (contact.email || contact.phone) &&
      (await claimFlag(booking, "cancellationNotifiedUser"))
    ) {
      if (contact.email) {
        try {
          await sendEmail({
            to: contact.email,
            subject: `Reservation Cancelled — Le Charlot Limousine (${bookingRef})`,
            html: emailShell(`
              <h2 style="color:#f2d27a;margin-top:0;">Reservation Cancelled</h2>
              <p>Dear ${escapeHtml(contact.name || "Valued Client")},</p>
              <p>Your ${escapeHtml(serviceLabel.toLowerCase())} reservation has been cancelled and any held vehicle is released. No payment was captured for this cancelled reservation.</p>
              <table style="width:100%;border-collapse:collapse;">
                ${bookingSummaryRows(booking, contact)}
              </table>
              <p style="margin-top:20px;">If you did not request this cancellation or would like to book a new trip, please contact our team.</p>
            `),
          });
        } catch (emailError) {
          console.error("Cancellation customer email failed:", emailError.message);
        }
      }

      if (contact.phone) {
        await sendSms({
          to: contact.phone,
          body: `Le Charlot Limousine: reservation ${bookingRef} has been cancelled. No payment was captured for this reservation.`,
        });
      }
    }
  } catch (error) {
    console.error("Cancellation customer notification failed:", error.message);
  }

  try {
    const admins = adminRecipients();
    const adminPhones = adminSmsRecipients();
    if (
      (admins.length || adminPhones.length) &&
      (await claimFlag(booking, "cancellationNotifiedAdmin"))
    ) {
      if (admins.length) {
        try {
          await sendEmail({
            to: admins,
            subject: `Booking cancelled (${bookingRef})`,
            html: emailShell(`
              <h2 style="color:#f2d27a;margin-top:0;">Booking Cancelled</h2>
              <table style="width:100%;border-collapse:collapse;">
                ${bookingSummaryRows(booking, contact)}
              </table>
            `),
          });
        } catch (emailError) {
          console.error("Cancellation admin email failed:", emailError.message);
        }
      }

      const smsBody = `Le Charlot Limousine: booking ${bookingRef} was cancelled.`;
      for (const to of adminPhones) {
        await sendSms({ to, body: smsBody });
      }
    }
  } catch (error) {
    console.error("Cancellation admin notification failed:", error.message);
  }
};

/**
 * Payment failed or did not complete. Never mutates booking status: a failed
 * payment must never confirm a reservation or cancel it silently.
 */
export const notifyPaymentFailed = async (booking, { reason, inApp = {} } = {}) => {
  if (!booking) return;
  if (booking.paymentStatus === "paid" || booking.isPaid) return;

  // In-app notification is created first and independently of email/SMS.
  try {
    await notifyPaymentFailedInApp(booking, { reason, ...(inApp || {}) });
  } catch (inAppError) {
    console.error("Payment-failed in-app notification failed:", inAppError.message);
  }

  if (notificationsDisabled()) return;

  const contact = getBookingContact(booking);
  const serviceLabel = getBookingServiceLabel(booking.serviceType);
  const bookingRef = getBookingReference(booking);
  const safeReason =
    typeof reason === "string" && reason.trim()
      ? reason.trim()
      : "The payment provider reported that the payment did not complete.";

  try {
    const admins = adminRecipients();
    const adminPhones = adminSmsRecipients();
    if (
      (admins.length || adminPhones.length) &&
      (await claimFlag(booking, "paymentFailedNotifiedAdmin"))
    ) {
      if (admins.length) {
        try {
          await sendEmail({
            to: admins,
            subject: `Payment failed — booking not confirmed (${bookingRef})`,
            html: emailShell(`
              <h2 style="color:#f2d27a;margin-top:0;">Payment Did Not Complete</h2>
              <p>A payment attempt for the following reservation did not complete. The booking has <strong>not</strong> been confirmed.</p>
              <p><strong>Reason:</strong> ${escapeHtml(safeReason)}</p>
              <table style="width:100%;border-collapse:collapse;">
                ${bookingSummaryRows(booking, contact)}
              </table>
            `),
          });
        } catch (emailError) {
          console.error("Payment-failed admin email failed:", emailError.message);
        }
      }

      const smsBody = `Le Charlot Limousine: payment did not complete for ${bookingRef}. Booking is not confirmed.`;
      for (const to of adminPhones) {
        await sendSms({ to, body: smsBody });
      }
    }
  } catch (error) {
    console.error("Payment-failed admin notification failed:", error.message);
  }

  try {
    if (
      (contact.email || contact.phone) &&
      (await claimFlag(booking, "paymentFailedNotifiedUser"))
    ) {
      if (contact.email) {
        try {
          await sendEmail({
            to: contact.email,
            subject: `Payment Not Completed — Le Charlot Limousine (${bookingRef})`,
            html: emailShell(`
              <h2 style="color:#f2d27a;margin-top:0;">Payment Did Not Complete</h2>
              <p>Dear ${escapeHtml(contact.name || "Valued Client")},</p>
              <p>We were notified that your payment for your ${escapeHtml(serviceLabel.toLowerCase())} reservation did not complete. <strong>Your booking is not confirmed yet.</strong></p>
              <table style="width:100%;border-collapse:collapse;">
                ${bookingSummaryRows(booking, contact)}
              </table>
              <p style="margin-top:20px;">You can return to the website and retry payment while the reservation hold is still active. If you believe you were charged, please contact our team so we can verify the payment with the provider.</p>
            `),
          });
        } catch (emailError) {
          console.error("Payment-failed customer email failed:", emailError.message);
        }
      }

      if (contact.phone) {
        await sendSms({
          to: contact.phone,
          body: `Le Charlot Limousine: payment for reservation ${bookingRef} did not complete. Your booking is not confirmed.`,
        });
      }
    }
  } catch (error) {
    console.error("Payment-failed customer notification failed:", error.message);
  }
};
