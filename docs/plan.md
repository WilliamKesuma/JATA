# JATA build plan

JATA tailors a CV the way William does it by hand: keep the CV, change only what the job needs, keep it to one page, and never add a fact.

**How to use this plan (for Claude Code):** build one phase at a time, each on its own branch. Before each phase, explain your approach in plain words and wait for William's OK. After each phase, run every check, show the diff and stop. Never push without asking.

## The design in one line

The AI chooses; it doesn't write. It picks lines from the master CV by ID. New wording appears only when the user asks for it, one line at a time, with every changed word highlighted. In Phase 1, every false claim came from the AI writing freely.

## The process

1. **Master CV.** Added once. It holds everything he has done, so it can be longer than one page. It can also hold several headlines and several summary sentences, written by the user.
2. **Job.** Pasted text first. Links come last.
3. **Pick.** One small AI request checks whether the job is a realistic match and picks the IDs of the headline, summary sentences, bullets and skills to show. It writes no CV text. A poor match gets only the list of what's missing.
4. **Review.** The picked CV is shown as a page. He can swap, add or remove any line. On any line he can ask for **Suggest a rewording**, which shows the new wording with every added and removed word highlighted, and Accept, Edit or Reject.
5. **Download.** A one-page PDF.

What may change for a job:

| Part | How |
| --- | --- |
| Headline | The AI picks one of his headlines. A rewording only when he asks, for that line. |
| Summary | The AI picks sentences from his summary sentences. If he has only one summary, JATA may suggest a new one, one sentence at a time, highlighted the same way. |
| Bullets | The AI picks which to show and in what order. A rewording only when he asks, one line at a time. |
| Skills | The AI picks, reorders and trims skill lines. A rewording only when he asks. |
| Name, education, employers, job titles, dates | **Never** |

## Rules that always hold

**Truth**
- The AI never writes CV text, except one suggested line the user asked for, or one suggested summary sentence.
- Every suggestion shows a word-level diff against its source lines: added words are highlighted and removed words are shown struck through. Words that aren't highlighted are copied from the master CV.
- Every suggested line lists the IDs of the master CV lines it came from. No source, no suggestion.
- Plain code, not AI, checks each suggestion. A number, tool name or qualification that isn't in its source lines gets a visible "Check this" warning.
- A suggestion never drops a client name, number, tool or result from its line.
- Skill levels stay exact: "foundational exposure" never becomes "experience".
- Words that appear only in the job ad must not become things the candidate did.
- An ID the AI returns that isn't in the master CV is dropped, by code.

**Privacy**
- The CV file is read in the browser and never uploaded. Only text goes to the server.
- Phone, email, links and home address are removed in the browser before anything is sent. They are added back when the PDF is made.
- The server stores no CV or job text and never logs any of it, not even a few characters inside an error message.
- The master CV is saved only in the visitor's browser, with a clear "Delete my CV" button.
- No accounts and no visitor API keys.

**Safety**
- API keys live only in server code. The build must fail if browser code could reach them.
- Every input has a size limit, checked on the server.

**Cost: always free**
- Groq's free plan with `openai/gpt-oss-120b`.
- Confirmed in the Groq account on 2 January 2027: `openai/gpt-oss-120b` allows 10 requests a minute, 100 requests a day, 8,000 tokens a minute and 200,000 tokens a day, and Zero Data Retention is on.
- Use AI only for labelling a CV's sections once, for picking lines, and for suggestions the user asks for. Everything else is plain code.
- Each request stays under 40% of the model's tokens-per-minute limit, measured from Groq's own headers: the prompt, the thinking and the reply together.
- The AI returns IDs and single lines, never the whole CV.
- The same CV and job reuse the saved result.

## Phase 1: Try Groq before switching (done)

Done on the `phase-1/try-groq` branch, which stays unmerged and unpushed for reference. The trial used a made-up CV, three made-up jobs, strict JSON output and a plain-code checker with a word-level diff.

**What it found**
- `openai/gpt-oss-120b` gave valid JSON every time, answered in under 6 seconds, and judged the fit correctly 7 times out of 7. Asked to keep bullets word for word, it did.
- Every false claim came from free writing: summaries, headlines and reworded lines. With low reasoning and bullets kept as they were, it averaged 2.8 false claims per CV, all inside the marked words.
- One tailoring request carrying the whole CV and every rule took 61–92% of the 8,000 tokens-per-minute limit. The prompt alone was 42%.
- Reading the CV was exact only 1 time in 3. The model split or dropped wrapped lines.
- `openai/gpt-oss-20b` failed 2 requests out of 6 on medium reasoning. `qwen/qwen3.8-27b` is limited to 1,000 output tokens a minute on this account.

**Decision:** Groq and `openai/gpt-oss-120b`, with the design above. Small requests that pick IDs or suggest one line, plain code for joining wrapped lines.

## Phase 2: New engine

Built in three parts, each on its own branch and merged on its own:
- **A. Server:** Groq, the limits and the security fixes, with Gemini and sign-in removed.
- **B. Reading a CV:** in the browser, with the screen where the user confirms it. Includes the Label checks.
- **C. Picking and rewording:** picking lines for a job and suggesting a rewording. Includes the Pick and Suggestions checks.

Visitors see "JATA is being rebuilt" until Phase 3. The server refuses every AI request unless the server-only setting `JATA_OPEN` is exactly `true`.

**Reading a CV**
- Read PDF, DOCX and TXT in the browser. If a PDF has no text, say it looks scanned and ask for DOCX or pasted text.
- Plain code joins wrapped lines into bullets and paragraphs. The AI only labels the sections by line number (name, headline, summary, jobs, bullets, skills and so on) and writes no text.
- The user sees the result and confirms or corrects it before it becomes the master CV.

