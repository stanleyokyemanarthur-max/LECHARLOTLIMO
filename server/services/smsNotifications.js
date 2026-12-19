// server/services/smsNotifications.js
// Optional SMS delivery through Twilio. SMS is strictly an operational
// convenience: it is disabled unless explicitly configured, never throws, and
// never blocks bookings, payments or cancellations.
//
// Authentication prefers an API Key pair (TWILIO_ACCOUNT_SID +
// TWILIO_API_KEY + TWILIO_API_SECRET). Account SID + Auth Token
// (TWILIO_SID/TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN) is still accepted for
// backwards compatibility. The API Key secret is never treated as the Auth Token.
import twilio from "twilio";

const envValue = (name) => (process.env[name] || "").trim();

const maskPhone = (value) => {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.length >= 4 ? `***${digits.slice(-4)}` : "***";
};

export const isSmsEnabled = () =>
  process.env.NODE_ENV !== "test" && envValue("SMS_NOTIFICATIONS_ENABLED") === "true";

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

export const getSmsSender = () => normalizeSmsNumber(envValue("TWILIO_PHONE"));

export const adminSmsRecipients = () =>
  (process.env.ADMIN_SMS_PHONE || "")
    .split(",")
    .map((number) => normalizeSmsNumber(number))
    .filter((number, index, all) => Boolean(number) && all.indexOf(number) === index);

export const getTwilioAuthMode = () => {
  const accountSid = envValue("TWILIO_ACCOUNT_SID");
  const apiKey = envValue("TWILIO_API_KEY");
  const apiSecret = envValue("TWILIO_API_SECRET");
  if (accountSid && apiKey && apiSecret) return "api_key";

  const legacySid = envValue("TWILIO_SID") || accountSid;
  if (legacySid && envValue("TWILIO_AUTH_TOKEN")) return "auth_token";
  return "none";
};

export const isTwilioConfigured = () =>
  getTwilioAuthMode() !== "none" && Boolean(getSmsSender());

export const getSmsConfigStatus = () => ({
  enabled: envValue("SMS_NOTIFICATIONS_ENABLED") === "true",
  configured: isTwilioConfigured(),
  authMode: getTwilioAuthMode(),
  senderConfigured: Boolean(getSmsSender()),
  adminRecipientConfigured: adminSmsRecipients().length > 0,
});

let cachedClient = null;
let cachedClientKey = "";

const getClient = () => {
  const mode = getTwilioAuthMode();
  if (mode === "none") return null;

  const accountSid = envValue("TWILIO_ACCOUNT_SID") || envValue("TWILIO_SID");
  const cacheKey =
    mode === "api_key"
      ? `${mode}:${accountSid}:${envValue("TWILIO_API_KEY")}:${envValue("TWILIO_API_SECRET")}`
      : `${mode}:${accountSid}:${envValue("TWILIO_AUTH_TOKEN")}`;

  if (cachedClient && cachedClientKey === cacheKey) return cachedClient;

  try {
    cachedClient =
      mode === "api_key"
        ? twilio(envValue("TWILIO_API_KEY"), envValue("TWILIO_API_SECRET"), { accountSid })
        : twilio(accountSid, envValue("TWILIO_AUTH_TOKEN"));
    cachedClientKey = cacheKey;
    return cachedClient;
  } catch (error) {
    cachedClient = null;
    cachedClientKey = "";
    console.error("SMS client configuration failed:", {
      code: error?.code || null,
      status: error?.status || null,
    });
    return null;
  }
};

/**
 * Send a single SMS. Always resolves to a result object; never throws.
 * `status` is Twilio's initial message status (usually "queued" or "accepted");
 * use getSmsMessageStatus(sid) to confirm final delivery.
 */
export const sendSms = async ({ to, body }) => {
  if (process.env.NODE_ENV === "test") {
    return { sent: false, reason: "test" };
  }
  if (!isSmsEnabled()) {
    return { sent: false, reason: "disabled" };
  }

  const from = getSmsSender();
  const client = getClient();
  if (!client || !from) {
    return { sent: false, reason: "not_configured" };
  }

  const normalizedTo = normalizeSmsNumber(to);
  if (!normalizedTo) {
    return { sent: false, reason: "invalid_number" };
  }
  const text = typeof body === "string" ? body.trim() : "";
  if (!text) {
    return { sent: false, reason: "empty_body" };
  }

  try {
    const message = await client.messages.create({
      to: normalizedTo,
      from,
      body: text,
    });
    return {
      sent: true,
      sid: message?.sid || null,
      status: message?.status || null,
    };
  } catch (error) {
    console.error("SMS delivery failed:", {
      code: error?.code || null,
      status: error?.status || null,
      to: maskPhone(normalizedTo),
    });
    return {
      sent: false,
      reason: "provider_error",
      code: error?.code || null,
      status: error?.status || null,
    };
  }
};

/**
 * Fetch the current delivery status for a Twilio message SID.
 * Terminal states: delivered, undelivered, failed, canceled.
 */
export const getSmsMessageStatus = async (sid) => {
  const messageSid = String(sid || "").trim();
  if (!/^(SM|MM)[0-9a-fA-F]{32}$/.test(messageSid)) {
    return { ok: false, reason: "invalid_sid" };
  }

  const client = getClient();
  if (!client) {
    return { ok: false, reason: "not_configured" };
  }

  try {
    const message = await client.messages(messageSid).fetch();
    return {
      ok: true,
      sid: message?.sid || messageSid,
      status: message?.status || null,
      errorCode: message?.errorCode ?? null,
      dateCreated: message?.dateCreated || null,
      dateSent: message?.dateSent || null,
      dateUpdated: message?.dateUpdated || null,
    };
  } catch (error) {
    console.error("SMS status lookup failed:", {
      code: error?.code || null,
      status: error?.status || null,
    });
    return {
      ok: false,
      reason: "provider_error",
      code: error?.code || null,
      status: error?.status || null,
    };
  }
};
