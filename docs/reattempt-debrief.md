# Re-attempt debrief

Mistakes → Debrief (`/reattempts/debrief`, also in ⌘K) looks back at one day's re-attempts. Each
re-attempt that needs attention gets a **walkthrough**: the picture first, the ideas it rests on
from first principles, what every symbol means, how they meet in the question, the solution step
by step with the reason for each step, a second check, the subtle points, GATE tricks and tips,
where it likely went wrong, and what to remember. Then come four or five **similar questions** that climb from a
moderate GATE question to the toughest kind GATE sets. The learner answers each on the spot,
saying how sure they are before the key and the full solution appear.

- Day page: page pattern 10 (inbox). The day's numbers in one sentence, then the questions, most
  urgent first, with To do, Done and All.
- Question page: page pattern 2 (detail). Tabs for Walkthrough, Similar questions and Your
  answers. The similar questions use the practice view's controls and keys (1–6, Q W E, Return).

Finished tests get the same treatment, for **every** answered question (the learner asked for
this on 17 December 2026). "From your practice sets and tests", on Mistakes and on the day page, lists each completed
PYQ test or practice set finished on or after `TESTS_SINCE` (13 December 2026), and any older one
with a walkthrough; a test's report links to them. The test page (`/reattempts/debrief/tests/{id}`,
pattern 10) lists all its answers in the order of the test (its last answer to each question);
each opens the same question page, with the answer as given in the test.

A re-attempt needs a walkthrough when it was wrong, right with medium or low confidence, or
skipped. A test answer always needs one, right and sure included; only a question with no key is
left out. Most urgent first: wrong with high confidence (usually a wrong rule, not a slip), wrong,
right but unsure, skipped, then right and sure.

## Who writes what

The day page is live: it reads `pyq_attempts` with a `reattempt_id` straight from the local
database. The scheduled task "Re-attempt walkthroughs" runs every two hours from 9 AM to 11 PM
(`CHECK_HOURS` in the service must match). Each run calls `scripts/reattempt-debrief.py check
--claim 4`, writes the missing walkthroughs (at most 4 a run) and follow-up similar questions (at
most 4 walkthroughs a run, two questions each), and saves them through this API. The check lists
today's re-attempts first, then the answers of finished tests: wrong and unsure ones first, then
the newest test first, then paper order. `--claim N` hands out N of each list and holds them for
`CLAIM_MINUTES` (150), so a run that starts while another is still writing gets different
questions. A run never answers a similar question, never changes an attempt, and holds while an
exam is open or paused.

The learner's answers are saved once and never change. A similar question's key and explanation
leave the API only after it has been answered. "Still shaky" (or a missed last similar question,
or the original wrong again later) asks the next run for two more similar questions, up to 14.

## API (`/v1/reattempt-debrief`, local workspace only)

| Method and path                    | What it does                                                                                                              |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `GET /days`                        | The last 30 days with re-attempts: counts, walkthroughs ready and waiting                                                 |
| `GET /days/{day}`                  | The day page: counts, items, the last check, the next check, the exam hold                                                |
| `POST /checks?day=`                | The scheduled check: counts, `waiting`, `needs_walkthrough`, `needs_follow_up`; body `{"claim": N}` (0–8) takes N of each |
| `GET /questions/{uid}?day=`        | The question page, with the learner's first try and own notes                                                             |
| `GET /tests`                       | Finished tests covered by the check or with a walkthrough: counts, needing, ready, done                                   |
| `GET /tests/{id}`                  | A test page: summary, counts, items in test order, the exam hold                                                          |
| `GET /tests/{id}/questions/{uid}`  | The question page for an answer in that test                                                                              |
| `POST /walkthroughs`               | Save a walkthrough for a re-attempt or a finished test's answer (409 if one exists)                                       |
| `PUT /walkthroughs/{uid}`          | Rewrite a walkthrough: answered similar questions stay, the rest give way                                                 |
| `POST /walkthroughs/{uid}/similar` | Add 1–3 follow-up similar questions                                                                                       |
| `POST /similar/{id}/answer`        | Answer a similar question: `{answer, confidence, time_spent_sec}`                                                         |
| `PUT /questions/{uid}/feeling`     | `{"feeling": "clear" \| "shaky"}`                                                                                         |

