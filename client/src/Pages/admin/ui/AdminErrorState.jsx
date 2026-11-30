import { AlertTriangle, RefreshCw } from "lucide-react";

import AdminButton from "./AdminButton";

export default function AdminErrorState({
  title = "Something went wrong",
  description = "The information could not be loaded. Please try again.",
  onRetry,
  className = "",
}) {
  return (
    <div className={`admin-state admin-state--error ${className}`.trim()} role="alert">
      <span className="admin-state__icon">
        <AlertTriangle size={22} strokeWidth={1.7} aria-hidden="true" />
      </span>
      <div>
        <p className="admin-state__title">{title}</p>
        <p className="admin-state__description">{description}</p>
      </div>
      {onRetry && (
        <div className="admin-state__actions">
          <AdminButton variant="secondary" leftIcon={<RefreshCw size={15} />} onClick={onRetry}>
            Try again
          </AdminButton>
        </div>
      )}
    </div>
  );
}
