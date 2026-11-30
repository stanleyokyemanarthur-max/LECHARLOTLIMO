import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";

import AdminEmptyState from "./AdminEmptyState";
import AdminErrorState from "./AdminErrorState";
import AdminSkeleton from "./AdminSkeleton";

const renderCell = (column, row) =>
  column.render ? column.render(row) : row[column.key];

export default function AdminTable({
  columns,
  data,
  rowKey = "id",
  caption,
  loading = false,
  error = null,
  onRetry,
  emptyTitle = "No records found",
  emptyDescription = "There are no records to display for the current filters.",
  onSort,
  sortKey,
  sortDirection,
  className = "",
}) {
  if (error) {
    return <AdminErrorState description={error} onRetry={onRetry} />;
  }

  if (loading) {
    return (
      <div className={`admin-table-wrap ${className}`.trim()} aria-busy="true" aria-label="Loading records">
        <table className="admin-table admin-table__desktop">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.key} scope="col">
                  <AdminSkeleton width="70%" height="0.625rem" />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 5 }, (_, rowIndex) => (
              <tr key={rowIndex}>
                {columns.map((column) => (
                  <td key={column.key}>
                    <AdminSkeleton width={`${55 + ((rowIndex + column.key.length) % 4) * 10}%`} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="admin-table__mobile-list">
          {Array.from({ length: 3 }, (_, rowIndex) => (
            <AdminSkeleton key={rowIndex} height="7rem" radius="0.75rem" />
          ))}
        </div>
      </div>
    );
  }

  if (!data.length) {
    return (
      <AdminEmptyState title={emptyTitle} description={emptyDescription} className={className} />
    );
  }

  return (
    <div className={`admin-table-wrap ${className}`.trim()}>
      <table className="admin-table admin-table__desktop">
        {caption && <caption className="admin-table__caption">{caption}</caption>}
        <thead>
          <tr>
            {columns.map((column) => {
              const isSorted = sortKey === column.key;
              const SortIcon = !isSorted
                ? ArrowUpDown
                : sortDirection === "asc"
                  ? ArrowUp
                  : ArrowDown;
              const alignmentClass = column.align === "right" ? "admin-table__cell--right" : "";

              return (
                <th
                  key={column.key}
                  scope="col"
                  className={alignmentClass}
                  aria-sort={
                    isSorted
                      ? sortDirection === "asc"
                        ? "ascending"
                        : "descending"
                      : undefined
                  }
                >
                  {column.sortable && onSort ? (
                    <button
                      type="button"
                      className="admin-table__sort"
                      onClick={() => onSort(column.key)}
                    >
                      {column.label}
                      <SortIcon size={13} aria-hidden="true" />
                    </button>
                  ) : (
                    column.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr key={typeof rowKey === "function" ? rowKey(row) : row[rowKey]}>
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={column.align === "right" ? "admin-table__cell--right" : undefined}
                >
                  {renderCell(column, row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="admin-table__mobile-list">
        {data.map((row) => (
          <article
            key={typeof rowKey === "function" ? rowKey(row) : row[rowKey]}
            className="admin-table__mobile-card"
          >
            {columns
              .filter((column) => !column.hideOnMobile)
              .map((column) => (
                <div key={column.key} className="admin-table__mobile-row">
                  <span className="admin-table__mobile-label">{column.label}</span>
                  <span className="admin-table__mobile-value">{renderCell(column, row)}</span>
                </div>
              ))}
          </article>
        ))}
      </div>
    </div>
  );
}
