"use client";

import { useState } from "react";

import type {
  ChapterCell,
  ChapterMatrix,
  ChapterRow,
  ChapterVersion,
  TranslationId,
  VerseAnnotation,
} from "@/lib/bible/types";

export function VerseList({
  matrix,
  translation,
  onRetry,
}: {
  matrix: ChapterMatrix;
  translation: TranslationId;
  onRetry: () => void;
}) {
  const version =
    matrix.versions.find((entry) => entry.translation.id === translation) ??
    matrix.versions[0];
  const reference = `${matrix.reference.book}-${matrix.reference.chapter}`;
  const annotationScope = `${reference}:${translation}`;
  const [annotationState, setAnnotationState] = useState({
    scope: annotationScope,
    openAnnotation: undefined as string | undefined,
  });
  if (annotationState.scope !== annotationScope) {
    setAnnotationState({ scope: annotationScope, openAnnotation: undefined });
  }
  const openAnnotation =
    annotationState.scope === annotationScope
      ? annotationState.openAnnotation
      : undefined;

  return (
    <div className="verse-list" dir={version?.translation.direction}>
      {version?.error ? (
        <p className="column-error" role="status">
          <span>{version.error.message}</span>
          {version.error.retryable ? (
            <button className="text-button" type="button" onClick={onRetry}>
              Retry
            </button>
          ) : null}
        </p>
      ) : null}
      {matrix.rows.map((row) => {
        const content = verseContent(row, translation);
        if (content.skip) {
          return null;
        }
        const annotationId = `${reference}-${translation}-${row.verse}`;
        return (
          <article
            className="verse-row"
            data-testid={`verse-row-${row.verse}`}
            key={row.verse}
          >
            <h3 className="verse-number">{row.verse}</h3>
            <VerseBody
              annotation={content.annotation}
              annotationId={annotationId}
              cells={content.visible}
              direction={version?.translation.direction ?? "ltr"}
              hasError={Boolean(version?.error)}
              isAnnotationOpen={openAnnotation === annotationId}
              language={version?.translation.language ?? "English"}
              onCloseAnnotation={() =>
                setAnnotationState({ scope: annotationScope, openAnnotation: undefined })
              }
              onToggleAnnotation={() =>
                setAnnotationState((current) => ({
                  scope: annotationScope,
                  openAnnotation:
                    current.openAnnotation === annotationId ? undefined : annotationId,
                }))
              }
            />
          </article>
        );
      })}
      {version ? (
        <footer className="attribution">
          <Attribution version={version} />
        </footer>
      ) : null}
    </div>
  );
}

function verseContent(row: ChapterRow, translation: TranslationId): {
  skip: boolean;
  visible: readonly ChapterCell[];
  annotation: VerseAnnotation | undefined;
} {
  const cells = row.cells[translation];
  const visible = cells?.filter((cell) => cell.display && !cell.continuation) ?? [];
  const covered = Boolean(
    cells &&
      cells.length > 0 &&
      cells.every((cell) => !cell.display || cell.continuation),
  );
  return {
    skip: covered && visible.length === 0,
    visible,
    annotation: row.annotations?.[translation],
  };
}