**Requests to Groq** (all strict JSON, a simple time limit, `retry-after` honoured)
- **Label:** section labels for the joined lines.
- **Pick:** the fit verdict and what's missing, then the IDs of the headline, summary sentences, bullets and skills, in order. No CV text.
- **Suggest a rewording:** one line, its source IDs and a short reason.
- **Suggest a summary sentence:** one sentence at a time, only when the master CV has a single summary.
- If `openai/gpt-oss-120b` is busy, say so and offer to try again. Fall back to another model only if it passes the same checks.

**Server**
- Remove Gemini, Supabase, sign-in, the server file upload and Mammoth on the server.
- Keep Upstash and its in-memory fallback. Start with 6 requests an hour per visitor and 60 a day for the whole site, then adjust to the limits shown in the Groq account.
- Treat one IPv6 `/64` network as one visitor.
- Server limits: CV 10,000 characters and 100 lines, 600 characters a line, job 6,000 characters. Reject bigger requests before calling the AI.
- Part B measured labelling on 2 January 2027 with made-up CVs, 13 requests in all. The target is 3,200 tokens: 40% of 8,000, for the prompt, thinking and reply together.
  - Normal CV (about 1,400 characters, 28 lines): 1,205 to 1,257 tokens, English and Indonesian.
  - Full-size CV (about 11,900 characters, 132 lines): 3,073 to 3,231 tokens in English, 3,169 to 3,329 in Indonesian. Some were over the target.
  - 300 short lines (7,371 characters): 3,641 tokens. The number of lines costs more than the number of characters.
  - Labels fully right: normal English 1 of 3, normal Indonesian 3 of 3, full-size English 0 of 3, full-size Indonesian 3 of 3. Each miss was one line marked "Not sure". The normal English misses were a section title, which plain code now labels. That fix has not been rerun on Groq.
  - So the CV limit went from 12,000 characters and 300 lines to 10,000 and 100. That should use about 2,800 tokens, which is an estimate, not a measurement.
- Labelling sends only the start of each line, but picking needs whole lines and the job. At full length that is roughly 4,000 tokens before any reply. Part C needs shorter limits or a split request, and must measure it.
- Log only the model name, status, time and token count. Never log error objects that came from parsing an AI reply.
- Add `server-only` to every file that touches a key. Add `npm run check:secrets`, which searches the built browser files for keys and prints only file names.
- Add a Content-Security-Policy. Remove the outdated `X-XSS-Protection` header.

**Repeat the Phase 1 checks on the new requests**, with made-up material only:
- Label: the joined lines and labels match a hand-written answer key 3 times out of 3.
- Pick: valid JSON every time, only real IDs, the fit verdict right, and at most 9 experience and leadership bullets.
- Suggestions: every false claim is inside the highlighted words, and plain code catches numbers, tools and levels not in the sources.
- Every request answers in under 15 seconds and stays under 40% of the per-minute limit.

**Done when:** the Phase 1 checks pass on the new requests, tests cover every limit above, an oversized request never reaches the AI, and the public site no longer uses Gemini.

## Phase 3: Master CV and review

**Master CV screen**
- After reading, show the CV in its own order so he can correct mistakes. He can add, edit and delete bullets.
- He can add several headlines and several summary sentences.
- Remove the experience bank's search, categories and impact ratings.

**Review screen**
- Show the picked CV as a page.
- He can swap, add, remove and reorder lines from the master CV.
- Each line has **Suggest a rewording**. A suggestion shows the original, the new wording with added and removed words highlighted in yellow, the reason, and Accept, Edit and Reject. Undo is always available.
- A suggestion with a "Check this" warning says why before it can be accepted.
- List what the job asks for that the master CV doesn't show, so he can decide whether to apply.

**Design**
- Keep the light look, one typeface, blue for actions and yellow only for changes.
- Plain labels, one main button per screen, and buttons at least 44 px tall on phones.
- It must work with a keyboard and on a 375 px wide phone.

**Done when:** a full run works on desktop and phone, and a test proves that locked fields can't change.

## Phase 4: Example for recruiters

- The home page offers two choices: **See an example** and **Use my CV**.
- The example uses a made-up person, a made-up job and a saved result. It opens straight on the review screen, calls no AI and works when Groq or Upstash is down.
- Label it clearly as an example.

**Done when:** the example works with every key removed.

## Phase 5: One-page PDF

- Make the PDF in the browser, with real selectable text so application systems can read it.
- Follow the layout of William's own CV: centred name and headline, ruled section headings, right-aligned dates. Ask him for a sample first, and never put it in this project.
- Count the pages. If it runs over, suggest the weakest-matching bullets to leave out. Never shrink the text below 10 pt.
- Let the user add web addresses for links such as "LinkedIn" and "Portfolio". In some PDFs these are clickable words, so their addresses are lost when the text is read.

**Done when:** short, normal and long CVs all give one readable page.

## Phase 6: Job links

- Pasting text always works. A link is a shortcut that falls back to pasting.
- The server opens only `https` links on a short list of job sites, blocks private network addresses (also after redirects), and has time and size limits.

## Later

- **Cover email.** Dropped for now. It is free writing, which caused every false claim in Phase 1. If it comes back: a separate button, used only when wanted, under 150 words, with the same highlighting and checks as suggestions.

## Starting Phase 2

- Make the Phase 2 branch from `main` and copy only `docs/plan.md` onto it from `phase-1/try-groq`. Bring none of the trial code.

## Before every merge

- `npm test`, `npm run lint`, `npm run build`, `npm run check:secrets` and `npm audit` all pass.
- The README says only what the app really does.
- No CV, key or personal file is in the project.
- William can explain the change in one sentence.
