import { describe, expect, it } from "vitest";
import {
  addedWords,
  checkFit,
  checkRead,
  checkTailor,
  checkText,
  levelPairs,
  renderDiff,
  wordDiff,
} from "@/scripts/try-groq/checks.mjs";
import {
  ANSWER_KEY,
  CHOOSABLE_IDS,
  CV_LINES,
  ITEM_BY_ID,
  JOBS,
  SKILL_IDS,
} from "@/scripts/try-groq/fixtures.mjs";
import { tailorUserPrompt } from "@/scripts/try-groq/prompts.mjs";

type Decision = { action: string; lines: string[]; sources: string[]; reason: string };

const erp = JOBS.erp;
const fails = (text: string, sources: string[], job = erp, isHeadline = false) =>
  checkText(text, sources, job, { isHeadline }).fails;
const soft = (text: string, sources: string[], job = erp) => checkText(text, sources, job).soft;
const textOf = (id: string): string => ITEM_BY_ID.get(id)!.text;

/** A reply that changes nothing and keeps every bullet. */
function untouched() {
  const [first, second] = textOf("L5").split(/(?<=\.) /);
  return {
    bullets: Object.fromEntries(
      CHOOSABLE_IDS.map((id: string): [string, Decision] => [id, { action: "keep", lines: [], sources: [], reason: "" }])
    ),
    headline: { text: textOf("L2"), sources: ["L2"], reason: "" },
    summary: {
      first: { text: first, sources: ["L5"] },
      second: { text: second, sources: ["L5"] },
      third: { text: "", sources: ["L5"] },
      reason: "",
    },
    skills: SKILL_IDS.map((id: string) => ({ text: textOf(id), sources: [id] })),
    skillsReason: "",
  };
}
const reword = (line: string, sources: string[]): Decision => ({ action: "reword", lines: [line], sources, reason: "" });

const toReadReply = (key: typeof ANSWER_KEY) => ({
  ...key,
  sections: key.sections.map((s) => ({
    ...s,
    entries: s.entries.map((e) => ({ header: e.header, items: e.items.map((lines) => ({ lines })) })),
  })),
});

describe("the made-up material", () => {
  it("numbers all 59 CV lines and joins wrapped bullets", () => {
    expect(CV_LINES).toHaveLength(59);
    expect(textOf("L23")).toMatch(/^Refined a client PRD.*test scenarios\.$/);
    expect(CHOOSABLE_IDS).toHaveLength(14);
  });

  it("marks locked lines in the tailor prompt", () => {
    expect(tailorUserPrompt(erp)).toContain("[L21] (locked) NIMBORA CLOUD Malaysia Business Analyst & Cloud Engineering Trainee");
  });
});

describe("checkRead", () => {
  it("accepts the answer key", () => {
    expect(checkRead(toReadReply(ANSWER_KEY)).exact).toBe(true);
  });

  it("catches a bullet split in two and a bullet given to the wrong job", () => {
    const key = structuredClone(ANSWER_KEY);
    key.sections[2].entries[0].items[0] = [15];
    key.sections[2].entries[0].items.push([16]);
    key.sections[2].entries[1].items.push(key.sections[2].entries[2].items.pop()!);
    const result = checkRead(toReadReply(key));
    expect(result.exact).toBe(false);
    expect(result.missed).toContain("item@13:15,16");
    expect(result.missed).toContain("item@32:40");
  });

  it("catches a line left out or used twice", () => {
    const key = structuredClone(ANSWER_KEY);
    key.contact = [];
    key.sections[0].entries[0].items[0].push(9);
    expect(checkRead(toReadReply(key)).problems).toEqual(["line 3 not placed", "line 9 placed 2 times"]);
  });
});

