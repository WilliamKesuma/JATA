import { expect, test, type Page, type Request } from "@playwright/test";
import { strToU8, zipSync } from "fflate";
import {
  asRead,
  asWrappedText,
  ENGLISH,
  INDONESIAN,
  oneColumn,
  twoColumns,
  type MadeUpCv,
} from "../made-up-cvs";
import {
  docx,
  docxOneColumn,
  docxTwoColumns,
  file,
  pdfBomb,
  pdfOneColumn,
  pdfTwoColumns,
  printPdf,
  rawPdf,
  type TestFile,
} from "./files";

const CVS = [ENGLISH, INDONESIAN];

const main = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const choose = (page: Page, chosen: TestFile) => page.getByLabel("CV file").setInputFiles(chosen);
const onStep = (page: Page, name: string) => expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

/** Records every request, and answers the label request with the right labels. */
async function watch(page: Page, labels: (count: number) => (string | null)[] = (count) => Array(count).fill("other")) {
  const requests: Request[] = [];
  const sent: string[][] = [];
  const blocked: string[] = [];
  page.on("request", (request) => requests.push(request));
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) blocked.push(message.text());
  });
  await page.route("**/api/label", async (route) => {
    const { cvLines } = route.request().postDataJSON();
    sent.push(cvLines);
    await route.fulfill({ json: { labels: labels(cvLines.length) } });
  });
  return { requests, sent, blocked };
}

/** The lines as step 3 shows them. */
async function linesRead(page: Page): Promise<string[]> {
  const rows = await page.getByTestId("cv").locator("[data-line]").allInnerTexts();
  return rows.map((row) => row.replace(/^•\s*/, "").replace(/\s+/g, " ").trim());
}

const textFile = (cv: MadeUpCv) => file("cv.txt", asWrappedText(oneColumn(cv)));

test.describe("while JATA is closed", () => {
  test("visitors see only the rebuilding message", async ({ page, request }) => {
    await page.goto("http://localhost:3212/");
    await expect(page.getByRole("heading", { name: "JATA is being rebuilt" })).toBeVisible();
    await expect(page.getByRole("button")).toHaveCount(0);
    const reply = await request.post("http://localhost:3212/api/label", { data: { cvLines: ["Experience"] } });
    expect(reply.status()).toBe(503);
  });
});

for (const cv of CVS) {
  const kinds: [string, (page: Page) => Promise<TestFile>, string[]][] = [
    ["a one-column PDF", async (page) => file("cv.pdf", await pdfOneColumn(page.context().browser()!, cv)), oneColumn(cv).map(asRead)],
    ["a two-column PDF", async (page) => file("cv.pdf", await pdfTwoColumns(page.context().browser()!, cv)), twoColumns(cv).map(asRead)],
    ["a one-column DOCX", async () => file("cv.docx", docxOneColumn(cv)), oneColumn(cv).map(asRead)],
    ["a two-column DOCX", async () => file("cv.docx", docxTwoColumns(cv)), twoColumns(cv).map(asRead)],
    ["a wrapped TXT", async () => textFile(cv), oneColumn(cv).map(asRead)],
  ];

  for (const [name, make, expected] of kinds) {
    test(`reads ${name} in ${cv.language} and sends nothing private`, async ({ page }) => {
      const { requests, sent, blocked } = await watch(page);
      const cvFile = await make(page);
      await page.goto("/");
      await choose(page, cvFile);
      await onStep(page, "Check what gets sent");
      expect(requests.filter((request) => request.method() !== "GET")).toEqual([]);

      // The button shows exactly what will go out.
      await main(page, "See exactly what's sent").click();
      const shown = await page.locator("[data-sent]").allTextContents();
      await main(page, "Label my CV").click();
      await onStep(page, "Confirm your CV");
      expect(sent).toEqual([shown]);

      const posts = requests.filter((request) => request.method() !== "GET");
      expect(posts).toHaveLength(1);
      const everything = requests.map((request) => request.url() + (request.postData() ?? "")).join("\n");
      for (const secret of cv.secrets) expect(everything).not.toContain(secret);
      expect(requests.every((request) => request.url().startsWith("http://localhost:3211/"))).toBe(true);

      expect(await linesRead(page)).toEqual(expected);
      expect(await page.getByTestId("cv").locator("p[data-line] span").count()).toBe(cv.main.filter((line) => line.bullet).length);
      expect(blocked).toEqual([]);
    });
  }
}

