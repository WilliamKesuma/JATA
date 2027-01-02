import type { Label, RawLine } from "./types";

type Section = "summary" | "job" | "activity" | "education" | "skill" | "certificate" | "contact" | "other";

/** Section titles people use, in English and Indonesian. */
const TITLES: Record<Section, string[]> = {
  summary: [
    "summary", "professional summary", "career summary", "executive summary", "profile", "professional profile",
    "about", "about me", "objective", "career objective",
    "ringkasan", "ringkasan profesional", "ringkasan profil", "profil", "profil profesional", "profil singkat",
    "tentang saya", "tujuan karier", "tujuan karir",
  ],
  job: [
    "experience", "work experience", "professional experience", "employment", "employment history", "work history",
    "career history", "relevant experience", "internships", "internship experience",
    "pengalaman", "pengalaman kerja", "pengalaman profesional", "riwayat pekerjaan", "riwayat kerja",
    "pengalaman magang", "pengalaman pekerjaan",
  ],
  activity: [
    "leadership", "leadership experience", "leadership and activities", "activities", "volunteering",
    "volunteer experience", "volunteer work", "community", "projects", "personal projects",
    "organizations", "organisations", "organizational experience", "organisational experience",
    "extracurricular activities",
    "organisasi", "pengalaman organisasi", "kepemimpinan", "kegiatan", "kegiatan sukarela", "pengalaman relawan",
    "relawan", "proyek", "organisasi dan kegiatan",
  ],
  education: [
    "education", "academic background", "education and training", "qualifications",
    "pendidikan", "riwayat pendidikan", "latar belakang pendidikan", "pendidikan formal",
  ],
  skill: [
    "skills", "technical skills", "key skills", "core skills", "languages", "skills and languages", "tools",
    "skills and tools", "competencies", "core competencies",
    "keahlian", "keterampilan", "kemampuan", "kompetensi", "bahasa", "keahlian dan bahasa",
    "keterampilan dan bahasa", "keahlian teknis",
  ],
  certificate: [
    "certificates", "certifications", "licenses and certifications", "courses", "training", "awards",
    "honors and awards", "certifications and awards",
    "sertifikat", "sertifikasi", "pelatihan", "sertifikasi dan pelatihan", "penghargaan", "prestasi", "kursus",
  ],
  contact: [
    "contact", "contact details", "contact information", "contact me", "personal details", "personal information",
    "personal data",
    "kontak", "informasi kontak", "hubungi saya", "data pribadi", "data diri", "informasi pribadi", "biodata",
    "identitas diri",
  ],
  other: ["references", "interests", "hobbies", "publications", "referensi", "minat", "hobi", "publikasi"],
};

const SECTION_BY_TITLE = new Map(
  Object.entries(TITLES).flatMap(([section, titles]) => titles.map((title) => [title, section as Section]))
);

/** The section a line opens, or null if it isn't a section title. */
export function sectionOf(text: string): Section | null {
  if (text.length > 50) return null;
  const title = text
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L} ]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return SECTION_BY_TITLE.get(title) ?? SECTION_BY_TITLE.get(title.replaceAll(" and ", " dan ")) ?? null;
}

/**
 * The AI's label, unless the line is a section title JATA knows. The AI
 * sometimes files a title under two labels, and plain code needs no guess.
 */
export function settleLabel(line: Pick<RawLine, "text" | "bullet">, fromAi: Label | null): Label | null {
  return !line.bullet && sectionOf(line.text) ? "heading" : fromAi;
}

/**
 * A first guess from the section titles alone, for labelling by hand. Lines it
 * can't place stay null.
 */
export function guessLabels(lines: Pick<RawLine, "text" | "bullet">[]): (Label | null)[] {
  let section: Section | null = null;
  return lines.map((line) => {
    const opened = line.bullet ? null : sectionOf(line.text);
    if (opened) {
      section = opened;
      return "heading";
    }
    if (line.bullet && section === "job") return "job_point";
    if (line.bullet && section === "activity") return "activity_point";
    return section;
  });
}
