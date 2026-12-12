import { notFound, redirect } from "next/navigation";

import { isBookId, getBook, normalizeTranslationIds } from "@/lib/bible/canon";
import { readerHref } from "@/lib/reader/columns";

export default async function LegacyReaderPage({
  params,
  searchParams,
}: {
  params: Promise<{ book: string; chapter: string }>;
  searchParams: Promise<{ versions?: string | string[] }>;
}) {
  const values = await params;
  const query = await searchParams;
  const book = values.book.toUpperCase();
  const chapter = /^\d+$/u.test(values.chapter) ? Number(values.chapter) : 0;
  if (!isBookId(book) || chapter < 1 || chapter > getBook(book).chapters) {
    notFound();
  }
  const versions = normalizeTranslationIds(versionTokens(query.versions)) ?? ["esv"];
  redirect(
    readerHref(versions.map((translation) => ({ book, chapter, translation }))),
  );
}

function versionTokens(value: string | string[] | undefined): string[] {
  const raw = Array.isArray(value) ? value.join(",") : value;
  if (!raw?.trim()) {
    return ["esv", "nasb"];
  }
  return raw.split(",").map((entry) => entry.trim());
}
