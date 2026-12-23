import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  AmDialog,
  Button,
  EmptyState,
  IconButton,
  ToggleGroup,
  Toast,
  ToastRegion,
} from "@altmachine/ui";
import { FolderOpen, Ruler } from "lucide-react";
import { computeBounds, importSvg, type Document, type ImportSvgError } from "@altmachine/core";
import "./workspace.css";
import { WorkspaceCanvas } from "./WorkspaceCanvas";
import { EditWorkspace } from "./edit/EditWorkspace";
import { useEditHistory } from "./edit/useEditHistory";

import type { StatusTone } from "@altmachine/ui";

type WorkspaceState = "empty" | "loading" | "view" | "error";
type Mode = "view" | "edit";

export interface WorkspaceProps {
  onStatusChange?: (status: string) => void;
  /** The loaded document (null when none), mirrored up so the Send drawer (S-03/S-04) can
   * generate from and send the same geometry this screen shows. */
  onDocumentChange?: (document: Document | null) => void;
  /** Settings/profile/send controls (T-18), owned by App.tsx — Workspace never imports
   * useProfiles. Rendered in its own floating cluster, opposite the Open/Mode/Dimensions one. */
  toolbarEnd?: ReactNode;
}

// A throwaway empty document so the history hook always has a present; it is never shown
// (the canvas only renders once a real document has loaded and state is "view").
const EMPTY_DOC: Document = { id: "none", sourceName: "", units: "mm", paths: [] };