test.describe("files that can't be read", () => {
  const cases: [string, (page: Page) => Promise<TestFile> | TestFile, RegExp][] = [
    ["an empty file", () => file("cv.pdf", ""), /no text in it/],
    ["a broken PDF", () => file("cv.pdf", "%PDF-1.7\nnothing useful here"), /damaged/],
    ["a picture named .pdf", () => file("cv.pdf", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1, 2])), /damaged/],
    ["a program", () => file("cv.exe", new Uint8Array([0x4d, 0x5a, 0, 0])), /PDF, DOCX and TXT/],
    ["a picture named .txt", () => file("cv.txt", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1])), /PDF, DOCX and TXT/],
    ["an old or locked Word file", () => file("cv.doc", new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1])), /old \.doc format/],
    ["a PDF with a password", () => file("cv.pdf", rawPdf(strToU8("BT ET"), { encrypt: true })), /needs a password/],
    ["a PDF with no text", () => file("cv.pdf", rawPdf(strToU8("10 10 200 200 re f"))), /probably a scan/],
    [
      "a PDF with 11 pages",
      async (page) =>
        file("cv.pdf", await printPdf(page.context().browser()!, '<p style="break-after:page">A made-up page of text</p>'.repeat(10) + "End")),
      /more than 10 pages/,
    ],
    ["a file over 5 MB", () => file("cv.pdf", new Uint8Array(5 * 1024 * 1024 + 1)), /over 5 MB/],
    ["a zip that isn't a DOCX", () => file("cv.docx", zipSync({ "a.txt": strToU8("hello") })), /damaged/],
    ["a DOCX with broken XML", () => file("cv.docx", docx("<w:p>")), /damaged/],
    [
      "a DOCX that defines its own text",
      () =>
        file(
          "cv.docx",
          zipSync({ "word/document.xml": strToU8('<!DOCTYPE x [<!ENTITY a "aaaa"><!ENTITY b "&a;&a;&a;">]><x>&b;</x>') })
        ),
      /damaged/,
    ],
    ["a zip bomb", () => file("cv.docx", zipSync({ "word/document.xml": new Uint8Array(300 * 1024 * 1024) })), /far more than a CV/],
    ["a PDF bomb", () => file("cv.pdf", pdfBomb()), /far more than a CV|too long to read|damaged/],
  ];

  for (const [name, make, message] of cases) {
    test(`${name} gets a clear message and the page keeps working`, async ({ page }) => {
      const made = await make(page);
      await page.goto("/");
      // The longest time the page stopped responding, in milliseconds.
      await page.evaluate(() => {
        const state = window as unknown as { stall: number };
        let last = performance.now();
        state.stall = 0;
        setInterval(() => {
          const now = performance.now();
          state.stall = Math.max(state.stall, now - last);
          last = now;
        }, 20);
      });
      await choose(page, made);
      await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible({ timeout: 20_000 });
      expect(await page.evaluate(() => (window as unknown as { stall: number }).stall)).toBeLessThan(1000);
      await choose(page, textFile(ENGLISH));
      await onStep(page, "Check what gets sent");
    });
  }

  test("a PDF that never finishes is stopped after 15 seconds", async ({ page }) => {
    await page.route("**/pdf.worker*", (route) =>
      route.fulfill({ contentType: "text/javascript", body: "for (;;) {}" })
    );
    await page.goto("/");
    await choose(page, file("cv.pdf", rawPdf(strToU8("BT ET"))));
    await expect(main(page, "Reading…")).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: "too long to read" })).toBeVisible({ timeout: 20_000 });
    await expect(main(page, "Choose a file")).toBeEnabled();
  });
});

test("the PDF reader can't use the network", async ({ page }) => {
  let address = "";
  page.on("request", (request) => {
    if (request.url().includes("pdf.worker")) address = request.url();
  });
  await page.goto("/");
  await choose(page, file("cv.pdf", await pdfOneColumn(page.context().browser()!, ENGLISH)));
  await onStep(page, "Check what gets sent");

  const reply = await page.request.get(address);
  expect(reply.headers()["content-security-policy"]).toBe("default-src 'none'");
  // Vercel serves the same file from another folder. The rule must match there too.
  const onVercel = address.replace("/_next/static/", "/_next/static/immutable/");
  expect((await page.request.get(onVercel)).headers()["content-security-policy"]).toBe("default-src 'none'");
  const started = page.waitForEvent("worker");
  await page.evaluate((url) => void new Worker(url, { type: "module" }), address);
  const worker = await started;
  expect(await worker.evaluate(() => fetch("/").then(() => "sent", () => "blocked"))).toBe("blocked");
});

