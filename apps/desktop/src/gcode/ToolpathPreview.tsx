import { useEffect, useRef, useState } from "react";
import paper from "paper";
import { Play, Pause } from "lucide-react";
import { Button, Slider } from "@altmachine/ui";
import { parseGCode, type ToolpathMove } from "@altmachine/core";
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

/** How far through the moves the scrubber is, as a 0-1 fraction (react-aria's percent formatter
 * expects a normalised fraction, not a 0-100 number). Starts at 1 (the full path drawn), the same
 * as the preview's behaviour before T-25 added the scrubber — no screen regresses. */
const FULL_PROGRESS = 1;

/** Playback advance per tick (T-25's Play button), as a fraction of the whole job. */
const PLAY_STEP = 0.015;
const PLAY_INTERVAL_MS = 60;

/** Toolpath preview (C-07): draws G1 draw moves solid and G0 travels dashed, with the work area,
 * and a playback scrubber (T-25) showing simulated tool-head position at any point in the job. */
export function ToolpathPreview({ gcode, workArea }: ToolpathPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scopeRef = useRef<paper.PaperScope | null>(null);
  const movesRef = useRef<ToolpathMove[]>([]);
  const pathItemsRef = useRef<paper.Path[]>([]);
  const markerRef = useRef<paper.Path.Circle | null>(null);

  const [progress, setProgress] = useState(FULL_PROGRESS);
  const [playing, setPlaying] = useState(false);
  const progressRef = useRef(progress);
  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  // Heavy effect: (re)creates the whole Paper.js scope and draws every move. Keyed only on the
  // gcode/work-area inputs, not on `progress` — the scrubber must never re-trigger this, since
  // recreating the scope on every drag tick would be wasteful and risks T-19/T-20's render-race
  // territory. The lightweight effect below applies the current `progress` to what's drawn here.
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
    scopeRef.current = scope;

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
    movesRef.current = moves;
    const items: paper.Path[] = [];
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
      items.push(seg);
    }
    pathItemsRef.current = items;

    const markerRadius = Math.max(workArea.width, workArea.height) * 0.01 || 1;
    const marker = new scope.Path.Circle(new scope.Point(0, 0), markerRadius);
    marker.fillColor = drawColor;
    marker.visible = false;
    group.addChild(marker);
    markerRef.current = marker;

    if (group.bounds.width > 0 && group.bounds.height > 0) {
      scope.view.fitBounds(group.bounds);
      scope.view.scale(0.9);
    }
    applyProgress(scope, moves, items, marker, progressRef.current);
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

  // Lightweight effect: reacts to `progress` alone, mutating only existing items' opacity and the
  // marker's position — never touches the PaperScope lifecycle, so it's cheap on every drag/Play
  // tick (confirmed safe: T-19/T-20's render-race issues were specifically about scope creation/
  // teardown timing, not about mutating an already-drawn item's properties).
  useEffect(() => {
    const scope = scopeRef.current;
    if (!scope) return;
    applyProgress(scope, movesRef.current, pathItemsRef.current, markerRef.current, progress);
    scope.view.update();
  }, [progress]);

  // Play/Pause: advances progress on an interval, wrapping back to the start at the end.
  useEffect(() => {
    if (!playing) return;
    const interval = setInterval(() => {
      setProgress((p) => (p >= FULL_PROGRESS ? 0 : Math.min(FULL_PROGRESS, p + PLAY_STEP)));
    }, PLAY_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [playing]);

  return (
    <div className="toolpath-preview">
      <div className="workspace-canvas">
        <canvas
          ref={canvasRef}
          className="workspace-canvas__element"
          aria-label="Toolpath preview: solid lines are drawing moves, dashed lines are rapid travel"
        />
      </div>
      <div className="toolpath-scrubber">
        <Button
          icon={playing ? Pause : Play}
          onPress={() => setPlaying((p) => !p)}
          aria-label={playing ? "Pause toolpath playback" : "Play toolpath playback"}
        >
          {playing ? "Pause" : "Play"}
        </Button>
        <Slider
          label="Playback position"
          minValue={0}
          maxValue={1}
          step={0.01}
          value={progress}
          onChange={(value) => {
            setPlaying(false);
            setProgress(value as number);
          }}
          formatOptions={{ style: "percent", maximumFractionDigits: 0 }}
        />
      </div>
    </div>
  );
}

/** Apply a 0-1 playback position to already-drawn items: full opacity up to the cutoff move,
 * dimmed after it, and the marker placed at the simulated tool-head position. Pure mutation of
 * existing Paper.js items — never creates or removes any. */
function applyProgress(
  scope: paper.PaperScope,
  moves: ToolpathMove[],
  items: paper.Path[],
  marker: paper.Path.Circle | null,
  progress: number,
): void {
  if (items.length === 0) return;
  const cutoff = Math.round(progress * moves.length);
  items.forEach((item, i) => {
    item.opacity = i < cutoff ? 1 : 0.25;
  });
  if (marker) {
    if (cutoff > 0 && cutoff <= moves.length) {
      const last = moves[cutoff - 1];
      marker.position = new scope.Point(last.to.x, last.to.y);
      marker.visible = true;
    } else {
      marker.visible = false;
    }
  }
}
