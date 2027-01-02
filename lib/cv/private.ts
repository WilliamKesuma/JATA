import { LINE_START_CHARS } from "../limits";
import { sectionOf } from "./headings";

export const PRIVATE_KINDS = [
  "name",
  "phone",
  "email",
  "link",
  "address",
  "birth date",
  "religion",
  "marital status",
  "ID number",
  "removed",
] as const;
export type PrivateKind = (typeof PRIVATE_KINDS)[number];

/**
 * A detail that stays in the browser. With a `lineId` it is hidden on that line
 * only, so "Agama: Islam" never touches "Universitas Islam Indonesia".
 */
export type PrivateItem = {
  id: string;
  kind: PrivateKind;
  text: string;
  lineId: string | null;
  /** The user chose to send it after all. */
  allowed: boolean;
};

type Line = { id: string; text: string; bullet: boolean; size?: number };
type Span = { start: number; end: number; kind: PrivateKind };

// ---- Finding details ----

const EMAIL = /[\p{L}\p{N}._%+-]+\s?@\s?[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
const WEB_LINK = /(?:https?:\/\/|www\.)[^\s|•]+/gi;
const SITE_WITH_PATH = /(?<![\w@.])(?:[a-z0-9-]+\.)+[a-z]{2,}\/[^\s|•]*/gi;
/** "Tiket.com" can be an employer, so a bare site counts only among contact details. */
const BARE_SITE = /(?<![\w@.])(?:[a-z0-9-]+\.)+(?:com|net|org|id|io|dev|me|co|app|site|xyz|info|page|tech)\b/g;
const SOCIAL =
  /(?<=\b(?:linkedin|github|gitlab|instagram|ig|twitter|telegram|facebook|behance|dribbble|medium|line)\s*:\s*)@?[\w.-]{3,}(?:\/[\w./-]*)?/gi;

const PHONE = /(?<![\d.,/])(?:\+\s?\d|\(?\+?62|\(?0\d)[\d\s().-]{5,17}\d(?!\d)/g;
/** Without a + or 0 in front, only among contact details. */
const LOCAL_PHONE = /(?<![\d.,/])(?:\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}|\d{9,13})(?!\d)/g;
const ID_DIGITS = /(?<!\d)\d{16}(?!\d)/g;

/** "01 2019 - 03 2021" has enough digits for a phone number, but isn't one. */
function isPhone(text: string): boolean {
  const digits = text.replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) return false;
  if (text.includes("+")) return true;
  const parts = text.split(/\D+/).filter(Boolean);
  return !(parts.some((part) => /^(?:19|20)\d\d$/.test(part)) && parts.every((part) => /^(?:\d{1,2}|(?:19|20)\d\d)$/.test(part)));
}

/** Labels that announce a personal detail. Longer spellings come first. */
const FIELD: [PrivateKind, string][] = [
  [
    "birth date",
    "place\\s*(?:,|/|&|and)?\\s*(?:and\\s+)?date of birth|date of birth|place of birth|birth\\s?date|birthday|birthplace|d\\.?o\\.?b\\.?|born|tempat\\s*(?:,|/|&|dan)?\\s*(?:dan\\s+)?(?:tanggal|tgl\\.?)\\s*lahir|(?:tanggal|tgl\\.?)\\s*lahir|tempat lahir|ttl|lahir",
  ],
  ["religion", "religion|agama"],
  ["marital status", "marital status|civil status|status\\s+(?:pernikahan|perkawinan|marital|kawin|nikah)|status"],
  [
    "ID number",
    "nik|(?:no\\.?|nomor)\\s*(?:ktp|paspor|induk kependudukan)|ktp|passport(?:\\s+(?:no\\.?|number))?|paspor|national id(?:\\s+(?:no\\.?|number))?|identity (?:card )?number|id\\s+(?:no\\.?|number)|npwp",
  ],
  [
    "address",
    "(?:home |current |residential |permanent )?address|alamat(?:\\s+(?:rumah|domisili|ktp|lengkap|sekarang|tinggal))?|domisili|domicile|residence|tempat tinggal|location|lokasi",
  ],
  ["name", "full name|name|nama lengkap|nama"],
];
const FIELDS = FIELD.map(([kind, label]) => ({
  kind,
  pattern: new RegExp(`^(${label})(?![\\p{L}\\p{N}])\\s*([:=]?)\\s*(.*)$`, "iu"),
}));
/** Where the next detail on the same line begins. */
const NEXT_FIELD = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${FIELD.map(([, label]) => label).join("|")}|phone|mobile|telepon|telp|tel|hp|wa|whatsapp|e-?mail|nationality|kewarganegaraan|gender|jenis kelamin)\\s*:`,
  "giu"
);

const RELIGION =
  /^(?:islam|muslim|moslem|kristen(?: protestan| katolik)?|katolik|protestan|christian(?:ity)?|catholic(?:ism)?|protestant|hindu(?:ism)?|budd?ha|buddhis[tm]|k(?:h)?ong\s?hu\s?cu|confucian(?:ism)?|jewish|judaism|sikh(?:ism)?)$/i;
const MARITAL =
  /^(?:single|married|unmarried|not married|divorced|widowed|engaged|lajang|menikah|belum menikah|sudah menikah|kawin|belum kawin|sudah kawin|janda|duda|cerai(?: hidup| mati)?|bercerai)$/i;
const FULL_DATE = /\d{1,2}\s*[-/. ]\s*(?:\d{1,2}|\p{L}{3,10})\s*[-/., ]\s*\d{2,4}|\p{L}{3,10}\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}/u;

const STREET =
  /(?<![\p{L}])(?:jl\.?|jln\.?|jalan|gg\.|gang|komplek|kompleks|perumahan|perum\.?|kelurahan|kecamatan|kel\.|kec\.|kab\.|rt\.?\s?\d+|apt\.?\s+\d|apartment\s+\d|unit\s+\d|p\.?o\.? box)(?![\p{L}])/iu;
const NUMBERED_STREET =
  /(?<!\d)\d{1,5}[A-Za-z]?\s+(?:[\p{Lu}][\p{L}'.]*\s+){1,4}(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|court|ct|way|close|crescent|terrace|place|square)\b\.?/iu;
const PLACE =
  /(?<!\p{L})(?:indonesia|jakarta|bandung|surabaya|yogyakarta|jogja|medan|semarang|makassar|denpasar|bali|palembang|tangerang|bekasi|depok|bogor|malang|solo|surakarta|batam|pekanbaru|padang|balikpapan|samarinda|manado|pontianak|banjarmasin|cirebon|lampung|aceh|jawa|java|banten|singapore|singapura|malaysia|australia|united kingdom|uk|england|united states|usa|canada|netherlands|germany|japan|india|philippines)(?!\p{L})/iu;

/** How a labelled detail is judged. Returns whether it is really personal. */
function isPersonal(kind: PrivateKind, label: string, colon: boolean, value: string, inContact: boolean): boolean {
  if (!value || value.length > 120) return false;
  const words = value.split(" ").length;
  switch (kind) {
    case "birth date":
      if (/^(?:birthplace|place of birth|tempat lahir)$/i.test(label)) return colon || inContact;
      return value.length <= 60 && (FULL_DATE.test(value) || (colon && inContact));
    case "religion":
      return RELIGION.test(value) ? colon || inContact : colon && inContact && words <= 3;
    case "marital status":
      if (/^status$/i.test(label)) return MARITAL.test(value);
      return MARITAL.test(value) || (colon && words <= 3);
    case "ID number":
      return /\d{5}/.test(value.replace(/[\s.-]/g, "")) && value.length <= 40;
    case "address":
      return /^(?:location|lokasi)$/i.test(label) ? colon && inContact : colon || (inContact && PLACE.test(value));
    case "name":
      return colon && inContact && looksLikeName(value);
    default:
      return false;
  }
}

/** Lines that hold contact or personal details: the top, and any section named for them. */
function contactLines(lines: Line[]): Set<string> {
  const found = new Set<string>();
  let section: string | null = "top";
  let position = 0;
  for (const line of lines) {
    const opened = sectionOf(line.text);
    if (opened) {
      section = opened;
      continue;
    }
    if (section === "contact" || (section === "top" && ++position <= 15)) found.add(line.id);
  }
  return found;
}

const overlaps = (spans: Span[], start: number, end: number) =>
  spans.some((span) => start < span.end && end > span.start);

function addMatches(spans: Span[], text: string, pattern: RegExp, kind: PrivateKind, accept = (found: string) => found !== "") {
  for (const match of text.matchAll(pattern)) {
    const found = match[0].replace(/[.,;:)\]]+$/, "");
    if (accept(found) && !overlaps(spans, match.index, match.index + found.length)) {
      spans.push({ kind, start: match.index, end: match.index + found.length });
    }
  }
}

/** Cuts a line at its separators, its known details and its labels. */
function piecesOf(text: string, spans: Span[]): { start: number; end: number }[] {
  const cuts = [
    ...[...text.matchAll(/\s*[|•·;▪◦⋄●]\s*/g)].map((match) => [match.index, match.index + match[0].length]),
    ...spans.map((span) => [span.start, span.end]),
    ...[...text.matchAll(NEXT_FIELD)].map((match) => [match.index, match.index]),
    [text.length, text.length],
  ].sort((a, b) => a[0] - b[0]);

  const pieces: { start: number; end: number }[] = [];
  let from = 0;
  for (const [start, end] of cuts) {
    if (start > from) {
      const piece = text.slice(from, start);
      const lead = piece.match(/^[\s,()–-]*/)![0].length;
      const tail = piece.match(/[\s,(–-]*$/)![0].length;
      if (piece.length > lead + tail) pieces.push({ start: from + lead, end: start - tail });
    }
    from = Math.max(from, end);
  }
  return pieces;
}

function findInLine(line: Line, inContact: boolean): Span[] {
  const { text } = line;
  const spans: Span[] = [];
  addMatches(spans, text, EMAIL, "email");
  addMatches(spans, text, WEB_LINK, "link");
  addMatches(spans, text, SITE_WITH_PATH, "link");

  const readPieces = () => {
    for (const { start, end } of piecesOf(text, spans)) {
      const piece = text.slice(start, end);
      for (const { kind, pattern } of FIELDS) {
        const match = piece.match(pattern);
        if (!match) continue;
        const [, label, colon, value] = match;
        if (isPersonal(kind, label, colon !== "", value, inContact)) {
          // The name keeps its label, so only the name itself is hidden elsewhere.
          spans.push({ kind, start: kind === "name" ? end - value.length : start, end });
        }
        break;
      }
    }
  };
  // Labelled details first: an ID number can look like a phone number.
  readPieces();
  addMatches(spans, text, ID_DIGITS, "ID number");
  addMatches(spans, text, PHONE, "phone", isPhone);
  if (inContact) {
    addMatches(spans, text, LOCAL_PHONE, "phone", isPhone);
    addMatches(spans, text, SOCIAL, "link");
    addMatches(spans, text, BARE_SITE, "link");
    for (const { start, end } of piecesOf(text, spans)) {
      const piece = text.slice(start, end);
      const isPlace =
        PLACE.test(piece) &&
        piece.split(",").length <= 5 &&
        /^[\p{Lu}\d][\p{L}\d .,'()-]*$/u.test(piece) &&
        (piece.includes(",") || piece.split(" ").length <= 2);
      if (!overlaps(spans, start, end) && !line.bullet && (STREET.test(piece) || NUMBERED_STREET.test(piece) || isPlace)) {
        spans.push({ kind: "address", start, end });
      }
    }
  }
  return spans;
}

const DEGREE = /,?\s+(?:[SAM]\.\s?\p{Lu}[\p{L}.]*|B\.?Sc\.?|M\.?Sc\.?|MBA|Ph\.?D\.?|[SM]T|SE|SH|MM)(?:,.*)?$/u;
const NOT_A_NAME =
  /^(?:curriculum vitae|cv|resume|résumé|daftar riwayat hidup|riwayat hidup)$|\b(?:manager|engineer|developer|designer|analyst|assistant|intern|barista|teacher|officer|specialist|consultant|staff|student|guru|mahasiswa|manajer|asisten)\b/i;

function looksLikeName(text: string): boolean {
  const words = text.replace(DEGREE, "").split(" ");
  return (
    words.length <= 5 &&
    !NOT_A_NAME.test(text) &&
    sectionOf(text) === null &&
    words.every((word) => /^(?:\p{Lu}[\p{L}'’.-]*|bin|binti|de|van|von|al|da)$/u.test(word))
  );
}

/** The name: the biggest text on the page, or one of the first lines. */
function findName(lines: Line[]): { lineId: string; text: string } | null {
  const sizes = lines.flatMap((line) => line.size ?? []).sort((a, b) => a - b);
  const usual = sizes[Math.floor(sizes.length / 2)] ?? 0;
  const biggest = lines
    .filter((line) => (line.size ?? 0) > 1.15 * usual)
    .sort((a, b) => b.size! - a.size!)
    .slice(0, 3);
  for (const line of [...biggest, ...lines.slice(0, 3)]) {
    const first = line.text.split(/\s*[|•·]\s*/)[0];
    if (!line.bullet && looksLikeName(first)) return { lineId: line.id, text: first.replace(DEGREE, "") };
  }
  return null;
}

/** Everything in a CV that looks private. `nameLineId` is the line holding the name. */
export function findPrivate(lines: Line[]): { items: PrivateItem[]; nameLineId: string | null } {
  const contact = contactLines(lines);
  const found: Omit<PrivateItem, "id" | "allowed">[] = [];
  let nameLineId: string | null = null;

  for (const line of lines) {
    for (const span of findInLine(line, contact.has(line.id)).sort((a, b) => a.start - b.start)) {
      const text = line.text.slice(span.start, span.end);
      if (span.kind === "name") nameLineId ??= line.id;
      // These are safe to hide wherever they appear. The rest could be ordinary words.
      const everywhere = ["name", "phone", "email", "link"].includes(span.kind);
      found.push({ kind: span.kind, text, lineId: everywhere ? null : line.id });
    }
  }
  if (!nameLineId) {
    const name = findName(lines.filter((line) => !found.some((item) => item.lineId === line.id)));
    if (name) {
      nameLineId = name.lineId;
      found.unshift({ kind: "name", text: name.text, lineId: null });
    }
  }

  const unique = new Map(
    found.map((item) => [`${item.kind}|${item.lineId}|${item.text.toLowerCase()}`, item])
  );
  return {
    nameLineId,
    items: [...unique.values()].map((item, index) => ({ ...item, id: `P${index + 1}`, allowed: false })),
  };
}

// ---- Hiding them ----

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");

/** Whole words only: hiding "Ayu" leaves "Ayunda" alone. */
function occurrences(text: string, wanted: string): [number, number][] {
  const before = /^[\p{L}\p{N}]/u.test(wanted) ? "(?<![\\p{L}\\p{N}])" : "";
  const after = /[\p{L}\p{N}]$/u.test(wanted) ? "(?![\\p{L}\\p{N}])" : "";
  const pattern = new RegExp(before + escape(wanted) + after, "giu");
  return [...text.matchAll(pattern)].map((match) => [match.index, match.index + match[0].length]);
}

export const appearsIn = (text: string, wanted: string) => wanted !== "" && occurrences(text, wanted).length > 0;

/** The line with each private detail replaced by a marker such as [email]. */
export function hidePrivate(line: { id: string; text: string }, items: PrivateItem[]): string {
  const spans: Span[] = items
    .filter((item) => !item.allowed && (item.lineId === null || item.lineId === line.id))
    .flatMap((item) => occurrences(line.text, item.text).map(([start, end]) => ({ start, end, kind: item.kind })))
    .sort((a, b) => a.start - b.start || b.end - a.end);

  let result = "";
  let from = 0;
  for (const span of spans) {
    if (span.end <= from) continue;
    // Two details that overlap leave nothing readable between them.
    if (span.start >= from) result += `${line.text.slice(from, span.start)}[${span.kind}]`;
    from = span.end;
  }
  return result + line.text.slice(from);
}

const MARKER = new RegExp(`\\[(?:${PRIVATE_KINDS.join("|")})\\]`, "g");
const CONTACT_WORD =
  /(?<!\p{L})(?:name|nama|lengkap|full|phone|mobile|telepon|telp|tel|hp|wa|whatsapp|e-?mail|website|web|portfolio|portofolio|linkedin|github|instagram|ig)(?!\p{L})/giu;

/** True when nothing is left but markers, so there is nothing to ask the AI. */
export function isOnlyPrivate(hidden: string): boolean {
  return (
    hidden.search(MARKER) !== -1 &&
    !/[\p{L}\p{N}]/u.test(hidden.replace(MARKER, "").replace(CONTACT_WORD, ""))
  );
}

export type Outgoing = { id: string; sent: string; kept: string };

/**
 * What goes to the AI: the start of each line, after private details are
 * hidden. `kept` is the rest of the line, which stays in the browser.
 */
export function outgoingLines(lines: Line[], items: PrivateItem[]): Outgoing[] {
  return lines.flatMap((line) => {
    const hidden = hidePrivate(line, items);
    if (isOnlyPrivate(hidden)) return [];
    const text = line.bullet ? `- ${hidden}` : hidden;
    if (text.length <= LINE_START_CHARS) return [{ id: line.id, sent: text, kept: "" }];
    const space = text.lastIndexOf(" ", LINE_START_CHARS);
    const cut = space > LINE_START_CHARS / 2 ? space : LINE_START_CHARS;
    return [{ id: line.id, sent: text.slice(0, cut), kept: text.slice(cut) }];
  });
}
