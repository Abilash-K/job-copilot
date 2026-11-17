# Design system: shadcn/ui (new-york, zinc)

The web app uses [shadcn/ui](https://ui.shadcn.com) components, generated into `apps/web/src/components/ui/` by the
shadcn CLI (`apps/web/components.json`: style `new-york`, base colour `zinc`, Radix primitives, lucide icons). The
community Figma kit "[shadcn/ui] Design System" mirrors these components and tokens.

**Tokens** live in `apps/web/src/index.css` (`:root` / `.dark`) and are the stock shadcn zinc theme, including the
chart and sidebar colours. The only additions are `--success`, `--warning` and `--info` for status (shadcn ships only
`--destructive`); they are always paired with an icon or a label, never colour alone. Score rings in the "Good Fit"
band use `--info` so they stay distinct from text. Font: Geist (shadcn's default), self-hosted.

**Layout:** desktop uses the shadcn `Sidebar` (inset variant, `collapsible="icon"`: toggle button, rail or
Ctrl/⌘+B; remembered per browser) with a top bar holding the toggle and a breadcrumb. Phones keep a top bar and a
bottom tab bar (spec 9.1). React 19 is required: current shadcn components take `ref` as a plain prop, which React 18
drops when a Radix trigger wraps them (`asChild`).

**Small additions inside generated components** (we own the source):

- `button.tsx`: `loading` prop (spinner, disabled, `aria-busy`).
- `badge.tsx` / `alert.tsx`: soft `info` / `success` / `warning` / `danger` variants.
- `progress.tsx`: `indicatorClassName`; `card.tsx`: `min-w-0` so cards never widen a grid on phones;
  `native-select.tsx`: `containerClassName`.

**Feedback:** every action reports through Sonner toasts (one global handler in `main.tsx`; titles come from each
mutation's `meta.errorTitle` / `meta.success`, messages from `lib/errors.ts`). Pages whose data can't load show an
Empty state with Retry; form fields show their own validation. No inline error banners.

**Copy:** one vocabulary (`lib/labels.ts`): Résumé, Cover letter, statuses like "New match", "Ready to apply",
"Screening call". Technical settings live under Settings → Job search → Advanced.

**Flow:** Inbox shows a Getting started checklist until setup is done; each job shows its step
(Review → Tailor → Apply → Follow up) and what to do next. Applying attaches the résumé + cover letter that were
sent; the Tracker can preview them. Generated files are PDF only, named `FirstName_LastName_Resume.pdf` /
`FirstName_LastName_Cover_Letter.pdf`.

**App helpers** built from shadcn parts (`apps/web/src/components/app/`): `Field` (shadcn Field + Input/InputGroup/
Textarea/NativeSelect), `PageTabs` (Tabs `line` variant), `Meter` (labelled Progress), `Tip` (one-line Tooltip),
`Toggles` (labelled Switch/Checkbox), `Logo`.

Forms use native date inputs and `NativeSelect` so phones show their own pickers (spec 9.1).

Add a component: `cd apps/web && pnpm dlx shadcn@latest add <name>`.