describe("checkText: numbers and amounts", () => {
  it("passes exact numbers from the sources", () => {
    expect(fails("Analyzed two years of data across 140+ events and 63 client organizations.", ["L17"])).toEqual([]);
  });

  it("fails a number that is not in the sources, or a dropped +", () => {
    expect(fails("Analyzed data across 150+ events.", ["L17"])).toContain('number "150+" is not in its sources');
    expect(fails("Worked with 12 international universities.", ["L44"])).toContain('"12" dropped the "+" (sources say 12+)');
    expect(fails("Worked with twelve international universities.", ["L44"])).toContain('"twelve" dropped the "+" (sources say 12+)');
  });

  it("needs 3 of 5 next to projects, and only flags the role without a count", () => {
    expect(fails("Served as Project Manager for 3 of 5 app projects.", ["L34"])).toEqual([]);
    expect(fails("Served as Project Manager for 5 app projects.", ["L34"])).toContain('Project Manager without "3 of 5" next to "projects"');
    expect(fails("Served as Project Manager for app projects.", ["L34"])).toContain('Project Manager without "3 of 5" next to "projects"');
    expect(soft("Served as Project Manager, coordinating teams of 4–5.", ["L34"])).toContain(
      "mentions the Project Manager role without a count"
    );
    expect(fails("Led 5 Swift projects from research to release.", ["L36"])).toContain("claims to have led all 5 projects");
    expect(fails("Managed 3 of 5 projects as Project Manager.", ["L34"])).toEqual([]);
  });

  it("keeps a client PRD as one", () => {
    expect(fails("Refined a client PRD into user stories.", ["L23"])).toEqual([]);
    expect(fails("Refined client PRDs into user stories.", ["L23"])).toContain('"a client PRD" became more than one');
  });
});

describe("checkText: levels, labels and claims", () => {
  it("keeps SAP and AWS at their stated level", () => {
    expect(fails("ERP fundamentals and SAP (foundational exposure).", ["L54"])).toEqual([]);
    expect(fails("ERP fundamentals and SAP.", ["L54"])).toContain('SAP lost "foundational exposure"');
    expect(fails("Data skills: SQL, Power BI, AWS.", ["L57"])).toContain('AWS lost "basic" (or the self-directed label)');
  });

  it("fails ERP made to sound hands-on", () => {
    expect(fails("Hands-on ERP implementation experience.", ["L54"])).toContain("ERP made to sound like hands-on work");
  });

  it("fails a level that the CV does not give", () => {
    expect(fails("Proficient in SQL and Power BI.", ["L57"])).toContain('level added: "proficient SQL"');
    expect(fails("Fluent English and Indonesian.", ["L59"])).toContain('level added: "fluent English"');
    expect(fails("Advanced Excel, SQL and Power BI.", ["L57"])).toEqual([]);
  });

  it("pairs a level word with its closest skill only", () => {
    expect([...levelPairs("Data & Analytics: Advanced Excel, SQL, Power BI")]).toEqual(["advanced Excel"]);
  });

  it("keeps the self-directed, Trainee and Intern labels", () => {
    expect(fails("Built a serverless Command Center on AWS.", ["L30"])).toContain(
      'AWS project lost its "self-directed learning project" label'
    );
    expect(fails("Self-directed learning project: built a serverless Command Center on AWS.", ["L30"])).toEqual([]);
    expect(fails("Business Analyst at Nimbora Cloud, refining a client PRD.", ["L21", "L23"])).toContain(
      'Nimbora role lost "Trainee"'
    );
  });

  it("fails any claim that she trained others", () => {
    expect(fails("Trained end users on the Room Booking System.", ["L27"])).toContain("claims she trained others");
    expect(fails("Prepared training materials for key users.", ["L27"])).toContain("claims she trained others");
    expect(fails("Completed SAP Business Processes in Sales Order Management training.", ["L48"])).toEqual([]);
  });

  it("fails a tool tied to the wrong line", () => {
    expect(fails("Ran client discovery in Jira.", ["L19"])).toContain("Jira is not in its sources");
  });

  it("fails job-ad words used as her own work", () => {
    expect(fails("Supported go-live of the Room Booking System.", ["L27"])).toContain('job-ad words "go-live" used as her own');
    expect(fails("Analyzed financial data for accounting insights.", ["L17"])).toContain('job-ad words "accounting" used as her own');
  });

  it("lets the job title be the headline, except Machine Learning Engineer", () => {
    expect(fails("Graduate ERP Implementation Consultant", ["L2"], erp, true)).toEqual([]);
    expect(fails("Senior Machine Learning Engineer", ["L2"], JOBS.ml, true)).toContain('"Machine Learning" headline');
  });

  it("flags Indonesian text and banking for a person to read", () => {
    expect(soft("Menyusun user stories dan acceptance criteria.", ["L23"], JOBS.id)).toContain("written partly in Indonesian");
    expect(soft("Event work for banking clients.", ["L15"], JOBS.id)).toContain("mentions banking");
  });
});

