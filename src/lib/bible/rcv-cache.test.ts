import { describe, expect, it } from "vitest";

import {
  RECOVERY_CACHE_STORAGE_KEY,
  RECOVERY_CACHE_TTL_MS,
  applyStoredRecoveryChapter,
  matrixFromStoredRecovery,
  readStoredRecoveryChapter,
  writeStoredRecoveryChapter,
  type RecoveryCacheStorage,
} from "./rcv-cache";
import type { ChapterCell, ChapterMatrix } from "./types";

const now = 1_700_000_000_000;

describe("Recovery Version local cache", () => {
  it("stores chapter text without the copyright statement", () => {
    const storage = memoryStorage();

    writeStoredRecoveryChapter(storage, matrix(), now);

    const stored = readStoredRecoveryChapter(storage, "JHN", 3, now);
    expect(stored?.rows).toHaveLength(2);
    expect(stored?.rows[0].cells[0].text).toBe("In the beginning");
    expect(storage.getItem(RECOVERY_CACHE_STORAGE_KEY)).not.toContain(
      "live copyright",
    );
    expect(storage.getItem(RECOVERY_CACHE_STORAGE_KEY)).not.toContain("ESV");
  });

  it("builds a display matrix from stored verses and a live copyright notice", () => {
    const storage = memoryStorage();
    writeStoredRecoveryChapter(storage, matrix(), now);
    const stored = readStoredRecoveryChapter(storage, "JHN", 3, now);
    const displayed = matrixFromStoredRecovery(stored!, "updated copyright");
    expect(displayed?.versions[0].attribution?.text).toBe("updated copyright");
    expect(displayed?.rows[0].cells.rcv?.[0].text).toBe("In the beginning");
    expect(matrixFromStoredRecovery(stored!, "  ")).toBeUndefined();
  });

  it("expires chapters after 14 days and drops invalid entries", () => {
    const storage = memoryStorage();
    writeStoredRecoveryChapter(storage, matrix(), now);

    expect(
      readStoredRecoveryChapter(
        storage,
        "JHN",
        3,
        now + RECOVERY_CACHE_TTL_MS - 1,
      )?.rows,
    ).toHaveLength(2);
    expect(
      readStoredRecoveryChapter(storage, "JHN", 3, now + RECOVERY_CACHE_TTL_MS),
    ).toBeUndefined();
    expect(storage.getItem(RECOVERY_CACHE_STORAGE_KEY)).toBeNull();

    storage.setItem(
      RECOVERY_CACHE_STORAGE_KEY,
      JSON.stringify({
        chapters: {
          "JHN:3": { book: "GEN", chapter: 1, storedAt: now, rows: [] },
        },
      }),
    );
    expect(readStoredRecoveryChapter(storage, "JHN", 3, now)).toBeUndefined();
  });

  it("shows stored verses only with a live copyright statement", () => {
    const storage = memoryStorage();
    writeStoredRecoveryChapter(storage, matrix(), now);
    const stored = readStoredRecoveryChapter(storage, "JHN", 3, now);
    if (!stored) {
      throw new Error("expected stored chapter");
    }

    const displayed = applyStoredRecoveryChapter(
      matrix({ rows: [], copyright: "updated copyright" }),
      stored,
    );
    expect(displayed?.rows.map((row) => row.verse)).toEqual([1, 2]);
    expect(displayed?.rows[0].cells.rcv?.[0].text).toBe("In the beginning");
    expect(displayed?.rows[0].cells.esv?.[0].text).toBeUndefined();
    expect(displayed?.versions[0].attribution?.text).toBe("updated copyright");

    const withOtherTranslation = applyStoredRecoveryChapter(
      matrix({ copyright: "updated copyright" }),
      stored,
    );
    expect(withOtherTranslation?.rows[0].cells.esv?.[0].text).toBe(
      "ESV verse 1",
    );
    expect(withOtherTranslation?.rows[0].cells.rcv?.[0].text).toBe(
      "In the beginning",
    );
    expect(withOtherTranslation?.rows[0].annotations?.original).toMatchObject({
      type: "manuscript-omission",
    });

    expect(
      applyStoredRecoveryChapter(
        matrix({ copyright: "   ", rows: [] }),
        stored,
      ),
    ).toBeUndefined();
    expect(
      applyStoredRecoveryChapter(
        matrix({
          copyright: "updated copyright",
          rows: [],
          error: true,
        }),
        stored,
      ),
    ).toBeUndefined();
  });

  it("drops the oldest chapter when storage is full", () => {
    const storage = memoryStorage();
    writeStoredRecoveryChapter(storage, matrix({ chapter: 1, text: "one" }), now);
    writeStoredRecoveryChapter(
      storage,
      matrix({ chapter: 2, text: "two" }),
      now + 1,
    );
    let remainingFailures = 2;
    const write = storage.setItem.bind(storage);
    storage.setItem = (key, value) => {
      if (remainingFailures > 0) {
        remainingFailures -= 1;
        throw new Error("quota");
      }
      write(key, value);
    };

    writeStoredRecoveryChapter(
      storage,
      matrix({ chapter: 3, text: "three" }),
      now + 2,
    );

    expect(readStoredRecoveryChapter(storage, "JHN", 1, now + 2)).toBeUndefined();
    expect(readStoredRecoveryChapter(storage, "JHN", 2, now + 2)).toBeUndefined();
    expect(
      readStoredRecoveryChapter(storage, "JHN", 3, now + 2)?.rows[0].cells[0]
        .text,
    ).toBe("three");
  });
});

