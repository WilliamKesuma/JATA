import { useEffect, useRef, useState, type RefObject } from "react";
import { changeLine, deleteLine, joinWithAbove, splitLine, type Draft } from "@/lib/cv/edit";
import { sectionsOf } from "@/lib/cv/sections";
import { LABELS, type CvLine, type Label } from "@/lib/cv/types";
import { MAX_CV_LINE_CHARS } from "@/lib/limits";
import { Button, Problem, StepTitle } from "./ui";

const LABEL_NAMES: Record<Label, string> = {
  name: "Name",
  headline: "Headline",
  contact: "Contact",
  summary: "Summary",
  heading: "Section title",
  job: "Job",
  job_point: "Job bullet",
  activity: "Activity",
  activity_point: "Activity bullet",
  education: "Education",
  skill: "Skills",
  certificate: "Certificate",
  other: "Other",
};

const shorten = (text: string) => (text.length > 40 ? `${text.slice(0, 40)}…` : text);

/** A line can be open in the list of unsure lines or in the CV below it. */
type Place = "unsure" | "cv";
const keyOf = (place: Place, id: string) => `${place}-${id}`;

export function ConfirmStep({
  title,
  draft,
  onDraft,
  byHand,
  problem,
  onSave,
  onDelete,
}: {
  title: RefObject<HTMLHeadingElement | null>;
  draft: Draft;
  onDraft: (draft: Draft) => void;
  byHand: boolean;
  problem: string;
  onSave: () => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  /** Lines that were unsure. They stay listed once labelled, so nothing moves under the pointer. */
  const [listed, setListed] = useState(
    () => new Set(draft.lines.filter((line) => line.label === null).map((line) => line.id))
  );
  const [savedFrom, setSavedFrom] = useState<"top" | "bottom">("top");

  // Closing an editor removes what had focus, so focus goes back to an Edit button.
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    if (focusNext.current === null) return;
    const button = document.getElementById(`edit-${focusNext.current}`);
    (button ?? title.current)?.focus();
    focusNext.current = null;
  });

  const unsure = draft.lines.filter((line) => line.label === null).length;
  const toLabel = draft.lines.filter((line) => line.label === null || listed.has(line.id));

  function close(focus: string) {
    focusNext.current = focus;
    setEditing(null);
  }

  function editorFor(line: CvLine, place: Place) {
    return (
      <LineEditor
        line={line}
        isFirst={line.id === draft.lines[0].id}
        onText={(text) => onDraft(changeLine(draft, line.id, { text }))}
        onLabel={(label) => setLabel(line, label)}
        onDone={() => {
          // An emptied line is a deleted line.
          if (!line.text.trim()) onDraft(deleteLine(draft, line.id));
          close(keyOf(place, line.id));
        }}
        onJoin={() => {
          const above = draft.lines[draft.lines.findIndex((other) => other.id === line.id) - 1];
          onDraft(joinWithAbove(draft, line.id));
          close(keyOf("cv", above.id));
        }}
        onSplit={(at) => {
          onDraft(splitLine(draft, line.id, at));
          close(keyOf(place, line.id));
        }}
        onDelete={() => {
          const index = draft.lines.findIndex((other) => other.id === line.id);
          const neighbour = draft.lines[index + 1] ?? draft.lines[index - 1];
          onDraft(deleteLine(draft, line.id));
          close(neighbour ? keyOf("cv", neighbour.id) : "");
        }}
      />
    );
  }

  function setLabel(line: CvLine, label: Label) {
    if (line.label === null) setListed(new Set(listed).add(line.id));
    onDraft(changeLine(draft, line.id, { label }));
  }

  function editButton(line: CvLine, place: Place) {
    return (
      <Button
        id={`edit-${keyOf(place, line.id)}`}
        look="soft"
        className="shrink-0"
        onClick={() => setEditing(keyOf(place, line.id))}
      >
        Edit
        <span className="sr-only"> “{shorten(line.text)}”</span>
      </Button>
    );
  }

  const saveBar = (place: "top" | "bottom") => (
    <>
      {problem && savedFrom === place && <Problem>{problem}</Problem>}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button
          look="main"
          disabled={draft.lines.length === 0}
          onClick={() => {
            setSavedFrom(place);
            onSave();
          }}
        >
          Save my CV
        </Button>
        {place === "bottom" && (
          <Button look="danger" onClick={onDelete}>
            Delete my CV
          </Button>
        )}
      </div>
      <p className="mt-3 text-muted">
        Saved only in this browser. Don&apos;t save it on a shared computer, because other people who use
        it could open your CV.
      </p>
    </>
  );

  return (
    <>
      <StepTitle step={3} ref={title}>
        Confirm your CV
      </StepTitle>
      {byHand && <p className="mt-3 text-lg text-muted">JATA made a first guess from your section titles.</p>}
      <p role="status" className="mt-3 text-lg">
        {unsure > 0
          ? `${unsure} ${unsure === 1 ? "line needs" : "lines need"} a label. Choose ${unsure === 1 ? "it" : "them"} below, then save.`
          : "Everything has a label. Check it reads right, then save."}
      </p>
      {saveBar("top")}

      {toLabel.length > 0 && (
        <section aria-labelledby="unsure-title" className="mt-8 rounded-md bg-pane px-4 py-4">
          <h2 id="unsure-title" className="text-lg font-bold">
            {unsure > 0 ? "Not sure" : "Labelled by you"}
          </h2>
          <ul>
            {toLabel.map((line) => (
              <li key={line.id} className="border-b border-line py-3 last:border-0 last:pb-0">
                {editing === keyOf("unsure", line.id) ? (
                  editorFor(line, "unsure")
                ) : (
                  <>
                    <p className="break-words">{line.text}</p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <LabelPicker line={line} onLabel={(label) => setLabel(line, label)} />
                      {editButton(line, "unsure")}
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div data-testid="cv" className="mt-8 border-t border-line">
        {sectionsOf(draft.lines).map((section) => (
          <section key={section.title?.id ?? section.lines[0].line.id} className="mt-7">
            {section.title && editing === keyOf("cv", section.title.id) ? (
              editorFor(section.title, "cv")
            ) : (
              <div className="flex items-end justify-between gap-3 border-b border-ink">
                <h2 data-line={section.title ? "" : undefined} className="min-w-0 py-1.5 text-lg font-bold break-words">
                  {section.title?.text ?? section.name}
                </h2>
                {section.title && editButton(section.title, "cv")}
              </div>
            )}
            <ul className="mt-1">
              {section.lines.map(({ line, unexpected }) => (
                <li key={line.id}>
                  {editing === keyOf("cv", line.id) ? (
                    editorFor(line, "cv")
                  ) : (
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 py-2.5 leading-6 break-words">
                        <p
                          data-line=""
                          className={`${line.bullet ? "pl-4 -indent-4" : ""} ${
                            line.label === "name" ? "text-xl font-bold" : ""
                          } ${line.label === "job" || line.label === "activity" ? "font-semibold" : ""}`}
                        >
                          {line.bullet && <span aria-hidden="true">•&nbsp;&nbsp;</span>}
                          {line.text}
                        </p>
                        {unexpected && (
                          <p className={`text-sm ${line.label ? "text-muted" : "font-semibold text-alert"}`}>
                            {line.label ? `Labelled ${LABEL_NAMES[line.label]}` : "Not sure"}
                          </p>
                        )}
                      </div>
                      {editButton(line, "cv")}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      <div className="mt-10 border-t border-line">{saveBar("bottom")}</div>
    </>
  );
}

function LabelPicker({ line, onLabel }: { line: CvLine; onLabel: (label: Label) => void }) {
  return (
    <select
      aria-label={`Label for “${shorten(line.text)}”`}
      value={line.label ?? ""}
      onChange={(event) => onLabel(event.target.value as Label)}
      className={`min-h-11 w-44 rounded-md border bg-white px-2 ${
        line.label ? "border-muted" : "border-alert font-semibold text-alert"
      }`}
    >
      {line.label === null && (
        <option value="" disabled>
          Not sure
        </option>
      )}
      {LABELS.map((label) => (
        <option key={label} value={label}>
          {LABEL_NAMES[label]}
        </option>
      ))}
    </select>
  );
}

/** Everything that can be changed about one line, together. */
function LineEditor({
  line,
  isFirst,
  onText,
  onLabel,
  onDone,
  onJoin,
  onSplit,
  onDelete,
}: {
  line: CvLine;
  isFirst: boolean;
  onText: (text: string) => void;
  onLabel: (label: Label) => void;
  onDone: () => void;
  onJoin: () => void;
  onSplit: (at: number) => void;
  onDelete: () => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  /** How often Split was pressed with nothing to split. Each time, the hint is shown again. */
  const [missed, setMissed] = useState(0);

  function split() {
    const at = box.current?.selectionStart ?? 0;
    if (line.text.slice(0, at).trim() && line.text.slice(at).trim()) return onSplit(at);
    setMissed(missed + 1);
    box.current?.focus();
  }

  return (
    <div className="my-2 rounded-md border border-muted bg-white p-3">
      <textarea
        ref={box}
        aria-label="Line text"
        value={line.text}
        maxLength={MAX_CV_LINE_CHARS}
        rows={Math.min(8, Math.ceil(line.text.length / 38) + 1)}
        autoFocus
        onChange={(event) => onText(event.target.value.replace(/\s*\n\s*/g, " "))}
        className="w-full rounded-md border border-muted p-2"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <LabelPicker line={line} onLabel={onLabel} />
        {!isFirst && <Button onClick={onJoin}>Merge with the line above</Button>}
        <Button onClick={split}>Split into two lines</Button>
        <Button look="danger" onClick={onDelete}>
          Delete line
        </Button>
        <Button className="ml-auto" onClick={onDone}>
          Done
        </Button>
      </div>
      <p
        key={missed}
        role={missed > 0 ? "alert" : undefined}
        className={`mt-2 ${missed > 0 ? "font-semibold text-alert" : "text-muted"}`}
      >
        To split, first click in the text where the second line should start.
      </p>
    </div>
  );
}
