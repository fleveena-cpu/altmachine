import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
} from "lucide-react";
import { Button } from "@altmachine/ui";
import styles from "./edit.module.css";

export interface EditToolbarProps {
  selectionCount: number;
  totalCount: number;
  canUndo: boolean;
  canRedo: boolean;
  onSelectAll: () => void;
  onDeselect: () => void;
  onNudge: (dx: number, dy: number) => void;
  onScale: (factor: number) => void;
  onRotate: (degrees: number) => void;
  onDelete: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

/** Edit-mode operations (C-04). All actions are buttons so every edit is keyboard-reachable. */
export function EditToolbar({
  selectionCount,
  totalCount,
  canUndo,
  canRedo,
  onSelectAll,
  onDeselect,
  onNudge,
  onScale,
  onRotate,
  onDelete,
  onUndo,
  onRedo,
}: EditToolbarProps) {
  const hasSelection = selectionCount > 0;
  return (
    <div className={styles.toolbar} role="toolbar" aria-label="Edit operations">
      <span className={styles.count} aria-live="polite">
        {selectionCount} of {totalCount} selected
      </span>

      <Button onPress={onSelectAll} isDisabled={totalCount === 0}>
        Select all
      </Button>
      <Button onPress={onDeselect} isDisabled={!hasSelection}>
        Deselect
      </Button>

      <span className={styles.group} aria-hidden>
        |
      </span>

      <Button
        icon={ArrowLeft}
        onPress={() => onNudge(-1, 0)}
        isDisabled={!hasSelection}
        aria-label="Move left 1 mm"
      />
      <Button
        icon={ArrowRight}
        onPress={() => onNudge(1, 0)}
        isDisabled={!hasSelection}
        aria-label="Move right 1 mm"
      />
      <Button
        icon={ArrowUp}
        onPress={() => onNudge(0, -1)}
        isDisabled={!hasSelection}
        aria-label="Move up 1 mm"
      />
      <Button
        icon={ArrowDown}
        onPress={() => onNudge(0, 1)}
        isDisabled={!hasSelection}
        aria-label="Move down 1 mm"
      />

      <Button
        icon={Plus}
        onPress={() => onScale(1.1)}
        isDisabled={!hasSelection}
        aria-label="Scale up 10%"
      >
        Scale
      </Button>
      <Button
        icon={Minus}
        onPress={() => onScale(0.9)}
        isDisabled={!hasSelection}
        aria-label="Scale down 10%"
      >
        Scale
      </Button>
      <Button
        icon={RotateCcw}
        onPress={() => onRotate(-15)}
        isDisabled={!hasSelection}
        aria-label="Rotate 15 degrees counter-clockwise"
      >
        Rotate
      </Button>
      <Button
        icon={RotateCw}
        onPress={() => onRotate(15)}
        isDisabled={!hasSelection}
        aria-label="Rotate 15 degrees clockwise"
      >
        Rotate
      </Button>
      <Button onPress={onDelete} isDisabled={!hasSelection}>
        Delete
      </Button>

      <span className={styles.group} aria-hidden>
        |
      </span>

      <Button onPress={onUndo} isDisabled={!canUndo}>
        Undo
      </Button>
      <Button onPress={onRedo} isDisabled={!canRedo}>
        Redo
      </Button>
    </div>
  );
}
