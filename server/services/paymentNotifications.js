import Booking from "../models/Booking.js";
import { sendEmail } from "../lib/sendEmail.js";
import { emailShell } from "../lib/emailShell.js";
import { escapeHtml, getBookingContact } from "../utils/bookingContact.js";
import { getBookingServiceLabel } from "../config/bookingServices.js";
import { adminSmsRecipients, sendSms } from "./smsNotifications.js";
import {
  notifyBookingExpiredInApp,
  notifyPaymentReceivedInApp,
} from "./inAppNotifications.js";

const adminRecipients = () =>
  (process.env.ADMIN_EMAIL || "")
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean);

// Atomically claim a notification flag so webhook/capture retries cannot send
// duplicate emails or SMS messages for the same booking event.
const claimPaymentFlag = async (booking, flag) => {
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
    console.error(`Payment notification flag update failed (${flag}):`, error.message);
    return false;
  }
};

export const sendPaymentNotifications = async (
  booking,
  { requiresReview = false, inApp = {} } = {}
) => {
  // In-app notification is created first and independently of email/SMS.
  try {
    await notifyPaymentReceivedInApp(booking, {
      requiresReview,
      ...(inApp || {}),
    });
  } catch (inAppError) {
    console.error("Payment in-app notification failed:", inAppError.message);
  }

  const contact = getBookingContact(booking);
  const bookingRef = booking.bookingNumber || booking._id.toString();
  const serviceLabel = getBookingServiceLabel(booking.serviceType);
  const vehicleLabel = booking.carSnapshot?.name || booking.car?.name || "N/A";
  const reviewNote = requiresReview
    ? "This payment arrived after the booking was cancelled or expired. Manual review is required."
    : "This reservation is awaiting admin confirmation.";

  try {
    const adminEmails = adminRecipients();
    const adminPhones = adminSmsRecipients();
    if (
      (adminEmails.length || adminPhones.length) &&
      (await claimPaymentFlag(booking, "paymentReceivedNotifiedAdmin"))
    ) {
      if (adminEmails.length) {
        try {
          await sendEmail({
            to: adminEmails,
            subject: `PAID booking (${bookingRef})${requiresReview ? " — review required" : ""}`,
            html: emailShell(`
              <h2 style="color:#f2d27a;margin-top:0;">New Paid Booking</h2>
              <p>A customer has completed payment. ${escapeHtml(reviewNote)}</p>
              <table style="width:100%;border-collapse:collapse;">
                <tr><td><strong>Booking:</strong></td><td>${escapeHtml(bookingRef)}</td></tr>
                <tr><td><strong>Service:</strong></td><td>${escapeHtml(serviceLabel)}</td></tr>
                <tr><td><strong>Vehicle:</strong></td><td>${escapeHtml(vehicleLabel)}</td></tr>
                <tr><td><strong>Customer:</strong></td><td>${escapeHtml(contact.name || "Guest")}</td></tr>
                <tr><td><strong>Email:</strong></td><td>${escapeHtml(contact.email || "N/A")}</td></tr>
                <tr><td><strong>Phone:</strong></td><td>${escapeHtml(contact.phone || "N/A")}</td></tr>
                <tr><td><strong>Pickup:</strong></td><td>${escapeHtml(booking.pickupLocation)}</td></tr>
                <tr><td><strong>Dropoff:</strong></td><td>${escapeHtml(booking.dropoffLocation)}</td></tr>
                <tr><td><strong>Pickup Time:</strong></td><td>${escapeHtml(new Date(booking.pickupDate).toLocaleString())}</td></tr>
                <tr><td><strong>Total:</strong></td><td>$${escapeHtml(booking.totalPrice.toFixed(2))}</td></tr>
              </table>
              <p style="margin-top:25px;color:#d4af37;">Action Required: Confirm this booking from the Admin Dashboard.</p>
            `),
          });
        } catch (emailError) {
          console.error("Payment admin email failed:", emailError.message);
        }
      }

      const adminSmsBody = `Le Charlot Limousine: payment received for ${bookingRef} (${serviceLabel}). Total $${Number(booking.totalPrice || 0).toFixed(2)}.${requiresReview ? " Manual review required." : ""}`;
      for (const to of adminPhones) {
        await sendSms({ to, body: adminSmsBody });
      }
    }
  } catch (adminErr) {
    console.error("Payment admin notification failed:", adminErr.message);
  }

  try {
    if (
      (contact.email || contact.phone) &&
      (await claimPaymentFlag(booking, "paymentReceivedNotifiedUser"))
    ) {
      if (contact.email) {
        try {
          await sendEmail({
            to: contact.email,
            subject: "Payment Received",
            html: emailShell(`
              <h2 style="color:#f2d27a;margin-top:0;">Payment Successfully Received</h2>
              <p>Dear ${escapeHtml(contact.name || "Valued Client")},</p>
              <p>Thank you for choosing Le Charlot Limousine. We have successfully received your payment.</p>
              <p>Your reservation is currently <strong style="color:#f2d27a;">${requiresReview ? "under review" : "awaiting confirmation"}</strong> from our operations team.</p>
              <div style="background:#1b1812;border:1px solid rgba(255,215,120,0.15);border-radius:10px;padding:20px;margin-top:20px;">
                <p><strong>Booking ID:</strong> ${escapeHtml(bookingRef)}</p>
                <p><strong>Service:</strong> ${escapeHtml(serviceLabel)}</p>
                <p><strong>Vehicle:</strong> ${escapeHtml(vehicleLabel)}</p>
                <p><strong>Pickup:</strong> ${escapeHtml(booking.pickupLocation)}</p>
                <p><strong>Dropoff:</strong> ${escapeHtml(booking.dropoffLocation)}</p>
                <p><strong>Date:</strong> ${escapeHtml(new Date(booking.pickupDate).toLocaleString())}</p>
                <p><strong>Total:</strong> $${escapeHtml(booking.totalPrice.toFixed(2))}</p>
              </div>
              <p style="margin-top:25px;">We will notify you once your reservation has been approved and assigned.</p>
            `),
          });
        } catch (emailError) {
          console.error("Payment customer email failed:", emailError.message);
        }
      }

      if (contact.phone) {
        await sendSms({
          to: contact.phone,
          body: `Le Charlot Limousine: payment received for reservation ${bookingRef}. Your reservation is awaiting confirmation from our team.`,
        });
      }
    }
  } catch (userErr) {
    console.error("Payment customer notification failed:", userErr.message);
  }
};

