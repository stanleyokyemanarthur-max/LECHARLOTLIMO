import { forwardRef } from "react";

const AdminTextarea = forwardRef(function AdminTextarea(
  { className = "", ...props },
  ref,
) {
  return <textarea ref={ref} className={`admin-textarea ${className}`.trim()} {...props} />;
});

export default AdminTextarea;
