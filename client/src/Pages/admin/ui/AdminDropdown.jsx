import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export default function AdminDropdown({
  label,
  items,
  trigger,
  align = "right",
  className = "",
  menuClassName = "",
  onOpenChange,
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const itemRefs = useRef([]);
  const itemsRef = useRef(items);
  const menuId = useId();
  itemsRef.current = items;

  const closeMenu = useCallback(({ restoreFocus = false } = {}) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return undefined;

    const handlePointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) closeMenu();
    };

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [closeMenu, open]);

  useEffect(() => {
    if (!open) return;
    const currentItems = itemsRef.current;
    const selectedIndex = currentItems.findIndex((item) => item.selected);
    const targetIndex = selectedIndex >= 0 ? selectedIndex : currentItems.findIndex((item) => !item.disabled);
    const target = itemRefs.current[targetIndex] || itemRefs.current[0];
    target?.focus();
  }, [open]);

  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  const focusItem = (index) => {
    const enabledIndexes = items
      .map((item, itemIndex) => (!item.disabled ? itemIndex : -1))
      .filter((itemIndex) => itemIndex >= 0);
    if (!enabledIndexes.length) return;
    const currentPosition = enabledIndexes.indexOf(index);
    const nextPosition = currentPosition < 0
      ? 0
      : (currentPosition + 1) % enabledIndexes.length;
    itemRefs.current[enabledIndexes[nextPosition]]?.focus();
  };

  const handleMenuKeyDown = (event) => {
    const focusedIndex = itemRefs.current.findIndex((item) => item === document.activeElement);

    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusItem(focusedIndex);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const enabledIndexes = items
        .map((item, itemIndex) => (!item.disabled ? itemIndex : -1))
        .filter((itemIndex) => itemIndex >= 0);
      if (!enabledIndexes.length) return;
      const currentPosition = enabledIndexes.indexOf(focusedIndex);
      const previousPosition = currentPosition <= 0
        ? enabledIndexes.length - 1
        : currentPosition - 1;
      itemRefs.current[enabledIndexes[previousPosition]]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      itemRefs.current[items.findIndex((item) => !item.disabled)]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      const lastEnabled = items.map((item, itemIndex) => (!item.disabled ? itemIndex : -1)).filter((itemIndex) => itemIndex >= 0).pop();
      itemRefs.current[lastEnabled]?.focus();
    } else if (event.key === "Escape") {
      event.preventDefault();
      closeMenu({ restoreFocus: true });
    } else if (event.key === "Tab") {
      closeMenu();
    }
  };

  return (
    <div ref={rootRef} className={`admin-dropdown ${className}`.trim()}>
      <button
        ref={triggerRef}
        type="button"
        className="admin-dropdown__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {trigger || label}
        <ChevronDown size={14} aria-hidden="true" />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label={typeof label === "string" ? label : "Options"}
          className={`admin-dropdown__menu ${align === "left" ? "admin-dropdown__menu--left" : ""} ${menuClassName}`.trim()}
          onKeyDown={handleMenuKeyDown}
        >
          {items.map((item, index) => {
            const Icon = item.icon;
            return (
              <div key={item.value}>
                {item.separatorBefore && <div className="admin-dropdown__separator" role="separator" />}
                <button
                  ref={(element) => {
                    itemRefs.current[index] = element;
                  }}
                  type="button"
                  role={items.some((entry) => entry.selected !== undefined) ? "menuitemradio" : "menuitem"}
                  aria-checked={items.some((entry) => entry.selected !== undefined) ? Boolean(item.selected) : undefined}
                  disabled={item.disabled}
                  tabIndex={-1}
                  className="admin-dropdown__item"
                  onClick={() => {
                    item.onSelect?.(item.value, item);
                    closeMenu({ restoreFocus: true });
                  }}
                >
                  {Icon && <Icon size={16} aria-hidden="true" />}
                  <span className="admin-dropdown__item-content">
                    <span>{item.label}</span>
                    {item.description && (
                      <span className="admin-dropdown__item-description">{item.description}</span>
                    )}
                  </span>
                  {item.selected && <Check size={15} aria-hidden="true" />}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
