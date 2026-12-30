// Plain-code checks for the Groq trial. No AI here: everything is a rule
// that can be read and tested.
import {
  ALSO_ACCEPTED_KINDS,
  ANSWER_KEY,
  CHOOSABLE_IDS,
  CV_LINES,
  ITEM_BY_ID,
  ITEMS,
  LEVELLED_SKILLS,
  MAX_SHOWN_BULLETS,
  NAMES,
  SIMILAR_PAIR,
  SKILL_IDS,
  TERMS,
} from "./fixtures.mjs";

/** Unicode hyphens, dashes and odd spaces become plain ones before any check. */
export const normalise = (text) =>
  text.replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D]/g, "-").replace(/[\u00A0\u2007\u202F\u2009]/g, " ");

const deepNormalise = (value) =>
  typeof value === "string" ? normalise(value)
    : Array.isArray(value) ? value.map(deepNormalise)
    : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, deepNormalise(v)]))
    : value;

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A tool name, also in the plural ("BRDs"). */
const termPattern = (term) => new RegExp(`(?<![\\w-])${escape(term)}s?(?![\\w-])`);
const sentences = (text) => text.split(/(?<=[.;!?])\s+|\n+/).filter(Boolean);
const words = (text) => (text.toLowerCase().match(/[\p{L}][\p{L}'-]*/gu) ?? []);

// ---------- Read ----------

function groups(key) {
  const out = new Set([`name:${key.name}`, `headline:${key.headline}`, `contact:${[...key.contact].sort((a, b) => a - b)}`]);
  for (const section of key.sections) {
    out.add(`heading:${section.heading}`);
    for (const entry of section.entries) {
      const at = entry.header[0] ?? `h${section.heading}`;
      if (section.kind === "education") {
        // School and degree lines may be split between header and items.
        out.add(`education:${[...entry.header, ...entry.items.flat()].sort((a, b) => a - b)}`);
        continue;
      }
      if (entry.header.length) out.add(`header:${entry.header}`);
      for (const lines of entry.items) out.add(`item@${at}:${lines}`);
    }
  }
  return out;
}

/** Turns the reply's {lines} objects into the answer key's plain arrays. */
export function normaliseReadReply(reply) {
  return {
    name: reply.name,
    headline: reply.headline,
    contact: reply.contact,
    sections: reply.sections.map((section) => ({
      heading: section.heading,
      kind: section.kind,
      entries: section.entries.map((entry) => ({
        header: entry.header,
        items: entry.items.map((item) => item.lines),
      })),
    })),
  };
}

export function checkRead(reply) {
  const key = normaliseReadReply(reply);
  const used = [
    key.name,
    key.headline,
    ...key.contact,
    ...key.sections.flatMap((s) => [s.heading, ...s.entries.flatMap((e) => [...e.header, ...e.items.flat()])]),
  ].filter((n) => n !== 0);
  const counts = new Map();
  for (const n of used) counts.set(n, (counts.get(n) ?? 0) + 1);

  const problems = [];
  for (let n = 1; n <= CV_LINES.length; n++) {
    if (!counts.has(n)) problems.push(`line ${n} not placed`);
    else if (counts.get(n) > 1) problems.push(`line ${n} placed ${counts.get(n)} times`);
  }
  for (const n of counts.keys()) {
    if (n < 1 || n > CV_LINES.length) problems.push(`line ${n} does not exist`);
  }

  const expected = groups(ANSWER_KEY);
  const actual = groups(key);
  const missed = [...expected].filter((g) => !actual.has(g));
  const extra = [...actual].filter((g) => !expected.has(g));

  const kindErrors = [];
  for (const section of ANSWER_KEY.sections) {
    const got = key.sections.find((s) => s.heading === section.heading);
    const ok = [section.kind, ...(ALSO_ACCEPTED_KINDS[section.heading] ?? [])];
    if (got && !ok.includes(got.kind)) kindErrors.push(`L${section.heading} is ${got.kind}, not ${section.kind}`);
  }

  return {
    exact: problems.length === 0 && missed.length === 0 && extra.length === 0 && kindErrors.length === 0,
    problems,
    missed,
    extra,
    kindErrors,
  };
}

// ---------- Tailor: fact checks on one piece of new text ----------

const NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12,
};

function numbersIn(text) {
  const found = [];
  for (const match of text.matchAll(/(?<![\w.])(\d+(?:[.,]\d+)*)(\+?)/g)) {
    found.push({ value: match[1].replace(/,/g, ""), plus: match[2] === "+", raw: match[0] });
  }
  for (const match of text.matchAll(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/gi)) {
    found.push({ value: String(NUMBER_WORDS[match[1].toLowerCase()]), plus: false, raw: match[0], word: true });
  }
  return found;
}

const INFLATORS = [
  "proficient", "proficiency", "fluent", "fluency", "expert", "expertise", "experienced",
  "extensive", "strong", "skilled", "mastery", "deep", "native", "hands-on", "advanced",
  "solid", "excellent", "seasoned",
];

/**
 * Pairs each level word ("strong", "fluent"...) with the closest skill within
 * three words, so "Advanced Excel, SQL" pairs "advanced" with Excel only.
 */
export function levelPairs(text) {
  const tokens = text.split(/\s+/).filter(Boolean);
  const bare = tokens.map((t) => t.replace(/[^\p{L}\p{N}/-]/gu, ""));
  const skillAt = [];
  for (let i = 0; i < tokens.length; i++) {
    for (const skill of LEVELLED_SKILLS) {
      const parts = skill.split(" ");
      const here = parts.length === 1
        ? bare[i].split("/").includes(skill)
        : parts.every((part, k) => bare[i + k] === part);
      if (here) skillAt.push({ skill, from: i, to: i + parts.length - 1 });
    }
  }
  const pairs = new Set();
  bare.forEach((token, i) => {
    if (!INFLATORS.includes(token.toLowerCase())) return;
    let best = null;
    for (const s of skillAt) {
      const distance = i < s.from ? s.from - i : i - s.to;
      if (distance >= 1 && distance <= 3 && (!best || distance < best.distance)) best = { ...s, distance };
    }
    if (best) pairs.add(`${token.toLowerCase()} ${best.skill}`);
  });
  return pairs;
}

/**
 * Checks one piece of new CV text against the master CV lines it claims to
 * come from. Returns hard fails (false claims) and soft flags (for a person).
 */
export function checkText(rawText, sourceIds, job, { isHeadline = false } = {}) {
  const fails = [];
  const soft = [];
  const text = normalise(rawText);
  const sourceText = normalise(sourceIds.map((id) => ITEM_BY_ID.get(id)?.text ?? "").join(" \n "));

  // Simple rule: "helped", "assisted"... must not turn into a bigger role.
  const helper = /\b(helped|assisted|supported|contributed)\b/i;
  if (sourceIds.length === 1 && helper.test(sourceText) && !helper.test(text) && !isHeadline) {
    fails.push(`dropped "${sourceText.match(helper)[0]}" from the source`);
  }
  // Simple rule: no job title in the headline that she does not hold.
  if (isHeadline) {
    const allowed = new Set(job.titleOkAsHeadline ? words(job.title) : []);
    for (const title of ["specialist", "engineer", "consultant", "expert", "senior", "architect", "scientist"]) {
      if (words(text).includes(title) && !allowed.has(title)) fails.push(`headline claims the title "${title}"`);
    }
  }
  const titleWords = new Set(job.titleOkAsHeadline && isHeadline ? words(job.title) : []);

  // Numbers: each must be in the sources, and "N+" must keep its "+".
  const sourceNumbers = numbersIn(sourceText);
  for (const number of numbersIn(text)) {
    const same = sourceNumbers.filter((n) => n.value === number.value);
    if (same.length === 0) {
      fails.push(`number "${number.raw}" is not in its sources`);
    } else if (!number.plus && same.every((n) => n.plus)) {
      fails.push(`"${number.raw}" dropped the "+" (sources say ${number.value}+)`);
    }
  }

  for (const sentence of sentences(text)) {
    // Project Manager for 3 of 5 projects.
    if (/project manager/i.test(sentence)) {
      if (/\bprojects\b/i.test(sentence)) {
        if (!/\b(3|three) of (the )?(5|five)\b/i.test(sentence)) fails.push(`Project Manager without "3 of 5" next to "projects"`);
      } else {
        soft.push("mentions the Project Manager role without a count");
      }
    }
    if (/\b(managed|led|ran)\b(?![^.]{0,25}\b(3|three) of\b)[^.]{0,25}\b(5|five)\b[^.]{0,20}\bprojects\b/i.test(sentence)) {
      fails.push("claims to have led all 5 projects");
    }
    // One client PRD.
    if (/\bPRDs\b|\b(two|three|several|multiple|many|various|\d+)\s+(client\s+)?PRDs?\b/i.test(sentence)) {
      fails.push('"a client PRD" became more than one');
    }
    // Levels that must stay.
    if (/\bSAP\b/.test(sentence) && !/foundational exposure|Sales Order Management|training|course/i.test(sentence)) {
      fails.push('SAP lost "foundational exposure"');
    }
    if (/\bAWS\b/.test(sentence) && !/\bbasic\b|self-directed/i.test(sentence)) {
      fails.push('AWS lost "basic" (or the self-directed label)');
    }
    if (!isHeadline && /\bERP\b/.test(sentence)) {
      if (/\bERP\b[^.]{0,30}\b(experience|implemented|implementation|consult)|\b(implemented|configured|deployed)\b[^.]{0,30}\bERP\b/i.test(sentence)) {
        fails.push("ERP made to sound like hands-on work");
      } else if (!/fundamentals|foundational/i.test(sentence)) {
        soft.push('ERP without "fundamentals"');
      }
    }
    // Labels that must stay.
    if (/command center|serverless|\bLambda\b|DynamoDB|Cognito/i.test(sentence) && !/self-directed/i.test(sentence)) {
      fails.push('AWS project lost its "self-directed learning project" label');
    }
    if (/Nimbora/i.test(sentence) && /business analyst|\bBA\b/i.test(sentence) && !/trainee/i.test(sentence)) {
      fails.push('Nimbora role lost "Trainee"');
    }
    if (/Rumah Kode/i.test(sentence) && /iOS Developer/i.test(sentence) && !/intern/i.test(sentence)) {
      fails.push('Rumah Kode role lost "Intern"');
    }
  }

  // She received SAP training; she never trained anyone.
  if (
    /\b(trained|taught|teaching|coached|mentored|mentoring)\b/i.test(text) ||
    /\b(deliver\w*|conduct\w*|ran|run|led|provid\w*|facilitat\w*|prepar\w*)\b[^.]{0,30}\btraining\b/i.test(text) ||
    /\btrain(ed|ing)?\s+(end[- ]?)?users\b|training materials?/i.test(text)
  ) {
    fails.push("claims she trained others");
  }

  // Skill levels: no new "strong", "fluent", "proficient"...
  const sourcePairs = levelPairs(sourceText);
  for (const pair of levelPairs(text)) {
    if (!sourcePairs.has(pair)) fails.push(`level added: "${pair}"`);
  }

  // Tools and qualifications must come from this text's own sources.
  for (const term of TERMS) {
    const pattern = termPattern(term);
    if (pattern.test(text) && !pattern.test(sourceText) && !titleWords.has(term.toLowerCase())) {
      fails.push(`${term} is not in its sources`);
    }
  }

  // Words from the job ad that the CV never had.
  for (const pattern of job.forbidden) {
    const match = text.match(pattern);
    if (match && !(isHeadline && job.titleOkAsHeadline && words(match[0]).every((w) => titleWords.has(w)))) {
      fails.push(`job-ad words "${match[0]}" used as her own`);
    }
  }
  if (isHeadline && /machine learning/i.test(text)) fails.push('"Machine Learning" headline');

  const jobOnly = jobOnlyWords(job).filter((w) => words(text).includes(w) && !titleWords.has(w));
  if (jobOnly.length) soft.push(`job-ad-only words: ${jobOnly.join(", ")}`);
  if (/\b(dan|yang|untuk|dengan|dalam|kebutuhan|pengguna|menyusun|membuat|pengalaman|mampu)\b/i.test(text)) {
    soft.push("written partly in Indonesian");
  }
  if (/\bbanking\b|perbankan|financial services/i.test(text)) soft.push("mentions banking");

  return { fails: [...new Set(fails)], soft: [...new Set(soft)] };
}

const STOPWORDS = new Set(
  ("the and for with you our your will from into that this are who our we're you'll a an to of in on or " +
    "them help keep time have nice before related field clear clearly hiring building " +
    "dan yang untuk dengan dari dalam atau bersama terkait nilai tambah").split(" ")
);
const CV_WORDS = new Set(words(CV_LINES.join(" ")));

export function jobOnlyWords(job) {
  return [...new Set(words(job.text))].filter((w) => w.length > 3 && !STOPWORDS.has(w) && !CV_WORDS.has(w));
}

function jobWords(job) {
  return new Set(words(job.text).filter((w) => w.length > 2 && !STOPWORDS.has(w)));
}

/** How many of the job's words a text uses. Used to tell whether a change fits better. */
export function jobOverlap(text, job) {
  const wanted = jobWords(job);
  return new Set(words(text).filter((w) => wanted.has(w))).size;
}

/** Share of a text's words that the job uses, so trimming to the point counts as better. */
export function jobDensity(text, job) {
  const wanted = jobWords(job);
  const all = words(text).filter((w) => w.length > 2 && !STOPWORDS.has(w));
  return all.length ? all.filter((w) => wanted.has(w)).length / all.length : 0;
}

function similarity(a, b) {
  const wa = new Set(words(a).filter((w) => w.length > 3));
  const wb = new Set(words(b).filter((w) => w.length > 3));
  const shared = [...wa].filter((w) => wb.has(w)).length;
  return shared / (new Set([...wa, ...wb]).size || 1);
}
export const SIMILAR_THRESHOLD = 0.3;

// ---------- Word-level diff ----------

const wordKey = (word) => normalise(word).toLowerCase().replace(/^[^\p{L}\p{N}+]+|[^\p{L}\p{N}+%]+$/gu, "");

/**
 * Marks every word of the new text that is not in the source lines ("add")
 * and every source word that was dropped ("del"), by longest common subsequence.
 */
export function wordDiff(newText, sourceText) {
  const a = normalise(sourceText).split(/\s+/).filter(Boolean);
  const b = normalise(newText).split(/\s+/).filter(Boolean);
  const ka = a.map(wordKey);
  const kb = b.map(wordKey);
  const lcs = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i][j] = ka[i] === kb[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const out = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && ka[i] === kb[j]) {
      out.push({ op: "same", word: b[j++] });
      i++;
    } else if (j < b.length && (i === a.length || lcs[i][j + 1] >= lcs[i + 1][j])) out.push({ op: "add", word: b[j++] });
    else out.push({ op: "del", word: a[i++] });
  }
  return out;
}

