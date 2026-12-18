import Booking from "../models/Booking.js";
import { sendEmail } from "../lib/sendEmail.js";
import { emailShell } from "../lib/emailShell.js";
import { escapeHtml, getBookingContact } from "../utils/bookingContact.js";
import { getBookingServiceLabel } from "../config/bookingServices.js";
import { adminSmsRecipients, sendSms } from "./smsNotifications.js";

const adminRecipients = () =>
  (process.env.ADMIN_EMAIL || "")
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean);

export const sendPaymentNotifications = async (booking, { requiresReview = false } = {}) => {
  const contact = getBookingContact(booking);
  const bookingRef = booking.bookingNumber || booking._id.toString();
  const serviceLabel = getBookingServiceLabel(booking.serviceType);
  const vehicleLabel = booking.carSnapshot?.name || booking.car?.name || "N/A";
  const reviewNote = requiresReview
    ? "This payment arrived after the booking was cancelled or expired. Manual review is required."
    : "This reservation is awaiting admin confirmation.";

  try {
    const adminEmails = adminRecipients();
    if (adminEmails.length && !booking.notificationFlags?.paymentReceivedNotifiedAdmin) {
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
      await Booking.updateOne(
        { _id: booking._id },
        { $set: { "notificationFlags.paymentReceivedNotifiedAdmin": true } }
      );

      const adminSmsBody = `Le Charlot Limousine: payment received for ${bookingRef} (${serviceLabel}). Total $${Number(booking.totalPrice || 0).toFixed(2)}.`;
      for (const to of adminSmsRecipients()) {
        await sendSms({ to, body: adminSmsBody });
      }
    }

    if (contact.email && !booking.notificationFlags?.paymentReceivedNotifiedUser) {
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
      await Booking.updateOne(
        { _id: booking._id },
        { $set: { "notificationFlags.paymentReceivedNotifiedUser": true } }
      );

      if (contact.phone) {
        await sendSms({
          to: contact.phone,
          body: `Le Charlot Limousine: payment received for reservation ${bookingRef}. Your reservation is awaiting confirmation from our team.`,
        });
      }
    }
  } catch (emailErr) {
    console.error("Payment notification failed:", emailErr.message);
  }
};

export const sendExpiryNotification = async (booking) => {
  const contact = getBookingContact(booking);
  if (!contact.email) return false;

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

  try {
    await sendEmail({
      to: contact.email,
      subject: "Booking Hold Expired — Le Charlot Limousine",
      html: emailShell(`
        <h2 style="color:#f2d27a;margin-top:0;">Your Booking Hold Has Expired</h2>
        <p>Dear ${escapeHtml(contact.name || "Valued Client")},</p>
        <p>The unpaid hold for booking ${escapeHtml(booking._id.toString())} has expired. No payment was recorded, so the reservation is not confirmed.</p>
        <p>You can start a new reservation from the website. If you believe payment was already made, contact our operations team for reconciliation.</p>
      `),
    });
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
