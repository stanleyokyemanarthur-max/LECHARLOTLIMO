import User from "../models/User.js";
import { sendEmail } from "../lib/sendEmail.js";
import { sendSms } from "../services/smsNotifications.js";

export const broadcastMessage = async (req, res) => {
  const { channel, subject, message } = req.body;

  if (!message || (channel !== "sms" && !subject)) {
    return res.status(400).json({ message: "Invalid broadcast payload" });
  }

  try {
    const users = await User.find({}, "email phone");

    let emailSent = 0;
    let smsSent = 0;

    // 🔁 Process in batches (prevents overload)
    const batchSize = 20;

    for (let i = 0; i < users.length; i += batchSize) {
      const batch = users.slice(i, i + batchSize);

      const jobs = batch.map(async (user) => {
        try {
          // 📧 EMAIL
          if ((channel === "email" || channel === "both") && user.email) {
            await sendEmail({
              to: user.email,
              subject,
              html: `<p>${message}</p>`,
            });
            emailSent++;
          }

          // 📱 SMS (API-key auth, E.164 normalization, and SMS_NOTIFICATIONS_ENABLED gating)
          if ((channel === "sms" || channel === "both") && user.phone) {
            const result = await sendSms({ to: user.phone, body: message });
            if (result.sent) smsSent++;
          }
        } catch (err) {
          console.error("Broadcast message failed for user", {
            userId: user._id?.toString?.() || null,
            message: err.message,
          });
        }
      });

      // ✅ safer than Promise.all (won’t crash everything)
      await Promise.allSettled(jobs);
    }

    return res.json({
      success: true,
      emailSent,
      smsSent,
    });
  } catch (error) {
    console.error("❌ Broadcast error:", error);
    return res.status(500).json({ message: "Broadcast failed" });
  }
};
