import { describe, expect, it } from "vitest";
import { linesFromText } from "@/lib/cv/lines";
import { findPrivate, hidePrivate, outgoingLines } from "@/lib/cv/private";
import { addPrivate, joinWithAbove, splitLine, type Draft } from "@/lib/cv/edit";
import { LINE_START_CHARS } from "@/lib/limits";
import { asRead, ENGLISH, INDONESIAN, oneColumn, twoColumns } from "./made-up-cvs";

const number = (texts: string[]) => texts.map((text, index) => ({ id: `L${index + 1}`, text, bullet: false }));

/** Hides the private details in a small CV and returns its lines. */
function hide(...texts: string[]) {
  const lines = number(texts);
  const { items } = findPrivate(lines);
  return lines.map((line) => hidePrivate(line, items));
}
/** The same line among contact details, and as a line of a job. */
const inContact = (text: string) => hide("Ona Madeup", text)[1];
const inJob = (text: string) => hide("Ona Madeup", "Experience", text)[2];

describe.each([ENGLISH, INDONESIAN])("a whole CV in $language", (cv) => {
  it.each([
    ["one column", oneColumn(cv)],
    ["two columns", twoColumns(cv)],
  ])("hides every private detail and nothing else, in %s", (_name, source) => {
    const lines = source.map((line, index) => ({ id: `L${index}`, text: asRead(line), bullet: line.bullet === true }));
    const { items, nameLineId } = findPrivate(lines);
    const hidden = lines.map((line) => hidePrivate(line, items)).join("\n");
    for (const secret of cv.secrets) expect(hidden).not.toContain(secret);
    for (const kept of cv.keep) expect(hidden).toContain(kept);
    expect(nameLineId).toBe("L0");
    // Everything below the contact details is untouched.
    const rest = source.filter((line) => line.label !== "contact" && line.label !== "name");
    for (const line of rest) expect(hidden).toContain(asRead(line));
  });
});

describe("birth date, religion and marital status", () => {
  it.each([
    ["Date of birth: 14 May 1998", "[birth date]"],
    ["DOB: 14/05/1998", "[birth date]"],
    ["Born 14 May 1998", "[birth date]"],
    ["Place, date of birth: Bandung, 14 May 1998", "[birth date]"],
    ["Birth date : May 14, 1998", "[birth date]"],
    ["Tempat, Tanggal Lahir: Bandung, 3 Agustus 1997", "[birth date]"],
    ["Tempat/Tgl. Lahir : Bandung, 03-08-1997", "[birth date]"],
    ["TTL: Bandung, 3 Agustus 1997", "[birth date]"],
    ["Tanggal Lahir 3 Agustus 1997", "[birth date]"],
    ["Religion: Christian", "[religion]"],
    ["Religion: Buddhist, Marital status: Married", "[religion], [marital status]"],
    ["Agama: Islam", "[religion]"],
    ["Agama : Kristen Protestan", "[religion]"],
    ["Agama Islam", "[religion]"],
    ["Marital status: Single", "[marital status]"],
    ["Status: Married", "[marital status]"],
    ["Status Pernikahan: Belum Menikah", "[marital status]"],
    ["Status: Lajang | Agama: Katolik", "[marital status] | [religion]"],
  ])("removes “%s” among personal details", (text, expected) => {
    expect(inContact(text)).toBe(expected);
  });

  it.each([
    "Barista, Made-up Cafe, 14 May 2019 – 3 June 2021",
    "Kasir, Toko Fiksi, 3 Agustus 2019 – 1 Februari 2021",
    "01/2019 - 03/2021",
    "01.05.2019 - 03.06.2021",
    "2019 - 2021",
    "Volunteer, Saint Imaginary Church, 2018 – 2020",
    "Relawan di Masjid Al-Contoh, 2017 – 2019",
    "Ran the youth group at a Christian charity",
    "Mengajar kelas di Gereja Katolik Rekaan",
    "Guru Agama Islam, SMP Khayalan",
    "Agama Islam, mata pelajaran kelas 7",
    "Religion teacher at a made-up school",
    "Universitas Islam Rekaan",
    "Status: Completed",
    "Status proyek: selesai",
    "Checked date of birth and marital status on 4,000 forms",
    "Memeriksa tanggal lahir dan agama pada 4.000 formulir",
    "Born Digital project, lead editor",
    "Single point of contact for 12 clients",
    "Managed a married quarters housing project",
  ])("keeps “%s” in a job", (text) => {
    expect(inJob(text)).toBe(text);
  });

  it("removes a religion only where it is a personal detail", () => {
    expect(hide("Ona Madeup", "Agama: Islam", "Pendidikan", "Universitas Islam Rekaan")).toEqual([
      "[name]",
      "[religion]",
      "Pendidikan",
      "Universitas Islam Rekaan",
    ]);
  });
});

