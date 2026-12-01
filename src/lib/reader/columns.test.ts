import { describe, expect, it } from "vitest";

import {
  MAX_COLUMNS,
  parseColumnsParam,
  readerHref,
  serializeColumns,
  withBook,
} from "./columns";

describe("reader columns", () => {
  it("uses John 1 ESV and NASB when the query is empty or invalid", () => {
    const defaults = [
      { book: "JHN", chapter: 1, translation: "esv" },
      { book: "JHN", chapter: 1, translation: "nasb" },
    ];
    expect(parseColumnsParam(null)).toEqual(defaults);
    expect(parseColumnsParam("")).toEqual(defaults);
    expect(parseColumnsParam("not-a-column,ZZZ.1.esv,JHN.0.esv")).toEqual(
      defaults,
    );
  });

  it("parses, normalizes, and serializes column selections", () => {
    const columns = parseColumnsParam(" jhn.1.hebrew,1CO.13.NASB,ROM.8.greek ");
    expect(columns).toEqual([
      { book: "JHN", chapter: 1, translation: "original" },
      { book: "1CO", chapter: 13, translation: "nasb" },
      { book: "ROM", chapter: 8, translation: "original" },
    ]);
    expect(serializeColumns(columns)).toBe(
      "JHN.1.original,1CO.13.nasb,ROM.8.original",
    );
    expect(readerHref(columns)).toBe(
      "/read?columns=JHN.1.original,1CO.13.nasb,ROM.8.original",
    );
  });

  it("drops invalid entries and keeps duplicate columns", () => {
    expect(parseColumnsParam("JHN.99.esv,PSA.150.rcv,PSA.150.rcv")).toEqual([
      { book: "PSA", chapter: 150, translation: "rcv" },
      { book: "PSA", chapter: 150, translation: "rcv" },
    ]);
  });

  it("caps the query at 8 columns", () => {
    const value = Array.from({ length: 9 }, (_, index) => `JHN.${index + 1}.esv`).join(
      ",",
    );
    const columns = parseColumnsParam(value);
    expect(columns).toHaveLength(MAX_COLUMNS);
    expect(columns.at(-1)?.chapter).toBe(8);
  });

  it("clamps the chapter when the book is shorter", () => {
    expect(
      withBook({ book: "PSA", chapter: 150, translation: "esv" }, "JHN"),
    ).toEqual({ book: "JHN", chapter: 21, translation: "esv" });
  });
});
