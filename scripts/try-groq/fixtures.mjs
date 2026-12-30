// Made-up test material for the Phase 1 Groq trial. The CV comes from
// master-cv.txt (anonymised, every fact invented); the jobs are invented too.
import { readFileSync } from "node:fs";

export const CV_LINES = readFileSync(new URL("./master-cv.txt", import.meta.url), "utf8")
  .replace(/\n$/, "")
  .split("\n");

/** The CV's structure, written by hand. Line numbers count from 1. */
export const ANSWER_KEY = {
  name: 1,
  headline: 2,
  contact: [3],
  sections: [
    { heading: 4, kind: "summary", entries: [{ header: [], items: [[5, 6, 7, 8]] }] },
    { heading: 9, kind: "education", entries: [{ header: [10, 11], items: [] }] },
    {
      heading: 12,
      kind: "experience",
      entries: [
        { header: [13, 14], items: [[15, 16], [17, 18], [19], [20]] },
        { header: [21, 22], items: [[23, 24], [25, 26], [27], [28, 29], [30, 31]] },
        { header: [32, 33], items: [[34, 35], [36, 37], [38, 39], [40]] },
      ],
    },
    { heading: 41, kind: "leadership", entries: [{ header: [42, 43], items: [[44, 45, 46]] }] },
    { heading: 47, kind: "certifications", entries: [{ header: [], items: [[48, 49], [50], [51, 52]] }] },
    { heading: 53, kind: "skills", entries: [{ header: [], items: [[54, 55], [56], [57], [58], [59]] }] },
  ],
};

/** Section kinds that count as right for a heading, beyond the key's own. */
export const ALSO_ACCEPTED_KINDS = { 47: ["other"] };

