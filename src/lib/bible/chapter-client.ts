import { getTranslation } from "@/lib/bible/canon";
import {
  matrixFromStoredRecovery,
  readStoredRecoveryChapter,
  writeStoredRecoveryChapter,
  type RecoveryCacheStorage,
} from "@/lib/bible/rcv-cache";
import type {
  BookId,
  ChapterMatrix,
  FumsReport,
  TranslationId,
} from "@/lib/bible/types";

const MAX_CACHED_CHAPTERS = 8;
const COPYRIGHT_ERROR = "Recovery Version copyright could not be confirmed";
const OFFLINE_ERROR = "Recovery Version text is unavailable while offline.";

const chapterCache = new Map<string, ChapterMatrix>();
const chapterRequests = new Map<string, ChapterRequest>();
const fumsReportedThisFrame = new Set<string>();

let sessionCopyright: string | undefined;
let sessionCopyrightError: string | undefined;
let copyrightProbe: Promise<string | undefined> | undefined;
let memoryDeviceId: string | undefined;
let memorySessionId: string | undefined;

interface ChapterRequest {
  controller: AbortController;
  promise: Promise<ChapterMatrix>;
  users: number;
  settled: boolean;
  abortTimer?: ReturnType<typeof setTimeout>;
}

export interface ChapterLoad {
  promise: Promise<ChapterMatrix>;
  release: () => void;
}

interface LoadOptions {
  retry?: boolean;
  online?: boolean;
  storage?: RecoveryCacheStorage;
  fetchChapter?: (url: string) => Promise<ChapterMatrix>;
}

export function resetReaderCache(): void {
  chapterCache.clear();
  for (const request of chapterRequests.values()) {
    request.controller.abort();
  }
  chapterRequests.clear();
  fumsReportedThisFrame.clear();
  sessionCopyright = undefined;
  sessionCopyrightError = undefined;
  copyrightProbe = undefined;
}

export function resetRecoverySession(): void {
  sessionCopyright = undefined;
  sessionCopyrightError = undefined;
  copyrightProbe = undefined;
}

export function loadReaderChapter(
  request: {
    book: BookId;
    chapter: number;
    translation: TranslationId;
  },
  options: LoadOptions = {},
): ChapterLoad {
  if (request.translation === "rcv") {
    return loadRecoveryChapter(request, options);
  }
  const key = cacheKey(request);
  if (!options.retry) {
    const cached = chapterCache.get(key);
    if (cached) {
      touchCache(key, cached);
      return immediate(cached);
    }
  }
  const pending = fetchChapter(
    chapterUrl(request, false),
    key,
    options.fetchChapter,
  );
  return {
    promise: pending.promise.then((matrix) => {
      touchCache(key, matrix);
      return matrix;
    }),
    release: pending.release,
  };
}

export function reportDisplayedFums(report: FumsReport): void {
  if (fumsReportedThisFrame.has(report.fumsId)) {
    return;
  }
  fumsReportedThisFrame.add(report.fumsId);
  requestAnimationFrame(() => fumsReportedThisFrame.delete(report.fumsId));
  const deviceId = trackingId("local", "device");
  const sessionId = trackingId("session", "session");
  void fetch(report.endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: report.token,
      deviceId,
      sessionId,
    }),
    keepalive: true,
  });
}

function loadRecoveryChapter(
  request: { book: BookId; chapter: number },
  options: LoadOptions,
): ChapterLoad {
  const online = options.online ?? defaultOnline();
  if (!online) {
    return immediate(recoveryError(request, OFFLINE_ERROR));
  }
  const storage = options.storage ?? defaultStorage();
  if (!options.retry && storage) {
    const stored = readStoredRecoveryChapter(storage, request.book, request.chapter);
    if (stored) {
      const probe = ensureSessionCopyright(request, options.fetchChapter);
      return {
        promise: probe.then((copyright) => {
          const displayed = copyright
            ? matrixFromStoredRecovery(stored, copyright)
            : undefined;
          return displayed ?? recoveryError(request, sessionCopyrightError ?? COPYRIGHT_ERROR);
        }),
        release: () => {},
      };
    }
  }
  const pending = fetchChapter(
    chapterUrl({ ...request, translation: "rcv" }, false),
    `${cacheKey({ ...request, translation: "rcv" })}:text`,
    options.fetchChapter,
  );
  return {
    promise: pending.promise.then((matrix) => {
      if (storage) {
        writeStoredRecoveryChapter(storage, matrix);
      }
      rememberSessionCopyright(matrix);
      return matrix;
    }),
    release: pending.release,
  };
}

