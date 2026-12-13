/**
 * Pure snapshot-history logic for the 2D editor (D-08). Kept free of React so it can be unit
 * tested directly; useEditHistory wraps it with useState.
 */
import { hashDocument, type Document } from "@altmachine/core";

export interface HistoryState {
  past: Document[];
  present: Document;
  future: Document[];
  /** The document the history started from; restored on discard and used for the dirty check. */
  baseline: Document;
  baselineHash: string;
}

/** Hard cap on retained snapshots so a long session cannot grow memory without bound. */
export const MAX_HISTORY = 100;

export function initHistory(doc: Document): HistoryState {
  return { past: [], present: doc, future: [], baseline: doc, baselineHash: hashDocument(doc) };
}

/** Push a new present, clearing redo. A no-op commit (same hash) returns the state unchanged. */
export function commit(state: HistoryState, next: Document): HistoryState {
  if (hashDocument(next) === hashDocument(state.present)) return state;
  const past = [...state.past, state.present];
  if (past.length > MAX_HISTORY) past.shift();
  return { ...state, past, present: next, future: [] };
}

export function undo(state: HistoryState): HistoryState {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    ...state,
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
  };
}

export function redo(state: HistoryState): HistoryState {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  return {
    ...state,
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
  };
}

export function isDirty(state: HistoryState): boolean {
  return hashDocument(state.present) !== state.baselineHash;
}
