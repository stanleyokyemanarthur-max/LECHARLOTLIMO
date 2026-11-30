import { Inbox } from "lucide-react";

export default function AdminEmptyState({
  title = "Nothing here yet",
  description,
  icon: Icon = Inbox,
  action,
  secondaryAction,
  className = "",
}) {
  const StateIcon = Icon;

  return (
    <div className={`admin-state ${className}`.trim()}>
      <span className="admin-state__icon">
        <StateIcon size={22} strokeWidth={1.7} aria-hidden="true" />
      </span>
      <div>
        <p className="admin-state__title">{title}</p>
        {description && <p className="admin-state__description">{description}</p>}
      </div>
      {(action || secondaryAction) && (
        <div className="admin-state__actions">
          {secondaryAction}
          {action}
        </div>
      )}
    </div>
  );
}
