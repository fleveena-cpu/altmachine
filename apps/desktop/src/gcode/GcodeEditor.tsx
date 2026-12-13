import { useEffect, useRef } from "react";
import { EditorState } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  MatchDecorator,
  ViewPlugin,
  type ViewUpdate,
  lineNumbers,
} from "@codemirror/view";
import "./gcode.css";

export interface GcodeEditorProps {
  value: string;
  onChange: (value: string) => void;
  readOnly?: boolean;
  ariaLabel: string;
}

// Highlight command words (G/M codes) and parameter words (X/Y/Z/F/S/P) with token classes.
const commandDeco = Decoration.mark({ class: "cm-gcode-cmd" });
const paramDeco = Decoration.mark({ class: "cm-gcode-param" });

const decorator = new MatchDecorator({
  regexp: /([GM]\d+)|([XYZFSP]-?\d*\.?\d+)/g,
  decoration: (match) => (match[1] ? commandDeco : paramDeco),
});

const highlight = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = decorator.createDeco(view);
    }
    update(update: ViewUpdate) {
      this.decorations = decorator.updateDeco(update, this.decorations);
    }
  },
  { decorations: (v) => v.decorations },
);

/** CodeMirror 6 G-code editor (C-07) with lightweight command/parameter highlighting. */
export function GcodeEditor({ value, onChange, readOnly = false, ariaLabel }: GcodeEditorProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  // Keep the latest onChange and initial value without recreating the editor.
  const onChangeRef = useRef(onChange);
  const valueRef = useRef(value);

  useEffect(() => {
    onChangeRef.current = onChange;
    valueRef.current = value;
  });

  useEffect(() => {
    if (!hostRef.current) return;
    const state = EditorState.create({
      doc: valueRef.current,
      extensions: [
        lineNumbers(),
        highlight,
        EditorView.editable.of(!readOnly),
        EditorState.readOnly.of(readOnly),
        EditorView.lineWrapping,
        EditorView.updateListener.of((u) => {
          if (u.docChanged) onChangeRef.current(u.state.doc.toString());
        }),
        EditorView.contentAttributes.of({ "aria-label": ariaLabel }),
      ],
    });
    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Recreate only when read-only or the label changes; value sync is handled below.
  }, [readOnly, ariaLabel]);

  // Sync external value changes (e.g. Generate replacing the document) into the editor.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      view.dispatch({ changes: { from: 0, to: current.length, insert: value } });
    }
  }, [value]);

  return <div className="gcode-editor" ref={hostRef} />;
}
