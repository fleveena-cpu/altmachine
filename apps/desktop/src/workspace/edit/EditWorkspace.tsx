import { useCallback, useMemo, useState } from "react";
import {
  computeBounds,
  deletePaths,
  rotatePaths,
  scalePaths,
  translatePaths,
  type Document,
} from "@altmachine/core";
import { EditCanvas } from "./EditCanvas";
import { EditToolbar } from "./EditToolbar";
import styles from "./edit.module.css";

export interface EditWorkspaceProps {
  /** Current document (owned by Workspace via the edit history). */
  document: Document;
  /** Commit a new document to history after a transform. */
  onCommit: (next: Document) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

/** Centre of the selection's bounds, used as the origin for scale and rotate. */
function selectionOrigin(doc: Document, ids: ReadonlySet<string>): { x: number; y: number } {
  const subset: Document = { ...doc, paths: doc.paths.filter((p) => ids.has(p.id)) };
  const b = computeBounds(subset);
  if (!b) return { x: 0, y: 0 };
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
}

/**
 * Edit-mode container (C-04): owns the path selection, applies the pure core transforms to the
 * selection and commits each result to history. On entry every path is selected so the operations
 * are immediately usable (and reachable without canvas pointer input).
 */
export function EditWorkspace({
  document,
  onCommit,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: EditWorkspaceProps) {
  const allIds = useMemo(() => document.paths.map((p) => p.id), [document]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set(allIds));

  // Drop ids that no longer exist (e.g. after a delete) from the selection.
  const liveSelection = useMemo(() => {
    const present = new Set(allIds);
    const next = new Set<string>();
    for (const id of selectedIds) if (present.has(id)) next.add(id);
    return next;
  }, [selectedIds, allIds]);

  const selectAll = useCallback(() => setSelectedIds(new Set(allIds)), [allIds]);
  const deselect = useCallback(() => setSelectedIds(new Set()), []);

  const select = useCallback((id: string, additive: boolean) => {
    setSelectedIds((prev) => {
      if (!additive) return new Set([id]);
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const nudge = useCallback(
    (dx: number, dy: number) => {
      if (liveSelection.size === 0) return;
      onCommit(translatePaths(document, liveSelection, dx, dy));
    },
    [document, liveSelection, onCommit],
  );

  const scale = useCallback(
    (factor: number) => {
      if (liveSelection.size === 0) return;
      const origin = selectionOrigin(document, liveSelection);
      onCommit(scalePaths(document, liveSelection, factor, factor, origin));
    },
    [document, liveSelection, onCommit],
  );

  const rotate = useCallback(
    (degrees: number) => {
      if (liveSelection.size === 0) return;
      const origin = selectionOrigin(document, liveSelection);
      onCommit(rotatePaths(document, liveSelection, degrees, origin));
    },
    [document, liveSelection, onCommit],
  );

  const remove = useCallback(() => {
    if (liveSelection.size === 0) return;
    onCommit(deletePaths(document, liveSelection));
  }, [document, liveSelection, onCommit]);

  return (
    <div className={styles.container}>
      <EditToolbar
        selectionCount={liveSelection.size}
        totalCount={document.paths.length}
        canUndo={canUndo}
        canRedo={canRedo}
        onSelectAll={selectAll}
        onDeselect={deselect}
        onNudge={nudge}
        onScale={scale}
        onRotate={rotate}
        onDelete={remove}
        onUndo={onUndo}
        onRedo={onRedo}
      />
      <div className={styles.canvasArea}>
        <EditCanvas
          document={document}
          selectedIds={liveSelection}
          onSelect={select}
          onClearSelection={deselect}
          onNudge={nudge}
          onDeleteKey={remove}
        />
      </div>
    </div>
  );
}
