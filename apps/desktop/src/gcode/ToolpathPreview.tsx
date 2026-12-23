import { useEffect, useRef } from "react";
import paper from "paper";
import { parseGCode } from "@altmachine/core";
import "../workspace/canvas.css";

export interface ToolpathPreviewProps {
  gcode: string;
  /** Work area in mm, drawn as a reference rectangle. */
  workArea: { width: number; height: number };
}

function tokenColor(scope: paper.PaperScope, name: string, fallbackGrey: number): paper.Color {
  const value =
    typeof globalThis.document === "undefined"
      ? ""
      : getComputedStyle(globalThis.document.documentElement).getPropertyValue(name).trim();
  return value ? new scope.Color(value) : new scope.Color(fallbackGrey);
}

/** Toolpath preview (C-07): draws G1 draw moves solid and G0 travels dashed, with the work area. */
export function ToolpathPreview({ gcode, workArea }: ToolpathPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const scope = new paper.PaperScope();
    scope.setup(canvasRef.current);
    // No `scope.project.clear()` in this effect's cleanup: in React StrictMode (dev only), the
    // effect runs, cleans up, then runs again on the same canvas before the first paint — the
    // stale first scope's deferred clear repainted the canvas blank *after* the second scope had
    // already drawn into it, leaving nothing visible. Each new mount already clears its own
    // (empty) project below, so cleanup doesn't need to.
    scope.project.clear();

    const drawColor = tokenColor(scope, "--am-color-primary", 0.2);
    const travelColor = tokenColor(scope, "--am-color-text-muted", 0.6);
    const areaColor = tokenColor(scope, "--am-color-border", 0.7);

    const group = new scope.Group();

    // Work-area rectangle (origin at top-left, y down to match the document model).
    const area = new scope.Path.Rectangle(
      new scope.Point(0, 0),
      new scope.Point(workArea.width, workArea.height),
    );
    area.strokeColor = areaColor;
    area.strokeWidth = 0.3;
    area.dashArray = [1, 1];
    area.fillColor = null;
    group.addChild(area);

    const { moves } = parseGCode(gcode);
    for (const move of moves) {
      const seg = new scope.Path.Line(
        new scope.Point(move.from.x, move.from.y),
        new scope.Point(move.to.x, move.to.y),
      );
      if (move.kind === "draw") {
        seg.strokeColor = drawColor;
        seg.strokeWidth = 0.6;
      } else {
        seg.strokeColor = travelColor;
        seg.strokeWidth = 0.3;
        seg.dashArray = [1.5, 1.5];
      }
      group.addChild(seg);
    }

    if (group.bounds.width > 0 && group.bounds.height > 0) {
      scope.view.fitBounds(group.bounds);
      scope.view.scale(0.9);
    }
    scope.view.update();

    // Every re-check/edit remounts this effect on the same canvas, each time creating a new
    // PaperScope; without disposing the old one, both the scope itself (kept alive in Paper.js's
    // global registry, along with the whole toolpath's path tree it still references) and its
    // view's DOM/window event listeners would leak indefinitely. `scope.remove()` is pure registry
    // bookkeeping (confirmed by reading Paper.js 0.17.0's source: `Project` extends
    // `PaperScopeItem`, whose `remove()` has no `_changed()`/redraw side effect at all) — safe to
    // call here, unlike removing *items* from a project, which does trigger a redraw.
    return () => scope.remove();
  }, [gcode, workArea.width, workArea.height]);

  return (
    <div className="workspace-canvas">
      <canvas
        ref={canvasRef}
        className="workspace-canvas__element"
        aria-label="Toolpath preview: solid lines are drawing moves, dashed lines are rapid travel"
      />
    </div>
  );
}
