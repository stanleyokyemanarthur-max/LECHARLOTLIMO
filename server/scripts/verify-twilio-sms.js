// server/scripts/verify-twilio-sms.js
// Isolated Twilio SMS verification. Does not connect to MongoDB, does not start
// the API server, and never sends messages to customers.
//
// Usage:
//   node scripts/verify-twilio-sms.js
//   node scripts/verify-twilio-sms.js --send [--to +1XXXXXXXXXX]
//   node scripts/verify-twilio-sms.js --send --test-error
//
// Without --to, the purchased Twilio number is used as the controlled test
// recipient (it is owned by the account and receives the loopback test message).
import { fileURLToPath } from "node:url";
import path from "node:path";
import dotenv from "dotenv";
import twilio from "twilio";

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(serverDir, ".env") });

const args = process.argv.slice(2);
const shouldSend = args.includes("--send");
const testError = args.includes("--test-error");
const toIndex = args.indexOf("--to");
const explicitRecipient = toIndex >= 0 ? args[toIndex + 1] : null;

const {
  getSmsConfigStatus,
  getSmsSender,
  normalizeSmsNumber,
  sendSms,
  getSmsMessageStatus,
  adminSmsRecipients,
} = await import("../services/smsNotifications.js");

const env = (name) => (process.env[name] || "").trim();
const mask = (value) => {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.length >= 4 ? `***${digits.slice(-4)}` : "***";
};
const log = (label, data) => console.log(label, data);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const terminalStatuses = new Set(["delivered", "undelivered", "failed", "canceled"]);
let exitCode = 0;

log("config", {
  ...getSmsConfigStatus(),
  adminRecipientCount: adminSmsRecipients().length,
});

const sender = getSmsSender();
log("sender", { configured: Boolean(sender), masked: mask(sender) });

// 1. Read-only preflight: verify API Key auth and that TWILIO_PHONE is an
// SMS-capable number owned by this account.
let authOk = false;
const authMode = getSmsConfigStatus().authMode;
try {
  const client =
    authMode === "api_key"
      ? twilio(env("TWILIO_API_KEY"), env("TWILIO_API_SECRET"), {
          accountSid: env("TWILIO_ACCOUNT_SID"),
        })
      : authMode === "auth_token"
        ? twilio(env("TWILIO_ACCOUNT_SID") || env("TWILIO_SID"), env("TWILIO_AUTH_TOKEN"))
        : null;
  if (!client) {
    throw Object.assign(new Error("Twilio credentials are not configured"), {
      code: "not_configured",
    });
  }

  const numbers = await client.incomingPhoneNumbers.list({
    phoneNumber: sender,
    limit: 5,
  });
  authOk = true;
  const match = numbers.find((number) => number.phoneNumber === sender);
  log("preflight", {
    authOk,
    authMode,
    senderOwned: Boolean(match),
    senderSmsCapable: Boolean(match?.capabilities?.sms),
    matchesExamined: numbers.length,
    matchMasked: match ? mask(match.phoneNumber) : null,
  });
  if (!match || !match.capabilities?.sms) exitCode = 1;
} catch (error) {
  log("preflight", {
    authOk: false,
    authMode,
    error: { code: error?.code ?? null, status: error?.status ?? null },
  });
  exitCode = 1;
}

// 2. Safe local handling checks (no network calls).
process.env.SMS_NOTIFICATIONS_ENABLED = "false";
log("disabled-check", await sendSms({ to: sender, body: "should not be sent" }));
process.env.SMS_NOTIFICATIONS_ENABLED = "true";
log("invalid-number-check", await sendSms({ to: "123", body: "should not be sent" }));
log("empty-body-check", await sendSms({ to: sender, body: "   " }));

if (shouldSend && authOk) {
  const recipient = explicitRecipient ? normalizeSmsNumber(explicitRecipient) : sender;
  log("recipient", {
    source: explicitRecipient ? "explicit" : "twilio-owned-sender",
    masked: mask(recipient),
    valid: Boolean(recipient),
  });

  if (!recipient) {
    log("send", { skipped: true, reason: "invalid_recipient" });
    exitCode = 1;
  } else {
    process.env.SMS_NOTIFICATIONS_ENABLED = "true";
    const result = await sendSms({
      to: recipient,
      body: "Le Charlot Limousine: Twilio SMS integration test. No action required.",
    });
    log("send", {
      sent: result.sent,
      sid: result.sid || null,
      initialStatus: result.sent ? result.status || null : null,
      reason: result.reason || null,
      errorCode: result.code ?? null,
      httpStatus: result.sent ? null : result.status ?? null,
    });

    if (!result.sent) {
      exitCode = 1;
    } else {
      let lastStatus = null;
      const deadline = Date.now() + 90_000;
      while (Date.now() < deadline) {
        const status = await getSmsMessageStatus(result.sid);
        if (status.status !== lastStatus) {
          log("status", {
            sid: status.sid || result.sid,
            status: status.status || null,
            errorCode: status.errorCode ?? null,
            at: new Date().toISOString(),
          });
          lastStatus = status.status;
        }
        if (status.ok && terminalStatuses.has(status.status)) break;
        await sleep(3000);
      }
      log("final-status", { sid: result.sid, status: lastStatus });
      if (lastStatus !== "delivered") exitCode = 1;
    }
  }
}

if (testError) {
  // Force an authentication error with an invalid secret to confirm provider
  // failures are handled without throwing or exposing credentials.
  const realSecret = process.env.TWILIO_API_SECRET;
  process.env.TWILIO_API_SECRET = "invalid-secret-for-error-path-test";
  process.env.SMS_NOTIFICATIONS_ENABLED = "true";
  const result = await sendSms({
    to: sender,
    body: "Le Charlot Limousine: error path test.",
  });
  log("provider-error-check", {
    sent: result.sent,
    reason: result.reason || null,
    errorCode: result.code ?? null,
    httpStatus: result.status ?? null,
  });
  process.env.TWILIO_API_SECRET = realSecret;
  if (result.sent || result.reason !== "provider_error") exitCode = 1;
}

process.exitCode = exitCode;
