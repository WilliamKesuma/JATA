"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Draft } from "@/lib/cv/edit";
import { guessLabels, settleLabel } from "@/lib/cv/headings";
import { findPrivate, hidePrivate, isOnlyPrivate, outgoingLines } from "@/lib/cv/private";
import { deleteSavedCv, parseSavedCv, readSavedCv, saveCv, subscribeToSavedCv } from "@/lib/cv/saved-cv";
import { LABELS, type Label, type RawLine } from "@/lib/cv/types";
import { AddStep } from "./add-step";
import { CheckStep } from "./check-step";
import { ConfirmStep } from "./confirm-step";
import { Button } from "./ui";

type Step = "add" | "check" | "confirm";

/** A little longer than the server waits for the AI. */
const LABEL_TIMEOUT_MS = 25_000;
const NO_ANSWER = "JATA couldn't reach the server. Check your connection and try again.";

/** Asks the server for labels. Sends the lines exactly as step 2 shows them. */
async function askForLabels(cvLines: string[]): Promise<{ labels: (Label | null)[] } | { error: string }> {
  try {
    const response = await fetch("/api/label", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cvLines }),
      signal: AbortSignal.timeout(LABEL_TIMEOUT_MS),
    });
    const body = (await response.json()) as { labels?: unknown; error?: unknown };
    if (response.ok && Array.isArray(body.labels)) {
      return { labels: body.labels.map((label) => (LABELS.includes(label) ? label : null)) };
    }
    return { error: typeof body.error === "string" ? body.error : NO_ANSWER };
  } catch {
    return { error: NO_ANSWER };
  }
}

export function CvScreen() {
  const savedJson = useSyncExternalStore(subscribeToSavedCv, readSavedCv, () => null);
  const saved = parseSavedCv(savedJson);

  const [step, setStep] = useState<Step>("add");
  const [draft, setDraft] = useState<Draft>({ lines: [], privateItems: [] });
  const [pasted, setPasted] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [byHand, setByHand] = useState(false);
  /** The last answer, so the same CV is never sent twice. */
  const answer = useRef<{ key: string; labels: (Label | null)[] } | null>(null);

  const title = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    window.scrollTo(0, 0);
    title.current?.focus();
  }, [step, savedJson]);

  function goTo(next: Step) {
    moved.current = true;
    setProblem("");
    setStep(next);
  }

  function useLines(raw: RawLine[]) {
    const lines = raw.map((line, index) => ({ ...line, id: `L${index + 1}` }));
    const { items, nameLineId } = findPrivate(lines);
    setDraft({
      privateItems: items,
      lines: lines.map(({ id, text, bullet }) => ({ id, text, bullet, label: id === nameLineId ? "name" : null })),
    });
    goTo("check");
  }

  /** Opens step 3 with these labels. The name and contact lines are JATA's own finding. */
  function confirmWith(labels: Map<string, Label | null>, hand: boolean) {
    setDraft({
      ...draft,
      lines: draft.lines.map((line) => {
        if (line.label === "name") return line;
        const onlyPrivate = isOnlyPrivate(hidePrivate(line, draft.privateItems));
        return { ...line, label: onlyPrivate ? "contact" : settleLabel(line, labels.get(line.id) ?? null) };
      }),
    });
    setByHand(hand);
    goTo("confirm");
  }

  async function label() {
    const outgoing = outgoingLines(draft.lines, draft.privateItems);
    const key = JSON.stringify(outgoing.map((line) => line.sent));
    if (answer.current?.key !== key) {
      setBusy(true);
      setProblem("");
      const reply = await askForLabels(outgoing.map((line) => line.sent));
      setBusy(false);
      if ("error" in reply) {
        setProblem(reply.error);
        return;
      }
      answer.current = { key, labels: reply.labels };
    }
    const { labels } = answer.current;
    confirmWith(new Map(outgoing.map((line, index) => [line.id, labels[index] ?? null])), false);
  }

  function labelByHand() {
    const guesses = guessLabels(draft.lines);
    confirmWith(new Map(draft.lines.map((line, index) => [line.id, guesses[index]])), true);
  }

  function save() {
    moved.current = true;
    if (!saveCv({ version: 1, ...draft })) {
      setProblem("This browser won't let JATA save anything. Private windows often block it.");
      return;
    }
    goTo("add");
    setPasted("");
  }

  function deleteCv() {
    if (!window.confirm("Delete your CV from this browser? You can't undo this.")) return;
    deleteSavedCv();
    answer.current = null;
    setDraft({ lines: [], privateItems: [] });
    setPasted("");
    goTo("add");
  }

  return (
    <main className="mx-auto max-w-2xl px-5 py-10 sm:py-14">
      <p className="text-2xl font-extrabold tracking-tight">JATA</p>

      {step === "add" && saved && (
        <>
          <h1 ref={title} tabIndex={-1} className="mt-8 text-3xl font-bold tracking-tight outline-none">
            Your CV is saved
          </h1>
          <p className="mt-3 text-lg text-muted">
            It has {saved.lines.length} lines and is kept only in this browser.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Button
              look="main"
              onClick={() => {
                setDraft({ lines: saved.lines, privateItems: saved.privateItems });
                setByHand(false);
                goTo("confirm");
              }}
            >
              Open my CV
            </Button>
            <Button look="danger" onClick={deleteCv}>
              Delete my CV
            </Button>
          </div>
        </>
      )}

      {step === "add" && !saved && (
        <AddStep title={title} pasted={pasted} onPasted={setPasted} onLines={useLines} />
      )}

      {step === "check" && (
        <CheckStep
          title={title}
          draft={draft}
          onDraft={setDraft}
          busy={busy}
          problem={problem}
          onLabel={label}
          onLabelByHand={labelByHand}
          onBack={() => goTo("add")}
        />
      )}

      {step === "confirm" && (
        <ConfirmStep
          title={title}
          draft={draft}
          onDraft={setDraft}
          byHand={byHand}
          problem={problem}
          onSave={save}
          onDelete={deleteCv}
        />
      )}
    </main>
  );
}
