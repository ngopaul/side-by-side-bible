import { getTranslation, isBookId, isValidChapter } from "./canon";
import type {
  BookId,
  ChapterCell,
  ChapterMatrix,
  ChapterRow,
  SourceReference,
  VerseLine,
} from "./types";

// Verse text may stay in local storage for 14 days. Display still requires a
// copyright statement from the current LSM response, so stored chapters cannot
// be read while offline.
export const RECOVERY_CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export const RECOVERY_CACHE_STORAGE_KEY = "side-by-side-bible.rcv-chapters.v1";

export interface RecoveryCacheStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface StoredRecoveryChapter {
  book: BookId;
  chapter: number;
  storedAt: number;
  rows: readonly StoredRecoveryRow[];
}

interface StoredRecoveryRow {
  verse: number;
  cells: readonly ChapterCell[];
}

interface StoredFile {
  chapters: Record<string, StoredRecoveryChapter>;
}

export function readStoredRecoveryChapter(
  storage: RecoveryCacheStorage,
  book: BookId,
  chapter: number,
  now = Date.now(),
): StoredRecoveryChapter | undefined {
  if (!isBookId(book) || !isValidChapter({ book, chapter })) {
    return undefined;
  }
  return readFile(storage, now).chapters[storageKey(book, chapter)];
}

export function writeStoredRecoveryChapter(
  storage: RecoveryCacheStorage,
  matrix: ChapterMatrix,
  now = Date.now(),
): void {
  const chapter = extractChapter(matrix, now);
  if (!chapter) {
    return;
  }
  const file = readFile(storage, now);
  file.chapters[storageKey(chapter.book, chapter.chapter)] = chapter;
  persist(storage, file);
}

export function applyStoredRecoveryChapter(
  matrix: ChapterMatrix,
  stored: StoredRecoveryChapter,
): ChapterMatrix | undefined {
  if (
    matrix.reference.book !== stored.book ||
    matrix.reference.chapter !== stored.chapter ||
    stored.rows.length === 0 ||
    !liveCopyrightAllowsDisplay(matrix)
  ) {
    return undefined;
  }
  const rows = new Map<number, ChapterRow>(
    matrix.rows.map((row) => [
      row.verse,
      { ...row, cells: { ...row.cells } },
    ]),
  );
  for (const storedRow of stored.rows) {
    const existing = rows.get(storedRow.verse);
    if (existing) {
      existing.cells = { ...existing.cells, rcv: storedRow.cells };
      continue;
    }
    rows.set(storedRow.verse, {
      verse: storedRow.verse,
      cells: { rcv: storedRow.cells },
    });
  }
  return {
    ...matrix,
    rows: [...rows.values()].sort((left, right) => left.verse - right.verse),
  };
}

export function matrixFromStoredRecovery(
  stored: StoredRecoveryChapter,
  copyright: string,
): ChapterMatrix | undefined {
  const notice = copyright.trim();
  if (!notice || stored.rows.length === 0) {
    return undefined;
  }
  return {
    reference: { book: stored.book, chapter: stored.chapter },
    versions: [
      {
        translation: getTranslation("rcv"),
        attribution: { label: "RcV", text: notice },
      },
    ],
    rows: stored.rows.map((row) => ({
      verse: row.verse,
      cells: { rcv: row.cells },
    })),
  };
}

function liveCopyrightAllowsDisplay(matrix: ChapterMatrix): boolean {
  const version = matrix.versions.find(
    (entry) => entry.translation.id === "rcv",
  );
  return Boolean(
    version && !version.error && version.attribution?.text.trim(),
  );
}

function extractChapter(
  matrix: ChapterMatrix,
  now: number,
): StoredRecoveryChapter | undefined {
  const { book, chapter } = matrix.reference;
  if (!isBookId(book) || !isValidChapter({ book, chapter })) {
    return undefined;
  }
  if (!liveCopyrightAllowsDisplay(matrix)) {
    return undefined;
  }
  const rows: StoredRecoveryRow[] = [];
  for (const row of matrix.rows) {
    const cells = row.cells.rcv;
    if (!cells?.length) {
      continue;
    }
    if (
      !cells.every((cell) => cellBelongsToRow(cell, book, chapter, row.verse))
    ) {
      return undefined;
    }
    rows.push({
      verse: row.verse,
      cells: cells.map(cloneCell),
    });
  }
  if (rows.length === 0) {
    return undefined;
  }
  return { book, chapter, storedAt: now, rows };
}