function VerseBody({
  annotation,
  annotationId,
  cells,
  direction,
  hasError,
  isAnnotationOpen,
  language,
  onCloseAnnotation,
  onToggleAnnotation,
}: {
  annotation: VerseAnnotation | undefined;
  annotationId: string;
  cells: readonly ChapterCell[];
  direction: "ltr" | "rtl";
  hasError: boolean;
  isAnnotationOpen: boolean;
  language: "English" | "Hebrew" | "Greek" | "Original";
  onCloseAnnotation: () => void;
  onToggleAnnotation: () => void;
}) {
  return (
    <div
      className={`scripture-cell ${language === "Hebrew" ? "hebrew-text" : ""}`}
      dir={direction}
      lang={language === "Hebrew" ? "he" : language === "Greek" ? "el" : "en"}
    >
      {cells.map((cell, index) => (
        <p
          className="verse-text"
          key={`${cell.canonicalSlots.map(({ verse }) => verse).join("-")}-${index}`}
          title={sourceLabel(cell)}
        >
          {cell.lines
            ? cell.lines.map((line, lineIndex) => (
                <span
                  className={`poetry-line poetry-${line.style}`}
                  key={lineIndex}
                >
                  {line.text}
                </span>
              ))
            : cell.text}
        </p>
      ))}
      {!hasError && cells.length > 0 && annotation ? (
        <OmissionNote
          annotation={annotation}
          annotationId={annotationId}
          className="included-omission-note"
          isOpen={isAnnotationOpen}
          label="Why this verse has a manuscript note"
          onClose={onCloseAnnotation}
          onToggle={onToggleAnnotation}
        />
      ) : null}
      {!hasError && cells.length === 0 && annotation ? (
        <OmissionReading
          annotation={annotation}
          annotationId={annotationId}
          isOpen={isAnnotationOpen}
          onClose={onCloseAnnotation}
          onToggle={onToggleAnnotation}
        />
      ) : null}
      {!hasError && cells.length === 0 && !annotation ? (
        <span className="missing-verse" aria-label="No corresponding verse">
          —
        </span>
      ) : null}
    </div>
  );
}

function OmissionReading({
  annotation,
  annotationId,
  isOpen,
  onClose,
  onToggle,
}: {
  annotation: VerseAnnotation;
  annotationId: string;
  isOpen: boolean;
  onClose: () => void;
  onToggle: () => void;
}) {
  return (
    <span
      className="omission-reading"
      dir={annotation.direction}
      lang={annotation.language === "Hebrew" ? "he" : "el"}
    >
      <span className="verse-text alternate-verse-text">
        {annotation.alternateText}
      </span>
      <span className="omission-source">
        <a href={annotation.sourceUrl} rel="noreferrer" target="_blank">
          {annotation.sourceLabel}
        </a>
        <OmissionNote
          annotation={annotation}
          annotationId={annotationId}
          isOpen={isOpen}
          label={`Why this alternate ${annotation.language} text is shown`}
          onClose={onClose}
          onToggle={onToggle}
        />
      </span>
    </span>
  );
}

function OmissionNote({
  annotation,
  annotationId,
  className,
  isOpen,
  label,
  onClose,
  onToggle,
}: {
  annotation: VerseAnnotation;
  annotationId: string;
  className?: string;
  isOpen: boolean;
  label: string;
  onClose: () => void;
  onToggle: () => void;
}) {
  const tooltipId = `omission-note-${annotationId}`;
  return (
    <span
      className={`omission-note ${className ?? ""}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          onClose();
        }
      }}
    >
      <button
        type="button"
        className="omission-note-button"
        aria-expanded={isOpen}
        aria-describedby={isOpen ? tooltipId : undefined}
        aria-label={label}
        onClick={onToggle}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            onClose();
          }
        }}
      >
        *
      </button>
      {isOpen ? (
        <span className="omission-tooltip" id={tooltipId} role="tooltip">
          <span>{annotation.explanation}</span>
          <span>{annotation.provenance}</span>
        </span>
      ) : null}
    </span>
  );
}

function Attribution({ version }: { version: ChapterVersion }) {
  if (!version.attribution) {
    return (
      <span>
        {version.error
          ? "Text unavailable; no content displayed."
          : "No attribution was provided."}
      </span>
    );
  }
  const content = (
    <>
      <strong>{version.attribution.label}</strong>
      <span>{version.attribution.text}</span>
      {version.attribution.license ? (
        <span>{version.attribution.license}</span>
      ) : null}
    </>
  );
  return version.attribution.url ? (
    <a href={version.attribution.url} rel="noreferrer" target="_blank">
      {content}
    </a>
  ) : (
    content
  );
}

function sourceLabel(cell: ChapterCell): string {
  return cell.sourceReferences
    .map(({ book, chapter, verse, part }) =>
      `${book} ${chapter}:${verse}${part ?? ""}`,
    )
    .join(", ");
}
