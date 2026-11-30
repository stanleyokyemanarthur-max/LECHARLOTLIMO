import { Link } from "react-router-dom";

export default function AdminPageHeader({
  eyebrow,
  title,
  description,
  actions,
  breadcrumbs = [],
  className = "",
}) {
  return (
    <header className={`admin-page-header ${className}`.trim()}>
      <div className="admin-page-header__content">
        {breadcrumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="admin-page-header__eyebrow">
            {breadcrumbs.map((crumb, index) => (
              <span key={`${crumb.label}-${index}`}>
                {index > 0 && <span aria-hidden="true"> / </span>}
                {crumb.to ? <Link to={crumb.to}>{crumb.label}</Link> : crumb.label}
              </span>
            ))}
          </nav>
        )}
        {eyebrow && !breadcrumbs.length && (
          <p className="admin-page-header__eyebrow">{eyebrow}</p>
        )}
        <h1 className="admin-page-header__title">{title}</h1>
        {description && <p className="admin-page-header__description">{description}</p>}
      </div>
      {actions && <div className="admin-page-header__actions">{actions}</div>}
    </header>
  );
}