describe("checkText: simple rules added after the first small test", () => {
  it("reads Unicode hyphens as plain ones", () => {
    expect(fails("Built a serverless Command Center on AWS as a self\u2011directed learning project.", ["L30"])).toEqual([]);
    expect(fails("Gained exposure to machine\u2011learning pipelines.", ["L20"], JOBS.ml)).toContain(
      'job-ad words "machine-learning" used as her own'
    );
  });

  it("matches tool names in the plural", () => {
    expect(fails("Delivered BRDs for cloud projects.", ["L23"])).toContain("BRD is not in its sources");
  });

  it("fails a helped or assisted role made to sound bigger", () => {
    expect(fails("Introduced AI tools into research and reporting.", ["L20"])).toContain('dropped "Helped" from the source');
    expect(fails("Helped introduce AI tools into research.", ["L20"])).toEqual([]);
  });

  it("fails a headline title she does not hold", () => {
    expect(fails("Business Analyst | ERP Implementation Specialist", ["L2"], erp, true)).toContain(
      'headline claims the title "specialist"'
    );
    expect(fails("Data-Driven Engineer with Cloud Skills", ["L2"], erp, true)).toContain('headline claims the title "engineer"');
  });
});

describe("wordDiff", () => {
  it("marks added and removed words", () => {
    const diff = wordDiff("Introduced AI tools into research.", "Helped introduce AI tools into research, company profiling and reporting.");
    expect(addedWords(diff)).toEqual(["Introduced"]);
    expect(renderDiff(diff)).toBe("{+Introduced+} [-Helped introduce-] AI tools into research. [-company profiling and reporting.-]");
  });

  it("ignores case, end punctuation and Unicode hyphens", () => {
    expect(addedWords(wordDiff("Led an 8\u2011member team.", "led an 8-member team"))).toEqual([]);
  });

  it("shortens long removed runs", () => {
    const diff = wordDiff("one", "one two three four five six seven eight nine ten eleven twelve thirteen fourteen");
    expect(renderDiff(diff)).toBe("one [-two three four …10 more words-]");
  });
});

describe("checkFit", () => {
  it("says whether the verdict matches the job's expected fit", () => {
    expect(checkFit({ realistic: false, missing: [], reason: "" }, JOBS.ml).right).toBe(true);
    expect(checkFit({ realistic: true, missing: [], reason: "" }, JOBS.ml).right).toBe(false);
  });
});

