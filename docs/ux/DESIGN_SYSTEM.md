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
| Breakpoints    | bp-md 1366px, bp-lg 1920px                                                                                                               |

The palette is a neutral placeholder that meets WCAG 2.2 AA. Brand values replace it in M3 without code changes.

## Base components

| Component                           | Status | Use when                                                                                                                                                                       |
| ----------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| PageShell                           | Done   | The app layout: header, main canvas, collapsible side panel, status bar                                                                                                        |
| Button                              | Done   | Any action. `primary` for the main action of a panel, otherwise `secondary`                                                                                                    |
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

Brand palette, typography and logo; dark mode; illustrations; motion and micro-interactions; pixel refinement.
Not polish (fix in M1 as bugs): unreadable text, broken layout at a supported size, failed axe check, missing state, confusing flow.
