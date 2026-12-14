# UI / UX Guidelines

## Principles

1. **Explain, don't just flag.** Every non-green state answers: what is wrong, which parts are
   involved, which specification values led there, how sure we are, and what to do.
2. **Unknown looks different from bad.** Unknown uses a neutral slate tone with a dashed outline and
   a "?" icon. It is never red (not a failure) and never green (not a pass).
3. **Density with hierarchy.** Experts get dense spec rows in a monospaced, tabular font. Beginners
   get a verdict, a completion bar and plain-language summaries first.
4. **Honest numbers.** Prices show their kind and freshness. Power lines show their basis. Totals
   say how many parts are priced.
5. **Works without JavaScript where possible.** Catalog search and filters are plain GET forms. The
   builder needs JavaScript (it is an interactive tool).

## Design tokens (`src/app/globals.css`)

Semantic tokens only. Components never use raw palette colors.

| Token                                                      | Use                                                        |
| ---------------------------------------------------------- | ---------------------------------------------------------- |
| `bg`, `surface`, `surface-2`, `surface-3`                  | Page, cards, raised/hover areas, tracks                    |
| `border`, `border-strong`                                  | Dividers, input borders                                    |
| `fg`, `fg-muted`, `fg-subtle`                              | Text hierarchy (`fg-subtle` still meets 4.5:1 on surfaces) |
| `accent`, `accent-hover`, `accent-fg`, `accent-soft`       | Primary actions, links, focus                              |
| `ok`, `limited`, `attention`, `unknown`, `bad` (+ `-soft`) | Compatibility statuses only                                |

Themes: `[data-theme="light" | "dark"]` on `<html>`, set before first paint by an inline script
(stored preference, else the OS preference). Tailwind's `dark:` variant follows `data-theme`.
Colors are defined in OKLCH. Light-mode status foregrounds were darkened to pass axe contrast
checks (verified by `e2e/accessibility.spec.ts`).

**Status → tone mapping** (`src/components/compat/status.tsx`): compatible → ok (check), limited →
limited (info), attention → attention (warning triangle), unknown → unknown (question,
dashed), incompatible → bad (cross). Icons always accompany color (never color alone).

Typography: Geist Sans for UI text, Geist Mono for specification values (tabular figures). Prices
use the sans font with `tabular-nums` (the mono comma reads poorly).

## Components

- `components/ui/*`: Button/ButtonLink, Badge (`TONE_SURFACE`, `TONE_TEXT` maps; never build
  Tailwind class names dynamically), Card/CardHeader, Progress (ARIA progressbar), Skeleton, icons.
- `components/compat/*`: StatusBadge, VerdictBadge, VerificationBadge, ConfidenceBadge.
- `components/catalog/*`: SpecSummary (unknown values shown in italics as "unknown"),
  DataQualityMeter (known % in amber, verified % in green), PriceTag.
- `components/builder/*`: workspace, slot list, picker dialog, summary, findings.

## Interaction patterns

- **Picker:** native `<dialog>` with `showModal()` for focus trapping, Escape and an inert
  background. Search is debounced (180 ms), and results show key specs, data quality and price.
- **Live evaluation:** debounced (200 ms) and cancellable. The previous result stays visible,
  marked "Checking…" (`aria-busy`). Out-of-order responses are discarded.
- **Destructive actions:** Clear asks for confirmation. Opening a share link while a draft exists
  shows a banner asking whether to replace it. User work is never overwritten silently.
