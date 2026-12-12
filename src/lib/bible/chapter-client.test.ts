import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  loadReaderChapter,
  resetReaderCache,
  resetRecoverySession,
} from "./chapter-client";
import { RECOVERY_CACHE_STORAGE_KEY } from "./rcv-cache";
import type { ChapterCell, ChapterMatrix } from "./types";

describe("reader chapter loading", () => {
  beforeEach(() => {
    resetReaderCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("checks the in-memory cache before requesting another translation", async () => {
    const urls: string[] = [];
    const fetchChapter = recordingFetch(urls, () => esvMatrix());
    const first = loadReaderChapter(
      { book: "JHN", chapter: 1, translation: "esv" },
      { fetchChapter, online: true },
    );
    await first.promise;
    first.release();
    const second = loadReaderChapter(
      { book: "JHN", chapter: 1, translation: "esv" },
      { fetchChapter, online: true },
    );
    await second.promise;
    expect(urls).toEqual(["/api/bible/chapter?book=JHN&chapter=1&versions=esv"]);
  });

  it("stores Recovery text without the copyright and reuses it after one probe", async () => {
    const storage = memoryStorage();
    const urls: string[] = [];
    const fetchChapter = recordingFetch(urls, (url) =>
      url.includes("rcvText=cached")
        ? copyrightMatrix("session copyright")
        : recoveryMatrix("Fetched RcV", "fresh copyright"),
    );

    writeStored(storage);
    const stored = loadReaderChapter(
      { book: "JHN", chapter: 1, translation: "rcv" },
      { fetchChapter, online: true, storage },
    );
    const displayed = await stored.promise;
    expect(displayed.rows[0].cells.rcv?.[0].text).toBe("Stored RcV");
    expect(displayed.versions[0].attribution?.text).toBe("session copyright");
    expect(urls).toEqual([
      "/api/bible/chapter?book=JHN&chapter=1&versions=rcv&rcvText=cached",
    ]);

    urls.length = 0;
    const again = loadReaderChapter(
      { book: "ROM", chapter: 8, translation: "rcv" },
      { fetchChapter, online: true, storage },
    );
    await again.promise;
    expect(urls).toEqual([]);
    expect(storage.getItem(RECOVERY_CACHE_STORAGE_KEY)).not.toContain(
      "session copyright",
    );
  });

  it("fetches a missing Recovery chapter once and then serves it from storage", async () => {
    const storage = memoryStorage();
    const urls: string[] = [];
    const fetchChapter = recordingFetch(urls, () =>
      recoveryMatrix("Fetched RcV", "fresh copyright"),
    );
    const first = loadReaderChapter(
      { book: "JHN", chapter: 1, translation: "rcv" },
      { fetchChapter, online: true, storage },
    );
    await first.promise;
    first.release();
    resetRecoverySession();
    urls.length = 0;
    const fetchAfterReset = recordingFetch(urls, (url) =>
      url.includes("rcvText=cached")
        ? copyrightMatrix("later copyright")
        : recoveryMatrix("SERVER RcV", "server copyright"),
    );
    const second = loadReaderChapter(
      { book: "JHN", chapter: 1, translation: "rcv" },
      { fetchChapter: fetchAfterReset, online: true, storage },
    );
    const displayed = await second.promise;
    expect(displayed.rows[0].cells.rcv?.[0].text).toBe("Fetched RcV");
    expect(displayed.versions[0].attribution?.text).toBe("later copyright");
    expect(urls).toEqual([
      "/api/bible/chapter?book=JHN&chapter=1&versions=rcv&rcvText=cached",
    ]);
  });

  it("fetches Recovery text when browser storage is blocked", async () => {
    vi.stubGlobal("window", {
      get localStorage(): Storage {
        throw new DOMException("storage blocked");
      },
    });
    const urls: string[] = [];
    const load = loadReaderChapter(
      { book: "JHN", chapter: 1, translation: "rcv" },
      {
        online: true,
        fetchChapter: recordingFetch(urls, () => recoveryMatrix("Fetched RcV", "fresh copyright")),
      },
    );

    const displayed = await load.promise;

    expect(displayed.rows[0].cells.rcv?.[0].text).toBe("Fetched RcV");
    expect(urls).toEqual(["/api/bible/chapter?book=JHN&chapter=1&versions=rcv"]);
  });

  it("does not show stored Recovery text when the copyright check fails or the browser is offline", async () => {
    const storage = memoryStorage();
    writeStored(storage);
    const failed = loadReaderChapter(
      { book: "JHN", chapter: 1, translation: "rcv" },
      {
        online: true,
        storage,
        fetchChapter: async () => copyrightMatrix("", true),
      },
    );
    const failure = await failed.promise;
    expect(failure.rows).toHaveLength(0);
    expect(failure.versions[0].error?.message).toBe(
      "Recovery Version copyright could not be confirmed",
    );

    resetReaderCache();
    writeStored(storage);
    const offline = loadReaderChapter(
      { book: "JHN", chapter: 1, translation: "rcv" },
      { online: false, storage, fetchChapter: async () => recoveryMatrix("Unused", "Unused") },
    );
    const hidden = await offline.promise;
    expect(hidden.rows).toHaveLength(0);
    expect(hidden.versions[0].error?.message).toContain("offline");
  });
});

function recordingFetch(
  urls: string[],
  respond: (url: string) => ChapterMatrix,
): (url: string) => Promise<ChapterMatrix> {
  return async (url: string) => {
    urls.push(url);
    return respond(url);
  };
}

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
}

function writeStored(storage: ReturnType<typeof memoryStorage>): void {
  storage.setItem(
    RECOVERY_CACHE_STORAGE_KEY,
    JSON.stringify({
      chapters: {
        "JHN:1": {
          book: "JHN",
          chapter: 1,
          storedAt: Date.now(),
          rows: [{ verse: 1, cells: [cell("Stored RcV")] }],
        },
        "ROM:8": {
          book: "ROM",
          chapter: 8,
          storedAt: Date.now(),
          rows: [
            {
              verse: 1,
              cells: [cell("Stored Romans", "ROM", 8)],
            },
          ],
        },
      },
    }),
  );
}

function cell(text: string, book: "JHN" | "ROM" = "JHN", chapter = 1): ChapterCell {
  return {
    translation: "rcv",
    text,
    sourceReferences: [{ source: "fixture", book, chapter, verse: 1 }],
    canonicalSlots: [{ book, chapter, verse: 1 }],
    display: true,
    rowSpan: 1,
  };
}

function esvMatrix(): ChapterMatrix {
  return {
    reference: { book: "JHN", chapter: 1 },
    versions: [
      {
        translation: {
          id: "esv",
          abbreviation: "ESV",
          name: "English Standard Version",
          language: "English",
          provider: "esv",
          availability: ["old", "new"],
          direction: "ltr",
          profile: {
            approach: "Literal",
            publication: "2001",
            description: "Fixture",
            infoLinks: [],
          },
        },
        attribution: { label: "ESV", text: "ESV copyright" },
      },
    ],
    rows: [],
  };
}

function recoveryMatrix(text: string, copyright: string): ChapterMatrix {
  return {
    reference: { book: "JHN", chapter: 1 },
    versions: [
      {
        translation: {
          ...esvMatrix().versions[0].translation,
          id: "rcv",
          abbreviation: "RcV",
          name: "Recovery Version",
          provider: "lsm",
        },
        attribution: { label: "RcV", text: copyright },
      },
    ],
    rows: [
      {
        verse: 1,
        cells: { rcv: [cell(text)] },
      },
    ],
  };
}

function copyrightMatrix(copyright: string, failed = false): ChapterMatrix {
  return {
    reference: { book: "JHN", chapter: 1 },
    versions: [
      {
        translation: {
          ...esvMatrix().versions[0].translation,
          id: "rcv",
          abbreviation: "RcV",
          provider: "lsm",
        },
        ...(failed
          ? {
              error: {
                code: "upstream-unavailable" as const,
                message: "Recovery Version copyright could not be confirmed",
                provider: "lsm" as const,
                retryable: true,
              },
            }
          : { attribution: { label: "RcV", text: copyright } }),
      },
    ],
    rows: [],
  };
}
