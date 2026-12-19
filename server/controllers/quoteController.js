// server/controllers/quoteController.js
// Handles customer quote requests and the admin quote-request workflow.
// A quote request is never a price, a reservation or a confirmed booking.
import mongoose from "mongoose";
import QuoteRequest, { QUOTE_STATUSES } from "../models/QuoteRequest.js";
import {
  BOOKING_SERVICE_KEYS,
  getBookingService,
  getBookingServiceLabel,
  normalizeBookingServiceKey,
} from "../config/bookingServices.js";
import { sendEmail } from "../lib/sendEmail.js";
import { emailShell } from "../lib/emailShell.js";
import { escapeHtml } from "../utils/bookingContact.js";
import { adminSmsRecipients, sendSms } from "../services/smsNotifications.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const adminRecipients = () => {
  const configured = (process.env.ADMIN_EMAIL || "")
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean);
  return configured.length ? configured : ["info@lecharlotlimousine.com"];
};

const startOfToday = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
};

const asTrimmedString = (value) =>
  typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();

const validateQuotePayload = (body = {}) => {
  const errors = [];
  const fullName = asTrimmedString(body.fullName);
  const email = asTrimmedString(body.email).toLowerCase();
  const phone = asTrimmedString(body.phone);
  const rawServiceType = asTrimmedString(body.serviceType);
  const pickupLocation = asTrimmedString(body.pickupLocation);
  const dropoffLocation = asTrimmedString(body.dropoffLocation);
  const estimatedDuration = asTrimmedString(body.estimatedDuration);
  const additionalInfo = asTrimmedString(body.additionalInfo);

  if (fullName.length < 2 || fullName.length > 120) {
    errors.push("Full name is required (2–120 characters).");
  }
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    errors.push("A valid email address is required.");
  }
  if (phone.replace(/\D/g, "").length < 7 || phone.length > 32) {
    errors.push("A valid phone number is required.");
  }

  let serviceType = null;
  if (!rawServiceType) {
    errors.push("Please select the service you are requesting a quote for.");
  } else {
    serviceType = normalizeBookingServiceKey(rawServiceType);
    if (!serviceType || !BOOKING_SERVICE_KEYS.includes(serviceType)) {
      errors.push("Unsupported service type.");
      serviceType = null;
    }
  }

  if (pickupLocation.length > 200) errors.push("Pickup location is too long.");
  if (dropoffLocation.length > 200) errors.push("Destination is too long.");
  if (estimatedDuration.length > 80) errors.push("Estimated duration is too long.");
  if (additionalInfo.length > 2000) errors.push("Additional information is too long.");

  const rawDate = body.eventDate;
  let eventDate = null;
  if (!rawDate || typeof rawDate !== "string") {
    errors.push("Event or journey date is required.");
  } else {
    const parsed = new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) {
      errors.push("Event or journey date must be a valid date.");
    } else if (parsed < startOfToday()) {
      errors.push("Event or journey date cannot be in the past.");
    } else {
      eventDate = parsed;
    }
  }

  let passengers = null;
  if (body.passengers !== undefined && body.passengers !== null && body.passengers !== "") {
    const parsed = Number(body.passengers);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      errors.push("Passengers must be a whole number between 1 and 100.");
    } else {
      passengers = parsed;
    }
  }

  return {
    errors,
    data: {
      fullName,
      email,
      phone,
      serviceType,
      serviceLabel: serviceType ? getBookingServiceLabel(serviceType) : "",
      pickupLocation,
      dropoffLocation,
      eventDate,
      estimatedDuration,
      passengers,
      additionalInfo,
    },
  };
};

