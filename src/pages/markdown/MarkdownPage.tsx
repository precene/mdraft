import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import { cn } from "#/lib/cn";
import {
  createMarkdownDownloadName,
  downloadTextFile
} from "#/features/editor/utils/file";
import { formatMarkdown } from "#/features/editor/utils/format";
import type { MarkdownEditorView } from "#/features/editor/types/editor.types";

import { EditorToolbar } from "#/features/editor/components/EditorToolbar";
import { MarkdownEditor } from "#/features/editor/components/MarkdownEditor";
import { PreviewPane } from "#/features/editor/components/PreviewPane";
import {
  type FormatNotice,
  StatusBar
} from "#/features/editor/components/StatusBar";
import {
  flushAutosave,
  useAutosaveStore,
  useEditorStore
} from "#/features/editor/store/editor.store";

const MIN_EDITOR_WIDTH = 25;
const MAX_EDITOR_WIDTH = 75;
const KEYBOARD_RESIZE_STEP = 2;
const FORMAT_NOTICE_TIMEOUT_MS = 2500;
const FORMAT_ERROR_TIMEOUT_MS = 5000;

function getPreviewDebounceMs(length: number) {
  if (length < 10_000) {
    return 80;
  }

  if (length < 50_000) {
    return 180;
  }

  return 300;
}

function clampEditorWidth(width: number) {
  return Math.min(MAX_EDITOR_WIDTH, Math.max(MIN_EDITOR_WIDTH, width));
}

