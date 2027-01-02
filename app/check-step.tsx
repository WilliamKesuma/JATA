import { useState, type RefObject } from "react";
import { addPrivate, type Draft } from "@/lib/cv/edit";
import { appearsIn, outgoingLines, type PrivateItem } from "@/lib/cv/private";
import { Button, Problem, StepTitle } from "./ui";

const KIND_NAMES: Record<PrivateItem["kind"], string> = {
  name: "Name",
  phone: "Phone",
  email: "Email",
  link: "Link",
  address: "Address",
  "birth date": "Birth date",
  religion: "Religion",
  "marital status": "Marital status",
  "ID number": "ID number",
  removed: "Removed by you",
};

export function CheckStep({
  title,
  draft,
  onDraft,
  busy,
  problem,
  onLabel,
  onLabelByHand,
  onBack,
}: {
  title: RefObject<HTMLHeadingElement | null>;
  draft: Draft;
  onDraft: (draft: Draft) => void;
  busy: boolean;
  problem: string;
  onLabel: () => void;
  onLabelByHand: () => void;
  onBack: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [missed, setMissed] = useState("");
  const [note, setNote] = useState("");

  const { lines, privateItems } = draft;
  const outgoing = outgoingLines(lines, privateItems);
  const noName = !privateItems.some((item) => item.kind === "name");

  function toggle(item: PrivateItem) {
    onDraft({
      ...draft,
      privateItems: privateItems.map((other) =>
        other.id === item.id ? { ...other, allowed: !other.allowed } : other
      ),
    });
  }

  function removeMissed() {
    // A selection can cover several lines.
    const wanted = missed.split(/\n+/).map((part) => part.replace(/\s+/g, " ").trim().replace(/^- /, ""));
    const found = wanted.filter((text) => text.length >= 2 && outgoing.some((line) => appearsIn(line.sent + line.kept, text)));
    if (found.length === 0) {
      setNote("That text isn't in what will be sent. Copy it exactly as it appears.");
      return;
    }
    onDraft(found.reduce(addPrivate, draft));
    setMissed("");
    setNote(`Removed ${found.map((text) => `“${text}”`).join(", ")}.`);
  }

  return (
    <>
      <StepTitle step={2} ref={title}>
        Check what gets sent
      </StepTitle>
      <p className="mt-3 text-lg text-muted">
        An AI works out what each line of your CV is. {privateItems.length > 0 && "These details stay in your browser:"}
      </p>

      {privateItems.length > 0 && (
        <ul className="mt-5 border-t border-line" aria-label="Private details">
          {privateItems.map((item) => (
            <li key={item.id} className="flex items-center gap-3 border-b border-line py-1">
              <span className="min-w-0 flex-1 py-1.5 sm:flex sm:gap-3">
                <span className="block shrink-0 text-muted sm:w-36">{KIND_NAMES[item.kind]}</span>
                <span className="block min-w-0 break-words">{item.text}</span>
              </span>
              {item.allowed && <span className="text-sm font-semibold text-alert">Will be sent</span>}
              <Button look="quiet" disabled={busy} onClick={() => toggle(item)}>
                {item.allowed ? "Remove" : "Undo"}
                <span className="sr-only"> {item.text}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      {noName && (
        <p className="mt-4">
          JATA couldn&apos;t find your name. To remove it, open <strong>See exactly what&apos;s sent</strong>.
        </p>
      )}

      {problem && (
        <Problem>
          <p>{problem}</p>
          <p className="mt-1 text-ink">Your CV is still here. You can try again, or label the lines yourself.</p>
        </Problem>
      )}

      <div className="mt-7 flex flex-wrap items-center gap-3">
        <Button look="main" disabled={busy || outgoing.length === 0} onClick={onLabel}>
          {busy ? "Labelling…" : problem ? "Try again" : "Label my CV"}
        </Button>
        {(problem || outgoing.length === 0) && (
          <Button disabled={busy} onClick={onLabelByHand}>
            Label by hand
          </Button>
        )}
        <Button look="quiet" disabled={busy} onClick={onBack}>
          Back
        </Button>
      </div>
      <p role="status" className="sr-only">
        {busy ? "Labelling your CV" : ""}
      </p>

      <Button className="mt-8" aria-expanded={open} aria-controls="outgoing" onClick={() => setOpen(!open)}>
        {open ? "Hide what's sent" : "See exactly what's sent"}
      </Button>
      {open && (
        <section id="outgoing" className="mt-4">
          <label htmlFor="missed" className="font-semibold">
            Something private still there?
          </label>
          <p className="text-muted">Select it in the text below, or type it here.</p>
          <div className="mt-2 flex gap-2">
            <input
              id="missed"
              value={missed.replaceAll("\n", " ⏎ ")}
              onChange={(event) => setMissed(event.target.value.replaceAll(" ⏎ ", "\n"))}
              onKeyDown={(event) => event.key === "Enter" && removeMissed()}
              disabled={busy}
              autoComplete="off"
              className="min-h-11 min-w-0 flex-1 rounded-md border border-muted px-3"
            />
            <Button disabled={busy || missed.trim().length < 2} onClick={removeMissed}>
              Remove
            </Button>
          </div>
          <p role="status" className="mt-2">
            {note}
          </p>
          <p className="mt-3 text-muted">Only the start of each line is sent.</p>
          <div
            data-testid="outgoing"
            className="mt-2 rounded-md bg-pane p-4 break-words"
            onPointerUp={() => setMissed(window.getSelection()?.toString().trim() || missed)}
            onTouchEnd={() => setMissed(window.getSelection()?.toString().trim() || missed)}
          >
            {outgoing.map((line) => (
              <p key={line.id} className="py-0.5">
                <span data-sent>{line.sent}</span>
                {line.kept && (
                  // Not selectable, so it never ends up in the box above.
                  <span className="select-none">
                    <span aria-hidden="true">…</span>
                    <span className="sr-only"> (line cut here)</span>
                  </span>
                )}
              </p>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
