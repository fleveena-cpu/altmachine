import { useEffect, useRef } from "react";
import paper from "paper";
import type { Document, DocumentBounds } from "@altmachine/core";
import { computeBounds } from "@altmachine/core";
import "./canvas.css";

export interface WorkspaceCanvasProps {
  document: Document;
  showDimensions: boolean;
}

/**
 * Canvas component for viewing and editing the document using Paper.js.
 * Renders paths, bounds, and dimension overlay.
 * Implements pan, zoom, fit keyboard shortcuts.
 */
export function WorkspaceCanvas({ document, showDimensions }: WorkspaceCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paperScopeRef = useRef<typeof paper | null>(null);
  const viewRef = useRef<paper.View | null>(null);
  const pathGroupRef = useRef<paper.Group | null>(null);
  const dimensionGroupRef = useRef<paper.Group | null>(null);

  // Initialize Paper.js and render the document
  useEffect(() => {
    if (!canvasRef.current) return;

    const canvas = canvasRef.current;
    const scope = new paper.PaperScope();
    scope.setup(canvas);
    paperScopeRef.current = scope;
    viewRef.current = scope.view;

    // Clear existing items
    scope.project.clear();

    // Create groups for paths and dimensions
    const pathGroup = new scope.Group();
    pathGroupRef.current = pathGroup;

    const dimensionGroup = new scope.Group();
    dimensionGroupRef.current = dimensionGroup;

    // Render paths from document
    renderPaths(scope, document, pathGroup);

    // Get bounds and render bounds indicator
    const bounds = computeBounds(document);
    if (bounds) {
      renderBounds(scope, bounds, pathGroup);
      renderDimensions(scope, bounds, dimensionGroup, false);
    }

    // Fit to view
    if (pathGroup.bounds.width > 0 && pathGroup.bounds.height > 0) {
      scope.view.fitBounds(pathGroup.bounds);
      // Add margin by scaling view slightly
      scope.view.scale(0.9);
    }
    scope.view.update();

    // Handle keyboard shortcuts (scoped to canvas focus)
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((globalThis.document as unknown as { activeElement: Element }).activeElement === canvas) {
        handleKeyboardShortcuts(e, scope);
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      // Every document change remounts this effect on the same canvas, each time creating a new
      // PaperScope; without disposing the old one, both the scope itself (kept alive in Paper.js's
      // global registry, along with the whole document's path/style tree it still references) and
      // its view's DOM/window event listeners would leak indefinitely. `scope.remove()` is pure
      // registry bookkeeping (confirmed by reading Paper.js 0.17.0's source: `Project` extends
      // `PaperScopeItem`, whose `remove()` has no `_changed()`/redraw side effect at all) — safe to
      // call here, unlike removing *items* from a project, which does trigger a redraw.
      scope.remove();
    };
  }, [document]);

  // Update dimension visibility
  useEffect(() => {
    if (!dimensionGroupRef.current) return;
    if (showDimensions) {
      dimensionGroupRef.current.visible = true;
    } else {
      dimensionGroupRef.current.visible = false;
    }
  }, [showDimensions]);

  return (
    <div className="workspace-canvas">
      <canvas
        ref={canvasRef}
        className="workspace-canvas__element"
        onContextMenu={(e) => e.preventDefault()}
        tabIndex={0}
        aria-label="Drawing canvas - use arrow keys to pan, +/- to zoom, F to fit"
      />
    </div>
  );
}

/**
 * Render document paths as Paper.js path objects.
 */
function renderPaths(scope: paper.PaperScope, document: Document, group: paper.Group) {
  for (const path of document.paths) {
    let paperPath = new scope.Path();
    let isFirstMove = true;

    for (const segment of path.segments) {
      switch (segment.type) {
        case "move":
          if (!isFirstMove) {
            paperPath.closed = true;
            if (paperPath.segments.length > 0) {
              group.addChild(paperPath);
              paperPath.strokeColor = new scope.Color(0, 0.5, 1);
              paperPath.fillColor = null;
              paperPath.strokeWidth = 0.5;
            }
            paperPath = new scope.Path();
          }
          paperPath.moveTo(new scope.Point(segment.x, segment.y));
          isFirstMove = false;
          break;

        case "line":
          paperPath.lineTo(new scope.Point(segment.x, segment.y));
          break;

        case "cubic":
          paperPath.cubicCurveTo(
            new scope.Point(segment.x1, segment.y1),
            new scope.Point(segment.x2, segment.y2),
            new scope.Point(segment.x, segment.y),
          );
          break;
      }
    }

    if (paperPath.segments.length > 0) {
      group.addChild(paperPath);
      paperPath.strokeColor = new scope.Color(0, 0.5, 1); // Blue strokes
      paperPath.fillColor = null;
      paperPath.strokeWidth = 0.5;
    }
  }
}

