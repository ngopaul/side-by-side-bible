import { expect, test, type Page, type Route } from "@playwright/test";

type TranslationId =
  | "nasb"
  | "nkjv"
  | "niv"
  | "rcv"
  | "esv"
  | "original";

const translations = {
  nasb: metadata("nasb", "NASB", "New American Standard Bible", "English"),
  nkjv: metadata("nkjv", "NKJV", "New King James Version", "English"),
  niv: metadata("niv", "NIV", "New International Version", "English"),
  rcv: metadata("rcv", "RcV", "Recovery Version", "English"),
  esv: metadata("esv", "ESV", "English Standard Version", "English"),
  original: metadata(
    "original",
    "OSHB",
    "Open Scriptures Hebrew Bible",
    "Hebrew",
    "rtl",
  ),
} as const;

test("opens independent chapter columns from the home page", async ({ page }) => {
  await mockChapters(page);
  await page.goto("/");

  await expect(page).toHaveURL(/\/read\?columns=JHN\.1\.esv,JHN\.1\.nasb$/);
  await expect(page.getByRole("link", { name: "About" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Settings" })).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: "Book" })).toHaveCount(2);
  await expect(page.getByRole("option", { name: "Genesis" })).toHaveCount(2);
  const columns = page.getByTestId("chapter-column");
  await expect(columns).toHaveCount(2);
  await expect(columns.nth(0).getByText("ESV text for verse 1", { exact: true })).toBeVisible();
  await expect(columns.nth(1).getByText("NASB text for verse 1", { exact: true })).toBeVisible();
  const chapterLabels = await columns
    .nth(0)
    .getByRole("combobox", { name: "Chapter" })
    .locator("option")
    .allTextContents();
  expect(chapterLabels.every((label) => /^\d+$/u.test(label))).toBe(true);

  const width = await page.getByTestId("column-strip").evaluate((strip) => {
    const slots = [...strip.querySelectorAll("[data-testid='chapter-column-slot']")];
    const sum = slots.reduce(
      (total, slot) => total + slot.getBoundingClientRect().width,
      0,
    );
    return { client: strip.clientWidth, sum };
  });
  expect(Math.abs(width.sum - width.client)).toBeLessThan(2);
});

test("keeps each column's chapter, scroll, and requests separate", async ({
  page,
}) => {
  const requests: string[] = [];
  await page.route("**/api/bible/chapter?**", async (route) => {
    requests.push(requestLabel(route));
    await fulfillChapter(route, { rowCount: 40 });
  });
  await page.goto("/read?columns=JHN.1.esv,JHN.1.nasb");
  const columns = page.getByTestId("chapter-column");
  await expect(columns.nth(1).getByText("NASB text for verse 1", { exact: true })).toBeVisible();

  const bodies = page.getByTestId("column-body");
  await bodies.nth(0).evaluate((element) => {
    element.scrollTop = 240;
  });
  expect(await bodies.nth(1).evaluate((element) => element.scrollTop)).toBe(0);
  expect(await bodies.nth(0).evaluate((element) => element.scrollTop)).toBeGreaterThan(0);

  const johnEsv = () => requests.filter((request) => request.startsWith("JHN:1:esv")).length;
  const beforeReturn = johnEsv();
  await columns.nth(0).getByRole("combobox", { name: "Chapter" }).selectOption("2");
  await expect(columns.nth(0).getByText("ESV text for verse 2", { exact: true })).toBeVisible();
  await columns.nth(0).getByRole("combobox", { name: "Chapter" }).selectOption("1");
  await expect(columns.nth(0).getByText("ESV text for verse 1", { exact: true })).toBeVisible();
  expect(johnEsv()).toBe(beforeReturn);

  await columns.nth(0).getByRole("combobox", { name: "Book" }).selectOption("GEN");
  await expect(page).toHaveURL(/columns=GEN\.1\.esv,JHN\.1\.nasb$/);
  await expect(columns.nth(0).getByText("Merged ESV verses 1–2", { exact: true })).toBeVisible();
  await expect(columns.nth(1).getByText("NASB text for verse 1", { exact: true })).toBeVisible();
  expect(requests.filter((request) => request.startsWith("JHN:1:nasb"))).toHaveLength(1);
});

test("adds and deletes columns", async ({ page }) => {
  await mockChapters(page);
  await page.goto("/read?columns=JHN.1.esv,JHN.1.nasb");
  await expect(page.getByRole("button", { name: "Link columns" })).toHaveCount(0);

  await page.getByRole("button", { name: "Add column" }).first().click();
  await expect(page).toHaveURL(/columns=JHN\.1\.esv,JHN\.1\.esv,JHN\.1\.nasb$/);
  await expect(page.getByTestId("chapter-column")).toHaveCount(3);
  await page.getByRole("button", { name: "Delete column" }).nth(1).click();
  await expect(page).toHaveURL(/columns=JHN\.1\.esv,JHN\.1\.nasb$/);
  await expect(page.getByRole("button", { name: "Delete column" }).first()).toBeEnabled();
});

test("scrolls horizontally once there are more than five columns", async ({
  page,
}) => {
  await mockChapters(page);
  await page.setViewportSize({ width: 1800, height: 800 });
  const strip = page.getByTestId("column-strip");
  const five = Array.from({ length: 5 }, () => "JHN.1.esv").join(",");
  await page.goto(`/read?columns=${five}`);
  await expect(strip).toBeVisible();
  const fiveMetrics = await strip.evaluate((element) => ({
    overflows: element.scrollWidth > element.clientWidth + 1,
    chapter: element.querySelector(".chapter-select")?.getBoundingClientRect().width ?? 0,
  }));
  expect(fiveMetrics.overflows).toBe(false);
  expect(fiveMetrics.chapter).toBeGreaterThanOrEqual(40);

  const six = Array.from({ length: 6 }, () => "JHN.1.esv").join(",");
  await page.goto(`/read?columns=${six}`);
  await expect(page.getByTestId("chapter-column")).toHaveCount(6);
  await expect(strip).toBeVisible();
  const sixMetrics = await strip.evaluate((element) => {
    const slot = element.querySelector("[data-testid='chapter-column-slot']");
    return {
      overflows: element.scrollWidth > element.clientWidth + 1,
      slot: slot?.getBoundingClientRect().width ?? 0,
      header: slot?.querySelector(".column-header")?.getBoundingClientRect().width ?? 0,
    };
  });
  expect(sixMetrics.overflows).toBe(true);
  expect(sixMetrics.slot).toBeGreaterThanOrEqual(sixMetrics.header - 1);
  await strip.evaluate((element) => {
    element.scrollLeft = 0;
  });
  await page.getByTestId("column-body").nth(2).hover();
  await page.mouse.wheel(280, 0);
  expect(await strip.evaluate((element) => element.scrollLeft)).toBeGreaterThan(150);
  const across = await strip.evaluate((element) => element.scrollLeft);
  await page.mouse.wheel(0, 180);
  expect(
    Math.abs((await strip.evaluate((element) => element.scrollLeft)) - across),
  ).toBeLessThan(5);
});

test("keeps the open reader when visiting about and coming back", async ({ page }) => {
  const requests: string[] = [];
  await page.route("**/api/bible/chapter?**", async (route) => {
    requests.push(requestLabel(route));
    await fulfillChapter(route, { rowCount: 40 });
  });
  await page.goto("/read?columns=ROM.8.esv,JHN.3.nasb");
  const body = page.getByTestId("column-body").first();
  await expect(body.getByText("ESV text for verse 1", { exact: true })).toBeVisible();
  await body.evaluate((element) => {
    element.scrollTop = 220;
  });
  const requestsBefore = requests.length;
  await page.getByRole("link", { name: "About" }).click();
  await expect(page.getByRole("heading", { name: "Translation guide" })).toBeVisible();
  await page.getByRole("link", { name: "Side-by-Side Bible" }).click();
  await expect(page).toHaveURL(/columns=ROM\.8\.esv,JHN\.3\.nasb$/);
  await expect(body.getByText("ESV text for verse 1", { exact: true })).toBeVisible();
  expect(await body.evaluate((element) => element.scrollTop)).toBeGreaterThan(150);
  expect(requests).toHaveLength(requestsBefore);
  const pageScroll = await page.evaluate(() => ({
    x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    y: document.documentElement.scrollHeight - document.documentElement.clientHeight,
  }));
  expect(pageScroll.x).toBeLessThanOrEqual(1);
  expect(pageScroll.y).toBeLessThanOrEqual(1);
});

test("explains each translation on the about page", async ({ page }) => {
  await page.goto("/about");

  await expect(page.getByRole("heading", { name: "Translation guide" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Settings" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "About" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.locator(".translation-guide article")).toHaveCount(6);
  const esv = page.locator(".translation-guide article").filter({
    hasText: "English Standard Version",
  });
  await expect(esv).toContainText("Essentially literal · Word-for-word");
  await expect(esv).toContainText("First published · 2001");
  const original = page.locator(".translation-guide article").filter({
    has: page.getByText("Original Languages", { exact: true }),
  });
  await expect(original.getByRole("link")).toHaveCount(3);
});

test("preserves merged verses, Hebrew direction, and attribution", async ({
  page,
}) => {
  await page.route("**/api/bible/chapter?**", async (route) => {
    await fulfillChapter(route);
  });
  await page.goto("/read?columns=GEN.1.esv,GEN.1.original");
  const esv = page.getByTestId("chapter-column").nth(0);
  const original = page.getByTestId("chapter-column").nth(1);
  await expect(esv.getByText("Merged ESV verses 1–2", { exact: true })).toHaveCount(1);
  await expect(esv.getByTestId("verse-row-2")).toHaveCount(0);
  await expect(original.locator(".hebrew-text").first()).toHaveAttribute("dir", "rtl");
  await expect(original.getByText("בְּרֵאשִׁית", { exact: true })).toBeVisible();
  await expect(original.getByText("Open Scriptures Hebrew Bible")).toBeVisible();
  await expect(original.getByText("CC BY 4.0")).toBeVisible();
});

test("migrates a legacy chapter URL", async ({ page }) => {
  await mockChapters(page);
  await page.goto("/read/JHN/1?versions=hebrew,greek,esv");
  await expect(page).toHaveURL(/\/read\?columns=JHN\.1\.original,JHN\.1\.esv$/);
  await expect(page.getByTestId("chapter-column")).toHaveCount(2);
  await expect(
    page.getByTestId("chapter-column").nth(0).getByRole("combobox", { name: "Translation" }),
  ).toHaveValue("original");
});

test("shows alternate original text with an accessible omission note", async ({
  page,
}) => {
  await page.route("**/api/bible/chapter?**", async (route) => {
    await fulfillChapter(route, { originalOmission: true });
  });
  await page.goto("/read?columns=MRK.11.rcv,MRK.11.original");
  const row = page.getByTestId("chapter-column").nth(1).getByTestId("verse-row-26");
  await expect(row.getByText("ει δε υμεις ουκ αφιετε", { exact: true })).toBeVisible();
  await expect(row.getByRole("link", { name: "Scrivener 1894 Textus Receptus" })).toBeVisible();
  const note = row.getByRole("button", { name: "Why this alternate Greek text is shown" });
  await note.click();
  await expect(row.getByRole("tooltip")).toContainText("Some manuscripts omit this verse.");
  await note.press("Escape");
  await expect(row.getByRole("tooltip")).toHaveCount(0);
});

test("shows isolated column errors and retries only that column", async ({ page }) => {
  let showError = true;
  const requests: string[] = [];
  await page.route("**/api/bible/chapter?**", async (route) => {
    requests.push(requestLabel(route));
    await fulfillChapter(route, { nasbError: showError });
  });
  await page.goto("/read?columns=JHN.1.esv,JHN.1.nasb");
  const columns = page.getByTestId("chapter-column");
  await expect(columns.nth(0).getByText("ESV text for verse 1", { exact: true })).toBeVisible();
  await expect(columns.nth(1).getByText("NASB is temporarily unavailable")).toBeVisible();
  showError = false;
  await columns.nth(1).getByRole("button", { name: "Retry" }).click();
  await expect(columns.nth(1).getByText("NASB text for verse 1", { exact: true })).toBeVisible();
  expect(requests.filter((request) => request.startsWith("JHN:1:esv"))).toHaveLength(1);
  expect(requests.filter((request) => request.startsWith("JHN:1:nasb")).length).toBeGreaterThan(1);
});

test("reports each unique FUMS display once", async ({ page }) => {
  let chapterRequests = 0;
  await page.route("**/api/bible/chapter?**", async (route) => {
    chapterRequests += 1;
    await fulfillChapter(route);
  });
  const reports: unknown[] = [];
  await page.route("**/api/bible/fums", async (route) => {
    reports.push(route.request().postDataJSON());
    await route.fulfill({ status: 204 });
  });
  await page.goto("/read?columns=JHN.1.niv,JHN.1.nkjv");
  await expect(page.getByText("NIV text for verse 1", { exact: true })).toBeVisible();
  await expect.poll(() => reports.length).toBe(1);
  expect(reports[0]).toMatchObject({ token: "signed-token" });
  await page.getByTestId("column-body").first().evaluate((element) => {
    element.scrollTop = 40;
  });
  await expect.poll(() => reports.length).toBe(1);
  expect(chapterRequests).toBe(2);

  await page.getByRole("combobox", { name: "Chapter" }).first().selectOption("2");
  await expect(page.getByText("NIV text for verse 2", { exact: true })).toBeVisible();
  await expect.poll(() => reports.length).toBe(2);
  await page.getByRole("combobox", { name: "Chapter" }).first().selectOption("1");
  await expect(page.getByText("NIV text for verse 1", { exact: true })).toBeVisible();
  await expect.poll(() => reports.length).toBe(3);
});

test("shows stored Recovery text only after one session copyright check", async ({
  page,
}) => {
  const requests: string[] = [];
  let copyright = "Recovery Version copyright A";
  let serverPrefix = "";
  let copyrightFailed = false;
  let offline = false;
  await page.route("**/api/bible/chapter?**", async (route) => {
    requests.push(requestLabel(route));
    if (offline) {
      await route.abort("internetdisconnected");
      return;
    }
    await fulfillChapter(route, {
      rcvCopyright: copyright,
      rcvError: copyrightFailed,
      rcvTextPrefix: serverPrefix,
    });
  });

  await page.goto("/read?columns=JHN.1.rcv,JHN.1.esv");
  const columns = page.getByTestId("chapter-column");
  await expect(columns.nth(0).getByText("RcV text for verse 1", { exact: true })).toBeVisible();
  await expect(columns.nth(0).locator(".attribution")).toContainText("copyright A");
  const stored = await page.evaluate(() =>
    localStorage.getItem("side-by-side-bible.rcv-chapters.v1"),
  );
  expect(stored).toContain("RcV text for verse 1");
  expect(stored).not.toContain("copyright");

  const requestsBeforeReuse = requests.length;
  await columns.nth(1).getByRole("combobox", { name: "Translation" }).selectOption("rcv");
  await expect(columns.nth(1).getByText("RcV text for verse 1", { exact: true })).toBeVisible();
  expect(requests).toHaveLength(requestsBeforeReuse);
  expect(requests.some((request) => request.endsWith(":cached"))).toBe(false);

  copyright = "Recovery Version copyright B";
  serverPrefix = "SERVER ";
  await page.goto("/read?columns=JHN.1.rcv,ROM.8.rcv");
  await expect(page.getByText("RcV text for verse 1", { exact: true })).toBeVisible();
  await expect(page.getByText("SERVER RcV text for verse 1", { exact: true })).toBeVisible();
  expect(requests.filter((request) => request === "JHN:1:rcv:cached")).toHaveLength(1);
  expect(requests.filter((request) => request === "ROM:8:rcv:full")).toHaveLength(1);

  copyrightFailed = true;
  await page.reload();
  await expect(page.getByText("RcV text for verse 1")).toHaveCount(0);
  await expect(page.getByText("SERVER RcV text for verse 1")).toHaveCount(0);
  await expect(
    page.getByText("Recovery Version copyright could not be confirmed").first(),
  ).toBeVisible();

  offline = true;
  copyrightFailed = false;
  await page.reload();
  await expect(page.getByText("RcV text for verse 1")).toHaveCount(0);
  await expect(page.getByText("SERVER RcV text for verse 1")).toHaveCount(0);
});

async function mockChapters(page: Page) {
  await page.route("**/api/bible/chapter?**", async (route) => {
    await fulfillChapter(route);
  });
}

function requestLabel(route: Route): string {
  const url = new URL(route.request().url());
  return `${url.searchParams.get("book")}:${url.searchParams.get("chapter")}:${url.searchParams.get("versions")}:${url.searchParams.get("rcvText") ?? "full"}`;
}

async function fulfillChapter(
  route: Route,
  options: {
    nasbError?: boolean;
    originalOmission?: boolean;
    rcvCopyright?: string;
    rcvError?: boolean;
    rcvTextPrefix?: string;
    rowCount?: number;
  } = {},
) {
  const url = new URL(route.request().url());
  const book = url.searchParams.get("book") ?? "JHN";
  const chapter = Number(url.searchParams.get("chapter") ?? "1");
  const recoveryCached = url.searchParams.get("rcvText") === "cached";
  const selected = (url.searchParams.get("versions") ?? "esv").split(",") as TranslationId[];
  const versions = selected.map((id) => ({
    translation: translationMetadata(id, book),
    attribution:
      id === "rcv" && options.rcvCopyright
        ? { label: "RcV", text: options.rcvCopyright }
        : attribution(id, book),
    ...(id === "nasb" && options.nasbError
      ? {
          attribution: undefined,
          error: {
            code: "upstream-unavailable",
            message: "NASB is temporarily unavailable",
            provider: "api-bible",
            retryable: true,
          },
        }
      : {}),
    ...(id === "rcv" && options.rcvError
      ? {
          attribution: undefined,
          error: {
            code: "upstream-unavailable",
            message: "Recovery Version copyright could not be confirmed",
            provider: "lsm",
            retryable: true,
          },
        }
      : {}),
    ...(["niv", "nkjv"].includes(id)
      ? {
          fums: {
            fumsId: "shared-display",
            token: "signed-token",
            endpoint: "/api/bible/fums",
          },
        }
      : {}),
  }));
  const rows = Array.from(
    { length: options.rowCount ?? (options.originalOmission ? 26 : 12) },
    (_, index) => index + 1,
  ).map((verse) => ({
    verse,
    cells: Object.fromEntries(
      selected
        .filter(
          (id) =>
            !(id === "nasb" && options.nasbError) &&
            !(id === "rcv" && (recoveryCached || options.rcvError)) &&
            !(id === "original" && options.originalOmission && verse === 26),
        )
        .map((id) => [
          id,
          [
            id === "esv" && book === "GEN" && verse <= 2
              ? {
                  translation: id,
                  text: "Merged ESV verses 1–2",
                  sourceReferences: [{ source: "mock", book, chapter, verse: 1 }],
                  canonicalSlots: [
                    { book, chapter, verse: 1 },
                    { book, chapter, verse: 2 },
                  ],
                  display: verse === 1,
                  rowSpan: 2,
                }
              : {
                  translation: id,
                  text:
                    id === "original" && book === "GEN" && verse === 1
                      ? "בְּרֵאשִׁית"
                      : `${id === "rcv" ? options.rcvTextPrefix ?? "" : ""}${translations[id].abbreviation} text for verse ${verse}`,
                  sourceReferences: [{ source: "mock", book, chapter, verse }],
                  canonicalSlots: [{ book, chapter, verse }],
                  display: true,
                  rowSpan: 1,
                },
          ],
        ]),
    ),
    ...(options.originalOmission && verse === 26
      ? {
          annotations: {
            original: {
              type: "manuscript-omission",
              alternateText: "ει δε υμεις ουκ αφιετε",
              language: "Greek",
              direction: "ltr",
              sourceLabel: "Scrivener 1894 Textus Receptus",
              sourceUrl: "https://github.com/byztxt/greektext-scrivener",
              license: "Public Domain",
              explanation: "Some manuscripts omit this verse.",
              provenance: "Alternate Greek: Scrivener 1894 Textus Receptus",
            },
          },
        }
      : {}),
  }));
  await route.fulfill({
    contentType: "application/json",
    body: JSON.stringify({
      reference: { book, chapter },
      versions,
      rows,
    }),
  });
}

function metadata(
  id: TranslationId,
  abbreviation: string,
  name: string,
  language: "English" | "Hebrew" | "Greek" | "Original",
  direction: "ltr" | "rtl" = "ltr",
) {
  return {
    id,
    abbreviation,
    name,
    language,
    provider: id === "esv" ? "esv" : id === "original" ? "original" : "api-bible",
    availability: id === "original" ? ["old"] : ["old", "new"],
    direction,
    profile: {
      approach: "Fixture",
      publication: "Fixture",
      description: "Fixture",
      infoLinks: [],
    },
  };
}

function translationMetadata(id: TranslationId, book: string) {
  if (id === "original" && book !== "GEN") {
    return {
      ...metadata("original", "OGNT", "Open Greek New Testament", "Greek"),
      availability: ["new"],
    };
  }
  if (id === "rcv") {
    return { ...translations.rcv, provider: "lsm" };
  }
  return translations[id];
}

function attribution(id: TranslationId, book: string) {
  if (id === "original" && book === "GEN") {
    return {
      label: "OSHB",
      text: "Open Scriptures Hebrew Bible",
      url: "https://example.invalid/oshb",
      license: "CC BY 4.0",
    };
  }
  if (id === "original") {
    return {
      label: "OGNT",
      text: "Open Greek New Testament",
      url: "https://example.invalid/ognt",
      license: "CC BY-SA 4.0",
    };
  }
  return {
    label: translations[id].abbreviation,
    text: `${translations[id].name} mock attribution`,
  };
}