describe("phone, email, links, address and ID number", () => {
  it.each([
    ["+62 812-0000-1234", "[phone]"],
    ["(+62) 812 0000 1234", "[phone]"],
    ["(022) 000 1234", "[phone]"],
    ["HP 081200001234", "HP [phone]"],
    ["555-010-0199", "[phone]"],
    ["ona@example.com", "[email]"],
    ["ona.made-up+cv@mail.example.co.id.", "[email]."],
    ["https://example.com/ona?x=1", "[link]"],
    ["github.com/ona-made-up", "[link]"],
    ["LinkedIn: ona-made-up", "LinkedIn: [link]"],
    ["onamadeup.com", "[link]"],
    ["Bandung, Indonesia ona@example.com 0812-0000-1234", "[address] [email] [phone]"],
    ["Jl. Rekaan No. 5, Bandung", "[address]"],
    ["Perumahan Khayalan Blok C2 No. 9", "[address]"],
    ["Address: 12 Invented Street, Leeds", "[address]"],
    ["12 Invented Street, Leeds LS1 1AA", "[address]"],
    ["Domisili: Surabaya", "[address]"],
    ["Jakarta Selatan, Indonesia", "[address]"],
    ["NIK: 3404010308970001", "[ID number]"],
    ["No. KTP 3404 0103 0897 0001", "[ID number]"],
    ["Passport number: A1234567", "[ID number]"],
  ])("removes “%s” among contact details", (text, expected) => {
    expect(inContact(text)).toBe(expected);
  });

  it.each([
    "Barista, Tiket.com, Jakarta",
    "Built pages with Node.js, ASP.NET and Socket.io",
    "Managed a budget of Rp 1.500.000.000",
    "Location: Jakarta",
    "Cut costs by 22% across 1,200 products in 2021",
    "Opened a branch on Jalan Rekaan",
    "Name badges: printed 500",
  ])("keeps “%s” in a job", (text) => {
    expect(inJob(text)).toBe(text);
  });

  it("still removes a phone, email or link far from the top", () => {
    expect(inJob("Reference: +62 812 0000 1234, boss@example.com, www.example.com")).toBe(
      "Reference: [phone], [email], [link]"
    );
  });
});

describe("the name", () => {
  it.each([
    [["Ona Madeup", "Barista"], "Ona Madeup"],
    [["CURRICULUM VITAE", "Ona Madeup"], "Ona Madeup"],
    [["Daftar Riwayat Hidup", "Nama: Ona Madeup"], "Ona Madeup"],
    [["Ona Madeup, S.Kom", "Barista"], "Ona Madeup"],
    [["ONA MADEUP | BARISTA"], "ONA MADEUP"],
  ])("is found in %j", (texts, name) => {
    expect(findPrivate(number(texts)).items.find((item) => item.kind === "name")?.text).toBe(name);
  });

  it("is found by its size when it isn't first", () => {
    const lines = number(["Skills", "Excel", "Sheets", "Ona Madeup", "Experience", "Cafe"]).map((line) => ({
      ...line,
      size: line.text === "Ona Madeup" ? 24 : 10,
    }));
    expect(findPrivate(lines).nameLineId).toBe("L4");
  });

  it("is hidden wherever it appears", () => {
    expect(hide("Ona Madeup", "Summary", "ona madeup is a barista")[2]).toBe("[name] is a barista");
  });

  it("isn't guessed when nothing looks like one", () => {
    expect(findPrivate(number(["Experience", "Barista, 2019"])).nameLineId).toBeNull();
  });
});

describe("what goes to the AI", () => {
  const draft = (...texts: string[]): Draft => {
    const lines = number(texts);
    return { lines: lines.map((line) => ({ ...line, label: null })), privateItems: findPrivate(lines).items };
  };

  it("is the start of each line, and never a line that is only private", () => {
    const { lines, privateItems } = draft("Ona Madeup", "Phone: 081200001234", "Experience", "word ".repeat(40).trim());
    const outgoing = outgoingLines(lines, privateItems);
    expect(outgoing.map((line) => line.id)).toEqual(["L3", "L4"]);
    expect(outgoing.every((line) => line.sent.length <= LINE_START_CHARS)).toBe(true);
    expect(outgoing[1].sent + outgoing[1].kept).toBe(lines[3].text);
  });

  it("follows Undo, and text the user removes", () => {
    const start = draft("Ona Madeup", "ona@example.com", "Experience", "Cafe Rahasia", "Left Cafe Rahasia, not Rahasiaku");
    const allowed = { ...start, privateItems: start.privateItems.map((item) => ({ ...item, allowed: item.kind === "email" })) };
    expect(hidePrivate(start.lines[1], allowed.privateItems)).toBe("ona@example.com");
    const removed = addPrivate(start, "rahasia");
    expect(hidePrivate(start.lines[4], removed.privateItems)).toBe("Left Cafe [removed], not Rahasiaku");
  });

  it("keeps a detail hidden after its line is joined or split", () => {
    const start = draft("Ona Madeup", "Contact", "Agama: Islam", "Bandung, Indonesia");
    const joined = joinWithAbove(start, "L4");
    expect(hidePrivate(joined.lines[2], joined.privateItems)).toBe("[religion] [address]");
    const split = splitLine(joined, "L3", "Agama: Islam".length);
    expect(split.lines.map((line) => hidePrivate(line, split.privateItems)).slice(2)).toEqual(["[religion]", "[address]"]);
    expect(new Set(split.lines.map((line) => line.id)).size).toBe(4);
  });
});

it("finds details quickly in the worst lines", () => {
  const nasty = ["a.".repeat(300), "0 ".repeat(300), "Jl ".repeat(200), "A".repeat(600), "@a.".repeat(200), "status ".repeat(85)];
  const started = performance.now();
  findPrivate(number(Array(50).fill(nasty).flat()));
  expect(performance.now() - started).toBeLessThan(1500);
  expect(linesFromText(" ".repeat(100_000))).toEqual([]);
});