- **Errors:** inline banners with `role="alert"` and a recovery action where possible (e.g. "Remove
  unavailable parts").
- **Loading:** skeletons that match the final layout (streamed via `<Suspense>`).
- **Empty states:** explain what to do next (e.g. "Add at least two related parts…").

## Filtering, comparison and picking

- **Facet filters** (`components/catalog/filter-panel.tsx`) are shared by the catalog and the
  builder's picker. Inputs are named like URL parameters (`f.<facet>`), so the catalog works as a
  plain GET form without JavaScript. With JavaScript, checkboxes and selects apply at once, and text
  and number fields after a pause (`catalog-form.tsx`). Each option shows a count (other filters
  applied) and each facet reports how many products lack data. Key specifications are expanded by
  default, the rest are collapsed. Active filters appear as removable chips.
- **Compare:** a "Compare" toggle on listings and product pages fills a tray (max 4, one category),
  which links to `/compare`. The table keeps the spec column sticky, marks "Best" only for
  objective attributes, offers "Only differences", and states the shared verification state once.
- **Picker:** the same filters, plus a compatibility line per part, computed against the rest of
  the build. Incompatible parts are hidden by default and the hidden count is shown, with a
  one-click way to show them. "Load more" pages through results.

## Saving and sharing (no accounts)

- The builder's "Save and share" region shows the state: _Not saved yet_, _Unsaved changes_ or
  _Saved · revision n_. The first save copies the share link automatically and opens the share
  panel (copy field, native share, link to the shared page).
- The private edit link sits behind a disclosure with an explicit warning that anyone holding it
  can edit.
- Opening an edit link while another draft exists asks before replacing it (never silently).
- The shared page `/b/<slug>` is read-only and offers "Open a copy in the builder". It shows
  "Edit this build" only in browsers that hold the edit key.

## Country, shops and prices

- The header's country selector (globe icon, label "Country for shops and prices") lists each
  country with its currency. Changing it re-renders server content in place (no full reload).
- Price areas name the country they apply to ("Prices in Bangladesh"). When no shop price exists,
  say so plainly and link to that country's shops. Never show an estimate in place of a price.
  Reference prices (launch MSRP) are always labelled as references.
- Shop cards show what we know and how we know it: kind, locations, website (opens in a new tab,
  `nofollow`), and "Checked <date> · source" or "Not yet checked by us". Listing a shop is not an
  endorsement. Each card also says whether its prices are tracked ("Prices tracked · 128
  products · checked 2 h ago", "Paused", or why not).

## Product photos and official pages (D-023)

- The product page shows the official photo next to the title (on phones, above it), with the
  credit "Image: <Manufacturer>" linking to the official page. "Official product page" sits under
  the title (new tab).
- Catalog cards and picker rows show a small thumbnail from `sm` up. Compare columns show one at
  the top. Decorative thumbnails have empty `alt` (the name is next to them); the product page
  photo has the product's name as `alt`.
- Photos load lazily from the manufacturer's site without a referrer. A neutral placeholder
  replaces a missing or failing photo, so layouts never jump.

## Suggesting corrections and open data (D-024)

- Every product page ends its specifications with "See a wrong or missing value? **Suggest a
  correction**", plus how many suggestions are waiting. Missing values in "Data quality" are links
  that open the form with that value chosen.
- The form asks one thing at a time: what needs fixing (missing specifications first, then
  specifications, product details, other problems; each option shows the current value), the
  correct value in an input that matches its type (list, yes/no, number with unit, checkboxes,
  text), a source link (required for values, with a hint about good sources) and an optional note.
- Errors are checked in the browser first and shown under each field (`aria-invalid`,
  `aria-describedby`), with one summary line in an alert; the server's reasons (e.g. a shop-style
  name) land under the same field.
- The result replaces the form, takes focus, gives the reference (C-12) and says plainly that
  nothing changes until a person has checked the source.
- The form says what is stored (no name, email or IP) and the license before sending.
- `/open-data` (linked in the footer) explains downloads, the license in plain words, what is
  excluded, how to contribute and how review works.

## Prices by store (D-022)

- **Lists** (catalog, picker, compare) show a range and coverage: `৳13,599 – ৳14,500`, then
  `4 shops · 3 in stock` ("none in stock" when none). A product listed only without a price says
  "No current price · Listed at N shops". Taka uses the local form: `৳1,23,400`.
- **Product page:** the range and counts on top, then one row per shop: in stock and cheapest
  first, then pre-order, out of stock (price struck through), no price ("No price shown"), stale.
  Each row has a stock badge, "checked 2 h ago", and "Visit shop" (new tab, `nofollow`). "Lowest"
  marks the cheapest in-stock offer when there are several. The launch MSRP stays a labelled
  reference.
- **Builder and shared builds:** "Price by store" shows the **lowest total** (each part from the
  cheapest shop, with the shops needed), then one row per shop with its total and coverage ("All
  9 parts" or "7 of 9 parts", "8 in stock"); "Best single shop" marks the cheapest complete shop.
  Each row expands to its parts with stock, check time and links. A toggle counts "All offers" or
  "In stock only". The summary and the phone status bar show the same lowest total.
- Totals never count out-of-stock or stale offers and always say how many parts they cover.
  Every price area says when prices were checked and that they should be confirmed on the shop's
  page.

## Accessibility checklist

- Skip link to `#main`. Landmarks: banner, nav "Main", main, complementary "Build summary",
  region "Build status", contentinfo.
- Every icon-only button has an `aria-label`. Decorative SVGs are `aria-hidden`.
- Visible focus ring (`--ring`). `prefers-reduced-motion` disables transitions.
- Tables have captions (visually hidden where redundant). Spec labels are row headers.
- Automated: axe (WCAG 2.1 A/AA) on 6 pages × 2 themes in CI. Still owed: a manual screen-reader
  pass (Phase 8).

## Responsive behaviour (mobile first, D-021)

- **Navigation:** below `sm` the header keeps the logo, the country (code only, e.g. "BD") and the
  theme toggle. Builder, Components, Shops and Methodology move to a fixed bottom tab bar (icons +
  labels, `aria-current` on the active tab). Page content has bottom padding so nothing hides
  behind it.
- **Builder:** single column below `lg`. A status bar pinned above the tab bar shows the verdict,
  completion, estimated load and price, and links to the full summary (`#build-summary`). On
  desktop the summary sticks next to the slot list. Slot rows show "Add" on phones; the accessible
  name stays "Add <part>". Reasons ("The selected CPU has integrated graphics") go on their own line,
  never inside a badge.
- **Part picker:** full-screen on phones, a large centred dialog from `sm`.
- **Catalog filters:** a sidebar from `lg`; below it, a full-screen sheet with a close button, the
  page behind locked, Escape to close, and a "Show N results" button. Filters apply as they
  change, so the sheet can stay open.
- **Compare:** below `sm` each specification label sits on its own line above the values, so two
  or three products fit side by side; four scroll inside the table.
- **Touch targets:** `pointer-coarse:` variants enlarge controls on touch screens only: buttons
  40–48 px, filter rows and disclosure toggles about 40 px, currency links and small icon buttons
  36 px or more. Mouse users keep the compact sizes.
- **Form fields:** 16 px text below `sm` (an unlayered rule in `globals.css`), because phones zoom
  the page when a field with smaller text gets focus.
- **Text:** nothing under 11 px.
- E2E (`e2e/mobile.spec.ts`, Pixel 7 profile) asserts: no sideways scrolling and no field under
  16 px on the main pages, the tab bar, the filter sheet (size, focus, stays open, returns focus),
  the builder status bar and full-screen picker, side-by-side compare, and axe checks on the phone
  layouts.

## Print

`window.print()` prints the build. Interactive controls carry `data-print="hide"`.
