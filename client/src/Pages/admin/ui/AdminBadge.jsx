export default function AdminBadge({
  variant = "neutral",
  dot = false,
  children,
  className = "",
  ...props
}) {
  return (
    <span className={`admin-badge admin-badge--${variant} ${className}`.trim()} {...props}>
      {dot && <span className="admin-badge__dot" aria-hidden="true" />}
      {children}
    </span>
  );
}
