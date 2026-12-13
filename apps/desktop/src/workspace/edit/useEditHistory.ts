import { useCallback, useState } from "react";
import type { Document } from "@altmachine/core";
import {
  commit as commitState,
  initHistory,
  isDirty as computeDirty,
  redo as redoState,
  undo as undoState,
  type HistoryState,
} from "./history";

/** Bounded snapshot history for the 2D editor (D-08): undo/redo over whole Documents. */
export interface EditHistory {
  present: Document;
  /** The document the history started from; restore it to discard edits. */
  baseline: Document;
  canUndo: boolean;
  canRedo: boolean;
  /** True when the present differs from the baseline the history started from. */
  isDirty: boolean;
  /** Push a new document as the present, clearing the redo stack. No-op if it equals the present. */
  commit: (next: Document) => void;
  undo: () => void;
  redo: () => void;
  /** Replace the baseline and clear history (e.g. after loading a new file or discarding edits). */
  reset: (doc: Document) => void;
}

export function useEditHistory(initial: Document): EditHistory {
  const [state, setState] = useState<HistoryState>(() => initHistory(initial));

  const commit = useCallback((next: Document) => setState((s) => commitState(s, next)), []);
  const undo = useCallback(() => setState((s) => undoState(s)), []);
  const redo = useCallback(() => setState((s) => redoState(s)), []);
  const reset = useCallback((doc: Document) => setState(initHistory(doc)), []);

  return {
    present: state.present,
    baseline: state.baseline,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    isDirty: computeDirty(state),
    commit,
    undo,
    redo,
    reset,
  };
}
