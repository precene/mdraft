import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import CodeMirror, { keymap, Prec } from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";

import type { MarkdownEditorView } from "../types/editor.types";

type MarkdownEditorProps = {
  content: string;
  onChange: (value: string) => void;
  onEditorReady: (view: MarkdownEditorView) => void;
  onFormat?: () => void;
};

export const MarkdownEditor = memo(function MarkdownEditor({
  content,
  onChange,
  onEditorReady,
  onFormat
}: MarkdownEditorProps) {
  // Capture the initial value once so @uiw/react-codemirror does not call
  // `doc.toString()` to diff `value` on every keystroke. External content
  // updates (file open, reset, tab sync, preview-mode format) are dispatched
  // directly to the CodeMirror view below.
  const [initialValue] = useState(content);
  const viewRef = useRef<MarkdownEditorView | null>(null);
  const lastLocalContentRef = useRef(content);
  const latestContentRef = useRef(content);
  const onChangeRef = useRef(onChange);
  const onEditorReadyRef = useRef(onEditorReady);
  const onFormatRef = useRef(onFormat);

  latestContentRef.current = content;
  onChangeRef.current = onChange;
  onEditorReadyRef.current = onEditorReady;
  onFormatRef.current = onFormat;

  const syncExternalContent = useCallback(
    (view: MarkdownEditorView, nextContent: string) => {
      if (nextContent === lastLocalContentRef.current) {
        return;
      }

      lastLocalContentRef.current = nextContent;
      view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: nextContent }
      });
    },
    []
  );

  useEffect(() => {
    const view = viewRef.current;
    if (!view) {
      return;
    }

    syncExternalContent(view, content);
  }, [content, syncExternalContent]);

  const handleChange = useCallback((nextValue: string) => {
    lastLocalContentRef.current = nextValue;
    onChangeRef.current(nextValue);
  }, []);

  const handleCreateEditor = useCallback(
    (view: MarkdownEditorView) => {
      viewRef.current = view;
      syncExternalContent(view, latestContentRef.current);
      onEditorReadyRef.current(view);
    },
    [syncExternalContent]
  );

  const extensions = useMemo(
    () => [
      markdown(),
      Prec.high(
        keymap.of([
          {
            key: "Mod-s",
            preventDefault: true,
            run: () => {
              onFormatRef.current?.();
              return true;
            }
          }
        ])
      )
    ],
    []
  );

  return (
    <div className="h-full overflow-hidden bg-slate-950">
      <CodeMirror
        basicSetup={{
          autocompletion: true,
          bracketMatching: true,
          foldGutter: false,
          highlightActiveLine: true,
          highlightActiveLineGutter: false,
          lineNumbers: true
        }}
        className="h-full text-[15px]"
        extensions={extensions}
        height="100%"
        onChange={handleChange}
        onCreateEditor={handleCreateEditor}
        theme="dark"
        value={initialValue}
      />
    </div>
  );
});
