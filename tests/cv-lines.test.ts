import { describe, expect, it } from "vitest";
import { linesFromText } from "@/lib/cv/lines";
import { linesFromPdf, type PdfItem } from "@/lib/cv/pdf-lines";
import { guessLabels, settleLabel } from "@/lib/cv/headings";
import { MAX_CV_CHARS, MAX_CV_LINE_CHARS, MAX_CV_LINES } from "@/lib/limits";
import { asRead, asWrappedText, ENGLISH, INDONESIAN, longer, oneColumn } from "./made-up-cvs";

const texts = (text: string) => linesFromText(text).map((line) => line.text);

describe("plain text", () => {
  it.each([ENGLISH, INDONESIAN])("joins wrapped lines in a CV in $language", (cv) => {
    const lines = linesFromText(asWrappedText(oneColumn(cv)));
    expect(lines.map((line) => line.text)).toEqual(oneColumn(cv).map(asRead));
    expect(lines.map((line) => line.bullet)).toEqual(oneColumn(cv).map((line) => line.bullet === true));
  });

  it("leaves text alone when it wasn't wrapped", () => {
    const text = `Experience\nBarista, Made-up Cafe\n${"Served many customers ".repeat(9).trim()}\nlatte art\nCleaned`;
    expect(texts(text)).toEqual(text.split("\n"));
  });

  it("reads bullet marks, and keeps dashes inside a line", () => {
    expect(linesFromText("• One\n- Two\n* Three\no Four\n\uf0b7 Five\nSix - not a bullet\n-5% waste")).toEqual([
      { text: "One", bullet: true },
      { text: "Two", bullet: true },
      { text: "Three", bullet: true },
      { text: "Four", bullet: true },
      { text: "Five", bullet: true },
      { text: "Six - not a bullet", bullet: false },
      { text: "-5% waste", bullet: false },
    ]);
  });

  it("joins a word that broke at its hyphen", () => {
    expect(texts("• Led customer-\n  facing work")).toEqual(["Led customer-facing work"]);
  });

  it("removes characters that can't be seen", () => {
    expect(texts("Ba\u200bris\u00adta\u202e\u0007 work")).toEqual(["Barista work"]);
  });

  it("splits a line over the limit without losing a word", () => {
    const long = "I did a made-up thing. ".repeat(60).trim();
    const lines = texts(long);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((line) => line.length <= MAX_CV_LINE_CHARS && line.endsWith("."))).toBe(true);
    expect(lines.join(" ")).toBe(long);
    expect(texts("a".repeat(1500)).join("")).toBe("a".repeat(1500));
  });

  it("refuses text far longer than a CV", () => {
    expect(() => linesFromText("\n".repeat(200_001))).toThrow("far more than a CV");
    expect(linesFromText("\n".repeat(200_000))).toEqual([]);
  });
});

describe("text on a PDF page", () => {
  const at = (text: string, x: number, y: number): PdfItem => ({ text, x, y, width: text.length * 5, size: 10, font: "a" });

  it("doesn't take right-aligned dates for a second column", () => {
    const rows = Array.from({ length: 9 }, (_, index) => [
      at(`Made-up job number ${index}`, 50, 700 - index * 40),
      at("2019 – 2021", 445, 700 - index * 40),
    ]);
    expect(linesFromPdf([rows.flat()])[0].text).toBe("Made-up job number 0 2019 – 2021");
  });

  it("reads a table of labels and values row by row", () => {
    const rows = Array.from({ length: 8 }, (_, index) => [
      at(`Label ${index}`, 50, 700 - index * 40),
      at(`: Value number ${index}`, 250, 700 - index * 40),
    ]);
    expect(linesFromPdf([rows.flat()])[3].text).toBe("Label 3 : Value number 3");
  });

  it("knows bullets by their indent when a PDF has no marks", () => {
    const wide = "Made-up work that fills the row right up to the margin of this page with its words done.";
    const rows = [
      at("Barista, Made-up Cafe", 50, 700),
      at(wide, 64, 686),
      at("Trained two people", 64, 672),
      at("Cleaned", 64, 658),
      at("Cook, Made-up Diner", 50, 644),
    ];
    expect(linesFromPdf([rows])).toMatchObject([
      { text: "Barista, Made-up Cafe", bullet: false },
      { text: wide, bullet: true },
      { text: "Trained two people", bullet: true },
      { text: "Cleaned", bullet: true },
      { text: "Cook, Made-up Diner", bullet: false },
    ]);
  });

  it("drops page numbers and carries a sentence over to the next page", () => {
    const pages = [
      [at("• Planned the weekly", 50, 60), at("Page 1 of 2", 250, 20)],
      [at("rota for the cafe", 50, 780), at("2 / 2", 250, 20)],
    ];
    expect(linesFromPdf(pages).map((line) => line.text)).toEqual(["Planned the weekly rota for the cafe"]);
  });

  it("copes with no text at all", () => {
    expect(linesFromPdf([])).toEqual([]);
    expect(linesFromPdf([[at("  ", 0, 0)]])).toEqual([]);
  });
});

it.each([ENGLISH, INDONESIAN])("guesses labels from the section titles in $language", (cv) => {
  const lines = [...cv.main, ...cv.side];
  const guesses = guessLabels(lines.map((line) => ({ text: asRead(line), bullet: line.bullet === true })));
  expect(guesses).toEqual(lines.map((line) => line.label));
});

it("settles section titles in plain code and leaves the rest to the AI", () => {
  expect(settleLabel({ text: "Ringkasan", bullet: false }, null)).toBe("heading");
  expect(settleLabel({ text: "Training", bullet: true }, "job_point")).toBe("job_point");
  expect(settleLabel({ text: "Made-up Cafe", bullet: false }, null)).toBeNull();
});

it.each([ENGLISH, INDONESIAN])("makes a full-size CV in $language that fits both limits", (cv) => {
  const lines = longer(cv, MAX_CV_CHARS, MAX_CV_LINES);
  expect(lines.length).toBe(MAX_CV_LINES);
  expect(lines.map(asRead).join("\n").length).toBeLessThanOrEqual(MAX_CV_CHARS);
});