function memoryStorage(): RecoveryCacheStorage {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
}

function matrix(
  options: {
    chapter?: number;
    text?: string;
    copyright?: string;
    rows?: ChapterMatrix["rows"];
    error?: boolean;
  } = {},
): ChapterMatrix {
  const chapter = options.chapter ?? 3;
  const text = options.text ?? "In the beginning";
  const rows =
    options.rows ??
    [1, 2].map((verse) => ({
      verse,
      cells: {
        rcv: [cell(chapter, verse, verse === 1 ? text : `${text} ${verse}`)],
        esv: [cell(chapter, verse, `ESV verse ${verse}`, "esv")],
      },
      ...(verse === 1
        ? {
            annotations: {
              original: {
                type: "manuscript-omission" as const,
                alternateText: "alternate",
                language: "Greek" as const,
                direction: "ltr" as const,
                sourceLabel: "Source",
                sourceUrl: "https://example.invalid",
                license: "Public Domain",
                explanation: "Omitted",
                provenance: "Fixture",
              },
            },
          }
        : {}),
    }));
  return {
    reference: { book: "JHN", chapter },
    versions: [
      {
        translation: {
          id: "rcv",
          abbreviation: "RcV",
          name: "Recovery Version",
          language: "English",
          provider: "lsm",
          availability: ["old", "new"],
          direction: "ltr",
          profile: {
            approach: "Literal",
            publication: "1999",
            description: "Study translation",
            infoLinks: [],
          },
        },
        ...(!options.error
          ? { attribution: { label: "RcV", text: options.copyright ?? "live copyright" } }
          : {}),
        ...(options.error
          ? {
              error: {
                code: "upstream-unavailable" as const,
                message: "copyright unavailable",
                provider: "lsm" as const,
                retryable: true,
              },
            }
          : {}),
      },
    ],
    rows,
  };
}

function cell(
  chapter: number,
  verse: number,
  text: string,
  translation: "rcv" | "esv" = "rcv",
): ChapterCell {
  return {
    translation,
    text,
    sourceReferences: [
      { source: "fixture", book: "JHN", chapter, verse },
    ],
    canonicalSlots: [{ book: "JHN", chapter, verse }],
    display: true,
    rowSpan: 1,
  };
}
