import { useEffect, useRef } from "react";
import paper from "paper";
import type { Document, Path, Segment } from "@altmachine/core";
import "../canvas.css";

export interface EditCanvasProps {
  document: Document;
  selectedIds: ReadonlySet<string>;
  /** Toggle/replace selection for a path. `additive` is true when Shift/Ctrl is held. */
  onSelect: (id: string, additive: boolean) => void;
  /** Click on empty canvas clears the selection. */
  onClearSelection: () => void;
  /** Arrow-key nudge of the selection, in mm (screen up = negative y). */
  onNudge: (dx: number, dy: number) => void;
  /** Delete/Backspace removes the selection. */
  onDeleteKey: () => void;
}

/**
 * Resolve a design-token colour to a Paper.js Color so the canvas tracks the palette. Falls back
 * to a neutral grey (built numerically, not as a colour literal) only if the token is unavailable
 * — which does not happen in the running app, where tokens.css is always loaded.
 */
function tokenColor(scope: paper.PaperScope, name: string): paper.Color {
  const value =
    typeof globalThis.document === "undefined"
      ? ""
      : getComputedStyle(globalThis.document.documentElement).getPropertyValue(name).trim();
  return value ? new scope.Color(value) : new scope.Color(0.4, 0.4, 0.4);
}

/** Build a Paper path for one document path and tag it with the document id for hit-testing. */
function toPaperPath(scope: paper.PaperScope, path: Path): paper.Path {
  const p = new scope.Path();
  for (const segment of path.segments as Segment[]) {
    if (segment.type === "move") p.moveTo(new scope.Point(segment.x, segment.y));
    else if (segment.type === "line") p.lineTo(new scope.Point(segment.x, segment.y));
    else
      p.cubicCurveTo(
        new scope.Point(segment.x1, segment.y1),
        new scope.Point(segment.x2, segment.y2),
        new scope.Point(segment.x, segment.y),
      );
  }
  p.name = path.id;
  return p;
}

/**
 * Edit-mode canvas (C-04): renders the document, highlights the selected paths with a dashed
 * bounding box, and emits selection/nudge/delete intents. The container applies the pure
 * transforms and commits them to history; this component only draws and reports input.
 */
export function EditCanvas({
  document,
  selectedIds,
  onSelect,
  onClearSelection,
  onNudge,
  onDeleteKey,
}: EditCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Preserve pan/zoom across edits (the document identity changes on every commit).
  const viewRef = useRef<{ cx: number; cy: number; zoom: number } | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const canvas = canvasRef.current;
    const scope = new paper.PaperScope();
    scope.setup(canvas);
    // No `scope.project.clear()` in this effect's cleanup below: in React StrictMode (dev only),
    // the effect runs, cleans up, then runs again on the same canvas before the first paint — the
    // stale first scope's deferred clear repainted the canvas blank *after* the second scope had
    // already drawn into it, leaving nothing visible. Each new mount already clears its own
    // (empty) project here, so cleanup doesn't need to.
    scope.project.clear();

    // Derive stroke colours from design tokens so the canvas tracks the palette.
    const selectedColor = tokenColor(scope, "--am-color-danger");
    const unselectedColor = tokenColor(scope, "--am-color-primary");

    const group = new scope.Group();
    for (const path of document.paths) {
      const p = toPaperPath(scope, path);
      const selected = selectedIds.has(path.id);
      p.strokeColor = selected ? selectedColor : unselectedColor;
      p.strokeWidth = selected ? 0.8 : 0.5;
      // Selected paths are also dashed, so selection never relies on colour alone.
      p.dashArray = selected ? [3, 2] : [];
      p.fillColor = null;
      group.addChild(p);
    }

    // Selection bounding box (dashed) around the union of selected paths.
    const selectedItems = group.children.filter((c) => selectedIds.has(c.name ?? ""));
    if (selectedItems.length > 0) {
      let box = selectedItems[0].bounds;
      for (const item of selectedItems.slice(1)) box = box.unite(item.bounds);
      const rect = new scope.Path.Rectangle(box);
      rect.strokeColor = selectedColor;
      rect.strokeWidth = 0.3;
      rect.dashArray = [2, 2];
      rect.fillColor = null;
      group.addChild(rect);
    }

    // Fit on first mount for this canvas; otherwise restore the saved pan/zoom.
    if (viewRef.current) {
      scope.view.center = new scope.Point(viewRef.current.cx, viewRef.current.cy);
      scope.view.zoom = viewRef.current.zoom;
    } else if (group.bounds.width > 0 && group.bounds.height > 0) {
      scope.view.fitBounds(group.bounds);
      scope.view.scale(0.9);
    }
    scope.view.update();

    const handleMouseDown = (event: paper.MouseEvent & { modifiers?: { shift?: boolean } }) => {
      const hit = scope.project.hitTest(event.point, {
        stroke: true,
        fill: true,
        tolerance: 3,
      });
      const name = hit?.item?.name;
      if (name) {
        const native = event as unknown as { modifiers?: { shift?: boolean; command?: boolean } };
        const additive = Boolean(native.modifiers?.shift || native.modifiers?.command);
        onSelect(name, additive);
      } else {
        onClearSelection();
      }
    };
    scope.view.onMouseDown = handleMouseDown;

    return () => {
      viewRef.current = {
        cx: scope.view.center.x,
        cy: scope.view.center.y,
        zoom: scope.view.zoom,
      };
      // Every edit commit remounts this effect on the same canvas, each time creating a new
      // PaperScope; without disposing the old one, both the scope itself (kept alive in Paper.js's
      // global registry, along with the whole document's path/style tree it still references) and
      // its view's DOM/window event listeners would leak indefinitely. `scope.remove()` is pure
      // registry bookkeeping (confirmed by reading Paper.js 0.17.0's source: `Project` extends
      // `PaperScopeItem`, whose `remove()` has no `_changed()`/redraw side effect at all) — safe to
      // call here, unlike removing *items* from a project, which does trigger a redraw.
      scope.remove();
    };
  }, [document, selectedIds, onSelect, onClearSelection]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    const step = e.shiftKey ? 10 : 1;
    switch (e.key) {
      case "ArrowUp":
        onNudge(0, -step);
        e.preventDefault();
        break;
      case "ArrowDown":
        onNudge(0, step);
        e.preventDefault();
        break;
      case "ArrowLeft":
        onNudge(-step, 0);
        e.preventDefault();
        break;
      case "ArrowRight":
        onNudge(step, 0);
        e.preventDefault();
        break;
      case "Delete":
      case "Backspace":
        onDeleteKey();
        e.preventDefault();
        break;
      default:
        break;
    }
  };

  return (
    <div className="workspace-canvas">
      <canvas
        ref={canvasRef}
        className="workspace-canvas__element"
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={handleKeyDown}
        tabIndex={0}
        aria-label="Edit canvas — click a path to select (Shift-click to add), arrow keys move the selection, Delete removes it"
      />
    </div>
  );
}
