# JATA

**Job Application Tailoring Assistant.** Fits your CV to a job using only experience you wrote yourself.

Status: being rebuilt, so the [live site](https://jata-beige.vercel.app) shows only a short message for now. In testing, the old version made false claims when the AI wrote freely. In the new one, the AI will pick lines from your CV instead of writing it. The full plan is in [docs/plan.md](docs/plan.md).

## What's here so far

The server side and reading a CV are built and tested. Picking lines for a job comes next. The new screen appears only when `JATA_OPEN` is exactly `true`.

- **Your file stays with you.** PDF, DOCX and TXT files are read in the browser and never uploaded.
- **Private details are removed first.** JATA looks for your name, phone, email, links, home address, birth date, religion, marital status and ID number, shows what it removed, and lets you remove anything it missed.
- **The AI only labels.** It sees the start of each line and returns line numbers with labels, never CV text. If it is busy, you can label the lines by hand.
- **You confirm the result.** The CV is saved only in your browser, with a button to delete it.

- **One gate for every AI request.** It checks that JATA is open, then the size of the request, then the visitor's limits, and only then calls the AI.
- **Closed by default.** The server refuses AI requests unless `JATA_OPEN` is exactly `true`.
- **Private logs.** Only the model, status, time and token count are logged, never CV or job text.
- **Protected keys.** The build fails if browser code imports a file that uses a key, and `npm run check:secrets` searches the built browser files.
- **Strict browser rules.** A Content-Security-Policy lets pages run only JATA's own scripts and send data only to JATA.

## Limits

| Limit | Amount |
| --- | --- |
| Per visitor | 6 AI requests an hour |
| Whole site | 60 AI requests a day |
| Between requests of the same kind | 10 seconds |
| CV file | 5 MB, 10 PDF pages |
| CV | 10,000 characters, 100 lines, 600 characters a line |
| Job description | 6,000 characters |

Counts live in Upstash Redis because Vercel runs many copies of the app that don't share memory. If Redis is unreachable, JATA counts in memory instead: the limits get looser, but the site stays up.

## Built with

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Groq (`openai/gpt-oss-120b`), PDF.js, fflate, Upstash Redis, Vercel

## Run it yourself

You need Node.js 22.18 or newer.

```bash
git clone https://github.com/WilliamKesuma/JATA.git
cd JATA
npm install
npm run dev
```

Open http://localhost:3000. You'll see the same message as the live site. To see the new screen, run `JATA_OPEN=true npm run dev` instead. Run the tests with `npm test`, and the browser tests with `npm run test:e2e`, which needs Google Chrome.

To try the AI connection, copy `.env.example` to `.env.local`, add a [Groq API key](https://console.groq.com/keys) and run `npm run check:groq`. `npm run check:labels` labels made-up CVs and reports the tokens used.

## Author

William Sanjaya Kesuma: [LinkedIn](https://www.linkedin.com/in/williamskesuma/), [GitHub](https://github.com/WilliamKesuma)