export const sendExpiryNotification = async (booking, { inApp = {} } = {}) => {
  // In-app notification is created first and independently of email/SMS.
  try {
    await notifyBookingExpiredInApp(booking, inApp || {});
  } catch (inAppError) {
    console.error("Expiry in-app notification failed:", inAppError.message);
  }

  const contact = getBookingContact(booking);
  if (!contact.email && !contact.phone) return false;

  const staleBefore = new Date(Date.now() - 2 * 60 * 1000);
  const claimedBooking = await Booking.findOneAndUpdate(
    {
      _id: booking._id,
      status: "expired",
      paymentStatus: { $nin: ["paid", "refunded"] },
      isPaid: { $ne: true },
      "notificationFlags.expiredNotifiedUser": { $ne: true },
      $or: [
        { "notificationFlags.expiryNotificationClaimedAt": null },
        { "notificationFlags.expiryNotificationClaimedAt": { $exists: false } },
        { "notificationFlags.expiryNotificationClaimedAt": { $lte: staleBefore } },
      ],
    },
    {
      $set: {
        "notificationFlags.expiryNotificationClaimedAt": new Date(),
      },
    },
    { new: true }
  );

  if (!claimedBooking) return false;

  const bookingRef = booking.bookingNumber || booking._id.toString();

  try {
    let emailSent = false;
    if (contact.email) {
      try {
        await sendEmail({
          to: contact.email,
          subject: "Booking Hold Expired — Le Charlot Limousine",
          html: emailShell(`
            <h2 style="color:#f2d27a;margin-top:0;">Your Booking Hold Has Expired</h2>
            <p>Dear ${escapeHtml(contact.name || "Valued Client")},</p>
            <p>The unpaid hold for booking ${escapeHtml(bookingRef)} has expired. No payment was recorded, so the reservation is not confirmed.</p>
            <p>You can start a new reservation from the website. If you believe payment was already made, contact our operations team for reconciliation.</p>
          `),
        });
        emailSent = true;
      } catch (emailError) {
        console.error("Expiry notification email failed:", emailError.message);
      }
    }

    let smsResult = null;
    if (contact.phone) {
      smsResult = await sendSms({
        to: contact.phone,
        body: `Le Charlot Limousine: the payment hold for reservation ${bookingRef} expired. The booking is not confirmed.`,
      });
    }

    if (!emailSent && !smsResult?.sent) {
      return false;
    }

    await Booking.updateOne(
      { _id: booking._id },
      {
        $set: {
          "notificationFlags.expiredNotifiedUser": true,
          "notificationFlags.expiryNotificationClaimedAt": null,
        },
      }
    );
    return true;
  } catch (error) {
    console.error("Expiry notification failed:", error.message);
    return false;
  }
};
