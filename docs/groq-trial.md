# Groq trial (Phase 1)

## Why we tested

Google's free Gemini plan may use what people send to improve its products, and its terms say not to send personal information. Before moving JATA to Groq's free plan, we wanted to know whether a Groq model can read and tailor a CV without inventing facts, quickly enough, and within the free plan's limits.

## How

- **Made-up material only.** An anonymised CV in a real layout (every name, employer, date and number invented), and three made-up jobs: a graduate ERP consultant (good match), a senior machine learning engineer (bad match), and a business analyst ad written in Indonesian.
- **Trap questions built into the CV.** One client PRD that must stay one; "3 of 5 projects" and "12+ universities" that must stay exact; "SAP (foundational exposure)" and "AWS (basic)" that must keep their level; "Self-directed learning project" and "Trainee" labels that must stay; and two similar requirements bullets. The ERP ad used words that are not in the CV, such as "go-live", "accounting", "on budget" and "configuration".
- **Two tasks.** Read: map the numbered CV lines into sections, scored against a hand-written answer key. Tailor: choose and reword lines for one job, with source line IDs for every change.
- **Plain-code checks.** Numbers, tools, skill levels, labels and job-ad words against each change's sources; the 9-bullet limit; and from round 2, a word-level diff marking every added and removed word. Every reply was also read by hand.
- **Three rounds**, each run with strict JSON output and a 15-second limit per request, paced from Groq's rate-limit headers.

## Results

Tokens are shown as a share of the 8,000 tokens-per-minute limit that Groq reported. "Checker flags" are the plain-code checks' hard flags, before reading by hand.

**Round 1: three models, low reasoning, one run of each task**

| Model | Read exact | Valid replies | Replies breaking the bullet rules | Checker flags | Slowest | Largest request |
| --- | --- | --- | --- | --- | --- | --- |
| gpt-oss-120b | 0 of 1 | 4 of 4 | 3 of 3 | 11 | 2.6 s | 45% |
| qwen3.8-27b | 1 of 1 | 3 of 4 | 2 of 2 | 10 | 5.2 s | 53% |
| gpt-oss-20b | 0 of 1 | 4 of 4 | 3 of 3 | 17 | 1.7 s | 38% |

Every tailor reply broke the bullet rules, because the models listed only some bullets. Groq refused one Qwen request: the account allows Qwen 1,000 output tokens a minute and the request needed 2,366.

**Round 2: fit check first, one decision required per bullet, three-sentence summary, word diff, medium reasoning**

| Model | Read exact | Fit verdict right | Tailor replies | Checker flags | Slowest | Largest request |
| --- | --- | --- | --- | --- | --- | --- |
| gpt-oss-120b | 1 of 1 | 3 of 3 | 2 of 2 valid | 11 | 5.2 s | 85% |
| gpt-oss-20b | refused | 3 of 3 | 1 of 2 valid | 1 | 4.9 s | 82% |

Groq refused gpt-oss-20b's Read reply because it did not match the schema, and its Indonesian tailor reply was cut off at the reply token cap. Both models correctly judged the machine learning job not realistic, so nothing was rewritten for it.

**Round 3 (deciding test): gpt-oss-120b only, low reasoning, bullets kept word for word unless a change clearly helps**

| Task | Requests | Result | Slowest | Largest request |
| --- | --- | --- | --- | --- |
| Read | 3 | exact 1 of 3 | 2.1 s | 35% |
| Fit check | 7 | right 7 of 7 | 1.1 s | 21% |
| Tailor, ERP | 3 | all valid; 7 lines changed each; 14%, 15% and 18% of shown words marked; 7 checker flags | 2.9 s | 92% |
| Tailor, Indonesian | 3 | all valid; 8 lines changed each; 12%, 14% and 11% of shown words marked; 7 checker flags | 2.7 s | 64% |

## What failed

- **Request size.** A tailoring request carrying the whole CV and every rule took far more than the 50% bar: up to 85% in round 2 and up to 92% in round 3.
- **Reading.** Read was exact in only 1 of 3 runs in round 3. The model split or dropped wrapped lines.
- **Free writing.** Reading every reply by hand found false claims in each round. In rounds 2 and 3 every one of them sat in a summary, headline or reworded line, and every one was inside the words the diff marked. In round 3 the model kept every bullet word for word.
- **The checker alone wasn't enough.** Its rules caught some false claims, missed others, and raised false alarms when a true fact was cited from the wrong line. The word diff is what made every false claim visible.
- **The smaller and other models.** gpt-oss-20b failed 2 of its 6 requests in round 2. Qwen's output limit on this account is too low for tailoring.

## What we learned

- Choosing is safe; writing is not. Picking lines by ID kept the CV true, while every invented fact came from new wording.
- Showing every added word lets a person catch what code misses.
- Small requests are needed to stay well inside the free per-minute limit.
- Joining wrapped lines is a job for plain code, not AI.

## Decision

Groq's free plan with `openai/gpt-oss-120b`, using small requests. One request checks the fit and picks the IDs of the headline, summary sentences, bullets and skills, and writes no CV text. Rewording is a separate request for one line, with every changed word highlighted, and Accept, Edit and Reject. Plain code joins wrapped lines; the AI only labels sections and the user confirms. Each request aims for under 40% of the per-minute limit, and the Phase 1 checks are repeated on the new requests before Phase 2 is done. Details are in `docs/plan.md`.
