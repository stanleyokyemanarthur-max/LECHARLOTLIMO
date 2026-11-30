import { forwardRef } from "react";

const AdminSelect = forwardRef(function AdminSelect(
  { className = "", children, ...props },
  ref,
) {
  return (
    <select ref={ref} className={`admin-select ${className}`.trim()} {...props}>
      {children}
    </select>
  );
});

export default AdminSelect;
