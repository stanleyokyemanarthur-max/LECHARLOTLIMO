import { useState } from "react";
import axios from "axios";
import { useSelector } from "react-redux";

import { API_ORIGIN } from "../../config/api";
import {
  AdminButton,
  AdminCard,
  AdminField,
  AdminInput,
  AdminModal,
  AdminPageHeader,
  AdminSelect,
  AdminTextarea,
} from "./ui";

export default function AdminBroadcast() {
  const token = useSelector((state) => state.auth.token);
  const [channel, setChannel] = useState("email");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const handleSend = async () => {
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const { data } = await axios.post(
        `${API_ORIGIN}/api/admin/broadcast`,
        { channel, subject: subject.trim(), message: message.trim() },
        { headers: { Authorization: `Bearer ${token}` } },
      );
      setResult(data);
      setSubject("");
      setMessage("");
      setChannel("email");
      setConfirmOpen(false);
    } catch (requestError) {
      setError(
        requestError.response?.data?.message ||
          requestError.message ||
          "The broadcast request failed.",
      );
      setConfirmOpen(false);
    } finally {
      setLoading(false);
    }
  };

  const canSend =
    Boolean(token) &&
    Boolean(message.trim()) &&
    (channel === "sms" || Boolean(subject.trim()));

  return (
    <div className="mx-auto w-full max-w-[1100px]">
      <AdminPageHeader
        eyebrow="Communications"
        title="Broadcast"
        description="Compose an email, SMS, or combined message using the existing broadcast service."
      />

      {error && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-[var(--admin-danger)] bg-[var(--admin-danger-soft)] p-3 text-sm text-[var(--admin-danger)]"
        >
          {error}
        </p>
      )}
      {result && (
        <p
          role="status"
          className="mb-4 rounded-lg border border-[var(--admin-success)] bg-[var(--admin-success-soft)] p-3 text-sm text-[var(--admin-success)]"
        >
          Broadcast completed. The server reported {Number(result.emailSent) || 0} email
          send(s) and {Number(result.smsSent) || 0} SMS send(s).
        </p>
      )}

      <AdminCard
        title="Compose message"
        description="This administrative action broadcasts to the user contacts handled by the existing server endpoint."
      >
        <div className="space-y-5">
          <AdminField label="Channel" required>
            <AdminSelect
              value={channel}
              onChange={(event) => {
                setChannel(event.target.value);
                setResult(null);
              }}
            >
              <option value="email">Email</option>
              <option value="sms">SMS</option>
              <option value="both">Email and SMS</option>
            </AdminSelect>
          </AdminField>

          {channel !== "sms" && (
            <AdminField label="Email subject" required>
              <AdminInput
                type="text"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                placeholder="Enter an email subject"
                maxLength={180}
                required
              />
            </AdminField>
          )}

          <AdminField
            label="Message"
            hint={
              channel === "sms"
                ? "SMS messages may be subject to provider length and delivery limits."
                : "This content is submitted to the existing broadcast service."
            }
            required
          >
            <AdminTextarea
              rows={8}
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Write a concise message for your customers…"
              maxLength={5000}
              required
            />
          </AdminField>

          {!token && (
            <p role="alert" className="text-sm text-[var(--admin-danger)]">
              Admin session unavailable. Sign in again before sending.
            </p>
          )}

          <div className="flex flex-col-reverse gap-3 border-t border-[var(--admin-border)] pt-5 sm:flex-row sm:items-center sm:justify-between">
            <p className="max-w-xl text-xs leading-5 text-[var(--admin-text-muted)]">
              Review the selected channel and message carefully. Sending may contact
              multiple user records and cannot be undone.
            </p>
            <AdminButton
              disabled={!canSend}
              onClick={() => {
                setError("");
                setConfirmOpen(true);
              }}
            >
              Review and send
            </AdminButton>
          </div>
        </div>
      </AdminCard>

      <AdminModal
        open={confirmOpen}
        onClose={() => {
          if (!loading) setConfirmOpen(false);
        }}
        title="Confirm broadcast"
        description="Confirm the channel and message before submitting this broadcast request."
        size="md"
        closeOnOverlayClick={!loading}
        footer={
          <>
            <AdminButton
              variant="secondary"
              disabled={loading}
              onClick={() => setConfirmOpen(false)}
            >
              Go back
            </AdminButton>
            <AdminButton
              variant="primary"
              loading={loading}
              disabled={!token}
              onClick={handleSend}
            >
              Send broadcast
            </AdminButton>
          </>
        }
      >
        <dl className="space-y-4 text-sm">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-[var(--admin-text-subtle)]">
              Channel
            </dt>
            <dd className="mt-1 text-[var(--admin-text)]">
              {channel === "both" ? "Email and SMS" : channel}
            </dd>
          </div>
          {channel !== "sms" && (
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-[var(--admin-text-subtle)]">
                Email subject
              </dt>
              <dd className="mt-1 break-words text-[var(--admin-text)]">{subject}</dd>
            </div>
          )}
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-[var(--admin-text-subtle)]">
              Message
            </dt>
            <dd className="mt-1 max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-lg bg-[var(--admin-surface-muted)] p-3 text-[var(--admin-text)]">
              {message}
            </dd>
          </div>
        </dl>
      </AdminModal>
    </div>
  );
}
