# User flows

Confirmed at Gate A on 2026-12-12 (D-03). A change to a flow updates this file in the same PR.

## Core journey (M1): open -> view/edit -> plotter G-code -> edit -> send

```mermaid
flowchart LR
  A[Open SVG/DXF] --> B[View: pan, zoom, dimensions]
  A -->|invalid file| AE[Import error, stay on empty workspace]
  B <--> C[Edit: transform paths]
  B --> D[Pick machine + process profile]
  D -->|no profiles| DP[Guided first profile]
  DP --> D
  D --> E[Generate G-code]
  E -->|blocking check fails| EE[Show error + what to fix]
  E --> F[Edit G-code + preview]
  F --> G{Output}
  G --> H[Send USB / network]
  G --> I[Save for SD card]
  H -->|alarm / lost connection| HE[Stop, show line reached and next step]
```

1. The operator opens one SVG or DXF file (S-01). Units are converted to mm; bounds are shown.
2. In View mode they pan and zoom, and can turn on the 2D dimension toggle (width and height in mm).
3. They switch to Edit mode on the same geometry and bounds: select, move, scale, rotate, delete, undo/redo.
4. They pick a machine profile and a plotter process profile (S-02, inside the Settings drawer, T-18). With none yet, a guided first profile appears.
5. They generate G-code (S-03). Checks: pen up at start, before every travel and at the end; inside the work area.
6. They edit the G-code if needed; edits re-run the checks; warnings show before sending.
7. They send over USB serial or the network with progress, hold, resume and stop (S-04), or save a file for an SD card.

Settings and Send are two mutually-exclusive drawers over the canvas's right edge (T-18), not
always-visible tabs — superseding T-14's tab strip. The canvas is edge-to-edge when neither is open.
"Send to {profile}" only opens the Send drawer once a machine profile exists; with none yet, the
button reads "Set up profile" and opens Settings instead, so the operator is never shown a raw
"no profile" error screen from a fresh app. The Send drawer, once opened, is never removed from the
page — only hidden — for the rest of the session, so closing it, reopening it, or opening Settings
instead (to check Diagnostics mid-job, say) never interrupts a running send or discards unsent
G-code edits.
