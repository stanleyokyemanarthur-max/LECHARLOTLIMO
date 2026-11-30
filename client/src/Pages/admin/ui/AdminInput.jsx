import { forwardRef } from "react";

const AdminInput = forwardRef(function AdminInput(
  { className = "", leadingIcon, ...props },
  ref,
) {
  if (!leadingIcon) {
    return <input ref={ref} className={`admin-input ${className}`.trim()} {...props} />;
  }

  return (
    <span className="admin-input-wrap">
      <span className="admin-input-wrap__icon" aria-hidden="true">
        {leadingIcon}
      </span>
      <input
        ref={ref}
        className={`admin-input admin-input--with-icon ${className}`.trim()}
        {...props}
      />
    </span>
  );
});

export default AdminInput;
