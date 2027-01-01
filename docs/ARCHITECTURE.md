# AltMachine architecture

Confirmed at Gate A on 2026-12-12 (D-02), with the revision for Windows + Linux and plotter first.
Code follows this file. A change to components, data model, interfaces, sign-in or environments updates
this file first, gets the owner's explicit yes and a decision entry in docs/PLAN.md, then the code changes.

## 1. Context

AltMachine is an offline desktop app (Windows and Linux, x64) for one operator. It opens one SVG or DXF
drawing, lets the operator view and edit it, generates G-code for a chosen machine profile, lets them edit
the G-code, and sends it to a GRBL-compatible machine over USB serial or the network, or saves it for an SD card.
It has no accounts and no cloud. Generator safety checks are advisory and do not replace machine safeguards.

```mermaid
flowchart LR
  U[Operator] --> APP[AltMachine desktop app]
  APP -->|read| F[(SVG / DXF files)]
  APP -->|USB serial| M1[GRBL machine]
  APP -->|TCP / telnet| M2[Network GRBL: FluidNC, ESP32]
  APP -->|.gcode / .nc file| SD[(SD card)]
```

## 2. Components

```mermaid
flowchart TB
  subgraph UI[React UI]
    C01[C-01 Workspace] --> C04[C-04 2D editor]
    C01 --> C07[C-07 G-code editor + preview]
  end
  subgraph Core[TS core: packages/core]
    C02[C-02 Document model, mm]
    C03[C-03 Importers SVG/DXF]
    C06[C-06 G-code generator + safety checks]
  end
  subgraph Rust[Tauri backend: apps/desktop/src-tauri]
    C05[C-05 Profile store]
    C08[C-08 Machine link: serial, TCP, file]
    C09[C-09 Logging + health]
  end
  C03 --> C02 --> C04
  C02 --> C06 --> C07 --> C08
  C01 --> C05
```

| ID   | Component          | Responsibility                                                                                                                                                                         | Technology                        | Location                 |
| ---- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ------------------------ |
| C-01 | Workspace          | The one screen: canvas, View/Edit toggle, dimension toggle, side panels                                                                                                                | React 19, @altmachine/ui          | apps/desktop/src         |
| C-02 | Document model     | One loaded object: paths, layers, bounds; every length in mm                                                                                                                           | TypeScript                        | packages/core            |
| C-03 | Importers          | Parse and validate SVG and DXF in a web worker, with size limits                                                                                                                       | TypeScript, dxf-parser, DOMParser | packages/core            |
| C-04 | 2D editor          | View and Edit on C-02's geometry; select, move, scale, rotate, delete; undo stack                                                                                                      | Paper.js                          | apps/desktop/src         |
| C-05 | Profile store      | Machine and process profiles as schema-validated JSON in the app data folder                                                                                                           | Rust + TS schema                  | src-tauri, packages/core |
| C-06 | G-code generator   | Pure functions in packages/core: generate (document, profile) -> G-code + check report; parse (text) -> toolpath moves; check (text, profiles) -> report. One dialect per machine type | TypeScript                        | packages/core            |
| C-07 | G-code editor      | Text editing, highlighting, toolpath preview, re-check after edits                                                                                                                     | CodeMirror 6, canvas              | apps/desktop/src         |
| C-08 | Machine link       | Serial and TCP transports, file write, GRBL character-counting streamer, realtime commands, status polling                                                                             | Rust, serialport crate, std TCP   | src-tauri                |
| C-09 | Logging and health | Rolling JSON log, crash report, `health` command and `--self-check`                                                                                                                    | Rust tracing                      | src-tauri                |

## 3. Data model

No entity holds personal data. Profiles and logs stay on the operator's machine.

```mermaid
erDiagram
  DOCUMENT ||--o{ PATH : contains
  MACHINE_PROFILE ||--o{ PROCESS_PROFILE : has
  JOB }o--|| DOCUMENT : "generated from (hash)"
  JOB }o--|| PROCESS_PROFILE : uses
  DOCUMENT { string id string sourceName string units "always mm" }
  PATH { string id json segments string layer }
  MACHINE_PROFILE { string id string name string type "plotter | laser | cnc" string controller "grbl" json workArea number maxFeed json connection }
  PROCESS_PROFILE { string id string machineProfileId json settings "plotter: penControl, penUp, penDown, dwell, drawFeed, travelFeed; laser: cutPower, cutFeed, travelFeed, dwell; cnc: spindleSpeed, retractHeight, cutDepth, plungeFeed, cutFeed, travelFeed, dwell" }
  JOB { string documentHash string gcode bool edited json checkReport }
```

