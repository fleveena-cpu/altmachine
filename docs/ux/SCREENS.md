# Screens

Confirmed at Gate A on 2026-12-12 (D-03). One window: S-01 is the screen; S-02 to S-05 are panels inside it.
Every screen implements all states below. Supported sizes: 1366x768 and 1920x1080 (desktop monitors).
Low-fidelity layout only; visual polish waits for M3.

## S-01 Workspace

Purpose: owns the full flow for a single loaded object.
Layout (T-18): the canvas fills the window by default — no side panel, no fixed toolbar row. Two
small floating control clusters sit over the canvas: top-left (Open, View/Edit toggle, dimension
toggle in View mode), top-right (default machine profile's name, "Send to {profile}", the Settings
gear icon). A side drawer (Settings or Send, mutually exclusive) can be opened over the right edge
of the canvas; the canvas returns to full width when neither is open.
Actions: open file, toggle View/Edit, toggle dimensions, pan, zoom, fit; in Edit: select, move, scale, rotate, delete, undo, redo.
States:

- Empty: "Open a drawing to start" with the Open button (walking skeleton shows this).
- Loading: progress and Cancel while the importer runs.
- View: drawing visible, bounds in the status bar; dimension toggle on shows width and height in mm.
- Edit: selection handles on the same geometry; bounds update live.
- Import error: message with the reason (unsupported, too large, malformed) and the empty state kept.
- Unsaved changes: leaving or opening another file asks to keep or discard edits.
  Tasks: T-01 (empty), T-06 (open, loading, view, error), T-07 (edit, unsaved changes).

Settings and Send are two mutually-exclusive drawers reached from the floating toolbar (T-18), not
always-visible tabs (superseding T-14). "Send to {profile}" only opens the Send drawer once a
machine profile exists; with none yet, the button reads "Set up profile" and opens Settings instead
(G-code also needs a process profile, so the drawer shows its own "no profile yet" state if one is
deleted while the drawer is already open — see S-03/S-04). The Send drawer, once opened, is never
removed from the page — only hidden — for the rest of the session, so a running job or unsent G-code
edits survive closing it, reopening it, or opening Settings instead.

## S-02 Profiles panel

Purpose: machine and process profiles.
States: no profiles (guided first profile), list, editing, validation error (field-level messages).
The process-profile section shown depends on the selected machine's type: Plotter shows pen
control + draw/travel feed; Laser (T-22) shows cut power (%) + cut/travel feed; CNC (T-23) shows
spindle speed (RPM), retract height, cut depth, and plunge/cut/travel feed. Machine type is only
choosable when creating a new machine profile (changing an existing one's type would orphan its
process profiles).
Reached via the Settings drawer (gear icon, T-18), stacked above Diagnostics (S-05).
Tasks: T-08, T-18, T-22, T-23.

## S-03 G-code panel

Purpose: generate, edit and preview G-code.
States: no profile yet, not generated, generating, generated, edited (re-check pending), warnings, blocking error.
The preview includes a playback scrubber (T-25): dragging it shows moves up to that point normally
and later moves dimmed, with a marker at the simulated tool-head position; Play advances it
automatically. Defaults to the full path (matching the preview's pre-T-25 always-fully-drawn state).
Reached via the Send drawer (the "Send to {profile}" button, T-18); G-code is step 1 of the drawer,
Send (S-04) is step 2. The "no profile yet" state is unreachable from a fresh app (the entry button
redirects to Settings instead); it's still shown if the active process profile is deleted while the
drawer is already open.
Tasks: T-10, T-18, T-22, T-23, T-25.

## S-04 Send panel

Purpose: connect to the machine and stream, or save for SD.
States: no profile yet, no ports found (driver hint; on Linux the `dialout` hint), disconnected, connecting,
connected idle, streaming with %, on hold, alarm, done, connection lost mid-job (line reached shown).
Stop and feed hold have keyboard shortcuts and are always one click away while streaming.
The connected-idle state (only, since nothing else should share the connection) also shows a manual
jog pad (step 0.1/1/10/50 mm, XYZ direction buttons, one bounded `$J=` move per press, no
continuous jog), a work-position readout (DRO, polling GRBL's status report every second), an
MDI console (free-text command, response history) — T-24 — and a Frame Box dry-run (one button that
raises the tool, then traces the job's bounding box with bounded absolute jog moves so the operator
can check it fits the material before running it; disabled until G-code exists) — T-26.
Reached via the Send drawer (step 2, after G-code, T-18). See S-03 for the "no profile yet" state.
Tasks: T-13, T-18, T-24, T-26.

## S-05 Diagnostics

Purpose: health check, version, run ID, link to the log folder.
States: checking, OK, problem found (which check and what to do).
Reached via the Settings drawer (gear icon, T-18), stacked below Profiles (S-02).
Tasks: T-01, T-18.
