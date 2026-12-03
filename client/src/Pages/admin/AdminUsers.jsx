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
  AdminTable,
} from "./ui";
import { clampPage, getPageCount } from "./bookingPagination";

const PAGE_SIZE = 20;

const formatDate = (value) =>
  value ? new Date(value).toLocaleDateString() : "—";

const roleVariant = (role) => {
  if (role === "admin") return "gold";
  if (role === "driver") return "info";
  return "success";
};

export default function AdminUsers() {
  const token = useSelector((state) => state.auth.token);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [role, setRole] = useState("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const fetchUsers = useCallback(async () => {
    if (!token) {
      setLoading(false);
      setError("Admin session unavailable. Sign in again to continue.");
      return;
    }

    setLoading(true);
    setError("");
    try {
      const { data } = await axios.get(`${API_ORIGIN}/api/users`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setUsers(Array.isArray(data) ? data : []);
    } catch (requestError) {
      setError(
        requestError.response?.data?.message || "Customer and driver records could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return users.filter((user) => {
      const matchesRole = role === "all" || user.role === role;
      const matchesSearch =
        !query ||
        [user.name, user.email].some((value) =>
          String(value || "").toLowerCase().includes(query),
        );
      return matchesRole && matchesSearch;
    });
  }, [users, role, search]);

  useEffect(() => setPage(1), [role, search]);

  const pageCount = getPageCount(filtered.length, PAGE_SIZE);
  const currentPage = clampPage(page, pageCount);
  const visibleUsers = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  useEffect(() => {
    setPage((current) => clampPage(current, pageCount));
  }, [pageCount]);

  const columns = useMemo(
    () => [
      {
        key: "name",
        label: "Name",
        render: (user) => (
          <span className="font-medium text-[var(--admin-text)]">
            {user.name || "—"}
          </span>
        ),
      },
      {
        key: "email",
        label: "Email",
        render: (user) => (
          <span className="break-all text-[var(--admin-text-muted)]">
            {user.email || "—"}
          </span>
        ),
      },
      {
        key: "role",
        label: "Role",
        render: (user) => (
          <AdminBadge variant={roleVariant(user.role)} dot>
            {user.role || "unknown"}
          </AdminBadge>
        ),
      },
      {
        key: "status",
        label: "Account",
        render: (user) => (
          <AdminBadge
            variant={user.status === "blocked" ? "danger" : "success"}
            dot
          >
            {user.status || "active"}
          </AdminBadge>
        ),
      },
      {
        key: "birthday",
        label: "Birthday",
        hideOnMobile: true,
        render: (user) => formatDate(user.birthday),
      },
      {
        key: "createdAt",
        label: "Joined",
        render: (user) => (
          <span className="whitespace-nowrap">{formatDate(user.createdAt)}</span>
        ),
      },
    ],
    [],
  );

  return (
    <div className="mx-auto w-full max-w-[1500px]">
      <AdminPageHeader
        eyebrow="People"
        title="Customers & drivers"
        description="Review registered accounts and driver records. Account details are read-only in this workspace."
        actions={
          <AdminButton variant="secondary" onClick={fetchUsers} loading={loading}>
            Refresh
          </AdminButton>
        }
      />

      <AdminCard className="mb-5">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(16rem,22rem)] lg:items-end">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter users by role">
            {[
              ["all", "All accounts"],
              ["customer", "Customers"],
              ["driver", "Drivers"],
              ["admin", "Admins"],
            ].map(([value, label]) => (
              <AdminButton
                key={value}
                variant={role === value ? "primary" : "secondary"}
                size="sm"
                aria-pressed={role === value}
                onClick={() => setRole(value)}
              >
                {label}
              </AdminButton>
            ))}
          </div>
          <AdminField label="Search accounts">
            <AdminInput
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Name or email…"
              leadingIcon={<Search size={16} />}
            />
          </AdminField>
        </div>
      </AdminCard>

      <AdminCard
        title="Account directory"
        description={`${filtered.length.toLocaleString()} matching account${filtered.length === 1 ? "" : "s"}.`}
        flush
      >
        <AdminTable
          caption="Customer, driver and administrator accounts"
          columns={columns}
          data={visibleUsers}
          rowKey="_id"
          loading={loading}
          error={error || null}
          onRetry={fetchUsers}
          emptyTitle="No accounts match"
          emptyDescription="Adjust the role filter or search to find other accounts."
        />
        {!error && filtered.length > 0 && (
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