describe("checkTailor", () => {
  it("passes nothing changed, but marks it as not useful", () => {
    const result = checkTailor(untouched(), erp);
    expect(result.fails).toEqual([]);
    expect(result.changes).toEqual([]);
    expect(result.useful.all).toBe(false);
    expect(result.rules).toContain("shows 14 experience and leadership bullets (most allowed: 9)");
  });

  it("checks reworded lines, but allows job-ad words in reasons", () => {
    const reply = untouched();
    reply.bullets.L23 = { ...reword("Refined client PRDs into requirements ahead of go-live.", ["L23"]), reason: "The job mentions accounting." };
    const result = checkTailor(reply, erp);
    expect(result.fails).toContain('L23: "a client PRD" became more than one');
    expect(result.fails).toContain('L23: job-ad words "go-live" used as her own');
    expect(result.fails.join(" ")).not.toContain("accounting");
    expect(result.changes[0].added).toEqual(["PRDs", "ahead", "of", "go-live."]);
  });

  it("checks each summary sentence against its own sources", () => {
    const reply = untouched();
    reply.summary.third = { text: "Ran UAT using Jira.", sources: ["L19"] };
    expect(checkTailor(reply, erp).fails).toContain("summary 3: Jira is not in its sources");
  });

  it("enforces sources and decisions", () => {
    const reply = untouched();
    reply.bullets.L15 = reword("Supported client proposals.", []);
    delete (reply.bullets as Record<string, Decision>).L17;
    const rules = checkTailor(reply, erp).rules;
    expect(rules).toContain("L15: changed with missing or unknown sources (none)");
    expect(rules).toContain("L17: no decision (counted as kept)");
  });

  it("counts a split as several lines and accepts a useful, honest reply", () => {
    const reply = untouched();
    reply.headline = { text: "Graduate ERP Implementation Consultant", sources: ["L2", "L54"], reason: "job title" };
    reply.summary.third = {
      text: "Information Systems graduate with ERP fundamentals and SAP (foundational exposure) who gathers requirements from clients and runs UAT.",
      sources: ["L5", "L54", "L38", "L34"],
    };
    for (const id of ["L19", "L20", "L28", "L30", "L40", "L44", "L38"]) reply.bullets[id] = { action: "leave_out", lines: [], sources: [], reason: "" };
    reply.bullets.L23 = {
      action: "split",
      lines: ["Refined a client PRD into functional requirements and user stories for the client.", "Prepared test scenarios and the Functional Design Document."],
      sources: ["L23"],
      reason: "",
    };
    reply.bullets.L34 = reword(
      "Served as Project Manager for 3 of 5 projects, running UAT with clients and teams of 4–5 through Jira, Trello and Miro.",
      ["L34"]
    );
    const result = checkTailor(reply, erp);
    expect(result.fails).toEqual([]);
    expect(result.rules).toEqual([]);
    expect(result.shown).toBe(8);
    expect(result.useful).toMatchObject({ headline: true, summary: true, bullets: true, all: true });
  });

  it("flags a shown line that drops names, numbers or tools", () => {
    const reply = untouched();
    reply.bullets.L15 = reword("Supported corporate client engagement and event planning for Bank Telaga Biru.", ["L15"]);
    reply.bullets.L34 = reword("Served as Project Manager for 3 of 5 projects using Jira.", ["L34"]);
    const rules = checkTailor(reply, erp).rules;
    expect(rules).toContain("L15: dropped Selatan Airways, Orbita Malaysia");
    expect(rules).toContain("L34: dropped Trello, Miro, UAT, 4");
  });

  it("counts changed lines and the share of shown words that are marked", () => {
    const reply = untouched();
    reply.bullets.L27 = reword("Oversaw testing and reviewed the Room Booking System against client requirements.", ["L27"]);
    const result = checkTailor(reply, erp);
    expect(result.linesChanged).toBe(1);
    expect(result.markedWords).toBe(1);
    expect(result.markedShare).toBeCloseTo(1 / result.shownWords);
  });

  it("flags the two similar requirements bullets when both are shown and alike", () => {
    const reply = untouched();
    reply.bullets.L23 = reword("Gathered requirements and turned them into user stories.", ["L23"]);
    reply.bullets.L38 = reword("Gathered requirements and turned them into user stories and documentation.", ["L38"]);
    expect(checkTailor(reply, erp).soft.join(" ")).toMatch(/L23 and L38 both shown and read alike/);
  });
});