Only `plotter` was enabled in M1. T-22 (M2) enabled `laser`: a separate `LaserProcessProfile` type
(not a variant of the plotter one), its own generator/checker dialect dispatched on
`machineProfile.type`, and its own Tauri commands/storage files (`laser-process-*.json`, alongside
plotter's unchanged `process-*.json`). T-23 (M2) enabled `cnc` likewise: `CncProcessProfile`,
`cnc-process-*.json`, and a dialect where the spindle stays on for the whole job (M3 once, M5 once)
while Z height — not the spindle — is what's toggled before every travel move (`G0 Z<retractHeight>`)
and cut (`G1 Z<cutDepth>`); a spinning tool away from the material isn't the hazard, a plunged one
travelling through it is.

`DOCUMENT.bounds` is not a stored field: `computeBounds(doc)` in `packages/core` derives it from the current paths on
every call, so it can never go stale relative to the geometry (D-07).

Editing (C-04) is pure in the core: `packages/core/src/document/edit.ts` exposes deterministic transform functions
(`translatePaths`, `scalePaths`, `rotatePaths`, `deletePaths`) that take a `Document` plus the target path ids and
return a new `Document`; they never mutate. The undo/redo history is editor state, not model state: the 2D editor in
`apps/desktop` holds a bounded stack of `Document` snapshots and an index, so the pure core gains no stack or OS
coupling (D-08).

## 4. Interfaces

- The UI calls Rust only through typed Tauri commands and events. Implemented: `health`,
  `log_frontend_error`; profile commands (T-08; `list_laser_profiles`/`save_laser_profile`/
  `delete_laser_profile`/`validate_laser_profile` added by T-22, `list_cnc_profiles`/
  `save_cnc_profile`/`delete_cnc_profile`/`validate_cnc_profile` added by T-23, all mirroring the
  plotter ones); `list_ports`/`connect`/`disconnect`/`send_line`/
  `save_gcode` (T-11); `start_job`/`hold_job`/`resume_job`/`stop_job`/`query_job_status` with
  progress pushed as a `grbl-job-event` event (T-12). T-13 (S-04 Send panel) wires the UI to these
  existing commands; no further backend commands are planned for the machine link. `send_line` was
  registered from T-11 but never wrapped in `ipc.ts` until T-24, which added a thin TS wrapper and
  built the jog pad, DRO and MDI console entirely on it — no new Rust command, since GRBL's realtime
  status query (`?`) and jog mode (`$J=...`) both fit `send_line`'s existing write-then-poll shape.
  Jog and MDI lines deliberately bypass `packages/core`'s `checkGCode` (R-06's bounds/pen-state
  checks): they are live manual control the operator typed or pressed, not a generated/streamed
  job, the same trust model as a serial terminal connected directly to the machine. `send_line`
  itself still validates length and rejects embedded control characters before anything reaches the
  transport (T-24, security-auditor).
- No shell is ever run. Capabilities in `src-tauri/capabilities/default.json` grant only what a decision allows.
- Machine link: GRBL 1.1 character-counting streaming (127-byte RX buffer), realtime `!` (feed hold),
  `~` (cycle start), `0x18` (soft reset), `?` status polling. Serial default 115200 baud. TCP for network
  GRBL (FluidNC telnet, port per profile). Timeouts: connect 5 s, no `ok` for 30 s while streaming -> hold and alarm.
  A lost connection mid-job stops streaming and shows the line reached.

## 5. Sign-in and authorization

None. Single local operator. No accounts, no network services of our own.

## 6. Environments and deployment

| Environment | What runs                                                                                           | How                                                                         |
| ----------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Local dev   | Vite on localhost:1420 inside the Tauri window                                                      | `pnpm dev`; `pnpm dev:web` for the browser with mocks via `vite --mode e2e` |
| CI          | Lint, typecheck, tests, cargo checks, plan check, Tauri bundles on windows-latest and ubuntu-latest | `.github/workflows/ci.yml`                                                  |
| Staging     | Unsigned bundles from each merge to main (CI artifacts), and `pnpm staging` locally                 | Build, launch `--self-check`, report health                                 |
| Release     | Tagged `vX.Y.Z` bundles in a draft GitHub Release                                                   | `.github/workflows/release.yml`; only the owner publishes                   |

