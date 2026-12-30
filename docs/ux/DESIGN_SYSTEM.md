# Design system

Tokens: `packages/ui/src/tokens.css` (CSS custom properties, prefix `--am-`).
Components: `packages/ui/src/components/`, exported from `@altmachine/ui`. Built on React Aria Components.
Icons: Lucide (`lucide-react`), added in T-02.

## Tokens

| Group          | Tokens                                                                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Colour roles   | bg, surface, surface-selected, text, text-muted, border, primary, on-primary, success, warning, danger, focus, overlay, disabled-surface |
| Type           | font-family, font-mono, font-size-xs/sm/md/lg/xl, font-weight-medium/bold, line-height                                                   |
| Spacing        | space-1 (4px), 2, 3, 4, 6, 8 (32px)                                                                                                      |
| Radius, shadow | radius-sm, radius-md, shadow-1                                                                                                           |
| Sizes          | size-icon-button (36px, T-24), size-slider-thumb (18px, T-25)                                                                            |
| Breakpoints    | bp-md 1366px, bp-lg 1920px                                                                                                               |

The palette is the owner's brand values (T-15: navy/blue/cyan, Inter for UI text, JetBrains Mono for
G-code/coordinates/telemetry), applied as token values only — no component changes. A few of the
brand package's literal hex values don't clear WCAG 2.2 AA on this app's surfaces as supplied
(primary, success/warning/danger and border in light mode; border and danger in dark mode); those are
darkened or lightened in the same hue rather than used as-is. See D-18 in ARCHITECTURE.md.

## Dark mode (T-16)

Follows the OS `prefers-color-scheme` setting; no in-app toggle. A `@media (prefers-color-scheme: dark)`
block in `tokens.css` overrides only the colour roles and `shadow-1` — type, spacing, radius and
breakpoints are theme-independent, and every component already reads colours through `var(--am-*)`,
so no component code changed. `--am-color-on-primary` flips to a dark colour in the dark set (the
accent blue is light enough to read as text on a dark background, which means light-mode's white
on-primary would fail contrast if reused as button text on top of that same blue). Verified by
`tests/e2e/darkmode.spec.ts`: axe clean on the full component gallery and the empty workspace at
both supported sizes, with `page.emulateMedia({ colorScheme: "dark" })`.

## Motion (T-17)

A single global rule in `tokens.css` — `@media (prefers-reduced-motion: reduce)` cutting every
`animation-duration`/`transition-duration` to `0.01ms` and `animation-iteration-count` to `1` — covers
every current and future transition/animation, rather than each component opting in individually.
The loading spinner's state is still conveyed by its `aria-label` text, so stopping its spin loses no
information. Verified by `tests/e2e/reducedmotion.spec.ts`.

## Icons (T-17)

`Button` gained an optional `icon` prop (a decorative leading icon; the button's text stays its
accessible name). Used on `ProfilesPanel`'s "New Machine"/"New Process" and "Back" actions, which
previously used literal `+`/`←` characters — now Lucide `Plus`/`ArrowLeft`, consistent with every
other action already using Lucide icons (`IconButton`, `SendDrawer`'s back/close). The View/Edit
`ToggleGroup` stays text-only, per T-18's original rationale (clearer than an icon metaphor for a
single current consumer); revisited here and still holds.

## Base components

| Component                           | Status | Use when                                                                                                                                                                       |
| ----------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| PageShell                           | Done   | The app layout: header, main canvas, collapsible side panel, status bar                                                                                                        |
| Button                              | Done   | Any action. `primary` for the main action of a panel, otherwise `secondary`. Optional `icon` prop (T-17) adds a decorative leading icon next to the text                       |
| StatusBadge                         | Done   | Any status. Always symbol + text, never colour alone                                                                                                                           |
| EmptyState                          | Done   | A panel or the canvas with nothing to show yet                                                                                                                                 |
| Panel                               | Done   | A titled section in the side panel                                                                                                                                             |
| IconButton                          | Done   | Toolbar actions with an icon and an accessible label                                                                                                                           |
| ToggleGroup                         | Done   | View/Edit toggle, dimension toggle                                                                                                                                             |
| TextField, NumberField (with units) | Done   | Profile fields; NumberField shows mm, mm/min, % (R-11 laser cut power) or RPM (R-11 CNC spindle speed)                                                                         |
| Select                              | Done   | Machine and profile pickers, port picker                                                                                                                                       |
| Dialog                              | Done   | Confirmations (discard edits, stop job)                                                                                                                                        |
| Toast                               | Done   | Non-blocking results (saved, sent)                                                                                                                                             |
| ProgressBar                         | Done   | Import, generation and streaming progress                                                                                                                                      |
| Slider                              | Done   | A single draggable value a user sets directly (toolpath playback position, T-25) — unlike ProgressBar, which is read-only                                                      |
| Tabs                                | Done   | Switching between named panels with a visible tab strip (not currently used by the app — T-18 replaced S-02..S-05's tab strip with two on-demand drawers; kept for future use) |

A component gallery page (`/gallery` in dev mode) shows every component state; it is dev-only
and excluded from the production bundle (see apps/desktop/src/main.tsx).

## UX rules (also in CLAUDE.md)

- Feature code uses tokens and base components only: no raw colours or sizes, no one-off components.
  ESLint blocks raw colour literals in `apps/`; code-reviewer and ux-reviewer check sizes.
- A missing component is added here first, as its own activity in the same task.
- Every screen implements all states in SCREENS.md.
- Semantic markup, keyboard access for every action, visible focus, a label on every input, text alternatives for images.
- e2e tests run axe (WCAG 2.2 AA tags) on every M1 screen state and save screenshots at both sizes; /finish attaches them to the PR.
- A change to a flow or screen updates USER_FLOWS.md or SCREENS.md in the same PR.

## Deferred to M3 Polish

Brand palette, typography and logo; illustrations; pixel refinement.
Dark mode (T-16) and the icon pass + reduced-motion support (T-17) are done.
Not polish (fix in M1 as bugs): unreadable text, broken layout at a supported size, failed axe check, missing state, confusing flow.