test("Paste text instead moves the focus into the text box", async ({ page }) => {
  await page.goto("/");
  await main(page, "Paste text instead").click();
  await expect(page.getByLabel("Your CV as text")).toBeFocused();
  await page.keyboard.insertText("Ona Madeup\nExperience");
  await main(page, "Use this text").click();
  // Coming back, the title takes the focus and the text is still there.
  await main(page, "Back").click();
  await expect(page.getByRole("heading", { level: 1, name: "Add your CV" })).toBeFocused();
  await expect(page.getByLabel("Your CV as text")).toHaveValue("Ona Madeup\nExperience");
});

test.describe("step 2", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
  });

  test("shows what was removed first and keeps the text closed", async ({ page }) => {
    await choose(page, textFile(ENGLISH));
    await expect(page.getByRole("list", { name: "Private details" }).getByRole("listitem")).toHaveCount(8);
    await expect(page.getByTestId("outgoing")).toHaveCount(0);
  });

  test("shows only what is sent, and says where a line is cut without using colour", async ({ page }) => {
    const { sent } = await watch(page);
    await choose(page, textFile(ENGLISH));
    await main(page, "See exactly what's sent").click();
    await expect(page.getByText("Only the start of each line is sent.")).toBeVisible();

    const shown = page.getByTestId("outgoing");
    const cut = shown.getByRole("paragraph").filter({ hasText: "Planned weekly rotas" });
    await expect(cut).toHaveText("- Planned weekly rotas for 14 baristas across three… (line cut here)");
    // Screen readers hear words in place of the dots, and a whole line gets neither.
    await expect(cut).toMatchAriaSnapshot("- paragraph: \"- Planned weekly rotas for 14 baristas across three (line cut here)\"");
    await expect(shown.getByRole("paragraph").filter({ hasText: "Agreed new" })).toHaveText(
      "- Agreed new delivery times with five suppliers."
    );
    await expect(shown).not.toContainText("unplanned overtime");

    // Selecting a cut line picks up the sent words only.
    await cut.click({ clickCount: 3 });
    await expect(page.getByLabel("Something private still there?")).toHaveValue(
      "- Planned weekly rotas for 14 baristas across three"
    );
    const lines = await page.locator("[data-sent]").allTextContents();
    await main(page, "Label my CV").click();
    await onStep(page, "Confirm your CV");
    expect(sent).toEqual([lines]);
  });

  test("lets the user undo, and remove what was missed by selecting it", async ({ page }) => {
    const { sent } = await watch(page);
    await choose(page, textFile(ENGLISH));
    await page.getByRole("button", { name: "Undo marlow.q@example.com" }).click();
    await expect(page.getByText("Will be sent")).toBeVisible();
    await main(page, "See exactly what's sent").click();

    await page.getByText("Invented University", { exact: true }).click({ clickCount: 3 });
    await expect(page.getByLabel("Something private still there?")).toHaveValue("Invented University");
    await main(page, "Remove").click();
    await expect(page.getByText("Removed “Invented University”.")).toBeVisible();

    await main(page, "Label my CV").click();
    await onStep(page, "Confirm your CV");
    const body = sent[0].join("\n");
    expect(body).toContain("marlow.q@example.com");
    expect(body).not.toContain("Invented University");
    // It is only hidden from the AI. The user's own copy keeps it.
    expect(await linesRead(page)).toContain("Invented University");
  });
});

