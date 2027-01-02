# JATA

**Job Application Tailoring Assistant.** Add your CV once, paste a job description, and get a tailored CV summary, a short cover email and your best-matching experience.

Status: being rebuilt. The live demo is paused while I change how the AI works. In testing, it made false claims when it wrote freely, so the new version will pick from experience you wrote yourself. The details below describe the previous version.

## What it does

- **Reads your CV.** PDF, DOCX or TXT, up to 4 MB. PDFs go straight to Gemini, so there is no separate text-extraction step.
- **Builds an experience bank.** Each achievement becomes a searchable entry with a category, skills, numbers and an impact level.
- **Tailors to one job.** You get a 3-4 sentence summary, a cover email aimed at under 150 words, and your strongest matches in ranked order.
- **Shows its working.** The entries chosen for the job are marked in your bank, so you can check the AI's choices.

AI can still get things wrong. Read the result before you send it.

## How it works

1. **Upload.** The server checks the file's contents, not just its name. DOCX files are converted to text first.
2. **Extract.** Gemini returns the CV as JSON in a fixed shape. Entries that don't fit the shape are dropped.
3. **Shortlist.** Plain code scores the entries against the job and keeps the top 20, so the prompt stays small.
4. **Tailor.** Gemini writes the summary and email, and returns the IDs of the entries it chose. Any ID that isn't in your CV is removed.

If a Gemini model is overloaded, goes quiet, or cuts its reply short, JATA tries the next of four models, for up to 54 seconds in total. An email that runs too long also gets a second try.

## Keeping a public demo affordable

| Limit | Amount |
| --- | --- |
| Per visitor | 10 AI requests an hour |
| Whole site | 150 AI requests a day |
| Between requests of the same kind | 10 seconds |

Counts live in Upstash Redis because Vercel runs many copies of the app that don't share memory. If Redis is unreachable, JATA falls back to counting in memory: the limits get looser, but the site stays up.

## Built with

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Google Gemini, Upstash Redis, Vercel

## Run it yourself

You need Node.js 22.12 or newer and a [Gemini API key](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/WilliamKesuma/JATA.git
cd JATA
npm install
cp .env.example .env.local   # then add your GEMINI_API_KEY
npm run dev
```

Open http://localhost:3000. Run the tests with `npm test`. If the AI seems slow, `npm run check:gemini` times each model.

Accounts (Supabase) are optional and still in progress. Sign-in stays hidden until its keys are set.

## Author

William Sanjaya Kesuma: [LinkedIn](https://www.linkedin.com/in/williamskesuma/), [GitHub](https://github.com/WilliamKesuma)
