"use client";

import { useEffect, useRef, useState } from "react";

import { VerseList } from "@/components/verse-list";
import { BIBLE_BOOKS, TRANSLATIONS, getBook } from "@/lib/bible/canon";
import { loadReaderChapter, reportDisplayedFums } from "@/lib/bible/chapter-client";
import type { BookId, ChapterMatrix, TranslationId } from "@/lib/bible/types";
import { withBook, type ColumnSelection } from "@/lib/reader/columns";

export function ChapterColumn({
  book,
  chapter,
  translation,
  canAdd,
  canDelete,
  recoveryEpoch,
  onChange,
  onAdd,
  onDelete,
}: ColumnSelection & {
  canAdd: boolean;
  canDelete: boolean;
  recoveryEpoch: number;
  onChange: (selection: ColumnSelection) => void;
  onAdd: () => void;
  onDelete: () => void;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const [retryCount, setRetryCount] = useState(0);
  const requestKey = `${book}:${chapter}:${translation}:${retryCount}:${recoveryEpoch}`;
  const [requestState, setRequestState] = useState<{
    key: string;
    matrix?: ChapterMatrix;
    loading: boolean;
    loadError: boolean;
  }>({ key: requestKey, loading: true, loadError: false });
  if (requestState.key !== requestKey) {
    setRequestState({ key: requestKey, loading: true, loadError: false });
  }
  const matrix = requestState.key === requestKey ? requestState.matrix : undefined;
  const loading = requestState.key === requestKey ? requestState.loading : true;
  const loadError = requestState.key === requestKey ? requestState.loadError : false;
  const currentBook = getBook(book);
  const version = matrix?.versions.find(
    (entry) => entry.translation.id === translation,
  );

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = 0;
    }
  }, [book, chapter, translation]);

  useEffect(() => {
    let active = true;
    const handle = loadReaderChapter(
      { book, chapter, translation },
      { retry: retryCount > 0 },
    );
    void handle.promise
      .then((result) => {
        if (!active) {
          return;
        }
        setRequestState({
          key: requestKey,
          matrix: result,
          loading: false,
          loadError: false,
        });
      })
      .catch((error: unknown) => {
        if (
          !active ||
          (error instanceof DOMException && error.name === "AbortError")
        ) {
          return;
        }
        setRequestState({
          key: requestKey,
          loading: false,
          loadError: true,
        });
      })
      .finally(() => {
        if (!active) {
          return;
        }
        document.documentElement.removeAttribute("data-rcv-stale");
      });
    return () => {
      active = false;
      handle.release();
    };
  }, [book, chapter, recoveryEpoch, requestKey, retryCount, translation]);

  useEffect(() => {
    const report = version?.fums;
    if (!report || version?.error) {
      return;
    }
    const frame = window.requestAnimationFrame(() => {
      reportDisplayedFums(report);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [version]);

  return (
    <section
      className="chapter-column"
      data-testid="chapter-column"
      data-translation={translation}
      aria-label={`${currentBook.name} ${chapter} ${translationLabel(translation)}`}
    >
      <div className="column-header">
        <label className="book-field">
          <span className="sr-only">Book</span>
          <select
            className="book-select"
            value={book}
            onChange={(event) =>
              onChange(withBook({ book, chapter, translation }, event.target.value as BookId))
            }
          >
            <optgroup label="Old Testament">
              {BIBLE_BOOKS.filter((entry) => entry.testament === "old").map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="New Testament">
              {BIBLE_BOOKS.filter((entry) => entry.testament === "new").map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </optgroup>
          </select>
        </label>
        <label className="chapter-field">
          <span className="sr-only">Chapter</span>
          <select
            className="chapter-select"
            value={chapter}
            onChange={(event) =>
              onChange({
                book,
                chapter: Number(event.target.value),
                translation,
              })
            }
          >
            {Array.from({ length: currentBook.chapters }, (_, index) => (
              <option key={index + 1} value={index + 1}>
                {index + 1}
              </option>
            ))}
          </select>
        </label>
        <label className="translation-field">
          <span className="sr-only">Translation</span>
          <select
            className="translation-select"
            value={translation}
            onChange={(event) =>
              onChange({
                book,
                chapter,
                translation: event.target.value as TranslationId,
              })
            }
          >
            {TRANSLATIONS.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.abbreviation}
              </option>
            ))}
          </select>
        </label>
        <button
          className="icon-button"
          type="button"
          aria-label="Add column"
          disabled={!canAdd}
          onClick={onAdd}
        >
          +
        </button>
        <button
          className="icon-button"
          type="button"
          aria-label="Delete column"
          disabled={!canDelete}
          onClick={onDelete}
        >
          ×
        </button>
      </div>
      <div
        className="column-body"
        data-testid="column-body"
        ref={bodyRef}
        aria-busy={loading}
      >
        {loading && !matrix ? (
          <p className="column-loading" role="status">
            Loading chapter…
          </p>
        ) : null}
        {loadError && !matrix ? (
          <div className="reader-empty" role="alert">
            <h2>We couldn’t load this chapter.</h2>
            <p>Check your connection, then try again.</p>
            <button
              className="button button-primary"
              type="button"
              onClick={() => setRetryCount((value) => value + 1)}
            >
              Retry
            </button>
          </div>
        ) : null}
        {matrix ? (
          <VerseList
            matrix={matrix}
            translation={translation}
            onRetry={() => setRetryCount((value) => value + 1)}
          />
        ) : null}
      </div>
    </section>
  );
}

function translationLabel(translation: TranslationId): string {
  return (
    TRANSLATIONS.find((entry) => entry.id === translation)?.abbreviation ??
    translation
  );
}
