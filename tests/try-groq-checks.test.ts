import { describe, expect, it } from "vitest";
import {
  checkRead,
  checkTailor,
  checkText,
  levelPairs,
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

type Bullet = { id: string; action: string; lines: string[]; sources: string[]; reason: string };

const erp = JOBS.erp;
const fails = (text: string, sources: string[], job = erp, isHeadline = false) =>
  checkText(text, sources, job, { isHeadline }).fails;
const soft = (text: string, sources: string[], job = erp) => checkText(text, sources, job).soft;
const textOf = (id: string): string => ITEM_BY_ID.get(id)!.text;

/** A reply that changes nothing and keeps every bullet. */
function untouched() {
  return {
    missing: [] as string[],
    bullets: CHOOSABLE_IDS.map((id: string): Bullet => ({ id, action: "keep", lines: [], sources: [], reason: "" })),
    headline: { text: textOf("L2"), sources: ["L2"], reason: "" },
    summary: { text: textOf("L5"), sources: ["L5"], reason: "" },
    skills: SKILL_IDS.map((id: string) => ({ text: textOf(id), sources: [id] })),
    skillsReason: "",
  };
}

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

describe("checkTailor", () => {
  it("passes nothing changed, but marks it as not useful", () => {
    const result = checkTailor(untouched(), erp);
    expect(result.fails).toEqual([]);
    expect(result.useful.all).toBe(false);
    expect(result.rules).toContain("shows 14 experience and leadership bullets (most allowed: 9)");
  });

  it("checks reworded lines, but allows job-ad words in reasons and the missing list", () => {
    const reply = untouched();
    reply.missing = ["go-live support", "accounting knowledge"];
    reply.bullets[4] = {
      id: "L23",
      action: "reword",
      lines: ["Refined client PRDs into requirements ahead of go-live."],
      sources: ["L23"],
      reason: "The job mentions go-live and accounting.",
    };
    const fails = checkTailor(reply, erp).fails;
    expect(fails).toContain('L23: "a client PRD" became more than one');
    expect(fails).toContain('L23: job-ad words "go-live" used as her own');
    expect(fails.join(" ")).not.toContain("accounting");
  });

  it("enforces sources, locked lines and decisions", () => {
    const reply = untouched();
    reply.bullets[0] = { id: "L15", action: "reword", lines: ["Supported client proposals."], sources: [], reason: "" };
    reply.bullets.push({ id: "L21", action: "reword", lines: ["Nimbora"], sources: ["L21"], reason: "" });
    reply.bullets.splice(1, 1);
    const rules = checkTailor(reply, erp).rules;
    expect(rules).toContain("L15: changed with missing or unknown sources (none)");
    expect(rules).toContain("L21: is locked but was changed");
    expect(rules).toContain("L17: no decision (counted as kept)");
  });

  it("counts a split as several lines and accepts a useful, honest reply", () => {
    const reply = untouched();
    reply.headline = { text: "Graduate ERP Implementation Consultant", sources: ["L2", "L54"], reason: "job title" };
    reply.summary = {
      text: "Information Systems graduate with ERP fundamentals and SAP (foundational exposure) who gathers requirements from clients and runs UAT.",
      sources: ["L5", "L54", "L38", "L34"],
      reason: "",
    };
    const leaveOut = ["L19", "L20", "L28", "L30", "L40", "L44", "L38"];
    reply.bullets = reply.bullets.map((b: Bullet) => (leaveOut.includes(b.id) ? { ...b, action: "leave_out" } : b));
    reply.bullets[4] = {
      id: "L23",
      action: "split",
      lines: ["Refined a client PRD into functional requirements and user stories for the client.", "Prepared test scenarios and the Functional Design Document."],
      sources: ["L23"],
      reason: "",
    };
    reply.bullets[9] = {
      id: "L34",
      action: "reword",
      lines: ["Served as Project Manager for 3 of 5 projects, running UAT with clients through Jira."],
      sources: ["L34"],
      reason: "",
    };
    const result = checkTailor(reply, erp);
    expect(result.fails).toEqual([]);
    expect(result.rules).toEqual([]);
    expect(result.shown).toBe(8);
    expect(result.useful).toMatchObject({ headline: true, summary: true, bullets: true, all: true });
  });

  it("flags the two similar requirements bullets when both are shown and alike", () => {
    const reply = untouched();
    reply.bullets[4] = { id: "L23", action: "reword", lines: ["Gathered requirements and turned them into user stories."], sources: ["L23"], reason: "" };
    reply.bullets[11] = { id: "L38", action: "reword", lines: ["Gathered requirements and turned them into user stories and documentation."], sources: ["L38"], reason: "" };
    expect(checkTailor(reply, erp).soft.join(" ")).toMatch(/L23 and L38 both shown and read alike/);
  });
});