## 7. Non-functional targets

- Open a 10k-path file in under 2 s; smooth pan and zoom up to 10k paths; generate G-code in under 1 s.
- Streaming never lets the GRBL buffer starve on a 115200 baud link.
- Fully offline. No telemetry.
- Deterministic generator: the same input and profile give byte-identical G-code (golden files in fixtures/golden).
- Accessibility: WCAG 2.2 AA (docs/ux/DESIGN_SYSTEM.md).
- Security: imports are untrusted input (size limits, no external references, no script execution in SVG).

## 8. Decisions

| ID   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Alternatives considered                                                                                                    | Reason                                                                                                                                                                                                                                                                                      |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-01 | Standalone app, not part of AltCADM                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | AltCADM 0.2/0.3; shared core                                                                                               | AltCADM never drives machines; separate scopes stay clean                                                                                                                                                                                                                                   |
| D-02 | This architecture (Tauri 2 + React + TS core + Rust I/O)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Electron; all-Rust                                                                                                         | Small installers, reliable serial in Rust, pure testable generator in TS                                                                                                                                                                                                                    |
| D-06 | TypeScript 6.0 instead of 7                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | TypeScript 7                                                                                                               | typescript-eslint 8.75 supports TypeScript below 6.1 only                                                                                                                                                                                                                                   |
| D-07 | `Document.bounds` is derived (`computeBounds(doc)`), not a stored field                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Stored field set at build time                                                                                             | Can never go stale relative to geometry; T-03's acceptance criterion is already phrased as a computed property                                                                                                                                                                              |
| D-08 | Pure transform functions in core; undo/redo snapshot history in the editor                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Command/undo stack inside the core model                                                                                   | Keeps `packages/core` pure and deterministic; history is ephemeral editor state and reuses T-03's hash for the dirty check                                                                                                                                                                  |
| D-09 | A pure G-code parser (`parseGCode`) and checker (`checkGCode`) in core alongside the generator (C-06)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Re-run the generator from the document; check only in the UI                                                               | Edited G-code is raw text, so R-07's re-check must read the text itself; parsing/safety stays pure and testable, out of the UI                                                                                                                                                              |
| D-11 | Machine link (C-08) holds open transports in Tauri managed state keyed by a connection id; `save_gcode` is a Rust command that validates the path and `.gcode`/`.nc` extension and writes via std::fs. The native save dialog is wired later in T-13 (S-04)                                                                                                                                                                                                                                                                                                                                                                                              | Open a transport per call; write via the fs plugin                                                                         | A held transport is needed for T-13's streamer; keeping writes in our own validated command avoids granting broad fs-plugin capability                                                                                                                                                      |
| D-12 | T-13 adds `tauri-plugin-dialog` (Rust) and `@tauri-apps/plugin-dialog` (JS) for the native "Save for SD" file picker, with only the `dialog:allow-save` capability granted                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | A typed destination-path text field, no new dependency                                                                     | The acceptance criterion is to choose a destination, not type one; writing to a USB/SD device needs a real OS picker; minimal capability keeps the grant narrow                                                                                                                             |
| D-13 | T-18 replaces T-14's always-visible `Tabs` side panel with two on-demand, mutually-exclusive drawers (Settings: Profiles+Diagnostics; Send: G-code+Send) reached from a floating toolbar, canvas full-width by default. `PageShell` gains `sidebarVisible` (CSS-only collapse via a modifier class, `inert` for accessibility; sidebar contents always stay mounted). The Send drawer's subtree (`GcodePanel`/`SendPanel`/`useSendJob`), once opened, is mounted for the rest of the session and only ever `hidden`-toggled, never unmounted                                                                                                             | Reusing `Tabs`'s `forceMount` for the two drawers; unmount-on-close for Send                                               | Not a tablist, so native `hidden` is simpler than react-aria `Tabs` semantics; unmounting Send on close would reintroduce T-14's fixed bug (a live job orphaned with no UI able to see or stop it)                                                                                          |
| D-14 | M2 image tracer: imagetracerjs (public domain/MIT)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Potrace (best fidelity, but GPL — would force AltMachine itself to be GPL or isolate it as a separate process)             | Keeps AltMachine's own licence unconstrained; resolves open question #1 ahead of R-10's task                                                                                                                                                                                                |
| D-15 | T-16 dark mode: a `@media (prefers-color-scheme: dark)` block in `tokens.css` overriding only colour roles + shadow, no in-app toggle. `--am-color-on-primary` flips to a dark colour in the dark set                                                                                                                                                                                                                                                                                                                                                                                                                                                    | An in-app light/dark toggle with a stored preference                                                                       | No requirement or SCREENS.md state asks for a manual toggle; OS-level `prefers-color-scheme` already covers it with zero new UI, state, or storage                                                                                                                                          |
| D-16 | T-17 reduced motion: a single global `@media (prefers-reduced-motion: reduce)` rule in `tokens.css` cutting every animation/transition duration to near-zero                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Add a reduced-motion guard to each animated component individually                                                         | One rule covers every current and future transition with no per-component opt-in to forget; the only animated states (a hover transition, a progress-bar fill, a loading spinner) all convey their meaning through text/colour too, so freezing the motion loses no information             |
| D-17 | T-24 jog pad: each press sends one bounded GRBL `$J=` move via the existing `send_line`; no jog-cancel (`0x85`) support                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Continuous hold-to-jog with realtime cancel                                                                                | Hold-to-jog needs the same realtime-command wiring the job streamer uses, which only runs on an active job's background thread; jogging deliberately doesn't start one. A single operator-chosen small move needs no interrupt path. Left for a future task if continuous jogging is wanted |
| D-18 | T-15 brand tokens: `tokens.css` colour-role values set from the owner's brand package (navy/blue/cyan, Inter + JetBrains Mono); the package's literal primary/success/warning/danger/border hex (light mode) and border/danger hex (dark mode) are darkened or lightened in-hue to clear WCAG 2.2 AA against this app's actual surfaces, verified by the full e2e axe suite rather than by manual colour math alone. App icon regenerated from the package's `favicon.svg` via `tauri icon`; `.icns` and the Windows Store tile icons (Square\*Logo, StoreLogo) dropped since `bundle.targets` is `nsis`/`deb`/`appimage` only, no macOS or Store target | Using the brand hex values unmodified                                                                                      | The brand package isn't scoped to this app's AA contrast requirements; same hue family preserves brand intent while T-15's acceptance criterion (axe still passes) holds                                                                                                                    |
| D-19 | T-26 Frame Box dry-run: traces the job's bounding box so the operator can check fit before a run. Makes the tool safe first (pen up / laser off / Z retract, from the shared pure `toolSafeLines` helper in core mirroring the generator), then traces the four corners with absolute GRBL jog moves (`$J=G90`) at a bounded feed (`min(500, maxFeed)`), not `G0` rapids. Bounds parsed from the sent G-code (`parseGCode`). Reuses the validated `send_line` (no new Rust command). The originally-paired 9-point work-origin picker is deferred back to the backlog                                                                                    | `G0` rapids for the frame; baking origin/frame into the generated G-code; shipping the work-origin picker in the same task | Jog moves are feed-controlled, stoppable, and modeless (never alter the machine's G90/G91 state) — the same safety rationale as the manual jog (D-17); parsing the sent G-code frames hand-edited G-code too; owner scoped the task to Frame Box only (2026-12-31)                          |
| -    | Character-counting streaming                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Send and wait for `ok`                                                                                                     | GRBL's recommended fast method                                                                                                                                                                                                                                                              |
| -    | Profiles as JSON files                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | SQLite                                                                                                                     | Easy to share and back up                                                                                                                                                                                                                                                                   |

## 9. Risks and open questions

1. ~~Potrace (best M2 tracer) is GPL: decide the licence before M2, or use imagetracerjs (public domain).~~ Decided 2026-12-24 (D-14): imagetracerjs, to keep AltMachine's own licence unconstrained. R-10 (image to vector) is scoped as its own M2 task when picked up; R-11/R-12 don't depend on this and start now.
2. Machines can cause harm: checks are mandatory, stop is one click and a shortcut, and docs say checks don't replace machine safeguards.
3. Pen control differs by firmware (servo forks vs Z axis): profile setting plus a pen up/down test before a job.
4. Playwright can't drive the Tauri window: e2e runs on the web UI with the backend mocked.
5. Unsigned installers trigger SmartScreen until code signing is added (backlog).
6. Windows serial drivers (CH340 etc.) vary; Linux needs the user in the `dialout` group. The Send panel shows hints.
