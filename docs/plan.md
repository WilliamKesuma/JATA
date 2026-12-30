# JATA build plan

JATA tailors a CV the way William does it by hand: keep the CV, change only what the job needs, keep it to one page, and never add a fact.

**How to use this plan (for Claude Code):** build one phase at a time, each on its own branch. Before each phase, explain your approach in plain words and wait for William's OK. After each phase, run every check, show the diff and stop. Never push without asking.

## The process

1. **Master CV.** Added once. It holds everything he has done, so it can be longer than one page.
2. **Job.** Pasted text first. Links come last.
3. **Review.** Each suggested change sits next to the original line, with a reason. He accepts, edits or rejects it.
4. **Download.** A one-page PDF.

What may change for a job:

| Part | Allowed |
| --- | --- |
| Headline | Match the job's wording, if honest |
| Summary | Rewrite using facts already in the master CV |
| Bullets | Keep, reword, split, reorder, leave out, or swap in another from the master CV |
| Skills | Reorder, regroup, trim |
| Name, education, employers, job titles, dates | **Never** |

## Rules that always hold

**Truth**
- Every changed line lists the IDs of the master CV lines it came from. No source, no change.
- Plain code, not AI, checks each changed line. A number, tool name or qualification that isn't in its source lines gets a visible "Check this" warning.
- Skill levels stay exact: "foundational exposure" never becomes "experience".
- Words that appear only in the job ad must not become things the candidate did.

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
- Use AI only for reading a CV once and for suggesting changes. Everything else is plain code.
- The AI returns IDs and changed lines, never the whole CV.
- The same CV and job reuse the saved result.

## Phase 1: Try Groq before switching

Google's free Gemini plan may use submitted text to improve its products, and its terms say not to send personal information. Groq's free plan is the candidate to replace it.

Write a throwaway script that reads `GROQ_API_KEY` from `.env.local` without printing it. Use only made-up CVs and jobs. Compare `openai/gpt-oss-120b`, `qwen/qwen3.8-27b` and `openai/gpt-oss-20b` on two tasks:

- **Read:** number the lines of a CV and send them. The AI returns only which line numbers are the headline, summary, jobs, bullets and skills. Code then copies the text, so the AI can't alter it.
- **Tailor:** return only the changes, with source IDs and reasons, for one well-matched job and one badly matched job.

Use strict JSON schema output. Groq doesn't support streaming with it, so use a simple time limit per request.

**Pass if:** no invented facts in 10 runs, valid JSON every time, under 15 seconds, and each request fits inside the account's tokens-per-minute limit with room to spare. Report the tokens used. If it fails, stop and discuss.

## Phase 2: New engine

- Read PDF, DOCX and TXT in the browser. If a PDF has no text, say it looks scanned and ask for DOCX or pasted text.
- Replace Gemini with Groq, moving to the next Groq model if one is busy. Honour `retry-after`.
- Remove Gemini, Supabase, sign-in, the server file upload and Mammoth on the server.
- Keep Upstash and its in-memory fallback. Start with 6 requests an hour per visitor and 80 a day for the whole site, then adjust to the limits shown in the Groq account.
- Treat one IPv6 `/64` network as one visitor.
- Server limits: CV 12,000 characters, job 6,000 characters, plus a limit on each line and on the number of lines. Reject bigger requests before calling the AI.
- Log only the model name, status, time and token count. Never log error objects that came from parsing an AI reply.
- Add `server-only` to every file that touches a key. Add `npm run check:secrets`, which searches the built browser files for keys and prints only file names.
- Add a Content-Security-Policy. Remove the outdated `X-XSS-Protection` header.

**Done when:** tests cover every limit above, an oversized request never reaches the AI, and the public site no longer uses Gemini.

## Phase 3: Master CV and review

**Master CV screen**
- After reading, show the CV in its own order so he can correct mistakes. He can add, edit and delete bullets.
- Remove the experience bank's search, categories and impact ratings.

**Review screen**
- Show the CV as a page, with changed lines marked by the yellow stitched edge.
- For each change: the original, the suggestion, the reason, and Accept, Edit, Reject. Add "Accept all" and undo.
- Suggestions with a "Check this" warning can't be accepted by "Accept all".
- List what the job asks for that the master CV doesn't show, so he can decide whether to apply.
- The cover email becomes a separate button, used only when wanted, in under 150 words.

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

**Done when:** short, normal and long CVs all give one readable page.

## Phase 6: Job links

- Pasting text always works. A link is a shortcut that falls back to pasting.
- The server opens only `https` links on a short list of job sites, blocks private network addresses (also after redirects), and has time and size limits.

## Before every merge

- `npm test`, `npm run lint`, `npm run build`, `npm run check:secrets` and `npm audit` all pass.
- The README says only what the app really does.
- No CV, key or personal file is in the project.
- William can explain the change in one sentence.