Records live in the private `reattempt_debrief` collection (not reachable through
`/v1/records`): `walkthrough:{uid}`, `answer:{similar id}`, `feeling:{uid}`, `check:{day}` and
`claim:walkthrough:{uid}` / `claim:follow-up:{uid}`.

## Writing a walkthrough

`python3 scripts/reattempt-debrief.py example` prints a template. The app validates every file
(`WalkthroughDraft` in `backends/python/app/services/reattempt_debrief.py`).

Before writing, read the question (`image_file` with the Read tool, or `question_html`), then
solve it from scratch before looking at the key. If you cannot reach the key, do not save a
walkthrough; report it. The file must say `"key_check": "matches-key"`.

### The standard

The learner reads every word carefully, so write for understanding, not brevity. A walkthrough
they finish should leave nothing to look up elsewhere.

- **Never skip a step.** Every number appears with where it came from. No "simplifying, we get"
  and no "clearly". If a step needs a fact, state the fact.
- **Intuition before rules.** Start with a picture, an analogy or a tiny example that makes the
  rule feel inevitable, then give the rule. Each step says why it is done, not only what.
- **Say what symbols mean.** Every formula is read aloud in words the first time it appears ("$n
  \le 2^k$: the number of codewords is at most two to the k"), with the meaning and unit of each
  symbol. `notation` collects them in one table.
- **Explain creatively.** Small numbers first, then the real ones. Contrast the right path with the
  tempting wrong one. Use "what if this detail changed?" to show which parts of the question
  matter.
- **Plain words.** Short sentences, one idea each. Technical terms are defined when first used.
- **First principles, elaborated.** `basics` builds each idea from the ground up: what it is, why
  it is defined that way, a tiny worked example, and how it connects to the next idea.
- **Exam craft.** `gate_tricks` gives the shortcuts, eliminations and quick checks that save time
  in GATE, each with why it is safe and when it fails. `remember` is what to memorise.
- **Right answers too.** For a question answered right and sure, `likely_slip` is `null`; spend
  the effort on a faster route, the nearby traps and the harder variants.

### Fields

| Field           | What it holds                                                                                                                                                                                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `title`         | The idea in sentence case, at most 60 characters.                                                                                                                                                                                                |
| `question_text` | The question in words, maths as `$…$`, so it reads without the image.                                                                                                                                                                            |
| `intuition`     | The picture first: what is really going on, in plain words, an analogy or a tiny example. Two to four short paragraphs.                                                                                                                          |
| `basics`        | 2–5 ideas from first principles, each building on the one before: the definition, why it is defined that way, a tiny worked example.                                                                                                             |
| `notation`      | Every symbol and formula used, as `{symbol, meaning}`: the formula read in words, what each part stands for, and its unit.                                                                                                                       |
| `build_up`      | How the basics meet here: what is given, what is asked, the plan, and how to recognise this kind of question next time.                                                                                                                          |
| `steps`         | 3–10 steps, each `{title, work, why}`. `work` shows every intermediate number; `why` gives the reason and the intuition.                                                                                                                         |
| `answer`        | The final answer, equal to the key.                                                                                                                                                                                                              |
| `cross_check`   | The answer reached another way: a second method, a limiting case or a sanity check.                                                                                                                                                              |
| `nuances`       | 2–5 subtle points: what changes if one detail changes, words in the question that matter, traps examiners set.                                                                                                                                   |
| `gate_tricks`   | 2–5 GATE tricks and tips: shortcuts, option elimination, quick checks, time savers and formulas worth knowing by heart, each with why it is safe and when it fails.                                                                              |
| `likely_slip`   | Wrong answers: `your_answer` names the calculation that gives the learner's answer, checked so it really does; `hypothesis` starts with "Possibly". Skipped: where to start. Right but unsure: what makes it certain. `null` for right and sure. |
| `remember`      | 2–6 facts and rules to memorise for the exam.                                                                                                                                                                                                    |
| `similar`       | 4 or 5 original questions in order of level. See below.                                                                                                                                                                                          |

Text supports paragraphs, `- ` and `1. ` lists, `**bold**`, and maths as `$…$` or a paragraph of
`$$…$$`. Nothing is read as HTML, and there is no inline code: backticks show as they are, so
write names such as malloc or read() as plain text. There are no tables either: a row of pipes
shows as it is, so write rows of data as a `- ` list.

The learner's own notes (their reason, fix and flag) are shown separately. Never copy them into
`likely_slip`, and never present a guess as their reasoning.

### Similar questions

Four or five original questions on the same concept, never a reworded PYQ. Every one must make the
learner stronger: each aims at a different facet, and none is the same calculation with new
numbers twice.

| `difficulty` | Shown as               | Aim                                                                                                |
| ------------ | ---------------------- | -------------------------------------------------------------------------------------------------- |
| `moderate`   | Level 1, GATE moderate | A typical GATE question on the idea: the method used cleanly in a fresh setting.                   |
| `hard`       | Level 2, GATE hard     | A harder GATE question: a subtle point, a disguised form, or the exact trap the learner fell into. |
| `toughest`   | Level 3, GATE toughest | As hard as GATE gets: two ideas together or a reversed question. Never research-level.             |

The set starts at level 1, climbs without going back, and uses at least two levels. A good set of
five: two at level 1 (use the idea; spot it in disguise), two at level 2 (the nuance or edge case
behind the learner's slip; work backwards or pick the method), one at level 3.

`kind` says what the question makes the learner do: `application` (use the idea), `recognition`
(spot it in disguise), `boundary` (an edge case), `nuance` (a subtle point that changes the answer),
`approach` (choose or compare methods), `reverse` (given the result, find what produced it).

Be creative: conceptual questions with no arithmetic ("which change keeps the answer the same?"),
statements to judge in an MSQ, a small table or code to reason about, a result to work backwards
from. Choices are plausible: each wrong one is what a specific mistake produces.

Each question carries a full explanation, as thorough as the walkthrough:

- `idea`: what it tests and why that matters, in one or two sentences.
- `explanation`: the complete solution with every intermediate step, the meaning of each symbol,
  and the intuition. At least a few short paragraphs.
- `choice_notes`: MCQ and MSQ only, one note per choice in order: why it is right, or exactly which
  mistake leads to it.
- `trap`: the tempting wrong path and where it breaks.
- `intuition`: the picture behind this question in plain words, before any rule.
- `gate_trick`: the fastest safe route in the exam: a shortcut, an elimination or a check.
- `remember`: one to three lines worth memorising.

MCQ: 4 choices and a one-letter key. MSQ: a list of letters. NAT: a number and a `tolerance`.

**Checking.** Solve each question again without looking at your key and compute every number with
`python3 -c`. For MCQ confirm exactly one choice is right; for MSQ check every choice. `checked_by`
says how, for example "Solved twice; arithmetic checked in Python".

**Tests.** `check` lists test answers after the day's re-attempts, each with `test_id`, `test`
(subject and day) and `test_position`. `tests` lists finished tests and how many walkthroughs each
still needs; `test ID` prints every answer, each with its question image. `add FILE` works the
same: when the question has no re-attempt, the walkthrough is tied to the newest finished test
where it was answered. For a wrong or unsure answer, say the answer and confidence given in that
test in `likely_slip`.

**Rewriting.** `revise UID FILE` replaces a walkthrough with a full new file. Similar questions the
learner already answered stay first, with their answers; unanswered ones are replaced by the new
set.

**Follow-ups.** `needs_follow_up` lists walkthroughs, from any day or test, whose similar
questions are all answered and where the learner said "Still shaky", missed the last one, or got
the original wrong again. Items from a test carry `test_id`. Write
two new questions that differ from `similar_so_far` and aim at what was missed (same level as the
miss, then one higher), check them, and save them with `add-similar UID FILE` as
`{"similar": [ … ]}`.

Never put keys or explanations in a run's report, use a hosted site, or send study data anywhere.