export const serializeQuoteRequest = (quote) => {
  const value = typeof quote?.toObject === "function" ? quote.toObject() : quote || {};
  return {
    _id: value._id?.toString?.() || value._id || null,
    quoteNumber: value.quoteNumber || null,
    fullName: value.fullName || "",
    email: value.email || "",
    phone: value.phone || "",
    serviceType: value.serviceType || "general",
    serviceLabel:
      value.serviceLabel || getBookingServiceLabel(value.serviceType),
    pickupLocation: value.pickupLocation || "",
    dropoffLocation: value.dropoffLocation || "",
    eventDate: value.eventDate || null,
    estimatedDuration: value.estimatedDuration || "",
    passengers: value.passengers ?? null,
    additionalInfo: value.additionalInfo || "",
    status: value.status || "new",
    adminNotes: value.adminNotes || "",
    contactedAt: value.contactedAt || null,
    quotedAt: value.quotedAt || null,
    createdAt: value.createdAt || null,
    updatedAt: value.updatedAt || null,
  };
};

const sendQuoteNotifications = async (quote) => {
  if (process.env.NODE_ENV === "test") return;

  const serviceLabel = quote.serviceLabel || getBookingServiceLabel(quote.serviceType);
  const dateLabel = quote.eventDate
    ? new Date(quote.eventDate).toLocaleDateString()
    : "N/A";
  const rows = `
    <tr><td><strong>Reference:</strong></td><td>${escapeHtml(quote.quoteNumber)}</td></tr>
    <tr><td><strong>Name:</strong></td><td>${escapeHtml(quote.fullName)}</td></tr>
    <tr><td><strong>Email:</strong></td><td>${escapeHtml(quote.email)}</td></tr>
    <tr><td><strong>Phone:</strong></td><td>${escapeHtml(quote.phone)}</td></tr>
    <tr><td><strong>Service:</strong></td><td>${escapeHtml(serviceLabel)}</td></tr>
    <tr><td><strong>Pickup:</strong></td><td>${escapeHtml(quote.pickupLocation || "Not provided")}</td></tr>
    <tr><td><strong>Destination:</strong></td><td>${escapeHtml(quote.dropoffLocation || "Not provided")}</td></tr>
    <tr><td><strong>Event / journey date:</strong></td><td>${escapeHtml(dateLabel)}</td></tr>
    <tr><td><strong>Estimated duration:</strong></td><td>${escapeHtml(quote.estimatedDuration || "Not provided")}</td></tr>
    <tr><td><strong>Passengers:</strong></td><td>${escapeHtml(quote.passengers ?? "Not provided")}</td></tr>
    <tr><td><strong>Additional info:</strong></td><td>${escapeHtml(quote.additionalInfo || "None")}</td></tr>
  `;

  try {
    await sendEmail({
      to: adminRecipients(),
      replyTo: quote.email,
      subject: `Quote request ${quote.quoteNumber} — ${serviceLabel}`,
      html: emailShell(`
        <h2 style="color:#f2d27a;margin-top:0;">New Quote Request</h2>
        <p>A customer submitted a quote request. No price or reservation has been confirmed.</p>
        <table style="width:100%;border-collapse:collapse;">${rows}</table>
      `),
    });
  } catch (error) {
    console.error("Quote request admin email failed:", error.message);
  }

  try {
    const smsBody = `Le Charlot Limousine: new quote request ${quote.quoteNumber} from ${quote.fullName} for ${serviceLabel}.`;
    for (const to of adminSmsRecipients()) {
      await sendSms({ to, body: smsBody });
    }
  } catch (error) {
    console.error("Quote request admin SMS failed:", error.message);
  }

  try {
    await sendEmail({
      to: quote.email,
      subject: `Quote Request Received — Le Charlot Limousine (${quote.quoteNumber})`,
      html: emailShell(`
        <h2 style="color:#f2d27a;margin-top:0;">Quote Request Received</h2>
        <p>Dear ${escapeHtml(quote.fullName)},</p>
        <p>Thank you for contacting Le Charlot Limousine. We have received your quote request for <strong>${escapeHtml(serviceLabel)}</strong>.</p>
        <p><strong>This email confirms your request was received only.</strong> No price has been quoted and no reservation has been confirmed or held. A member of our team will review your request and contact you with pricing and availability.</p>
        <table style="width:100%;border-collapse:collapse;">${rows}</table>
      `),
    });
  } catch (error) {
    console.error("Quote request customer email failed:", error.message);
  }

  try {
    if (quote.phone) {
      await sendSms({
        to: quote.phone,
        body: `Le Charlot Limousine: quote request ${quote.quoteNumber} received. This is a request only - our team will contact you shortly.`,
      });
    }
  } catch (error) {
    console.error("Quote request customer SMS failed:", error.message);
  }
};

