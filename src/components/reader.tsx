"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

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
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const columnsParam = searchParams.get("columns");
  const onReader = pathname === "/read" || pathname === "/";
  const parsed = useMemo(() => parseColumnsParam(columnsParam), [columnsParam]);
  const canonical = serializeColumns(parsed);
  const [columns, setColumns] = useState<ReaderColumn[]>(() => assignIds(parsed));
  const [pendingCanonical, setPendingCanonical] = useState<string>();
  const [recoveryEpoch, setRecoveryEpoch] = useState(0);
  if (pendingCanonical !== undefined && pendingCanonical === canonical) {
    setPendingCanonical(undefined);
  }
  if (
    onReader &&
    columnsParam !== null &&
    pendingCanonical === undefined &&
    serializeColumns(columns) !== canonical
  ) {
    setColumns(assignIds(parsed));
  }
  const includesRecovery = columns.some((column) => column.translation === "rcv");
  const stripRef = useRef<HTMLDivElement>(null);

  useEffect(() => attachColumnStripScroll(stripRef.current), []);

  useEffect(() => {
    if (!onReader) {
      return;
    }
    if (pathname === "/" || columnsParam === null) {
      router.replace(readerHref(columns), { scroll: false });
      return;
    }
    if (columnsParam !== canonical) {
      router.replace(readerHref(parsed), { scroll: false });
    }
  }, [canonical, columns, columnsParam, onReader, parsed, pathname, router]);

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
      <div className="column-strip" data-testid="column-strip" ref={stripRef}>
        {columns.map((column, index) => (
          <div className="chapter-column-slot" data-testid="chapter-column-slot" key={column.id}>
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
        ))}
      </div>
    </main>
  );
}

function attachColumnStripScroll(strip: HTMLDivElement | null): () => void {
  if (!strip) {
    return () => {};
  }

  const canScroll = () => strip.scrollWidth > strip.clientWidth + 1;
  const onWheel = (event: WheelEvent) => {
    const horizontal = event.shiftKey && event.deltaX === 0 ? event.deltaY : event.deltaX;
    const vertical = event.shiftKey && event.deltaX === 0 ? 0 : event.deltaY;
    if (Math.abs(horizontal) <= Math.abs(vertical) || !canScroll()) {
      return;
    }
    strip.scrollLeft += horizontal;
    event.preventDefault();
  };

  let pointerId: number | null = null;
  let startX = 0;
  let startY = 0;
  let startScroll = 0;
  let dragging = false;
  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "touch" || event.button !== 0) {
      return;
    }
    if (
      event.target instanceof Element &&
      event.target.closest("select, button, a, input, textarea")
    ) {
      return;
    }
    pointerId = event.pointerId;
    startX = event.clientX;
    startY = event.clientY;
    startScroll = strip.scrollLeft;
    dragging = false;
  };
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) {
      return;
    }
    const dx = event.clientX - startX;
    const dy = event.clientY - startY;
    if (!dragging) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) {
        return;
      }
      if (Math.abs(dx) <= Math.abs(dy) || !canScroll()) {
        pointerId = null;
        return;
      }
      dragging = true;
      strip.setPointerCapture(event.pointerId);
      strip.classList.add("column-strip-dragging");
    }
    strip.scrollLeft = startScroll - dx;
    event.preventDefault();
  };
  const endPointer = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) {
      return;
    }
    pointerId = null;
    dragging = false;
    strip.classList.remove("column-strip-dragging");
  };

  let touchAxis: "x" | "y" | null = null;
  let lastX = 0;
  let lastY = 0;
  const onTouchStart = (event: TouchEvent) => {
    if (event.touches.length !== 1) {
      touchAxis = null;
      return;
    }
    touchAxis = null;
    lastX = event.touches[0].clientX;
    lastY = event.touches[0].clientY;
  };
  const onTouchMove = (event: TouchEvent) => {
    if (event.touches.length !== 1) {
      return;
    }
    const x = event.touches[0].clientX;
    const y = event.touches[0].clientY;
    const dx = x - lastX;
    const dy = y - lastY;
    if (!touchAxis) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) {
        return;
      }
      touchAxis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    }
    if (touchAxis === "x" && canScroll()) {
      event.preventDefault();
      strip.scrollLeft -= dx;
    }
    lastX = x;
    lastY = y;
  };

  strip.addEventListener("wheel", onWheel, { passive: false });
  strip.addEventListener("pointerdown", onPointerDown);
  strip.addEventListener("pointermove", onPointerMove);
  strip.addEventListener("pointerup", endPointer);
  strip.addEventListener("pointercancel", endPointer);
  strip.addEventListener("touchstart", onTouchStart, { passive: true });
  strip.addEventListener("touchmove", onTouchMove, { passive: false });
  return () => {
    strip.removeEventListener("wheel", onWheel);
    strip.removeEventListener("pointerdown", onPointerDown);
    strip.removeEventListener("pointermove", onPointerMove);
    strip.removeEventListener("pointerup", endPointer);
    strip.removeEventListener("pointercancel", endPointer);
    strip.removeEventListener("touchstart", onTouchStart);
    strip.removeEventListener("touchmove", onTouchMove);
    strip.classList.remove("column-strip-dragging");
  };
}

function assignIds(columns: readonly ColumnSelection[]): ReaderColumn[] {
  return columns.map((column) => ({ ...column, id: createColumnId() }));
}

function createColumnId(): string {
  return crypto.randomUUID();
}
