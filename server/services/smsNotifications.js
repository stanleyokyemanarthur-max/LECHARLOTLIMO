// server/services/smsNotifications.js
// Optional SMS delivery through Twilio. SMS is strictly an operational
// convenience: it is disabled unless explicitly configured, never throws, and
// never blocks bookings, payments or cancellations.
import twilio from "twilio";

const maskPhone = (value) => {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.length >= 4 ? `***${digits.slice(-4)}` : "***";
};

export const isSmsEnabled = () =>
  process.env.NODE_ENV !== "test" && process.env.SMS_NOTIFICATIONS_ENABLED === "true";

export const getSmsConfigStatus = () => ({
  enabled: process.env.SMS_NOTIFICATIONS_ENABLED === "true",
  configured: Boolean(
    process.env.TWILIO_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    process.env.TWILIO_PHONE
  ),
  adminRecipientConfigured: Boolean(
    (process.env.ADMIN_SMS_PHONE || "").trim()
  ),
});

export const normalizeSmsNumber = (value) => {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value).trim();
  if (!raw) return null;

  const digits = raw.replace(/\D/g, "");
  if (raw.startsWith("+")) {
    return /^\+[1-9]\d{7,14}$/.test(`+${digits}`) ? `+${digits}` : null;
  }
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
};

export const adminSmsRecipients = () =>
  (process.env.ADMIN_SMS_PHONE || "")
    .split(",")
    .map((number) => normalizeSmsNumber(number))
    .filter(Boolean);

let twilioClient = null;

const getClient = () => {
  if (twilioClient) return twilioClient;
  const sid = process.env.TWILIO_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) return null;
  twilioClient = twilio(sid, token);
  return twilioClient;
};

/**
 * Send a single SMS. Always resolves to a result object; never throws.
 */
export const sendSms = async ({ to, body }) => {
  if (process.env.NODE_ENV === "test") {
    return { sent: false, reason: "test" };
  }
  if (!isSmsEnabled()) {
    return { sent: false, reason: "disabled" };
  }

  const from = process.env.TWILIO_PHONE;
  const client = getClient();
  if (!client || !from) {
    return { sent: false, reason: "not_configured" };
  }

  const normalizedTo = normalizeSmsNumber(to);
  if (!normalizedTo) {
    return { sent: false, reason: "invalid_number" };
  }
  if (!body || typeof body !== "string" || !body.trim()) {
    return { sent: false, reason: "empty_body" };
  }

  try {
    const message = await client.messages.create({
      to: normalizedTo,
      from,
      body: body.trim(),
    });
    return { sent: true, sid: message?.sid || null };
  } catch (error) {
    console.error("SMS delivery failed:", {
      code: error?.code || null,
      status: error?.status || null,
      message: error?.message || "Unknown SMS error",
      to: maskPhone(normalizedTo),
    });
    return { sent: false, reason: "provider_error" };
  }
};
