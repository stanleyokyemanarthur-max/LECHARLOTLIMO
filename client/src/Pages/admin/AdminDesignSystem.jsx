import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Download,
  Inbox,
  Monitor,
  Moon,
  MoreHorizontal,
  Palette,
  Plus,
  Search,
  Sun,
} from "lucide-react";

import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminDropdown,
  AdminEmptyState,
  AdminErrorState,
  AdminField,
  AdminInput,
  AdminModal,
  AdminPageHeader,
  AdminSelect,
  AdminSkeleton,
  AdminTable,
  AdminTextarea,
} from "./ui";
import { useAdminTheme } from "./theme/AdminThemeContext";

const themeChoices = [
  { value: "light", label: "Light", description: "Crisp, bright workspaces", icon: Sun },
  { value: "dark", label: "Dark", description: "Executive charcoal comfort", icon: Moon },
  { value: "system", label: "System", description: "Matches this device", icon: Monitor },
];

const previewRows = [
  { id: "LC-1048", guest: "Sample Guest A", status: "Confirmed", amount: "$420.00", variant: "success" },
  { id: "LC-1047", guest: "Sample Guest B", status: "Pending", amount: "$265.00", variant: "warning" },
  { id: "LC-1046", guest: "Sample Guest C", status: "Cancelled", amount: "$180.00", variant: "danger" },
];

const colorTokens = [
  ["Background", "var(--admin-bg)"],
  ["Surface", "var(--admin-surface)"],
  ["Elevated", "var(--admin-surface-elevated)"],
  ["Gold", "var(--admin-gold)"],
  ["Success", "var(--admin-success)"],
  ["Warning", "var(--admin-warning)"],
  ["Danger", "var(--admin-danger)"],
];

