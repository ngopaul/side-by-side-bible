import {
  getBook,
  isBookId,
  isValidChapter,
  normalizeTranslationIds,
} from "@/lib/bible/canon";
import type { BookId, TranslationId } from "@/lib/bible/types";

export const MAX_COLUMNS = 8;

export interface ColumnSelection {
  book: BookId;
  chapter: number;
  translation: TranslationId;
}

export const DEFAULT_COLUMNS: readonly ColumnSelection[] = [
  { book: "JHN", chapter: 1, translation: "esv" },
  { book: "JHN", chapter: 1, translation: "nasb" },
];

export function readerHref(columns: readonly ColumnSelection[]): string {
  return `/read?columns=${serializeColumns(columns)}`;
}

export function serializeColumns(columns: readonly ColumnSelection[]): string {
  return columns
    .map((column) => `${column.book}.${column.chapter}.${column.translation}`)
    .join(",");
}

export function parseColumnsParam(
  value: string | null | undefined,
): ColumnSelection[] {
  const parsed: ColumnSelection[] = [];
  if (value) {
    for (const token of value.split(",")) {
      const column = parseColumnToken(token);
      if (!column) {
        continue;
      }
      parsed.push(column);
      if (parsed.length === MAX_COLUMNS) {
        break;
      }
    }
  }
  return parsed.length > 0 ? parsed : cloneDefaults();
}

export function withBook(
  column: ColumnSelection,
  book: BookId,
): ColumnSelection {
  return {
    book,
    chapter: Math.min(column.chapter, getBook(book).chapters),
    translation: column.translation,
  };
}

function parseColumnToken(token: string): ColumnSelection | undefined {
  const [bookValue, chapterValue, translationValue, extra] = token
    .trim()
    .split(".");
  if (!bookValue || !chapterValue || !translationValue || extra !== undefined) {
    return undefined;
  }
  const book = bookValue.toUpperCase();
  if (!/^\d+$/u.test(chapterValue) || !isBookId(book)) {
    return undefined;
  }
  const chapter = Number(chapterValue);
  const translation = parseTranslation(translationValue);
  if (!translation || !isValidChapter({ book, chapter })) {
    return undefined;
  }
  return { book, chapter, translation };
}

function parseTranslation(value: string): TranslationId | undefined {
  return normalizeTranslationIds([value])?.[0];
}

function cloneDefaults(): ColumnSelection[] {
  return DEFAULT_COLUMNS.map((column) => ({ ...column }));
}
