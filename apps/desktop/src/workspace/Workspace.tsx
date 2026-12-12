import { useCallback, useEffect, useRef, useState } from "react";
import { AmDialog, Button, EmptyState, ToggleGroup, Toast, ToastRegion } from "@altmachine/ui";
import {
  buildDocument,
  computeBounds,
  importSvg,
  type Document,
  type ImportError,
} from "@altmachine/core";
import "./workspace.css";
import { WorkspaceCanvas } from "./WorkspaceCanvas";

import type { StatusTone } from "@altmachine/ui";

type WorkspaceState = "empty" | "loading" | "view" | "error";

export interface WorkspaceProps {
  onStatusChange?: (status: string) => void;
}

export function Workspace({ onStatusChange }: WorkspaceProps) {
  const [state, setstate] = useState<WorkspaceState>("empty");
  const [document, setDocument] = useState<Document | null>(null);
  const [error, setError] = useState<{ error: ImportError; detail?: string } | null>(null);
  const [showDimensions, setShowDimensions] = useState(false);
  const [isOpenDialogOpen, setIsOpenDialogOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [toast, setToast] = useState<{ message: string; tone: StatusTone } | null>(null);

  // Update status bar whenever state or document changes
  useEffect(() => {
    if (!onStatusChange) return;

    if (state === "empty" || state === "error") {
      onStatusChange("No file loaded");
    } else if (state === "loading") {
      onStatusChange("Loading…");
    } else {
      const bounds = document ? computeBounds(document) : null;
      if (bounds) {
        onStatusChange(`${bounds.width.toFixed(1)} × ${bounds.height.toFixed(1)} mm`);
      } else {
        onStatusChange("No paths");
      }
    }
  }, [state, document, onStatusChange]);

  const handleOpenFile = useCallback(async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".svg")) {
      setToast({ message: "Only SVG files are supported (DXF coming soon)", tone: "warning" });
      return;
    }

    // Check file size before reading (10MB limit for safety)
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
      const result = importSvg(content, file.name);

      if (result.kind === "error") {
        setstate("error");
        setError({ error: result.error, detail: result.detail });
        setDocument(null);
      } else {
        const doc = buildDocument(result.input);
        setDocument(doc);
        setstate("view");
        setToast({ message: `Loaded: ${file.name}`, tone: "ok" });
      }
    } catch (e) {
      setstate("error");
      setError({ error: "parse_error", detail: String(e) });
      setDocument(null);
    }
  }, []);

  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.currentTarget.files?.[0];
      if (file) {
        handleOpenFile(file);
        setIsOpenDialogOpen(false);
      }
    },
    [handleOpenFile],
  );

  const handleOpenClick = useCallback(() => {
    setIsOpenDialogOpen(true);
    // Trigger file input click on next render
    setTimeout(() => {
      fileInputRef.current?.click();
    }, 0);
  }, []);

  const handleDimensionToggle = useCallback(() => {
    setShowDimensions((prev) => !prev);
  }, []);

  return (
    <>
      <div className="workspace">
        {/* Toolbar: View/Edit toggle, Dimension toggle, Open button */}
        <div className="workspace__toolbar">
          <ToggleGroup
            aria-label="Mode"
            options={[
              { id: "view", label: "View" },
              { id: "edit", label: "Edit" },
            ]}
          />

          {state === "view" && (
            <Button
              onPress={handleDimensionToggle}
              aria-pressed={showDimensions}
              aria-label={showDimensions ? "Hide dimensions" : "Show dimensions"}
            >
              Dimensions {showDimensions ? "✓" : ""}
            </Button>
          )}

          <Button variant="primary" onPress={handleOpenClick}>
            Open SVG…
          </Button>
        </div>

        {/* Canvas area */}
        <div className="workspace__canvas">
          {state === "empty" && (
            <EmptyState
              title="Open a drawing to start"
              body="Load an SVG or DXF file. You'll view it, edit it, generate G-code and send it to your plotter from this screen."
              action={
                <Button variant="primary" onPress={handleOpenClick} aria-describedby="open-hint">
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
                {error?.error === "file_too_large" && "File is too large"}
                {error?.error === "not_svg" && "Not a valid SVG file"}
                {error?.error === "no_viewbox" && "SVG must have a viewBox attribute"}
                {error?.error === "parse_error" && "Could not parse SVG file"}
                {error?.error === "empty" && "SVG contains no paths"}
              </p>
              {error?.detail && <p className="workspace__error-detail">{error.detail}</p>}
              <Button variant="primary" onPress={handleOpenClick}>
                Try another file
              </Button>
            </div>
          )}

          {state === "view" && document && (
            <WorkspaceCanvas document={document} showDimensions={showDimensions} />
          )}
        </div>
      </div>

      {/* File open dialog */}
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

      {/* Toast notifications */}
      <ToastRegion>
        {toast && (
          <Toast tone={toast.tone} message={toast.message} onDismiss={() => setToast(null)} />
        )}
      </ToastRegion>
    </>
  );
}
