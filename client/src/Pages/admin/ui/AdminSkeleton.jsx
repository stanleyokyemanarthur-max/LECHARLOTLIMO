export default function AdminSkeleton({
  width = "100%",
  height = "0.875rem",
  radius,
  className = "",
  ...props
}) {
  return (
    <span
      aria-hidden="true"
      className={`admin-skeleton ${className}`.trim()}
      style={{
        display: "block",
        width,
        height,
        borderRadius: radius,
      }}
      {...props}
    />
  );
}