function ensureSessionCopyright(
  request: { book: BookId; chapter: number },
  fetchChapterImpl: LoadOptions["fetchChapter"],
): Promise<string | undefined> {
  if (sessionCopyright) {
    return Promise.resolve(sessionCopyright);
  }
  if (sessionCopyrightError) {
    return Promise.resolve(undefined);
  }
  if (!copyrightProbe) {
    const pending = fetchChapter(
      chapterUrl({ ...request, translation: "rcv" }, true),
      "rcv-session-copyright",
      fetchChapterImpl,
    );
    copyrightProbe = pending.promise
      .then((matrix) => {
        const notice = copyrightNotice(matrix);
        if (notice) {
          sessionCopyright = notice;
          sessionCopyrightError = undefined;
          return notice;
        }
        sessionCopyrightError = copyrightFailure(matrix);
        return undefined;
      })
      .catch(() => {
        sessionCopyrightError = COPYRIGHT_ERROR;
        return undefined;
      })
      .finally(() => {
        pending.release();
      });
  }
  return copyrightProbe;
}

function rememberSessionCopyright(matrix: ChapterMatrix): void {
  const notice = copyrightNotice(matrix);
  if (!notice) {
    return;
  }
  sessionCopyright = notice;
  sessionCopyrightError = undefined;
}

function copyrightNotice(matrix: ChapterMatrix): string | undefined {
  const version = matrix.versions.find((entry) => entry.translation.id === "rcv");
  const notice = version && !version.error ? version.attribution?.text.trim() : "";
  return notice || undefined;
}

function copyrightFailure(matrix: ChapterMatrix): string {
  return (
    matrix.versions.find((entry) => entry.translation.id === "rcv")?.error?.message ??
    COPYRIGHT_ERROR
  );
}

function recoveryError(
  request: { book: BookId; chapter: number },
  message: string,
): ChapterMatrix {
  return {
    reference: request,
    versions: [
      {
        translation: getTranslation("rcv"),
        error: {
          code: "upstream-unavailable",
          message,
          provider: "lsm",
          retryable: true,
        },
      },
    ],
    rows: [],
  };
}

function chapterUrl(
  request: { book: BookId; chapter: number; translation: TranslationId },
  recoveryTextCached: boolean,
): string {
  const query = new URLSearchParams({
    book: request.book,
    chapter: String(request.chapter),
    versions: request.translation,
  });
  if (recoveryTextCached) {
    query.set("rcvText", "cached");
  }
  return `/api/bible/chapter?${query}`;
}

function cacheKey(request: {
  book: BookId;
  chapter: number;
  translation: TranslationId;
}): string {
  return `${request.book}:${request.chapter}:${request.translation}`;
}

function immediate(matrix: ChapterMatrix): ChapterLoad {
  return { promise: Promise.resolve(matrix), release: () => {} };
}

function fetchChapter(
  url: string,
  key: string,
  fetchChapterImpl: LoadOptions["fetchChapter"],
): ChapterLoad {
  if (fetchChapterImpl) {
    return { promise: fetchChapterImpl(url), release: () => {} };
  }
  return acquireChapterRequest(key, url);
}

function defaultOnline(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

function defaultStorage(): RecoveryCacheStorage | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function touchCache(key: string, matrix: ChapterMatrix): void {
  chapterCache.delete(key);
  chapterCache.set(key, matrix);
  while (chapterCache.size > MAX_CACHED_CHAPTERS) {
    const oldest = chapterCache.keys().next().value;
    if (!oldest) {
      break;
    }
    chapterCache.delete(oldest);
  }
}

function acquireChapterRequest(key: string, url: string): ChapterLoad {
  let request = chapterRequests.get(key);
  if (!request) {
    const controller = new AbortController();
    request = {
      controller,
      users: 0,
      settled: false,
      promise: fetch(url, {
        cache: "no-store",
        signal: controller.signal,
      }).then(async (response) => {
        if (!response.ok) {
          throw new Error(`Chapter request failed with ${response.status}`);
        }
        return (await response.json()) as ChapterMatrix;
      }),
    };
    const created = request;
    void request.promise
      .finally(() => {
        created.settled = true;
        if (created.users === 0) {
          chapterRequests.delete(key);
        }
      })
      .catch(() => {});
    chapterRequests.set(key, request);
  }
  if (request.abortTimer) {
    clearTimeout(request.abortTimer);
    request.abortTimer = undefined;
  }
  request.users += 1;
  const acquired = request;
  return {
    promise: request.promise,
    release: () => {
      acquired.users = Math.max(0, acquired.users - 1);
      if (acquired.users > 0) {
        return;
      }
      if (acquired.settled) {
        chapterRequests.delete(key);
        return;
      }
      acquired.abortTimer = setTimeout(() => {
        if (acquired.users === 0) {
          acquired.controller.abort();
          chapterRequests.delete(key);
        }
      }, 0);
    },
  };
}

function trackingId(kind: "local" | "session", name: "device" | "session"): string {
  const key = `side-by-side-bible.${name}-id`;
  try {
    const storage = kind === "local" ? window.localStorage : window.sessionStorage;
    const stored = storage.getItem(key);
    if (stored) {
      return stored;
    }
    const created = crypto.randomUUID();
    storage.setItem(key, created);
    return created;
  } catch {
    if (name === "device") {
      memoryDeviceId ??= crypto.randomUUID();
      return memoryDeviceId;
    }
    memorySessionId ??= crypto.randomUUID();
    return memorySessionId;
  }
}