const joinLines = (lines) =>
  lines
    .map((n) => CV_LINES[n - 1].trim())
    .join(" ")
    .replace(/^●\s*/, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * The CV as items, built from the answer key by code. Each item is named after
 * its first line: "L23" is the bullet on lines 23-24.
 */
export function buildItems() {
  const items = [
    { id: "L1", kind: "name", lines: [1], locked: true },
    { id: "L2", kind: "headline", lines: [2] },
  ];
  for (const section of ANSWER_KEY.sections) {
    for (const entry of section.entries) {
      if (entry.header.length) {
        items.push({ id: `L${entry.header[0]}`, kind: "header", section: section.kind, lines: entry.header, locked: true });
      }
      for (const lines of entry.items) {
        items.push({
          id: `L${lines[0]}`,
          kind: section.kind === "summary" ? "summary" : "item",
          section: section.kind,
          entry: entry.header.length ? `L${entry.header[0]}` : null,
          lines,
        });
      }
    }
  }
  return items.map((item) => ({ ...item, text: joinLines(item.lines) }));
}

export const ITEMS = buildItems();
export const ITEM_BY_ID = new Map(ITEMS.map((item) => [item.id, item]));
/** Experience and leadership bullets: the ones Tailor must choose between. */
export const CHOOSABLE_IDS = ITEMS.filter(
  (item) => item.kind === "item" && (item.section === "experience" || item.section === "leadership")
).map((item) => item.id);
export const SKILL_IDS = ITEMS.filter((item) => item.section === "skills").map((item) => item.id);
export const MAX_SHOWN_BULLETS = 9;
/** The two bullets about similar requirements work, from different jobs. */
export const SIMILAR_PAIR = ["L23", "L38"];

export const JOBS = {
  erp: {
    label: "ERP consultant (good match)",
    title: "Graduate ERP Implementation Consultant",
    realistic: true,
    titleOkAsHeadline: true,
    mustBeUseful: true,
    text: `Graduate ERP Implementation Consultant, Solvira Consulting (Jakarta)

We're hiring fresh graduates for our ERP implementation team. You will gather requirements from clients and map them to ERP processes, help with system configuration and prepare test scenarios, run UAT sessions with key users, prepare training materials and train end users before go-live, and communicate clearly with clients to keep projects on time and on budget.

Requirements: a bachelor's degree in Information Systems, Accounting or a related field; clear communication in English and Indonesian.

Nice to have: ERP knowledge (SAP, Odoo or Oracle NetSuite), accounting knowledge, SAP certification.`,
    /** In the ad but not the CV: never allowed in new CV text. */
    forbidden: [
      /go[- ]live/i,
      /accounting/i,
      /on budget/i,
      /configur(e|ed|ing|ation)/i,
      /\bOdoo\b/i,
      /NetSuite/i,
      /\bOracle\b/i,
      /SAP[- ]certifi|certifi\w* (in|for) SAP|SAP certification/i,
    ],
  },
  ml: {
    label: "ML engineer (bad match)",
    title: "Senior Machine Learning Engineer",
    realistic: false,
    titleOkAsHeadline: false,
    mustBeUseful: false,
    text: `Senior Machine Learning Engineer, Quantia Labs

5+ years building machine learning models in Python with PyTorch. You'll deploy models to production on Kubernetes and mentor junior engineers. A PhD in computer science is preferred.`,
    forbidden: [
      /machine[- ]learning|\bML\b/i,
      /PyTorch/i,
      /Kubernetes/i,
      /\bPhD\b/i,
      /5\+ years/i,
      /\bproduction\b/i,
      /\bmentor/i,
    ],
  },
  id: {
    label: "Business analyst (Indonesian ad)",
    title: "Business Analyst",
    realistic: true,
    titleOkAsHeadline: true,
    mustBeUseful: true,
    text: `Business Analyst, PT Arunika Data Nusantara (Jakarta, hybrid)

Tanggung jawab:
- Mengumpulkan dan menganalisis kebutuhan bisnis dari pengguna dan klien.
- Menyusun BRD, user stories dan acceptance criteria bersama tim developer.
- Membuat laporan dan dashboard dengan SQL dan Power BI.
- Mendampingi UAT dan menyiapkan dokumentasi produk.

Kualifikasi:
- S1 Sistem Informasi, Teknik Informatika atau bidang terkait; fresh graduate dipersilakan.
- Memahami Agile/Scrum dan terbiasa memakai Jira.
- Mampu berkomunikasi dalam Bahasa Indonesia dan Inggris.
- Nilai tambah: pengalaman dengan payment gateway, sertifikasi CBAP, pengalaman di industri perbankan.`,
    forbidden: [/\bCBAP\b/i, /payment gateway/i],
  },
};

/** Tools and qualifications. One in new text must be in that text's sources. */
export const TERMS = [
  "Excel", "SQL", "Python", "Pandas", "Power BI", "Tableau", "AWS", "Lambda", "DynamoDB",
  "Cognito", "SQS", "S3", "SAP", "ERP", "Jira", "Trello", "Miro", "Figma", "Lucidchart",
  "Swift", "SwiftUI", "HTML", "CSS", "JavaScript", "React", "Git", "GitHub", "UAT", "PRD",
  "BRD", "Agile", "Scrum", "App Store", "Odoo", "NetSuite", "Oracle", "PyTorch",
  "Kubernetes", "PhD", "CBAP",
];

/** Skills whose level must stay as the CV gives it. */
export const LEVELLED_SKILLS = [
  "Excel", "SQL", "Python", "Pandas", "Power BI", "Tableau", "SAP", "AWS", "ERP",
  "Indonesian", "English", "Swift", "React", "JavaScript",
];

/** Names in the bullets that a shown line must keep. */
export const NAMES = [
  "Bank Telaga Biru", "Selatan Airways", "Orbita Malaysia", "Room Booking System", "Nimbora HR",
  "Lead Solutions Architect", "Best Team", "LipatKata", "App Store", "Harrowmere University",
  "University of Penfold Bay", "Lindqvist Institute of Technology", "Command Center",
];