/**
 * Render bounds rectangle as a dashed outline.
 */
function renderBounds(scope: paper.PaperScope, bounds: DocumentBounds, group: paper.Group) {
  const rect = new scope.Path.Rectangle(
    new scope.Point(bounds.minX, bounds.minY),
    new scope.Point(bounds.maxX, bounds.maxY),
  );
  rect.strokeColor = new scope.Color(0.5); // Gray outline
  rect.fillColor = null;
  rect.strokeWidth = 0.3;
  rect.dashArray = [2, 2];
  group.addChild(rect);
}

/**
 * Render dimension lines and labels showing width and height.
 */
function renderDimensions(
  scope: paper.PaperScope,
  bounds: DocumentBounds,
  group: paper.Group,
  visible: boolean,
) {
  group.visible = visible;

  const padding = 5; // mm space outside bounds for dimension labels
  const labelHeight = 2; // mm approximate height of text

  // Width dimension (bottom)
  const widthLineStart = new scope.Point(bounds.minX, bounds.maxY + padding);
  const widthLineEnd = new scope.Point(bounds.maxX, bounds.maxY + padding);
  const widthLine = new scope.Path.Line(widthLineStart, widthLineEnd);
  widthLine.strokeColor = new scope.Color(0.7, 0.7, 0.7); // Light gray
  widthLine.strokeWidth = 0.2;
  group.addChild(widthLine);

  // Width label
  const widthText = new scope.PointText(
    new scope.Point((bounds.minX + bounds.maxX) / 2, bounds.maxY + padding + labelHeight),
  );
  widthText.content = `${bounds.width.toFixed(1)} mm`;
  widthText.fontSize = 1.5;
  widthText.fillColor = new scope.Color(0.7);
  widthText.justification = "center";
  group.addChild(widthText);

  // Height dimension (right)
  const heightLineStart = new scope.Point(bounds.maxX + padding, bounds.minY);
  const heightLineEnd = new scope.Point(bounds.maxX + padding, bounds.maxY);
  const heightLine = new scope.Path.Line(heightLineStart, heightLineEnd);
  heightLine.strokeColor = new scope.Color(0.7, 0.7, 0.7); // Light gray
  heightLine.strokeWidth = 0.2;
  group.addChild(heightLine);

  // Height label (vertical text)
  const heightText = new scope.PointText(
    new scope.Point(bounds.maxX + padding + 1.5, (bounds.minY + bounds.maxY) / 2),
  );
  heightText.content = `${bounds.height.toFixed(1)} mm`;
  heightText.fontSize = 1.5;
  heightText.fillColor = new scope.Color(0.7);
  heightText.justification = "center";
  heightText.rotation = -90;
  group.addChild(heightText);
}

/**
 * Handle keyboard shortcuts: arrows for pan, +/- for zoom, F for fit.
 */
function handleKeyboardShortcuts(e: KeyboardEvent, scope: paper.PaperScope) {
  const panStep = 10; // mm per arrow key press
  const zoomStep = 1.2;

  switch (e.key.toLowerCase()) {
    case "arrowup":
      scope.view.scrollBy(new scope.Point(0, -panStep));
      e.preventDefault();
      break;

    case "arrowdown":
      scope.view.scrollBy(new scope.Point(0, panStep));
      e.preventDefault();
      break;

    case "arrowleft":
      scope.view.scrollBy(new scope.Point(-panStep, 0));
      e.preventDefault();
      break;

    case "arrowright":
      scope.view.scrollBy(new scope.Point(panStep, 0));
      e.preventDefault();
      break;

    case "+":
    case "=":
      scope.view.scale(zoomStep, scope.view.center);
      e.preventDefault();
      break;

    case "-":
      scope.view.scale(1 / zoomStep, scope.view.center);
      e.preventDefault();
      break;

    case "f":
      // Fit to bounds
      if (scope.project.activeLayer.children.length > 0) {
        const bounds = scope.project.activeLayer.bounds;
        if (bounds.width > 0 && bounds.height > 0) {
          scope.view.fitBounds(bounds);
          scope.view.scale(0.9);
        }
      }
      e.preventDefault();
      break;

    default:
      break;
  }

  scope.view.update();
}
