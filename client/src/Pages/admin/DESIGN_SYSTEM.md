# Le Charlot Admin Design System

## Scope

This design system is exclusive to the `/admin` route tree. Every token and component class is namespaced with `admin-` and every theme override is scoped beneath `.admin-app`. Public pages must not import or reuse these styles.

Phase 2 establishes the foundation only. Existing admin business pages are not redesigned in this phase.

## Design language

- **Identity:** black, charcoal, white, and muted gold.
- **Typography:** Playfair Display for editorial headings; Poppins for interface text and data.
- **Surfaces:** restrained elevation, subtle borders, and low-contrast shadows.
- **Gold usage:** active states, primary actions, focus indicators, and meaningful highlights.
- **Motion:** short, purposeful transitions with reduced-motion support.
- **Density:** compact enough for operations, spacious enough for executive-level scanning.

## Theme tokens

Tokens are defined on `.admin-app` in `admin-design-system.css`.

| Group | Examples |
|---|---|
| Surfaces | `--admin-bg`, `--admin-surface`, `--admin-surface-elevated`, `--admin-surface-muted` |
| Borders | `--admin-border`, `--admin-border-strong`, `--admin-gold-border` |
| Text | `--admin-text`, `--admin-text-muted`, `--admin-text-subtle` |
| Brand | `--admin-gold`, `--admin-gold-strong`, `--admin-gold-soft` |
| Status | `--admin-success`, `--admin-warning`, `--admin-danger`, `--admin-info` |
| Shape | `--admin-radius-sm`, `--admin-radius-md`, `--admin-radius-lg`, `--admin-radius-xl` |
| Spacing | `--admin-space-1` through `--admin-space-12` |
| Elevation | `--admin-shadow-sm`, `--admin-shadow-md`, `--admin-shadow-lg` |
| Motion | `--admin-transition-fast`, `--admin-transition`, `--admin-transition-slow` |

Dark is the default token set. `html[data-admin-theme="light"] .admin-app` supplies the complete light palette.

## Theme behavior

Supported preferences:

- `light`
- `dark`
- `system`

Preference storage key:

```text
le-charlot-admin-theme
```

### Initialization and flash prevention

`client/index.html` contains a small inline bootstrap that runs before React. It only activates when the current pathname begins with `/admin`. It reads the stored preference, resolves System through `prefers-color-scheme`, and sets:

```text
data-admin-theme
data-admin-theme-preference
```

on the document element. The admin CSS consumes those attributes only beneath `.admin-app`, so the attributes alone cannot restyle public pages.

### Runtime synchronization

`AdminThemeProvider`:

- applies the resolved theme to the document;
- persists valid preferences to local storage;
- listens for operating-system changes while System is selected;
- synchronizes preference changes across browser tabs;
- removes admin theme attributes when the admin provider unmounts.

No backend user-preference schema is introduced in Phase 2.

## Component library

Components live in `client/src/Pages/admin/ui`.

| Component | Purpose |
|---|---|
| `AdminPageHeader` | Consistent page title, description, breadcrumbs, and actions |
| `AdminCard` | Surface, header, body, footer, and interactive treatment |
| `AdminButton` | Primary, secondary, ghost, danger, size, loading, and icon variants |
| `AdminField` | Label, required marker, hint, error, and accessible description wiring |
| `AdminInput` | Text input with optional leading icon |
| `AdminSelect` | Consistent native select with custom focus and chevron styling |
| `AdminTextarea` | Multi-line operational input |
| `AdminBadge` | Neutral, gold, success, warning, danger, and info status indicators |
| `AdminTable` | Sortable headers, desktop table, automatic mobile cards, loading/empty/error states |
| `AdminModal` | Focus trap, Escape handling, focus restoration, scroll lock, and responsive dialog |
| `AdminDropdown` | Keyboard-navigable menu with outside-click dismissal |
| `AdminSkeleton` | Shimmer loading placeholder |
| `AdminEmptyState` | Helpful no-data presentation with optional actions |
| `AdminErrorState` | Sanitized error presentation with retry action |

Import components from the barrel:

```jsx
import {
  AdminBadge,
  AdminButton,
  AdminCard,
  AdminPageHeader,
  AdminTable,
} from "./ui";
```

## Accessibility requirements

- Every interactive control must have an accessible name.
- Use visible `:focus-visible` treatment; never remove focus outlines without a replacement.
- Dialogs must trap focus, close with Escape, and restore focus to the trigger.
- Dropdowns must support Arrow Up, Arrow Down, Home, End, and Escape.
- Status must not rely on colour alone; pair colour with text or an icon.
- Form errors must be programmatically associated with the control.
- Touch targets should be at least 44 pixels where practical.
- Respect `prefers-reduced-motion`.

## Responsive foundations

Breakpoints exercised in Phase 2:

- 1440 px: large desktop
- 1024 px: laptop
- 768 px: tablet
- 390 px: large mobile
- 360 px: compact mobile

The shared table converts to cards below 768 px. Page headers stack, modal footers wrap, and controls remain usable without horizontal page overflow.

## Usage rules

- Keep admin styles inside `admin-design-system.css` or admin-scoped JSX.
- Do not add global selectors such as `body`, `:root`, or unscoped `button` rules.
- Do not use hardcoded colours when a token exists.
- Do not introduce a second theme provider.
- Do not use admin components on public pages unless they are first generalized into a truly shared component library.
- Do not add fake metrics or sample records to production dashboards. Sample data is allowed only on the design-system preview route.

## Preview route

```text
/admin/design-system
```

The route is protected by the existing admin route guard and does not call business APIs. It demonstrates themes, tokens, typography, buttons, badges, fields, tables, dropdowns, modals, skeletons, empty states, and error states.

## Verification commands

```bash
node --test src/Pages/admin/theme/adminTheme.test.js
npm.cmd exec -- eslint src/Pages/admin/AdminLayout.jsx src/Pages/admin/AdminDesignSystem.jsx src/Pages/admin/theme src/Pages/admin/ui src/App.jsx
npm.cmd run build
```