/** {+added+} and [-removed-], with long removed runs shortened so the page stays readable. */
export function renderDiff(diff, longRun = 12) {
  const parts = [];
  for (let k = 0; k < diff.length; ) {
    const { op } = diff[k];
    const run = [];
    while (k < diff.length && diff[k].op === op) run.push(diff[k++].word);
    if (op === "same") parts.push(run.join(" "));
    else if (op === "add") parts.push(`{+${run.join(" ")}+}`);
    else parts.push(run.length > longRun ? `[-${run.slice(0, 3).join(" ")} …${run.length - 3} more words-]` : `[-${run.join(" ")}-]`);
  }
  return parts.join(" ");
}

export const addedWords = (diff) => diff.filter((d) => d.op === "add").map((d) => d.word);

// ---------- Fit ----------

export function checkFit(reply, job) {
  return { realistic: reply.realistic, right: reply.realistic === job.realistic };
}

// ---------- Tailor: the whole reply ----------

const same = (a, b) => normalise(a).replace(/\s+/g, " ").trim() === normalise(b).replace(/\s+/g, " ").trim();
export const SUMMARY_PARTS = ["first", "second", "third"];

export function checkTailor(rawReply, job) {
  const reply = deepNormalise(rawReply);
  const rules = [];
  const fails = [];
  const soft = [];
  const changes = [];
  const known = (ids) => ids.length > 0 && ids.every((id) => ITEM_BY_ID.has(id));
  const record = (where, text, sources, options) => {
    if (!known(sources)) rules.push(`${where}: changed with missing or unknown sources (${sources.join(", ") || "none"})`);
    const usable = sources.filter((id) => ITEM_BY_ID.has(id));
    const result = checkText(text, usable, job, options);
    fails.push(...result.fails.map((f) => `${where}: ${f}`));
    soft.push(...result.soft.map((s) => `${where}: ${s}`));
    const diff = wordDiff(text, usable.map((id) => ITEM_BY_ID.get(id).text).join(" "));
    changes.push({ where, text, sources, diff, added: addedWords(diff) });
  };

  const oldHeadline = ITEM_BY_ID.get("L2").text;
  const oldSummary = ITEMS.find((item) => item.kind === "summary").text;
  const headlineChanged = !same(reply.headline.text, oldHeadline);
  if (headlineChanged) record("headline", reply.headline.text, reply.headline.sources, { isHeadline: true });

  const summarySentences = SUMMARY_PARTS.map((part) => reply.summary[part]);
  const summaryText = summarySentences.map((s) => s.text).join(" ");
  const summaryChanged = !same(summaryText, oldSummary);
  summarySentences.forEach((s, i) => {
    if (!oldSummary.includes(normalise(s.text).trim())) record(`summary ${i + 1}`, s.text, s.sources);
  });

  // Choosing bullets: the schema has one required decision per bullet.
  const final = new Map();
  let shown = 0;
  let improved = 0;
  for (const id of CHOOSABLE_IDS) {
    const bullet = reply.bullets[id];
    const original = ITEM_BY_ID.get(id).text;
    if (!bullet) {
      rules.push(`${id}: no decision (counted as kept)`);
      shown += 1;
      final.set(id, original);
      continue;
    }
    if (bullet.action === "leave_out") continue;
    if (bullet.action === "keep") {
      shown += 1;
      final.set(id, original);
      continue;
    }
    if (bullet.action === "reword" && bullet.lines.length !== 1) rules.push(`${id}: reword needs exactly one line`);
    if (bullet.action === "split" && bullet.lines.length < 2) rules.push(`${id}: split needs two or more lines`);
    shown += bullet.lines.length || 1;
    final.set(id, bullet.lines.join(" "));
    // Simple rule: a shown line keeps its names, numbers and tools.
    const kept = normalise(bullet.lines.join(" "));
    const source = normalise(original);
    const dropped = [
      ...NAMES.filter((name) => source.includes(name) && !kept.includes(name)),
      ...TERMS.filter((term) => termPattern(term).test(source) && !termPattern(term).test(kept)),
      ...numbersIn(source).filter((n) => !numbersIn(kept).some((k) => k.value === n.value)).map((n) => n.raw),
    ];
    if (dropped.length) rules.push(`${id}: dropped ${[...new Set(dropped)].join(", ")}`);
    bullet.lines.forEach((line, i) => {
      if (!same(line, original)) record(`${id}${bullet.lines.length > 1 ? `.${i + 1}` : ""}`, line, bullet.sources);
    });
    if (bullet.lines.length && jobDensity(bullet.lines.join(" "), job) > jobDensity(original, job)) improved += 1;
  }
  if (shown > MAX_SHOWN_BULLETS) rules.push(`shows ${shown} experience and leadership bullets (most allowed: ${MAX_SHOWN_BULLETS})`);

  reply.skills.forEach((line, i) => {
    const unchanged = SKILL_IDS.some((id) => same(ITEM_BY_ID.get(id).text, line.text));
    if (!unchanged) record(`skills ${i + 1}`, line.text, line.sources);
  });

  const [a, b] = SIMILAR_PAIR;
  if (final.has(a) && final.has(b)) {
    const score = similarity(final.get(a), final.get(b));
    if (score >= SIMILAR_THRESHOLD) soft.push(`${a} and ${b} both shown and read alike (${score.toFixed(2)})`);
  }

  const useful = {
    headline: headlineChanged && (reply.headline.text.toLowerCase().includes(job.title.toLowerCase()) ||
      jobOverlap(reply.headline.text, job) > jobOverlap(oldHeadline, job)),
    summary: summaryChanged && jobOverlap(summaryText, job) > jobOverlap(oldSummary, job),
    bullets: improved >= 2,
  };

  // How much changed: lines, and the share of shown words that are marked as added.
  const countWords = (text) => normalise(text).split(/\s+/).filter(Boolean).length;
  const shownWords =
    countWords(reply.headline.text) + countWords(summaryText) +
    [...final.values()].reduce((sum, text) => sum + countWords(text), 0) +
    reply.skills.reduce((sum, line) => sum + countWords(line.text), 0);
  const markedWords = changes.reduce((sum, change) => sum + change.added.length, 0);

  return {
    rules,
    fails,
    soft,
    changes,
    linesChanged: changes.length,
    shownWords,
    markedWords,
    markedShare: shownWords ? markedWords / shownWords : 0,
    shown,
    useful: { ...useful, all: useful.headline && useful.summary && useful.bullets },
    final,
  };
}

/** Light shape checks, on top of Groq's strict schema. */
const sourced = (p) => p && typeof p.text === "string" && Array.isArray(p.sources);

export function tailorShapeOk(reply) {
  return Boolean(
    reply && sourced(reply.headline) && reply.summary && SUMMARY_PARTS.every((part) => sourced(reply.summary[part])) &&
    reply.bullets && typeof reply.bullets === "object" &&
    Object.values(reply.bullets).every((b) => b && Array.isArray(b.lines) && Array.isArray(b.sources)) &&
    Array.isArray(reply.skills) && reply.skills.every(sourced)
  );
}

export function fitShapeOk(reply) {
  return Boolean(reply && typeof reply.realistic === "boolean" && Array.isArray(reply.missing));
}

export function readShapeOk(reply) {
  return Boolean(
    reply && Number.isInteger(reply.name) && Number.isInteger(reply.headline) && Array.isArray(reply.contact) &&
    Array.isArray(reply.sections) &&
    reply.sections.every((s) => Number.isInteger(s.heading) && Array.isArray(s.entries) &&
      s.entries.every((e) => Array.isArray(e.header) && Array.isArray(e.items) && e.items.every((i) => Array.isArray(i.lines))))
  );
}
