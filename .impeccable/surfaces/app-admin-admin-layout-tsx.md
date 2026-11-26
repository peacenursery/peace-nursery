---
version: 1
slug: "app-admin-admin-layout-tsx"
primary_target: "app/(admin)/admin/layout.tsx"
related_targets: ["app/(admin)/admin/page.tsx","app/(outlet)/outlet/[slug]/layout.tsx","app/(rider)/rider/layout.tsx","components/admin/page-header.tsx"]
---

# Staff shell (admin, outlet, rider) — surface brief

Mode: Operate. Users: admin staff at desks; outlet owners and staff often on phones; riders outdoors one-handed. Task: see what needs doing now, find a record, act on it. Frequency: all day. Constraints: shared components (PageHeader, Panel, StatTile, EmptyRow, Notice, StatusPill, AdminPagination, charts, WorkHeader, sidebars) carry every page; permissions per role unchanged; no nature accents or decorative motion in work surfaces (DESIGN.md); rider keeps the field register (56px actions, high contrast).

User references (pinned composition): Pulse LMS dashboard (grouped sidebar with search, filled active pill, inset content panel, icon stat tiles with deltas, area chart, ranked bars, table with thumbnails and status pills, recent-activity feed), Spodut products list (table toolbar, sortable-looking headers, tinted header row, Previous / numbered pages / Next), Course dashboard (welcome line, stat tiles with icon chips).

## Direction contract

THESIS: A quiet potting-shed ledger — the work sits on one ivory sheet laid on the cream bench, every number has an icon chip and a sentence saying what it means. Refuses the default shadcn sidebar-plus-cards scaffold with uppercase micro-labels.

OWN-WORLD: Cream canvas; sidebar on the canvas (no border), grouped nav with sentence-case group names, nav search, active item a filled Botanical Green pill with ivory text; content in an inset ivory panel (rounded-2xl, hairline ring); Jakarta only; stat tiles with a Sage-100 rounded-square icon chip, value at 26–28px, delta line tinted success/danger ink; tables with a Cream tinted header row and 52px rows; status pills tinted with an inset hairline; charts in Botanical Green with a soft area fill; numbered pagination.

STORY: Staff land, see what needs them (tiles with deltas, then activity), scan trends (area chart, ranked bars), drill into a list (table, filter, pages) and act.

FIRST VIEWPORT: Admin dashboard — sidebar left (brand, search, groups); inset panel with a top bar (trigger, page title, view shop, avatar + name, sign out); greeting line "Good morning, {name}" + date; row of four icon stat tiles; below, area chart panel (2/3) beside a recent-activity feed (1/3).

FORM: Pulse-style admin, position 1 of 1. No seed key: composition pinned by the user — "improve the admin and other portal ui too ... refer these ui design" — and the scope answer "Shared shell + all pages".

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

Signature interaction: nav search filters the sidebar as you type (Ctrl/⌘+K focuses it); chart points show a tooltip on hover and keep a table fallback.
