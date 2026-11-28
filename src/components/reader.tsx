"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useMemo, useState } from "react";

import { ChapterColumn } from "@/components/chapter-column";
import { SiteHeader } from "@/components/site-header";
import { resetRecoverySession } from "@/lib/bible/chapter-client";
import {
  MAX_COLUMNS,
  parseColumnsParam,
  readerHref,
  serializeColumns,
  type ColumnSelection,
} from "@/lib/reader/columns";

interface ReaderColumn extends ColumnSelection {
  id: string;
}

export function Reader() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const columnsParam = searchParams.get("columns");
  const parsed = useMemo(() => parseColumnsParam(columnsParam), [columnsParam]);
  const canonical = serializeColumns(parsed);
  const [columns, setColumns] = useState<ReaderColumn[]>(() => assignIds(parsed));
  const [pendingCanonical, setPendingCanonical] = useState<string>();
  const [recoveryEpoch, setRecoveryEpoch] = useState(0);
  if (pendingCanonical !== undefined && pendingCanonical === canonical) {
    setPendingCanonical(undefined);
  }
  if (
    pendingCanonical === undefined &&
    serializeColumns(columns) !== canonical
  ) {
    setColumns(assignIds(parsed));
  }
  const includesRecovery = columns.some((column) => column.translation === "rcv");

  useEffect(() => {
    if (columnsParam !== canonical) {
      router.replace(readerHref(parsed), { scroll: false });
    }
  }, [canonical, columnsParam, parsed, router]);

  useEffect(() => {
    if (!includesRecovery) {
      return;
    }
    const onPageHide = () => {
      document.documentElement.setAttribute("data-rcv-stale", "true");
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) {
        document.documentElement.removeAttribute("data-rcv-stale");
        return;
      }
      resetRecoverySession();
      setRecoveryEpoch((value) => value + 1);
    };
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [includesRecovery]);

  function commit(next: ReaderColumn[]) {
    const nextCanonical = serializeColumns(next);
    setPendingCanonical(nextCanonical);
    setColumns(next);
    router.push(readerHref(next), { scroll: false });
  }

  return (
    <main className="reader-shell">
      <SiteHeader />
      <div className="column-strip" data-testid="column-strip">
        {columns.map((column, index) => (
          <Fragment key={column.id}>
          <div className="chapter-column-slot" data-testid="chapter-column-slot">
            <ChapterColumn
              book={column.book}
              chapter={column.chapter}
              translation={column.translation}
              canAdd={columns.length < MAX_COLUMNS}
              canDelete={columns.length > 1}
              recoveryEpoch={recoveryEpoch}
              onChange={(selection) =>
                commit(
                  columns.map((entry) =>
                    entry.id === column.id ? { ...entry, ...selection } : entry,
                  ),
                )
              }
              onAdd={() => {
                if (columns.length >= MAX_COLUMNS) {
                  return;
                }
                const added: ReaderColumn = { ...column, id: createColumnId() };
                commit([
                  ...columns.slice(0, index + 1),
                  added,
                  ...columns.slice(index + 1),
                ]);
              }}
              onDelete={() => {
                if (columns.length === 1) {
                  return;
                }
                commit(columns.filter((entry) => entry.id !== column.id));
              }}
            />
          </div>
          {index < columns.length - 1 ? (
            <div className="column-link-slot">
              <button className="column-link" type="button" aria-label="Link columns">
                Link
              </button>
            </div>
          ) : null}
          </Fragment>
        ))}
      </div>
    </main>
  );
}

function assignIds(columns: readonly ColumnSelection[]): ReaderColumn[] {
  return columns.map((column) => ({ ...column, id: createColumnId() }));
}

function createColumnId(): string {
  return crypto.randomUUID();
}
