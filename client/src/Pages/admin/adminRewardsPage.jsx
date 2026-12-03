import React, { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Search } from "lucide-react";

import { fetchAdminRewards, adminUpdateReward } from "../../slices/adminRewardsSlice";
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminField,
  AdminInput,
  AdminPageHeader,
  AdminTable,
} from "./ui";
import { clampPage, getPageCount } from "./bookingPagination";

const PAGE_SIZE = 20;
const STATUSES = ["all", "AVAILABLE", "LOCKED", "QUEUED", "USED", "EXPIRED"];

const statusVariant = (status) => {
  if (status === "AVAILABLE") return "success";
  if (status === "LOCKED" || status === "QUEUED") return "warning";
  if (status === "EXPIRED") return "danger";
  if (status === "USED") return "info";
  return "neutral";
};

const formatDate = (value) => (value ? new Date(value).toLocaleDateString() : "—");

export default function AdminRewardsPage() {
  const dispatch = useDispatch();
  const {
    items = [],
    status = "idle",
    error,
    updatingId,
  } = useSelector((state) => state.adminRewards || {});
  const [filterStatus, setFilterStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState("");

  useEffect(() => {
    dispatch(fetchAdminRewards());
  }, [dispatch]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter((reward) => {
      const matchesStatus =
        filterStatus === "all" || reward.status === filterStatus;
      const matchesSearch =
        !query ||
        [reward.user?.name, reward.user?.email, reward.title, reward.type]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(query));
      return matchesStatus && matchesSearch;
    });
  }, [items, filterStatus, search]);

  useEffect(() => setPage(1), [filterStatus, search]);

  const pageCount = getPageCount(filtered.length, PAGE_SIZE);
  const currentPage = clampPage(page, pageCount);
  const visibleRewards = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  useEffect(() => {
    setPage((current) => clampPage(current, pageCount));
  }, [pageCount]);

  const handleUpdate = async (id, action) => {
    setActionError("");
    try {
      await dispatch(adminUpdateReward({ id, action })).unwrap();
      await dispatch(fetchAdminRewards()).unwrap();
    } catch (requestError) {
      setActionError(
        typeof requestError === "string"
          ? requestError
          : requestError?.message || "The reward could not be updated.",
      );
    }
  };

  const columns = [
      {
        key: "user",
        label: "Customer",
        render: (reward) => (
          <div className="min-w-32">
            <p className="font-medium text-[var(--admin-text)]">
              {reward.user?.name || "Customer"}
            </p>
            <p className="mt-1 max-w-48 truncate text-xs text-[var(--admin-text-subtle)]">
              {reward.user?.email || "—"}
            </p>
          </div>
        ),
      },
      {
        key: "reward",
        label: "Reward",
        render: (reward) => (
          <div className="min-w-36">
            <p className="font-medium text-[var(--admin-text)]">
              {reward.title || "Untitled reward"}
            </p>
            <p className="mt-1 text-xs text-[var(--admin-text-subtle)]">
              {reward.type || "—"}
              {Number.isFinite(Number(reward.value)) && Number(reward.value) > 0
                ? ` · ${reward.type === "discount" ? `${reward.value}%` : reward.value}`
                : ""}
            </p>
          </div>
        ),
      },
      {
        key: "source",
        label: "Source",
        hideOnMobile: true,
        render: (reward) => reward.source || "—",
      },
      {
        key: "status",
        label: "Status",
        render: (reward) => (
          <AdminBadge variant={statusVariant(reward.status)} dot>
            {reward.status || "Unknown"}
          </AdminBadge>
        ),
      },
      {
        key: "expiresAt",
        label: "Expires",
        hideOnMobile: true,
        render: (reward) => formatDate(reward.expiresAt),
      },
      {
        key: "actions",
        label: "Actions",
        render: (reward) => {
          const isUpdating = updatingId === reward._id;
          return (
            <div className="flex flex-wrap gap-2">
              {reward.status === "QUEUED" && (
                <AdminButton
                  size="sm"
                  variant="secondary"
                  loading={isUpdating}
                  disabled={Boolean(updatingId)}
                  onClick={() => handleUpdate(reward._id, "unlock")}
                >
                  Unlock
                </AdminButton>
              )}
              {reward.status === "LOCKED" && (
                <AdminButton
                  size="sm"
                  variant="secondary"
                  loading={isUpdating}
                  disabled={Boolean(updatingId)}
                  onClick={() => handleUpdate(reward._id, "used")}
                >
                  Mark used
                </AdminButton>
              )}
              {reward.status !== "USED" && reward.status !== "EXPIRED" && (
                <AdminButton
                  size="sm"
                  variant="danger"
                  loading={isUpdating}
                  disabled={Boolean(updatingId)}
                  onClick={() => handleUpdate(reward._id, "cancel")}
                >
                  Expire
                </AdminButton>
              )}
            </div>
          );
        },
      },
    ];

  return (
    <div className="mx-auto w-full max-w-[1500px]">
      <AdminPageHeader
        eyebrow="Loyalty"
        title="Rewards"
        description="Review customer rewards and manage the existing unlock, use, and expiry workflows."
        actions={
          <AdminButton
            variant="secondary"
            onClick={() => dispatch(fetchAdminRewards())}
            loading={status === "loading"}
          >
            Refresh
          </AdminButton>
        }
      />

      <AdminCard className="mb-5">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)] lg:items-end">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter rewards by status">
            {STATUSES.map((value) => (
              <AdminButton
                key={value}
                variant={filterStatus === value ? "primary" : "secondary"}
                size="sm"
                aria-pressed={filterStatus === value}
                onClick={() => setFilterStatus(value)}
              >
                {value === "all" ? "All statuses" : value}
              </AdminButton>
            ))}
          </div>
          <AdminField label="Search rewards">
            <AdminInput
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Customer, email, reward…"
              leadingIcon={<Search size={16} />}
            />
          </AdminField>
        </div>
      </AdminCard>

      {actionError && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-[var(--admin-danger)] bg-[var(--admin-danger-soft)] p-3 text-sm text-[var(--admin-danger)]"
        >
          {actionError}
        </p>
      )}

      <AdminCard
        title="Customer rewards"
        description={`${filtered.length.toLocaleString()} matching reward${filtered.length === 1 ? "" : "s"}.`}
        flush
      >
        <AdminTable
          caption="Customer reward records"
          columns={columns}
          data={visibleRewards}
          rowKey="_id"
          loading={status === "loading" && items.length === 0}
          error={status === "failed" ? error : null}
          onRetry={() => dispatch(fetchAdminRewards())}
          emptyTitle="No rewards match"
          emptyDescription="Try a different status or search term."
        />
        {status !== "failed" && filtered.length > 0 && (
          <div className="flex flex-col gap-3 border-t border-[var(--admin-border)] px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs text-[var(--admin-text-muted)]">
              Showing {(currentPage - 1) * PAGE_SIZE + 1}–
              {Math.min(currentPage * PAGE_SIZE, filtered.length)} of {filtered.length}
            </p>
            <div className="flex gap-2">
              <AdminButton
                variant="secondary"
                size="sm"
                disabled={currentPage <= 1}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                Previous
              </AdminButton>
              <span className="inline-flex min-h-9 items-center px-2 text-xs text-[var(--admin-text-muted)]">
                Page {currentPage} of {pageCount}
              </span>
              <AdminButton
                variant="secondary"
                size="sm"
                disabled={currentPage >= pageCount}
                onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
              >
                Next
              </AdminButton>
            </div>
          </div>
        )}
      </AdminCard>
    </div>
  );
}