export const createQuoteRequest = async (req, res) => {
  try {
    const { errors, data } = validateQuotePayload(req.body);

    if (errors.length) {
      return res.status(400).json({
        error: errors[0],
        errors,
      });
    }

    const quote = await QuoteRequest.create({
      ...data,
      status: "new",
    });

    await sendQuoteNotifications(quote);

    return res.status(201).json({
      success: true,
      message:
        "Your quote request has been received. This is a request only — no price or reservation has been confirmed yet. Our team will contact you.",
      quoteNumber: quote.quoteNumber,
      quote: {
        quoteNumber: quote.quoteNumber,
        serviceType: quote.serviceType,
        serviceLabel: quote.serviceLabel,
        status: quote.status,
        eventDate: quote.eventDate,
      },
    });
  } catch (error) {
    console.error("Quote request submission error:", error.message);
    return res.status(500).json({
      error:
        "Your quote request could not be submitted right now. Please try again or call our team.",
    });
  }
};

export const listQuoteRequests = async (req, res) => {
  try {
    const { status } = req.query;
    const filter = {};
    if (status) {
      if (!QUOTE_STATUSES.includes(status)) {
        return res.status(400).json({ error: "Invalid quote status filter" });
      }
      filter.status = status;
    }

    const quotes = await QuoteRequest.find(filter)
      .sort({ createdAt: -1 })
      .limit(200);

    return res.json(quotes.map(serializeQuoteRequest));
  } catch (error) {
    console.error("List quote requests error:", error.message);
    return res.status(500).json({ error: "Quote requests could not be loaded" });
  }
};

export const updateQuoteStatus = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid quote request ID" });
    }

    const { status, adminNotes } = req.body || {};
    if (status === undefined && adminNotes === undefined) {
      return res.status(400).json({ error: "No quote updates provided" });
    }
    if (status !== undefined && !QUOTE_STATUSES.includes(status)) {
      return res.status(400).json({ error: "Invalid quote status" });
    }
    if (
      adminNotes !== undefined &&
      (typeof adminNotes !== "string" || adminNotes.length > 2000)
    ) {
      return res.status(400).json({
        error: "Admin notes must be text up to 2000 characters",
      });
    }

    const quote = await QuoteRequest.findById(id);
    if (!quote) {
      return res.status(404).json({ error: "Quote request not found" });
    }

    if (status !== undefined) {
      quote.status = status;
      const now = new Date();
      if (["contacted", "quoted", "converted", "closed"].includes(status) && !quote.contactedAt) {
        quote.contactedAt = now;
      }
      if (status === "quoted" && !quote.quotedAt) {
        quote.quotedAt = now;
      }
    }
    if (adminNotes !== undefined) {
      quote.adminNotes = adminNotes.trim();
    }

    await quote.save();

    return res.json({
      message: "Quote request updated",
      quote: serializeQuoteRequest(quote),
    });
  } catch (error) {
    console.error("Update quote request error:", error.message);
    return res.status(500).json({ error: "Quote request could not be updated" });
  }
};

export const getQuoteServiceOptions = () => ({
  services: BOOKING_SERVICE_KEYS.map((key) => {
    const service = getBookingService(key);
    return {
      key: service.key,
      label: service.label,
      quoteOnly: Boolean(service.quoteOnly),
    };
  }),
});