function readFile(storage: RecoveryCacheStorage, now: number): StoredFile {
  let raw: string | null;
  try {
    raw = storage.getItem(RECOVERY_CACHE_STORAGE_KEY);
  } catch {
    return { chapters: {} };
  }
  if (!raw) {
    return { chapters: {} };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    removeStoredFile(storage);
    return { chapters: {} };
  }
  const chapters = asRecord(asRecord(parsed)?.chapters);
  if (!chapters) {
    removeStoredFile(storage);
    return { chapters: {} };
  }
  const valid: Record<string, StoredRecoveryChapter> = {};
  let changed = Object.keys(chapters).length === 0;
  for (const [key, value] of Object.entries(chapters)) {
    const chapter = parseChapter(key, value, now);
    if (chapter) {
      valid[key] = chapter;
    } else {
      changed = true;
    }
  }
  const file = { chapters: valid };
  if (changed) {
    persist(storage, file);
  }
  return file;
}

function persist(storage: RecoveryCacheStorage, file: StoredFile): void {
  const keys = Object.keys(file.chapters).sort(
    (left, right) => file.chapters[left].storedAt - file.chapters[right].storedAt,
  );
  while (keys.length > 0) {
    try {
      storage.setItem(
        RECOVERY_CACHE_STORAGE_KEY,
        JSON.stringify({
          chapters: Object.fromEntries(
            keys.map((key) => [key, file.chapters[key]]),
          ),
        }),
      );
      return;
    } catch {
      keys.shift();
    }
  }
  removeStoredFile(storage);
}

function parseChapter(
  key: string,
  value: unknown,
  now: number,
): StoredRecoveryChapter | undefined {
  const record = asRecord(value);
  const book = record?.book;
  const chapter = record?.chapter;
  const storedAt = record?.storedAt;
  if (typeof book !== "string" || !isBookId(book)) {
    return undefined;
  }
  if (typeof chapter !== "number" || !isValidChapter({ book, chapter })) {
    return undefined;
  }
  if (storageKey(book, chapter) !== key) {
    return undefined;
  }
  if (
    typeof storedAt !== "number" ||
    !Number.isFinite(storedAt) ||
    storedAt > now ||
    now - storedAt >= RECOVERY_CACHE_TTL_MS
  ) {
    return undefined;
  }
  if (!Array.isArray(record?.rows) || record.rows.length === 0) {
    return undefined;
  }
  const rows: StoredRecoveryRow[] = [];
  for (const rowValue of record.rows) {
    const row = parseRow(rowValue, book, chapter);
    if (!row) {
      return undefined;
    }
    rows.push(row);
  }
  return { book, chapter, storedAt, rows };
}

function parseRow(
  value: unknown,
  book: BookId,
  chapter: number,
): StoredRecoveryRow | undefined {
  const record = asRecord(value);
  const verse = record?.verse;
  if (typeof verse !== "number" || !Number.isInteger(verse) || verse < 1) {
    return undefined;
  }
  if (!Array.isArray(record?.cells) || record.cells.length === 0) {
    return undefined;
  }
  const cells: ChapterCell[] = [];
  for (const cellValue of record.cells) {
    const cell = parseCell(cellValue, book, chapter, verse);
    if (!cell) {
      return undefined;
    }
    cells.push(cell);
  }
  return { verse, cells };
}

