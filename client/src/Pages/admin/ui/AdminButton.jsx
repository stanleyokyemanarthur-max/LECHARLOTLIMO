export default function AdminButton({
  as: Component = "button",
  variant = "primary",
  size = "md",
  loading = false,
  disabled = false,
  leftIcon,
  rightIcon,
  children,
  className = "",
  type = "button",
  ...props
}) {
  const isNativeButton = Component === "button";
  const classes = [
    "admin-button",
    `admin-button--${variant}`,
    size !== "md" ? `admin-button--${size}` : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <Component
      {...(isNativeButton ? { type, disabled: disabled || loading } : {})}
      aria-disabled={disabled || undefined}
      aria-busy={loading || undefined}
      className={classes}
      {...props}
    >
      {loading ? <span className="admin-button__spinner" aria-hidden="true" /> : leftIcon}
      <span>{children}</span>
      {!loading && rightIcon}
    </Component>
  );
}
