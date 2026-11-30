import { cloneElement, useId } from "react";

export default function AdminField({
  label,
  hint,
  error,
  required = false,
  children,
  className = "",
}) {
  const generatedId = useId();
  const childProps = children?.props || {};
  const id = childProps.id || generatedId;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [childProps["aria-describedby"], hint ? hintId : null, error ? errorId : null]
    .filter(Boolean)
    .join(" ");

  const control = cloneElement(children, {
    id,
    required,
    "aria-describedby": describedBy || undefined,
    "aria-invalid": error ? true : undefined,
  });

  return (
    <div className={`admin-field ${className}`.trim()}>
      <label className="admin-field__label" htmlFor={id}>
        {label}
        {required && <span className="admin-field__required"> *</span>}
      </label>
      {control}
      {hint && !error && <p className="admin-field__hint" id={hintId}>{hint}</p>}
      {error && <p className="admin-field__error" id={errorId}>{error}</p>}
    </div>
  );
}
