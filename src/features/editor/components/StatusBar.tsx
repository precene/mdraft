import { memo, useMemo } from "react";

import { getDocumentStats } from "../utils/stats";

export type FormatNotice = {
  message: string;
  isError?: boolean;
};

type StatusBarProps = {
  content: string;
  fileName: string;
  isDirty: boolean;
  lastAutosavedAt?: string;
  autosaveError: string | null;
  lastDownloadedAt?: string;
  formatNotice?: FormatNotice | null;
};

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit"
  });
}

function getDownloadLabel(isDirty: boolean, lastDownloadedAt?: string) {
  if (lastDownloadedAt && !isDirty) {
    return `Downloaded ${formatTime(lastDownloadedAt)}`;
  }

  if (lastDownloadedAt) {
    return "Edited since download";
  }

  return isDirty ? "Not downloaded" : null;
}

export const StatusBar = memo(function StatusBar({
  content,
  fileName,
  isDirty,
  lastAutosavedAt,
  autosaveError,
  lastDownloadedAt,
  formatNotice
}: StatusBarProps) {
  const stats = useMemo(() => getDocumentStats(content), [content]);
  const autosaveLabel = lastAutosavedAt
    ? `Autosaved ${formatTime(lastAutosavedAt)}`
    : "Not yet autosaved";
  const downloadLabel = getDownloadLabel(isDirty, lastDownloadedAt);

  return (
    <footer className="flex min-h-10 flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-slate-950 px-4 py-2 text-xs text-slate-400">
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate font-medium text-slate-200">{fileName}</span>
        <span className="text-slate-600">/</span>
        {autosaveError ? (
          <span className="text-rose-300" role="alert">
            {autosaveError}
          </span>
        ) : (
          <span>{autosaveLabel}</span>
        )}
        {downloadLabel && (
          <>
            <span className="text-slate-600">/</span>
            <span>{downloadLabel}</span>
          </>
        )}
        {formatNotice && (
          <>
            <span className="text-slate-600">/</span>
            <span
              className={
                formatNotice.isError ? "text-rose-300" : "text-cyan-300"
              }
              role={formatNotice.isError ? "alert" : "status"}
            >
              {formatNotice.message}
            </span>
          </>
        )}
      </div>

      <div className="flex items-center gap-4">
        <span>{stats.wordCount} words</span>
        <span>{stats.characterCount} chars</span>
        <span>{stats.readingTime}</span>
      </div>
    </footer>
  );
});