test.describe("when the AI can't answer", () => {
  const failures: [string, Parameters<Parameters<Page["route"]>[1]>[0] extends infer R ? (route: R) => Promise<void> : never, RegExp][] = [
    ["busy", (route) => route.fulfill({ status: 503, json: { error: "The AI is busy. Try again in 40 seconds." } }), /40 seconds/],
    ["at its limit", (route) => route.fulfill({ status: 429, json: { error: "JATA has reached today's limit." } }), /today's limit/],
    ["unreachable", (route) => route.abort(), /couldn't reach the server/],
    ["sending a web page instead", (route) => route.fulfill({ status: 500, body: "<html>" }), /couldn't reach the server/],
  ];

  for (const [name, fail, message] of failures) {
    test(`because it is ${name}, the text is kept and both ways on work`, async ({ page }) => {
      let broken = true;
      await page.route("**/api/label", (route) =>
        broken
          ? fail(route)
          : route.fulfill({ json: { labels: Array(route.request().postDataJSON().cvLines.length).fill("other") } })
      );
      await page.goto("/");
      await choose(page, textFile(INDONESIAN));
      await main(page, "Label my CV").click();
      await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
      await expect(main(page, "Try again")).toBeEnabled();

      if (name === "busy") {
        broken = false;
        await main(page, "Try again").click();
        await onStep(page, "Confirm your CV");
        expect(await linesRead(page)).toEqual(oneColumn(INDONESIAN).map(asRead));
        return;
      }
      await main(page, "Label by hand").click();
      await expect(page.getByText("JATA made a first guess")).toBeVisible();
      expect(await linesRead(page)).toEqual(oneColumn(INDONESIAN).map(asRead));
      await expect(page.getByLabel(/^Label for/)).toHaveCount(1);
      await expect(page.getByLabel("Label for “Staf Administrasi Gudang”")).toHaveValue("");
      await page.getByLabel("Label for “Staf Administrasi Gudang”").selectOption("headline");
      await expect(page.getByText("Everything has a label. Check it reads right, then save.")).toBeVisible();
    });
  }

  test("the real server without a key gives a message, not a dead end", async ({ page }) => {
    await page.goto("/");
    await choose(page, textFile(ENGLISH));
    await main(page, "Label my CV").click();
    await expect(page.getByRole("alert").filter({ hasText: "isn't set up" })).toBeVisible();
    await expect(main(page, "Label by hand")).toBeEnabled();
  });
});

test.describe("step 3", () => {
  test.beforeEach(async ({ page }) => {
    await watch(page);
    await page.goto("/");
    await choose(page, textFile(ENGLISH));
    await main(page, "Label my CV").click();
    await onStep(page, "Confirm your CV");
  });

  test("reads like a CV, with no dropdowns and no title twice", async ({ page }) => {
    await expect(page.getByText("Everything has a label. Check it reads right, then save.")).toBeVisible();
    await expect(page.locator("select, textarea")).toHaveCount(0);
    const titles = await page.getByRole("heading", { level: 2 }).allInnerTexts();
    expect(titles.slice(1)).toEqual(["Summary", "Experience", "Volunteering", "Skills", "Education", "Certificates"]);
    await expect(main(page, "Save my CV")).toHaveCount(2);
  });

  test("Edit opens the text, label, merge, split and delete together", async ({ page }) => {
    await page.getByRole("button", { name: /Edit.*Trained six/ }).click();
    await expect(page.getByLabel("Line text")).toBeFocused();
    await expect(page.locator("select")).toHaveCount(1);
    for (const name of ["Merge with the line above", "Split into two lines", "Delete line"]) {
      await expect(main(page, name)).toBeVisible();
    }
    await page.locator("select").selectOption("job_point");
    await main(page, "Done").click();
    await expect(page.locator("select")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Edit.*Trained six/ })).toBeFocused();
  });

  test("shows the split hint again when there is nothing to split", async ({ page }) => {
    const before = await linesRead(page);
    await page.getByRole("button", { name: /Edit.*Trained six/ }).click();
    const box = page.getByLabel("Line text");
    const hint = "To split, first click in the text where the second line should start.";
    await expect(page.getByText(hint)).toBeVisible();
    await expect(page.getByRole("alert").filter({ hasText: hint })).toHaveCount(0);
    for (const edge of ["start", "end"]) {
      await box.evaluate((element: HTMLTextAreaElement, side) => {
        const at = side === "start" ? 0 : element.value.length;
        element.setSelectionRange(at, at);
      }, edge);
      await main(page, "Split into two lines").click();
      await expect(page.getByRole("alert").filter({ hasText: hint })).toBeVisible();
      await expect(box).toBeFocused();
    }
    await main(page, "Done").click();
    expect(await linesRead(page)).toEqual(before);
  });

  test("edits, merges, splits and deletes lines", async ({ page }) => {
    await page.getByRole("button", { name: /Edit.*Trained six/ }).click();
    await page.getByLabel("Line text").fill("Trained seven new starters. Wrote a guide.");
    await page.getByLabel("Line text").evaluate((box: HTMLTextAreaElement) => box.setSelectionRange(27, 27));
    await main(page, "Split into two lines").click();
    expect(await linesRead(page)).toEqual(expect.arrayContaining(["Trained seven new starters.", "Wrote a guide."]));
    await page.getByRole("button", { name: /Edit.*Wrote a guide/ }).click();
    await main(page, "Merge with the line above").click();
    expect(await linesRead(page)).toContain("Trained seven new starters. Wrote a guide.");
    await page.getByRole("button", { name: /Edit.*Trained seven/ }).click();
    await main(page, "Delete line").click();
    expect((await linesRead(page)).join()).not.toContain("Trained seven");
  });

  test("saves in this browser only, and deletes", async ({ page }) => {
    await expect(page.getByText(/Saved only in this browser.*shared computer/)).toHaveCount(2);
    await main(page, "Save my CV").first().click();
    await onStep(page, "Your CV is saved");
    await page.reload();
    await main(page, "Open my CV").click();
    expect(await linesRead(page)).toEqual(oneColumn(ENGLISH).map(asRead));
    page.on("dialog", (dialog) => dialog.accept());
    await main(page, "Delete my CV").click();
    await onStep(page, "Add your CV");
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
  });
});

test("unsure lines come first, with their dropdowns open", async ({ page }) => {
  await watch(page, (count) => Array.from({ length: count }, (_, index) => (index === 0 || index === 2 ? null : "other")));
  await page.goto("/");
  await choose(page, textFile(ENGLISH));
  await main(page, "Label my CV").click();
  await expect(page.getByText("2 lines need a label. Choose them below, then save.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 }).first()).toHaveText("Not sure");
  await expect(page.locator("select")).toHaveCount(2);
  // The CV below stays complete and in order.
  expect(await linesRead(page)).toEqual(oneColumn(ENGLISH).map(asRead));

  await page.locator("select").first().selectOption("headline");
  await expect(page.getByText("1 line needs a label.")).toBeVisible();
  await page.locator("select").last().selectOption("summary");
  await expect(page.getByText("Everything has a label. Check it reads right, then save.")).toBeVisible();
  await main(page, "Save my CV").first().click();
  await onStep(page, "Your CV is saved");
});

test("a CV over either limit opens in the text box, ready to shorten", async ({ page }) => {
  await page.goto("/");
  await choose(page, file("cv.txt", "• Cleaned\n".repeat(101)));
  await expect(page.getByRole("alert").filter({ hasText: "101 lines and the limit is 100" })).toBeVisible();
  await choose(page, file("cv.txt", `• ${"Did a made-up thing. ".repeat(20)}\n`.repeat(25)));
  await expect(page.getByRole("alert").filter({ hasText: "the limit is 10,000" })).toBeVisible();
  await page.getByLabel("Your CV as text").fill("Ona Madeup\nExperience\nMade-up Cafe, 2019");
  await main(page, "Use this text").click();
  await onStep(page, "Check what gets sent");
});

test("the whole flow works with only a keyboard", async ({ page }) => {
  await watch(page);
  await page.goto("/");
  const pressOn = async (name: string) => {
    for (let presses = 0; presses < 200; presses++) {
      await page.keyboard.press("Tab");
      if (await main(page, name).evaluate((button) => button === document.activeElement).catch(() => false)) {
        return page.keyboard.press("Enter");
      }
    }
    throw new Error(`Couldn't reach ${name}`);
  };
  await pressOn("Paste text instead");
  await expect(page.getByLabel("Your CV as text")).toBeFocused();
  await page.keyboard.insertText("Ona Madeup\nona@example.com\nExperience\nMade-up Cafe, 2019");
  await pressOn("Use this text");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await pressOn("Label my CV");
  await onStep(page, "Confirm your CV");
  // Edit a line and come back to it without a mouse.
  await page.getByRole("button", { name: /Edit.*Made-up Cafe/ }).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("!");
  await pressOn("Done");
  await expect(page.getByRole("button", { name: /Edit.*!/ })).toBeFocused();
  await page.getByRole("heading", { level: 1 }).focus();
  await page.keyboard.press("Tab");
  await expect(main(page, "Save my CV").first()).toBeFocused();
  await page.keyboard.press("Enter");
  await onStep(page, "Your CV is saved");
});

test("every step fits a 375 px phone, with buttons at least 44 px tall", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await watch(page, (count) => Array.from({ length: count }, (_, index) => (index === 0 ? null : "other")));
  const fits = async () => {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    for (const button of await page.locator("button:visible, select:visible").all()) {
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
  };
  await page.goto("/");
  await fits();
  await choose(page, textFile(INDONESIAN));
  await main(page, "See exactly what's sent").click();
  await fits();
  await main(page, "Label my CV").click();
  await onStep(page, "Confirm your CV");
  await fits();
  await page.getByRole("button", { name: /Edit.*Melatih/ }).click();
  await fits();
});