export function MarkdownPage() {
  const [editorView, setEditorView] = useState<MarkdownEditorView | null>(null);
  const [editorWidth, setEditorWidth] = useState(50);
  const [isFormatting, setIsFormatting] = useState(false);
  const [formatNotice, setFormatNotice] = useState<FormatNotice | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const splitPaneRef = useRef<HTMLElement | null>(null);
  const separatorRef = useRef<HTMLDivElement | null>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);
  const activeEditorViewRef = useRef<MarkdownEditorView | null>(null);
  const formatRequestIdRef = useRef(0);

  const content = useEditorStore((state) => state.content);
  const fileName = useEditorStore((state) => state.fileName);
  const viewMode = useEditorStore((state) => state.viewMode);
  const isDirty = useEditorStore((state) => state.isDirty);
  const lastDownloadedAt = useEditorStore((state) => state.lastDownloadedAt);
  const setContent = useEditorStore((state) => state.setContent);
  const setFile = useEditorStore((state) => state.setFile);
  const setFileName = useEditorStore((state) => state.setFileName);
  const setViewMode = useEditorStore((state) => state.setViewMode);
  const markDownloaded = useEditorStore((state) => state.markDownloaded);
  const resetDocument = useEditorStore((state) => state.resetDocument);
  const lastAutosavedAt = useAutosaveStore((state) => state.lastAutosavedAt);
  const autosaveError = useAutosaveStore((state) => state.autosaveError);

  const [debouncedPreviewContent, setDebouncedPreviewContent] =
    useState(content);
  const prevViewModeRef = useRef(viewMode);

  const activeEditorView = viewMode === "preview" ? null : editorView;
  activeEditorViewRef.current = activeEditorView;

  useEffect(() => {
    const previousViewMode = prevViewModeRef.current;
    prevViewModeRef.current = viewMode;

    if (viewMode === "edit") {
      return;
    }

    if (viewMode === "preview" || previousViewMode === "edit") {
      setDebouncedPreviewContent(content);
      return;
    }

    const delay = getPreviewDebounceMs(content.length);
    const timeout = setTimeout(() => {
      setDebouncedPreviewContent(content);
    }, delay);

    return () => clearTimeout(timeout);
  }, [content, viewMode]);

  // The preview pipeline is expensive, so it renders from a debounced and
  // deferred value and never blocks typing in the editor.
  const previewContent = useDeferredValue(debouncedPreviewContent);
  const deferredStatsContent = useDeferredValue(content);

  const markdownDownloadName = useMemo(
    () => createMarkdownDownloadName(fileName),
    [fileName]
  );

  useEffect(
    () => () => {
      resizeCleanupRef.current?.();
    },
    []
  );

  useEffect(() => {
    if (!formatNotice) {
      return;
    }

    const timeout = setTimeout(
      () => setFormatNotice(null),
      formatNotice.isError ? FORMAT_ERROR_TIMEOUT_MS : FORMAT_NOTICE_TIMEOUT_MS
    );
    return () => clearTimeout(timeout);
  }, [formatNotice]);

  const handleFormatMarkdown = useCallback(async () => {
    const requestId = formatRequestIdRef.current + 1;
    formatRequestIdRef.current = requestId;

    const targetView = activeEditorViewRef.current;
    const source = targetView
      ? targetView.state.doc.toString()
      : useEditorStore.getState().content;
    const cursorOffset = targetView
      ? targetView.state.selection.main.head
      : undefined;

    setIsFormatting(true);

    try {
      const result = await formatMarkdown(source, cursorOffset);

      if (formatRequestIdRef.current !== requestId) {
        return;
      }

      const currentView = activeEditorViewRef.current;

      if (targetView && currentView === targetView) {
        if (currentView.state.doc.toString() !== source) {
          return;
        }

        if (result.formatted !== source) {
          const nextCursor = Math.min(
            Math.max(0, result.cursorOffset),
            result.formatted.length
          );
          currentView.dispatch({
            changes: { from: 0, to: source.length, insert: result.formatted },
            selection: { anchor: nextCursor }
          });
        }
      } else {
        if (useEditorStore.getState().content !== source) {
          return;
        }

        if (result.formatted !== source) {
          setContent(result.formatted);
        }
      }

      flushAutosave();
      setFormatNotice({
        message:
          result.formatted === source ? "Already formatted" : "Formatted"
      });
    } catch (error) {
      if (formatRequestIdRef.current !== requestId) {
        return;
      }

      console.error("Unable to format the Markdown document.", error);
      setFormatNotice({
        message: "Unable to format Markdown.",
        isError: true
      });
    } finally {
      if (formatRequestIdRef.current === requestId) {
        setIsFormatting(false);
      }
    }
  }, [setContent]);

  const handleFormatTrigger = useCallback(() => {
    void handleFormatMarkdown();
  }, [handleFormatMarkdown]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.shiftKey ||
        !(event.ctrlKey || event.metaKey) ||
        event.key.toLowerCase() !== "s"
      ) {
        return;
      }

      event.preventDefault();
      handleFormatTrigger();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleFormatTrigger]);

  function confirmDiscardChanges() {
    return (
      !isDirty ||
      window.confirm(
        "You have changes that have not been downloaded. Discard them?"
      )
    );
  }

  function handleNewDocument() {
    if (confirmDiscardChanges()) {
      resetDocument();
    }
  }

  function handleOpenFileRequest() {
    if (confirmDiscardChanges()) {
      fileInputRef.current?.click();
    }
  }

  function handleDownloadMarkdown() {
    downloadTextFile(
      content,
      markdownDownloadName,
      "text/markdown;charset=utf-8"
    );
    markDownloaded();
  }

  function computeEditorWidth(clientX: number) {
    const container = splitPaneRef.current;

    if (!container) {
      return null;
    }

    const bounds = container.getBoundingClientRect();
    if (bounds.width <= 0) {
      return null;
    }

    return clampEditorWidth(((clientX - bounds.left) / bounds.width) * 100);
  }

  function applyEditorWidthToDom(width: number) {
    splitPaneRef.current?.style.setProperty("--editor-width", `${width}%`);
    separatorRef.current?.setAttribute(
      "aria-valuenow",
      String(Math.round(width))
    );
  }

  function handleResizePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    resizeCleanupRef.current?.();

    const previousCursor = document.body.style.cursor;
    const previousUserSelect = document.body.style.userSelect;

    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    let latestWidth = computeEditorWidth(event.clientX);
    let rafId: number | null = null;

    if (latestWidth !== null) {
      applyEditorWidthToDom(latestWidth);
    }

    function flushResizeFrame() {
      rafId = null;
      if (latestWidth !== null) {
        applyEditorWidthToDom(latestWidth);
      }
    }

    function handlePointerMove(moveEvent: PointerEvent) {
      const nextWidth = computeEditorWidth(moveEvent.clientX);
      if (nextWidth === null) {
        return;
      }

      latestWidth = nextWidth;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(flushResizeFrame);
      }
    }

    function cleanupResize() {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }

      if (latestWidth !== null) {
        applyEditorWidthToDom(latestWidth);
        setEditorWidth(latestWidth);
      }

      document.body.style.cursor = previousCursor;
      document.body.style.userSelect = previousUserSelect;
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", cleanupResize);
      window.removeEventListener("pointercancel", cleanupResize);
      resizeCleanupRef.current = null;
    }

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", cleanupResize);
    window.addEventListener("pointercancel", cleanupResize);
    resizeCleanupRef.current = cleanupResize;
  }

  function handleResizeKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const keyWidths: Record<string, number> = {
      ArrowLeft: editorWidth - KEYBOARD_RESIZE_STEP,
      ArrowRight: editorWidth + KEYBOARD_RESIZE_STEP,
      Home: MIN_EDITOR_WIDTH,
      End: MAX_EDITOR_WIDTH
    };
    const nextWidth = Object.hasOwn(keyWidths, event.key)
      ? keyWidths[event.key]
      : undefined;

    if (nextWidth === undefined) {
      return;
    }

    event.preventDefault();
    setEditorWidth(clampEditorWidth(nextWidth));
  }

  return (
    <main className="flex h-full min-h-0 flex-col overflow-hidden bg-slate-950 text-slate-100">
      <EditorToolbar
        editorView={activeEditorView}
        fileInputRef={fileInputRef}
        fileName={fileName}
        isFormatting={isFormatting}
        onDownloadMarkdown={handleDownloadMarkdown}
        onFileOpened={setFile}
        onFormat={handleFormatTrigger}
        onNewDocument={handleNewDocument}
        onOpenFileRequest={handleOpenFileRequest}
        onRename={setFileName}
        onViewModeChange={setViewMode}
        viewMode={viewMode}
      />

      <section
        ref={splitPaneRef}
        style={
          {
            "--editor-width": `${editorWidth}%`
          } as CSSProperties
        }
        className={cn(
          "grid min-h-0 flex-1",
          viewMode === "split" &&
            "grid-cols-1 lg:grid-cols-[minmax(280px,var(--editor-width))_10px_minmax(320px,1fr)]",
          viewMode !== "split" && "grid-cols-1"
        )}
      >
        {viewMode !== "preview" && (
          <div className="min-h-0">
            <MarkdownEditor
              content={content}
              onChange={setContent}
              onEditorReady={setEditorView}
              onFormat={handleFormatTrigger}
            />
          </div>
        )}

        {viewMode === "split" && (
          <div
            ref={separatorRef}
            aria-label="Resize editor and preview panes"
            aria-orientation="vertical"
            aria-valuemax={MAX_EDITOR_WIDTH}
            aria-valuemin={MIN_EDITOR_WIDTH}
            aria-valuenow={Math.round(editorWidth)}
            className="group hidden cursor-col-resize bg-slate-950 outline-none lg:flex"
            onKeyDown={handleResizeKeyDown}
            onPointerDown={handleResizePointerDown}
            role="separator"
            tabIndex={0}
            title="Drag to resize panes"
          >
            <div className="mx-auto h-full w-px bg-slate-800 transition group-hover:bg-cyan-400 group-focus:bg-cyan-400" />
          </div>
        )}

        {viewMode !== "edit" && (
          <div className="min-h-0">
            <PreviewPane content={previewContent} />
          </div>
        )}
      </section>

      <StatusBar
        autosaveError={autosaveError}
        content={deferredStatsContent}
        fileName={markdownDownloadName}
        formatNotice={formatNotice}
        isDirty={isDirty}
        lastAutosavedAt={lastAutosavedAt}
        lastDownloadedAt={lastDownloadedAt}
      />
    </main>
  );
}
