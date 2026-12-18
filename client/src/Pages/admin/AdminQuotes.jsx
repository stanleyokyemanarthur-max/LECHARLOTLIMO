import React, { useCallback, useEffect, useMemo, useState } from "react";
import axios from "axios";
import { useSelector } from "react-redux";
import { Search } from "lucide-react";

import { API_ORIGIN } from "../../config/api";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminField,
  AdminInput,
  AdminPageHeader,
  AdminSelect,
  AdminTable,
  AdminTextarea,
} from "./ui";

const QUOTE_STATUSES = ["new", "contacted", "quoted", "converted", "closed"];
const STATUS_LABELS = {
  new: "New",
  contacted: "Contacted",
  quoted: "Quoted",
  converted: "Converted",
  closed: "Closed",
};
const FILTERS = [
  { key: "all", label: "All requests" },
  ...QUOTE_STATUSES.map((status) => ({
    key: status,
    label: STATUS_LABELS[status],
  })),
];

const statusVariant = (status) => {
  if (status === "new") return "info";
  if (status === "contacted") return "warning";
  if (status === "quoted") return "gold";
  if (status === "converted") return "success";
  return "neutral";
};

const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";

const formatDateOnly = (value) =>
  value
    ? new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" })
    : "—";

export default function AdminQuotes() {
  const token = useSelector((state) => state.auth.token);
  const [quotes, setQuotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [updating, setUpdating] = useState({});
  const [noteDrafts, setNoteDrafts] = useState({});

  const fetchQuotes = useCallback(async () => {
    if (!token) {
      setLoading(false);
      setLoadError("Admin session unavailable. Sign in again to continue.");
      return;
    }

    setLoading(true);
    setLoadError("");
    try {
      const { data } = await axios.get(`${API_ORIGIN}/api/quotes`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const list = Array.isArray(data) ? data : [];
      setQuotes(list);
      setNoteDrafts(
        Object.fromEntries(list.map((quote) => [quote._id, quote.adminNotes || ""])),
      );
    } catch (error) {
      setLoadError(
        error.response?.data?.error ||
          error.response?.data?.message ||
          "Quote requests could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchQuotes();
  }, [fetchQuotes]);

  const updateQuote = async (quote, action, payload) => {
    setActionError("");
    setSavedNotice("");
    setUpdating((current) => ({ ...current, [quote._id]: action }));
    try {
      const { data } = await axios.patch(
        `${API_ORIGIN}/api/quotes/${quote._id}/status`,
        payload,
        { headers: { Authorization: `Bearer ${token}` } },
      );
      const updated = data?.quote;
      if (updated?._id) {
        setQuotes((current) =>
          current.map((item) => (item._id === quote._id ? updated : item)),
        );
        setNoteDrafts((current) => ({
          ...current,
          [quote._id]: updated.adminNotes || "",
        }));
      } else {
        await fetchQuotes();
      }
      setSavedNotice(`Quote request ${quote.quoteNumber} updated.`);
    } catch (error) {
      setActionError(
        error.response?.data?.error ||
          error.response?.data?.message ||
          error.message ||
          "The quote request could not be updated.",
      );
    } finally {
      setUpdating((current) => {
        const next = { ...current };
        delete next[quote._id];
        return next;
      });
    }
  };

  const changeStatus = (quote, status) => {
    if (!status || status === quote.status) return;
    updateQuote(quote, "status", { status });
  };

  const saveNotes = (quote) => {
    const notes = (noteDrafts[quote._id] ?? "").trim();
    if (notes === (quote.adminNotes || "")) return;
    updateQuote(quote, "notes", { adminNotes: notes });
  };

  const counts = useMemo(() => {
    const base = { all: quotes.length };
    for (const status of QUOTE_STATUSES) base[status] = 0;
    for (const quote of quotes) {
      if (base[quote.status] !== undefined) base[quote.status] += 1;
    }
    return base;
  }, [quotes]);

  const filteredQuotes = useMemo(() => {
    const query = search.trim().toLowerCase();
    return quotes.filter((quote) => {
      if (filter !== "all" && quote.status !== filter) return false;
      if (!query) return true;
      return [
        quote.quoteNumber,
        quote.fullName,
        quote.email,
        quote.phone,
        quote.serviceLabel,
        quote.serviceType,
        quote.pickupLocation,
        quote.dropoffLocation,
        quote.additionalInfo,
        quote.adminNotes,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [quotes, filter, search]);

  const columns = [
    {
      key: "reference",
      label: "Reference",
      render: (quote) => (
        <div className="min-w-32">
          <p className="font-medium tabular-nums text-[var(--admin-text)]">
            {quote.quoteNumber}
          </p>
          <p className="mt-1 text-xs text-[var(--admin-text-subtle)]">
            {formatDateTime(quote.createdAt)}
          </p>
        </div>
      ),
    },
    {
      key: "customer",
      label: "Customer",
      render: (quote) => (
        <div className="min-w-40">
          <p className="font-medium text-[var(--admin-text)]">{quote.fullName}</p>
          <p className="mt-1 text-xs">
            <a
              href={`mailto:${quote.email}`}
              className="text-[var(--admin-gold-strong)] hover:underline"
            >
              {quote.email}
            </a>
          </p>
          <p className="mt-0.5 text-xs">
            <a
              href={`tel:${String(quote.phone || "").replace(/[^\d+]/g, "")}`}
              className="text-[var(--admin-text-muted)] hover:underline"
            >
              {quote.phone}
            </a>
          </p>
        </div>
      ),
    },
    {
      key: "journey",
      label: "Service & journey",
      render: (quote) => (
        <div className="min-w-44 max-w-64">
          <p className="font-medium text-[var(--admin-text)]">
            {quote.serviceLabel || quote.serviceType}
          </p>
          <p className="mt-1 text-xs text-[var(--admin-text-subtle)]">
            {[quote.pickupLocation || "Pickup not provided", quote.dropoffLocation]
              .filter(Boolean)
              .join(" → ")}
          </p>
          <p className="mt-1 text-xs text-[var(--admin-text-muted)]">
            {formatDateOnly(quote.eventDate)}
            {quote.estimatedDuration ? ` · ${quote.estimatedDuration}` : ""}
            {quote.passengers ? ` · ${quote.passengers} passenger${quote.passengers === 1 ? "" : "s"}` : ""}
          </p>
          {quote.additionalInfo && (
            <p
              className="mt-1 whitespace-pre-line text-xs text-[var(--admin-text-muted)]"
              title={quote.additionalInfo}
            >
              {quote.additionalInfo}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (quote) => {
        const controlId = `quote-status-${quote._id}`;
        return (
          <div className="min-w-36 space-y-2">
            <AdminBadge variant={statusVariant(quote.status)} dot>
              {STATUS_LABELS[quote.status] || quote.status}
            </AdminBadge>
            <label className="sr-only" htmlFor={controlId}>
              Change status for quote request {quote.quoteNumber}
            </label>
            <AdminSelect
              id={controlId}
              value={quote.status}
              disabled={Boolean(updating[quote._id])}
              onChange={(event) => changeStatus(quote, event.target.value)}
            >
              {QUOTE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </AdminSelect>
          </div>
        );
      },
    },
    {
      key: "notes",
      label: "Admin notes",
      render: (quote) => {
        const notesId = `quote-notes-${quote._id}`;
        const draft = noteDrafts[quote._id] ?? "";
        const isSaving = updating[quote._id] === "notes";
        const hasChanges = draft.trim() !== (quote.adminNotes || "");
        return (
          <div className="min-w-56 space-y-2">
            <label className="sr-only" htmlFor={notesId}>
              Admin notes for quote request {quote.quoteNumber}
            </label>
            <AdminTextarea
              id={notesId}
              rows={3}
              maxLength={2000}
              value={draft}
              disabled={Boolean(updating[quote._id])}
              onChange={(event) =>
                setNoteDrafts((current) => ({
                  ...current,
                  [quote._id]: event.target.value,
                }))
              }
              placeholder="Pricing sent, follow-up date, internal notes…"
            />
            <AdminButton
              variant="secondary"
              size="sm"
              loading={isSaving}
              disabled={Boolean(updating[quote._id]) || !hasChanges}
              onClick={() => saveNotes(quote)}
            >
              Save notes
            </AdminButton>
          </div>
        );
      },
    },
  ];

  return (
    <div className="mx-auto w-full max-w-[1500px]">
      <AdminPageHeader
        eyebrow="Operations"
        title="Quote requests"
        description="Review quote enquiries submitted from the website. A quote request is not a booking or a price — follow up with the customer directly, then record the outcome and any internal notes here."
        actions={
          <AdminButton variant="secondary" onClick={fetchQuotes} loading={loading}>
            Refresh
          </AdminButton>
        }
      />

      <AdminCard className="mb-5">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)] lg:items-end">
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Quote request status filter"
          >
            {FILTERS.map(({ key, label }) => (
              <AdminButton
                key={key}
                variant={filter === key ? "primary" : "secondary"}
                size="sm"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                {label} ({counts[key] ?? 0})
              </AdminButton>
            ))}
          </div>
          <AdminField label="Search quote requests">
            <AdminInput
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Reference, customer, service, route…"
              leadingIcon={<Search size={16} />}
            />
          </AdminField>
        </div>
      </AdminCard>

      {savedNotice && (
        <p
          role="status"
          className="mb-4 rounded-lg border border-[var(--admin-success)] bg-[var(--admin-success-soft)] p-3 text-sm text-[var(--admin-success)]"
        >
          {savedNotice}
        </p>
      )}

      {actionError && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-[var(--admin-danger)] bg-[var(--admin-danger-soft)] p-3 text-sm text-[var(--admin-danger)]"
        >
          {actionError}
        </p>
      )}

      <AdminCard
        title="Quote request queue"
        description={`${filteredQuotes.length.toLocaleString()} matching request${filteredQuotes.length === 1 ? "" : "s"} · requests never create a reservation or charge.`}
        flush
      >
        {loadError ? (
          <div className="p-5">
            <div role="alert" className="text-sm text-[var(--admin-danger)]">
              {loadError}
            </div>
            <AdminButton className="mt-4" variant="secondary" onClick={fetchQuotes}>
              Retry
            </AdminButton>
          </div>
        ) : (
          <AdminTable
            caption="Admin quote request queue"
            columns={columns}
            data={filteredQuotes}
            rowKey="_id"
            loading={loading}
            emptyTitle="No quote requests match"
            emptyDescription="Adjust the search or status filter to see other quote requests."
          />
        )}
      </AdminCard>
    </div>
  );
}
