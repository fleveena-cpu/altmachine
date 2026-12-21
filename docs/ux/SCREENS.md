# Screens

Confirmed at Gate A on 2026-12-12 (D-03). One window: S-01 is the screen; S-02 to S-05 are panels inside it.
Every screen implements all states below. Supported sizes: 1366x768 and 1920x1080 (desktop monitors).
Low-fidelity layout only; visual polish waits for M3.

## S-01 Workspace

Purpose: owns the full flow for a single loaded object.
Layout: header (title, View/Edit toggle, dimension toggle in View mode, Open), canvas (main), side panel (S-02..S-05 tabs), status bar.
Actions: open file, toggle View/Edit, toggle dimensions, pan, zoom, fit; in Edit: select, move, scale, rotate, delete, undo, redo.
States:

- Empty: "Open a drawing to start" with the Open button (walking skeleton shows this).
- Loading: progress and Cancel while the importer runs.
- View: drawing visible, bounds in the status bar; dimension toggle on shows width and height in mm.
- Edit: selection handles on the same geometry; bounds update live.
- Import error: message with the reason (unsupported, too large, malformed) and the empty state kept.
- Unsaved changes: leaving or opening another file asks to keep or discard edits.
  Tasks: T-01 (empty), T-06 (open, loading, view, error), T-07 (edit, unsaved changes).

The S-02..S-05 tabs are freely navigable at any point once a drawing is open (T-14); G-code and Send each
require a machine profile (and G-code also a process profile) first, and show a "no profile picked yet" state
with a link back to Profiles until one is chosen. Switching tabs never discards work in progress: a running
job or unsent G-code edits survive switching away and back (T-14).

## S-02 Profiles panel

Purpose: machine and process profiles.
States: no profiles (guided first profile), list, editing, validation error (field-level messages).
Tasks: T-08.

## S-03 G-code panel

Purpose: generate, edit and preview G-code.
States: no profile picked yet (T-14), not generated, generating, generated, edited (re-check pending), warnings, blocking error.
Tasks: T-10, T-14.

## S-04 Send panel

Purpose: connect to the machine and stream, or save for SD.
States: no profile picked yet (T-14), no ports found (driver hint; on Linux the `dialout` hint), disconnected, connecting,
connected idle, streaming with %, on hold, alarm, done, connection lost mid-job (line reached shown).
Stop and feed hold have keyboard shortcuts and are always one click away while streaming.
Tasks: T-13, T-14.

## S-05 Diagnostics

Purpose: health check, version, run ID, link to the log folder.
States: checking, OK, problem found (which check and what to do).
Tasks: T-01.
