import { zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unpackDocx } from "@/lib/cv/docx";
import { labelRequest, readLabels } from "@/lib/cv/label-request";
import { parseSavedCv } from "@/lib/cv/saved-cv";
import { contentSecurityPolicy } from "@/proxy";

describe("the AI's labels", () => {
  it("keeps real line numbers and known labels only", () => {
    const reply = { headline: [1], job: [2, 99, 0, -1, 1.5, "3"], made_up: [3], job_point: [4, 4], text: "Chef" };
    expect(readLabels(reply, 4)).toEqual({ labels: ["headline", "job", null, "job_point"] });
  });

  it("isn't sure about a line in two lists", () => {
    expect(readLabels({ job: [1, 2], education: [2] }, 2)).toEqual({ labels: ["job", null] });
  });

  it.each([null, "text", [], {}, { job: [] }, { job: [9] }])("can't use %j", (reply) => {
    expect(readLabels(reply, 3)).toBeNull();
  });

  it("numbers the lines, and never sends more than the start of one", () => {
    expect(labelRequest(["Experience", "a\nb"]).user).toBe("1 Experience\n2 a b");
    expect(labelRequest(["a".repeat(600)]).user.length).toBeLessThan(65);
  });
});

describe("the label route", () => {
  const groq = vi.fn<typeof fetch>();
  const send = async () => {
    vi.resetModules();
    const { POST } = await import("@/app/api/label/route");
    return POST(new Request("http://localhost/api/label", { method: "POST", body: JSON.stringify({ cvLines: ["Experience"] }) }));
  };

  beforeEach(() => {
    vi.stubEnv("GROQ_API_KEY", "fake-key");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubGlobal("fetch", groq);
    vi.spyOn(console, "info").mockImplementation(() => {});
    groq.mockReset().mockImplementation(async () =>
      Response.json({ choices: [{ finish_reason: "stop", message: { content: '{"heading":[1]}' } }] })
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("refuses while JATA is closed", async () => {
    vi.stubEnv("JATA_OPEN", "");
    expect((await send()).status).toBe(503);
    expect(groq).not.toHaveBeenCalled();
  });

  it("returns labels and no text", async () => {
    vi.stubEnv("JATA_OPEN", "true");
    expect(await (await send()).json()).toEqual({ labels: ["heading"] });
  });
});

describe("unpacking a DOCX", () => {
  const xml = (size: number) => new TextEncoder().encode("a".repeat(size));
  /** Rewrites every size the zip claims for its first file. */
  function claim(zip: Uint8Array, size: number) {
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    view.setUint32(22, size, true);
    for (let at = 0; at < zip.length - 4; at++) {
      if (view.getUint32(at, true) === 0x02014b50) view.setUint32(at + 24, size, true);
    }
    return zip;
  }

  it("reads only the text parts", () => {
    const zip = zipSync({ "word/media/a.png": xml(50), "word/document.xml": xml(10), "word/header1.xml": xml(5) });
    expect([...unpackDocx(zip).keys()]).toEqual(["word/document.xml", "word/header1.xml"]);
  });

  it("allows exactly the limit and refuses one byte more", () => {
    expect(unpackDocx(zipSync({ "word/document.xml": xml(1000) }), 1000).get("word/document.xml")).toHaveLength(1000);
    expect(() => unpackDocx(zipSync({ "word/document.xml": xml(1001) }), 1000)).toThrow("far more than a CV");
  });

  it("counts the real size when the file claims to be small", () => {
    const bomb = claim(zipSync({ "word/document.xml": new Uint8Array(200 * 1024 * 1024) }), 100);
    const started = performance.now();
    expect(() => unpackDocx(bomb)).toThrow("far more than a CV");
    expect(performance.now() - started).toBeLessThan(500);
  });

  it("adds up several parts", () => {
    const zip = zipSync({ "word/document.xml": xml(600), "word/header1.xml": xml(600) });
    expect(() => unpackDocx(zip, 1000)).toThrow("far more than a CV");
  });

  it("calls a damaged file or another kind of zip damaged", () => {
    const zip = zipSync({ "word/document.xml": xml(5000) });
    expect(() => unpackDocx(zip.subarray(0, 60))).toThrow("damaged");
    expect(() => unpackDocx(zipSync({ "xl/workbook.xml": xml(5) }))).toThrow("damaged");
  });
});

describe("the saved CV", () => {
  const line = { id: "L1", text: "Made-up", bullet: false, label: "job" };
  it("is read back, and ignored if it has been changed into something else", () => {
    const good = { version: 1, lines: [line], privateItems: [] };
    expect(parseSavedCv(JSON.stringify(good))).toEqual(good);
    for (const bad of [null, "{", "5", '{"version":2}', JSON.stringify({ ...good, lines: [{ ...line, label: "boss" }] })]) {
      expect(parseSavedCv(bad)).toBeNull();
    }
  });
});

it("lets workers load from JATA only, and still allows no eval", () => {
  const policy = contentSecurityPolicy("abc", false);
  expect(policy).toContain("worker-src 'self';");
  expect(policy).not.toMatch(/unsafe|wasm|blob:|data:|https?:/);
});
