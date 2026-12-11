type PrettierModules = {
  prettier: typeof import("prettier/standalone");
  markdownPlugin: typeof import("prettier/plugins/markdown");
};

let prettierPromise: Promise<PrettierModules> | null = null;

function loadPrettier(): Promise<PrettierModules> {
  if (!prettierPromise) {
    prettierPromise = Promise.all([
      import("prettier/standalone"),
      import("prettier/plugins/markdown")
    ])
      .then(([prettier, markdownPlugin]) => ({
        prettier,
        markdownPlugin
      }))
      .catch((error: unknown) => {
        prettierPromise = null;
        throw error;
      });
  }

  return prettierPromise;
}

export type FormatMarkdownResult = {
  formatted: string;
  cursorOffset: number;
};

export async function formatMarkdown(
  content: string,
  cursorOffset?: number
): Promise<FormatMarkdownResult> {
  const { prettier, markdownPlugin } = await loadPrettier();
  const options = {
    parser: "markdown",
    plugins: [markdownPlugin],
    embeddedLanguageFormatting: "off" as const
  };

  if (cursorOffset === undefined) {
    const formatted = await prettier.format(content, options);
    return {
      formatted,
      cursorOffset: formatted.length
    };
  }

  const clampedOffset = Math.min(Math.max(0, cursorOffset), content.length);
  const result = await prettier.formatWithCursor(content, {
    ...options,
    cursorOffset: clampedOffset
  });

  return {
    formatted: result.formatted,
    cursorOffset: result.cursorOffset
  };
}
