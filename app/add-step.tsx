import { useRef, useState, type RefObject } from "react";
import { linesFromText } from "@/lib/cv/lines";
import { ReadError } from "@/lib/cv/read-error";
import { readCvFile } from "@/lib/cv/read-file";
import type { RawLine } from "@/lib/cv/types";
import { MAX_CV_CHARS, MAX_CV_LINES, MAX_FILE_BYTES } from "@/lib/limits";
import { Button, Problem, StepTitle } from "./ui";

const number = (value: number) => value.toLocaleString("en");

/** What is too long about a CV, or null if it fits. */
function tooLong(lines: RawLine[]): string | null {
  const characters = lines.map((line) => line.text).join("\n").length;
  if (characters > MAX_CV_CHARS) {
    return `Your CV has ${number(characters)} characters and the limit is ${number(MAX_CV_CHARS)}. Shorten it below, then try again.`;
  }
  return lines.length > MAX_CV_LINES
    ? `Your CV has ${number(lines.length)} lines and the limit is ${MAX_CV_LINES}. Shorten it below, then try again.`
    : null;
}

export function AddStep({
  title,
  pasted,
  onPasted,
  onLines,
}: {
  title: RefObject<HTMLHeadingElement | null>;
  pasted: string;
  onPasted: (text: string) => void;
  onLines: (lines: RawLine[]) => void;
}) {
  const [pasting, setPasting] = useState(pasted !== "");
  /** Only after "Paste text instead". Coming back to this step, the title takes focus. */
  const [focusText, setFocusText] = useState(false);
  const [reading, setReading] = useState(false);
  const [problem, setProblem] = useState("");
  const picker = useRef<HTMLInputElement>(null);

  function accept(lines: RawLine[]) {
    const issue = tooLong(lines);
    if (!issue) return onLines(lines);
    // Nothing is lost: the text opens in the box, ready to shorten.
    onPasted(lines.map((line) => (line.bullet ? `• ${line.text}` : line.text)).join("\n"));
    setPasting(true);
    setProblem(issue);
  }

  async function read(read: () => Promise<RawLine[]> | RawLine[]) {
    setProblem("");
    setReading(true);
    try {
      accept(await read());
    } catch (error) {
      setProblem(error instanceof ReadError ? error.message : "JATA couldn't read that. Paste the text instead.");
    } finally {
      setReading(false);
    }
  }

  return (
    <>
      <StepTitle step={1} ref={title}>
        Add your CV
      </StepTitle>
      <p className="mt-3 text-lg text-muted">
        JATA reads your file here in the browser. The file is never uploaded.
      </p>

      {problem && <Problem>{problem}</Problem>}

      <input
        ref={picker}
        type="file"
        accept=".pdf,.docx,.txt"
        className="hidden"
        aria-label="CV file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Cleared so the same file can be chosen again after a problem.
          event.target.value = "";
          if (file) void read(() => readCvFile(file));
        }}
      />

      {pasting ? (
        <>
          <label htmlFor="cv-text" className="mt-7 block font-semibold">
            Your CV as text
          </label>
          <textarea
            id="cv-text"
            value={pasted}
            onChange={(event) => onPasted(event.target.value)}
            autoFocus={focusText}
            rows={14}
            className="mt-2 w-full rounded-md border border-muted p-3"
          />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button
              look="main"
              disabled={reading || !pasted.trim()}
              onClick={() =>
                void read(() => {
                  const lines = linesFromText(pasted);
                  if (lines.length === 0) throw new ReadError("empty");
                  return lines;
                })
              }
            >
              {reading ? "Reading…" : "Use this text"}
            </Button>
            <Button look="quiet" disabled={reading} onClick={() => picker.current?.click()}>
              Choose a file instead
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Button look="main" disabled={reading} onClick={() => picker.current?.click()}>
              {reading ? "Reading…" : "Choose a file"}
            </Button>
            <Button
              look="quiet"
              disabled={reading}
              onClick={() => {
                setFocusText(true);
                setPasting(true);
              }}
            >
              Paste text instead
            </Button>
          </div>
          <p className="mt-3 text-muted">PDF, DOCX or TXT, up to {MAX_FILE_BYTES / 1024 / 1024} MB.</p>
        </>
      )}
      <p role="status" className="sr-only">
        {reading ? "Reading your CV" : ""}
      </p>
    </>
  );
}