export default function AdminDesignSystem() {
  const { preference, resolvedTheme, setPreference } = useAdminTheme();
  const [modalOpen, setModalOpen] = useState(false);
  const [sortState, setSortState] = useState({ key: "id", direction: "asc" });
  const [dropdownValue, setDropdownValue] = useState("review");

  const dropdownItems = useMemo(
    () => [
      {
        value: "review",
        label: "Review details",
        description: "Inspect the selected record",
        icon: Search,
        selected: dropdownValue === "review",
        onSelect: setDropdownValue,
      },
      {
        value: "export",
        label: "Export record",
        description: "Download a signed report",
        icon: Download,
        selected: dropdownValue === "export",
        onSelect: setDropdownValue,
      },
      {
        value: "archive",
        label: "Archive record",
        description: "Move the record out of the active view",
        icon: Inbox,
        separatorBefore: true,
        selected: dropdownValue === "archive",
        onSelect: setDropdownValue,
      },
    ],
    [dropdownValue],
  );

  const sortedRows = useMemo(() => {
    const sorted = [...previewRows].sort((first, second) =>
      String(first[sortState.key]).localeCompare(String(second[sortState.key])),
    );
    return sortState.direction === "asc" ? sorted : sorted.reverse();
  }, [sortState]);

  const handleSort = (key) => {
    setSortState((current) => ({
      key,
      direction: current.key === key && current.direction === "asc" ? "desc" : "asc",
    }));
  };

  return (
    <div className="mx-auto w-full max-w-[1500px]">
      <AdminPageHeader
        eyebrow="Le Charlot · Admin system"
        title="Admin design system"
        description="A reusable, admin-scoped foundation for a premium operational workspace. These are component previews, not live business metrics."
        actions={
          <>
            <AdminBadge variant="gold" dot>
              Phase 2
            </AdminBadge>
            <AdminButton
              variant="secondary"
              leftIcon={<Palette size={16} />}
              onClick={() => setPreference(preference === "dark" ? "light" : "dark")}
            >
              Toggle {resolvedTheme === "dark" ? "light" : "dark"}
            </AdminButton>
          </>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(20rem,0.65fr)]">
        <AdminCard
          title="Theme laboratory"
          description="Preferences persist locally and System follows the operating system in real time."
          action={<AdminBadge variant="info">Resolved: {resolvedTheme}</AdminBadge>}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            {themeChoices.map((choice) => {
              const Icon = choice.icon;
              const selected = preference === choice.value;
              return (
                <button
                  key={choice.value}
                  type="button"
                  className="admin-theme-option"
                  aria-pressed={selected}
                  onClick={() => setPreference(choice.value)}
                >
                  <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
                  <span className="admin-theme-option__content">
                    <span className="admin-theme-option__title">{choice.label}</span>
                    <span className="admin-theme-option__description">{choice.description}</span>
                  </span>
                  {selected && <Check size={16} aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </AdminCard>

        <AdminCard title="Design principles" description="The visual language for Le Charlot operations.">
          <ul className="space-y-3 text-sm text-[var(--admin-text-muted)]">
            {[
              "Quiet luxury, not visual noise",
              "Data clarity before decoration",
              "Accessible by default",
              "Consistent operational rhythm",
            ].map((principle) => (
              <li key={principle} className="flex items-start gap-3">
                <span className="mt-0.5 inline-flex h-5 w-5 flex-none items-center justify-center rounded-full bg-[var(--admin-gold-soft)] text-[var(--admin-gold)]">
                  <Check size={12} aria-hidden="true" />
                </span>
                <span>{principle}</span>
              </li>
            ))}
          </ul>
        </AdminCard>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <AdminCard title="Colour tokens" description="Theme-aware primitives keep every surface and status consistent.">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {colorTokens.map(([label, token]) => (
              <div key={label} className="rounded-lg border border-[var(--admin-border)] bg-[var(--admin-surface-elevated)] p-3">
                <span className="mb-3 block h-12 w-full rounded-md border border-[var(--admin-border)]" style={{ background: token }} />
                <p className="text-xs font-medium text-[var(--admin-text)]">{label}</p>
                <p className="mt-1 truncate font-mono text-[10px] text-[var(--admin-text-subtle)]">{token}</p>
              </div>
            ))}
          </div>
        </AdminCard>

        <AdminCard title="Typography" description="Editorial display type paired with a highly legible operational sans.">
          <div className="space-y-5">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--admin-text-subtle)]">Display · Playfair Display</p>
              <p className="mt-2 font-[family-name:var(--admin-font-display)] text-3xl text-[var(--admin-text)]">Le Charlot Operations</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--admin-text-subtle)]">Interface · Poppins</p>
              <p className="mt-2 text-lg font-medium text-[var(--admin-text)]">Executive dashboard heading</p>
              <p className="mt-1 text-sm leading-6 text-[var(--admin-text-muted)]">
                Clear hierarchy, calm contrast, and readable data density for bookings, fleet, customers, and financial operations.
              </p>
            </div>
          </div>
        </AdminCard>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <AdminCard title="Buttons and status" description="Consistent actions, focus rings, loading feedback, and semantic colour.">
          <div className="flex flex-wrap items-center gap-3">
            <AdminButton leftIcon={<Plus size={16} />}>Primary action</AdminButton>
            <AdminButton variant="secondary">Secondary</AdminButton>
            <AdminButton variant="ghost">Ghost</AdminButton>
            <AdminButton variant="danger">Destructive</AdminButton>
            <AdminButton variant="secondary" size="sm">Small</AdminButton>
            <AdminButton loading>Loading</AdminButton>
            <AdminButton disabled>Disabled</AdminButton>
          </div>
          <div className="mt-6 flex flex-wrap gap-2">
            <AdminBadge>Neutral</AdminBadge>
            <AdminBadge variant="gold" dot>Gold</AdminBadge>
            <AdminBadge variant="success" dot>Success</AdminBadge>
            <AdminBadge variant="warning" dot>Warning</AdminBadge>
            <AdminBadge variant="danger" dot>Danger</AdminBadge>
            <AdminBadge variant="info" dot>Information</AdminBadge>
          </div>
        </AdminCard>

        <AdminCard title="Form controls" description="Labels, hints, validation, and visible keyboard focus are built in.">
          <div className="grid gap-4 sm:grid-cols-2">
            <AdminField label="Search records" hint="Use a name, reference, or email.">
              <AdminInput placeholder="Search bookings" leadingIcon={<Search size={16} />} />
            </AdminField>
            <AdminField label="Status" required>
              <AdminSelect defaultValue="confirmed">
                <option value="confirmed">Confirmed</option>
                <option value="pending">Pending</option>
                <option value="cancelled">Cancelled</option>
              </AdminSelect>
            </AdminField>
            <AdminField label="Reference" error="Enter a valid booking reference.">
              <AdminInput defaultValue="INVALID" aria-invalid="true" />
            </AdminField>
            <AdminField label="Internal note" hint="Never include credentials or payment data.">
              <AdminTextarea placeholder="Add an operational note" />
            </AdminField>
          </div>
        </AdminCard>
      </div>

      <AdminCard
        className="mt-5"
        title="Data table"
        description="Desktop tables become readable mobile cards automatically. Sorting is presentational only in this preview."
        action={
          <AdminDropdown
            label="Row actions"
            items={dropdownItems}
            trigger={
              <>
                <MoreHorizontal size={16} aria-hidden="true" />
                <span className="hidden sm:inline">Actions</span>
                <span className="sr-only sm:hidden">Row actions</span>
              </>
            }
          />
        }
        flush
      >
        <AdminTable
          columns={[
            { key: "id", label: "Reference", sortable: true },
            { key: "guest", label: "Guest", sortable: true },
            {
              key: "status",
              label: "Status",
              render: (row) => <AdminBadge variant={row.variant} dot>{row.status}</AdminBadge>,
            },
            {
              key: "amount",
              label: "Amount",
              align: "right",
              sortable: true,
              render: (row) => <span className="font-medium text-[var(--admin-text)]">{row.amount}</span>,
            },
          ]}
          data={sortedRows}
          rowKey="id"
          onSort={handleSort}
          sortKey={sortState.key}
          sortDirection={sortState.direction}
          caption="Sample component data only"
        />
      </AdminCard>

      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <AdminCard title="Overlays and menus" description="Dialogs trap focus, close with Escape, restore focus, and adapt to mobile screens.">
          <div className="flex flex-wrap gap-3">
            <AdminButton variant="secondary" onClick={() => setModalOpen(true)}>
              Open dialog
            </AdminButton>
            <AdminDropdown
              label="Preview menu"
              align="left"
              items={dropdownItems}
              trigger={
                <>
                  <MoreHorizontal size={16} aria-hidden="true" />
                  Open menu
                </>
              }
            />
          </div>
          <div className="mt-5 rounded-lg border border-[var(--admin-border)] bg-[var(--admin-surface-muted)] p-4 text-xs leading-6 text-[var(--admin-text-muted)]">
            Keyboard support includes arrow-key menu navigation, Escape to dismiss, visible focus indicators, and reduced-motion preferences.
          </div>
        </AdminCard>

        <AdminCard title="Loading and feedback" description="Purposeful loading, empty, and error states keep operational workflows clear.">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-lg border border-[var(--admin-border)] bg-[var(--admin-surface-elevated)] p-4">
              <AdminSkeleton width="42%" height="0.625rem" />
              <AdminSkeleton width="78%" className="mt-3" />
              <AdminSkeleton width="60%" className="mt-2" />
              <AdminSkeleton width="100%" height="5rem" radius="0.5rem" className="mt-4" />
            </div>
            <AdminEmptyState
              title="No results"
              description="Try adjusting the current filters."
              action={<AdminButton size="sm" variant="secondary">Clear filters</AdminButton>}
            />
          </div>
          <AdminErrorState
            className="mt-4"
            title="Preview error state"
            description="This is a component demonstration, not a live application error."
            onRetry={() => undefined}
          />
        </AdminCard>
      </div>

      <AdminModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Confirm operational action"
        description="This dialog demonstrates the shared accessible modal pattern."
        footer={
          <>
            <AdminButton variant="secondary" onClick={() => setModalOpen(false)}>Cancel</AdminButton>
            <AdminButton onClick={() => setModalOpen(false)}>Confirm</AdminButton>
          </>
        }
      >
        <div className="flex items-start gap-3 rounded-lg border border-[var(--admin-gold-border)] bg-[var(--admin-gold-soft)] p-4">
          <AlertTriangle className="mt-0.5 flex-none text-[var(--admin-gold)]" size={19} aria-hidden="true" />
          <p className="text-sm leading-6 text-[var(--admin-text-muted)]">
            Production dialogs should describe the consequence, identify the affected record, and require explicit confirmation for destructive actions.
          </p>
        </div>
      </AdminModal>
    </div>
  );
}
