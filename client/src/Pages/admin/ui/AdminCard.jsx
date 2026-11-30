export default function AdminCard({
  title,
  description,
  action,
  children,
  footer,
  className = "",
  interactive = false,
  flush = false,
  ...props
}) {
  const classes = [
    "admin-card",
    interactive ? "admin-card--interactive" : "",
    flush ? "admin-card--flush" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section className={classes} {...props}>
      {(title || description || action) && (
        <div className="admin-card__header">
          <div>
            {title && <h2 className="admin-card__title">{title}</h2>}
            {description && (
              <p className="admin-card__description">{description}</p>
            )}
          </div>
          {action}
        </div>
      )}
      <div className="admin-card__body">{children}</div>
      {footer && <div className="admin-card__footer">{footer}</div>}
    </section>
  );
}