function parseCell(
  value: unknown,
  book: BookId,
  chapter: number,
  verse: number,
): ChapterCell | undefined {
  const record = asRecord(value);
  if (
    !record ||
    record.translation !== "rcv" ||
    typeof record.text !== "string" ||
    typeof record.display !== "boolean" ||
    typeof record.rowSpan !== "number" ||
    !Number.isInteger(record.rowSpan) ||
    record.rowSpan < 1 ||
    !Array.isArray(record.canonicalSlots) ||
    !Array.isArray(record.sourceReferences)
  ) {
    return undefined;
  }
  const canonicalSlots = record.canonicalSlots.map(parseSlot);
  if (
    canonicalSlots.some((slot) => !slot) ||
    !canonicalSlots.some((slot) => slot?.verse === verse) ||
    canonicalSlots.some(
      (slot) => slot?.book !== book || slot.chapter !== chapter,
    )
  ) {
    return undefined;
  }
  const lines = parseLines(record.lines);
  if (record.lines !== undefined && !lines) {
    return undefined;
  }
  const sourceReferences = record.sourceReferences.map(parseSourceReference);
  if (sourceReferences.some((reference) => !reference)) {
    return undefined;
  }
  const cell: ChapterCell = {
    translation: "rcv",
    text: record.text,
    sourceReferences: sourceReferences as SourceReference[],
    canonicalSlots: canonicalSlots as ChapterCell["canonicalSlots"],
    display: record.display,
    rowSpan: record.rowSpan,
    ...(lines ? { lines } : {}),
    ...(record.continuation === true ? { continuation: true } : {}),
  };
  return cellBelongsToRow(cell, book, chapter, verse) ? cell : undefined;
}

function parseSourceReference(value: unknown): SourceReference | undefined {
  const record = asRecord(value);
  if (
    !record ||
    typeof record.source !== "string" ||
    typeof record.book !== "string" ||
    typeof record.chapter !== "number" ||
    typeof record.verse !== "number"
  ) {
    return undefined;
  }
  return {
    source: record.source,
    book: record.book,
    chapter: record.chapter,
    verse: record.verse,
    ...(typeof record.part === "string" ? { part: record.part } : {}),
  };
}

function parseSlot(
  value: unknown,
): { book: BookId; chapter: number; verse: number } | undefined {
  const record = asRecord(value);
  const book = record?.book;
  if (
    typeof book !== "string" ||
    !isBookId(book) ||
    typeof record?.chapter !== "number" ||
    typeof record.verse !== "number"
  ) {
    return undefined;
  }
  return { book, chapter: record.chapter, verse: record.verse };
}

function parseLines(value: unknown): VerseLine[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    return undefined;
  }
  const lines: VerseLine[] = [];
  for (const entry of value) {
    const record = asRecord(entry);
    if (
      !record ||
      typeof record.style !== "string" ||
      typeof record.text !== "string"
    ) {
      return undefined;
    }
    lines.push({ style: record.style as VerseLine["style"], text: record.text });
  }
  return lines;
}

function cellBelongsToRow(
  cell: ChapterCell,
  book: BookId,
  chapter: number,
  verse: number,
): boolean {
  return (
    cell.translation === "rcv" &&
    cell.canonicalSlots.some((slot) => slot.verse === verse) &&
    cell.canonicalSlots.every(
      (slot) => slot.book === book && slot.chapter === chapter,
    )
  );
}

function cloneCell(cell: ChapterCell): ChapterCell {
  return {
    translation: "rcv",
    text: cell.text,
    ...(cell.lines
      ? { lines: cell.lines.map((line) => ({ ...line })) }
      : {}),
    sourceReferences: cell.sourceReferences.map((reference) => ({
      ...reference,
    })),
    canonicalSlots: cell.canonicalSlots.map((slot) => ({ ...slot })),
    display: cell.display,
    rowSpan: cell.rowSpan,
    ...(cell.continuation ? { continuation: true } : {}),
  };
}

function storageKey(book: BookId, chapter: number): string {
  return `${book}:${chapter}`;
}

function removeStoredFile(storage: RecoveryCacheStorage): void {
  try {
    storage.removeItem(RECOVERY_CACHE_STORAGE_KEY);
  } catch {
    // Storage can be unavailable in private mode. The chapter stays uncached.
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}