export function Workspace({ onStatusChange, onDocumentChange, toolbarEnd }: WorkspaceProps) {
  const [state, setstate] = useState<WorkspaceState>("empty");
  const [mode, setMode] = useState<Mode>("view");
  const [error, setError] = useState<ImportSvgError | null>(null);
  const [showDimensions, setShowDimensions] = useState(false);
  const [isOpenDialogOpen, setIsOpenDialogOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [toast, setToast] = useState<{ message: string; tone: StatusTone } | null>(null);
  // Pending navigation blocked by unsaved edits: "view" (switch to view) or "open" (open a file).
  const [pendingLeave, setPendingLeave] = useState<null | "view" | "open">(null);

  const history = useEditHistory(EMPTY_DOC);
  const hasDocument = state === "view";
  const document = hasDocument ? history.present : null;

  // Update status bar whenever state, mode or document changes.
  useEffect(() => {
    if (!onStatusChange) return;
    if (state === "empty" || state === "error") {
      onStatusChange("No file loaded");
    } else if (state === "loading") {
      onStatusChange("Loading…");
    } else {
      const bounds = document ? computeBounds(document) : null;
      const dirty = history.isDirty ? " • edited" : "";
      onStatusChange(
        bounds ? `${bounds.width.toFixed(1)} × ${bounds.height.toFixed(1)} mm${dirty}` : "No paths",
      );
    }
  }, [state, document, history.isDirty, onStatusChange]);

  useEffect(() => {
    onDocumentChange?.(document);
  }, [document, onDocumentChange]);

  const loadDocument = useCallback(
    (doc: Document, name: string) => {
      history.reset(doc);
      setstate("view");
      setMode("view");
      setToast({ message: `Loaded: ${name}`, tone: "ok" });
    },
    [history],
  );

  const handleOpenFile = useCallback(
    async (file: File) => {
      if (!file.name.toLowerCase().endsWith(".svg")) {
        setToast({ message: "Only SVG files are supported (DXF coming soon)", tone: "warning" });
        return;
      }
      const MAX_FILE_SIZE = 10 * 1024 * 1024;
      if (file.size > MAX_FILE_SIZE) {
        setToast({
          message: `File is too large (${(file.size / 1024 / 1024).toFixed(1)}MB, max 10MB)`,
          tone: "warning",
        });
        return;
      }

      setstate("loading");
      setError(null);
      try {
        const content = await file.text();
        const result = importSvg({ sourceName: file.name, svgText: content });
        if (!result.ok) {
          setstate("error");
          setError(result.error);
        } else {
          loadDocument(result.document, file.name);
        }
      } catch (e) {
        setstate("error");
        setError({ code: "malformed", message: String(e) });
      }
    },
    [loadDocument],
  );

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.currentTarget.files?.[0];
      if (file) {
        handleOpenFile(file);
        setIsOpenDialogOpen(false);
      }
      // Reset so selecting the same file again still fires change.
      e.currentTarget.value = "";
    },
    [handleOpenFile],
  );

  const openFileDialog = useCallback(() => {
    setIsOpenDialogOpen(true);
    setTimeout(() => fileInputRef.current?.click(), 0);
  }, []);

  // Opening a file while there are unsaved edits asks first.
  const handleOpenClick = useCallback(() => {
    if (hasDocument && history.isDirty) setPendingLeave("open");
    else openFileDialog();
  }, [hasDocument, history.isDirty, openFileDialog]);

  // Switching View <-> Edit; leaving Edit with unsaved changes asks first.
  const handleModeChange = useCallback(
    (next: Mode) => {
      if (next === mode) return;
      if (mode === "edit" && next === "view" && history.isDirty) {
        setPendingLeave("view");
      } else {
        setMode(next);
      }
    },
    [mode, history.isDirty],
  );

  const keepEdits = useCallback(() => {
    const target = pendingLeave;
    setPendingLeave(null);
    if (target === "view") setMode("view");
    else if (target === "open") openFileDialog();
  }, [pendingLeave, openFileDialog]);

  const discardEdits = useCallback(() => {
    const target = pendingLeave;
    setPendingLeave(null);
    history.reset(history.baseline);
    if (target === "view") setMode("view");
    else if (target === "open") openFileDialog();
  }, [pendingLeave, history, openFileDialog]);

  return (
    <>
      <div className="workspace">
        <div className="workspace__toolbar">
          <IconButton
            icon={FolderOpen}
            label="Open SVG…"
            variant="primary"
            onPress={handleOpenClick}
          />
          <ToggleGroup
            aria-label="Mode"
            options={[
              { id: "view", label: "View" },
              { id: "edit", label: "Edit" },
            ]}
            selectedKeys={[mode]}
            disallowEmptySelection
            onSelectionChange={(keys) => {
              const next = [...keys][0];
              if (next) handleModeChange(next as Mode);
            }}
            isDisabled={!hasDocument}
          />

          {hasDocument && mode === "view" && (
            <IconButton
              icon={Ruler}
              label={showDimensions ? "Hide dimensions" : "Show dimensions"}
              aria-pressed={showDimensions}
              onPress={() => setShowDimensions((p) => !p)}
            />
          )}
        </div>

        {toolbarEnd && <div className="workspace__toolbar-end">{toolbarEnd}</div>}

        <div className="workspace__canvas">
          {state === "empty" && (
            <EmptyState
              title="Open a drawing to start"
              body="Load an SVG or DXF file. You'll view it, edit it, generate G-code and send it to your plotter from this screen."
              action={
                <Button variant="primary" onPress={handleOpenClick}>
                  Open SVG or DXF…
                </Button>
              }
            />
          )}

          {state === "loading" && (
            <div className="workspace__loading">
              <div className="workspace__loading-spinner" aria-label="Loading file…"></div>
              <p>Loading…</p>
              <Button onPress={() => setstate("empty")}>Cancel</Button>
            </div>
          )}

          {state === "error" && (
            <div className="workspace__error">
              <div className="workspace__error-icon">⚠</div>
              <h2>Import Error</h2>
              <p>
                {error?.code === "too_large" && "File is too large"}
                {error?.code === "malformed" && "Could not parse SVG file"}
                {error?.code === "disallowed_content" && "SVG contains disallowed content"}
                {error?.code === "too_complex" && "SVG is too complex to import"}
                {error?.code === "empty" && "SVG contains no drawable paths"}
              </p>
              {error?.message && <p className="workspace__error-detail">{error.message}</p>}
              <Button variant="primary" onPress={handleOpenClick}>
                Try another file
              </Button>
            </div>
          )}

          {hasDocument && document && mode === "view" && (
            <WorkspaceCanvas document={document} showDimensions={showDimensions} />
          )}

          {hasDocument && document && mode === "edit" && (
            <EditWorkspace
              document={document}
              onCommit={history.commit}
              canUndo={history.canUndo}
              canRedo={history.canRedo}
              onUndo={history.undo}
              onRedo={history.redo}
            />
          )}
        </div>
      </div>

      <AmDialog title="Open Drawing" isOpen={isOpenDialogOpen} onOpenChange={setIsOpenDialogOpen}>
        <p>Select an SVG or DXF file to load</p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".svg,.dxf"
          onChange={handleFileSelect}
          style={{ display: "none" }}
          aria-hidden
        />
      </AmDialog>

      <AmDialog
        title="Keep your edits?"
        isOpen={pendingLeave !== null}
        onOpenChange={(open) => {
          if (!open) setPendingLeave(null);
        }}
        footer={
          <>
            <Button onPress={() => setPendingLeave(null)}>Cancel</Button>
            <Button onPress={discardEdits}>Discard</Button>
            <Button variant="primary" onPress={keepEdits}>
              Keep
            </Button>
          </>
        }
      >
        <p>You have unsaved edits. Keep them, or discard and revert to the imported drawing?</p>
      </AmDialog>

      <ToastRegion>
        {toast && (
          <Toast tone={toast.tone} message={toast.message} onDismiss={() => setToast(null)} />
        )}
      </ToastRegion>
    </>
  );
}
