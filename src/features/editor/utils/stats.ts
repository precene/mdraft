const WORDS_PER_MINUTE = 220;

function isWhitespace(code: number, value: string, index: number) {
  if (code <= 32) {
    return code === 32 || (code >= 9 && code <= 13);
  }

  if (code < 127) {
    return false;
  }

  if (code === 160 || code === 0xfeff) {
    return true;
  }

  return /\s/.test(value[index]);
}

export type DocumentStats = {
  wordCount: number;
  characterCount: number;
  readingTime: string;
};

export function formatReadingTime(wordCount: number) {
  const minutes =
    wordCount === 0 ? 0 : Math.max(1, Math.ceil(wordCount / WORDS_PER_MINUTE));
  return `${minutes} min read`;
}

export function getDocumentStats(value: string): DocumentStats {
  let wordCount = 0;
  let characterCount = 0;
  let inWord = false;

  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);

    // Count UTF-16 surrogate pairs as a single Unicode code point.
    if (
      code >= 0xd800 &&
      code <= 0xdbff &&
      index + 1 < value.length &&
      value.charCodeAt(index + 1) >= 0xdc00 &&
      value.charCodeAt(index + 1) <= 0xdfff
    ) {
      characterCount += 1;
      if (!inWord) {
        wordCount += 1;
        inWord = true;
      }
      index += 1;
      continue;
    }

    characterCount += 1;

    if (isWhitespace(code, value, index)) {
      inWord = false;
    } else if (!inWord) {
      wordCount += 1;
      inWord = true;
    }
  }

  return {
    wordCount,
    characterCount,
    readingTime: formatReadingTime(wordCount)
  };
}

export function getWordCount(value: string) {
  return getDocumentStats(value).wordCount;
}

export function getCharacterCount(value: string) {
  return getDocumentStats(value).characterCount;
}

export function getReadingTime(value: string) {
  return getDocumentStats(value).readingTime;
}
