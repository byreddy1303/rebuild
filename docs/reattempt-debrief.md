# Re-attempt debrief

Mistakes → Debrief (`/reattempts/debrief`, also in ⌘K) looks back at one day's re-attempts. Each
re-attempt that needs attention gets a **walkthrough**: the ideas it rests on from first
principles, how they meet in the question, the solution step by step, where it likely went wrong,
and what to remember. Then come **similar questions**, original ones the learner answers on the
spot, saying how sure they are before the key and the explanation appear.

- Day page: page pattern 10 (inbox). The day's numbers in one sentence, then the questions, most
  urgent first, with To do, Done and All.
- Question page: page pattern 2 (detail). Tabs for Walkthrough, Similar questions and Your
  answers. The similar questions use the practice view's controls and keys (1–6, Q W E, Return).

A re-attempt needs a walkthrough when it was wrong, right with medium or low confidence, or
skipped. Most urgent first: wrong with high confidence (usually a wrong rule, not a slip), wrong,
right but unsure, skipped.

## Who writes what

The day page is live: it reads `pyq_attempts` with a `reattempt_id` straight from the local
database. The scheduled task "Re-attempt walkthroughs" runs at 1 PM, 5 PM, 9 PM and 11 PM
(`CHECK_HOURS` in the service must match). Each run calls `scripts/reattempt-debrief.py check`,
writes the missing walkthroughs (at most 6 a run) and follow-up similar questions (at most 4), and
saves them through this API. It never answers a similar question, never changes an attempt, and
holds while an exam is open or paused.

The learner's answers are saved once and never change. A similar question's key and explanation
leave the API only after it has been answered. "Still shaky" (or a missed last similar question,
or the original wrong again later) asks the next run for one more similar question, up to 8.

## API (`/v1/reattempt-debrief`, local workspace only)

| Method and path                    | What it does                                                               |
| ---------------------------------- | -------------------------------------------------------------------------- |
| `GET /days`                        | The last 30 days with re-attempts: counts, walkthroughs ready and waiting  |
| `GET /days/{day}`                  | The day page: counts, items, the last check, the next check, the exam hold |
| `POST /checks?day=`                | The scheduled check: counts, `needs_walkthrough`, `needs_follow_up`        |
| `GET /questions/{uid}?day=`        | The question page, with the learner's first try and own notes              |
| `POST /walkthroughs`               | Save a walkthrough (409 if the question has one)                           |
| `POST /walkthroughs/{uid}/similar` | Add 1–2 follow-up similar questions                                        |
| `POST /similar/{id}/answer`        | Answer a similar question: `{answer, confidence, time_spent_sec}`          |
| `PUT /questions/{uid}/feeling`     | `{"feeling": "clear" \| "shaky"}`                                          |

Records live in the private `reattempt_debrief` collection (not reachable through
`/v1/records`): `walkthrough:{uid}`, `answer:{similar id}`, `feeling:{uid}` and `check:{day}`.

## Writing a walkthrough

`python3 scripts/reattempt-debrief.py example` prints a template. The app validates every file
(`WalkthroughDraft` in `backends/python/app/services/reattempt_debrief.py`).

Before writing, read the question (`image_file` with the Read tool, or `question_html`), then
solve it from scratch before looking at the key. If you cannot reach the key, do not save a
walkthrough; report it. The file must say `"key_check": "matches-key"`.

| Field           | What it holds                                                                                                                                                                                                                                   |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`         | The idea in sentence case, at most 60 characters.                                                                                                                                                                                               |
| `question_text` | The question in words, maths as `$…$`, so it reads without the image.                                                                                                                                                                           |
| `basics`        | 2–4 ideas from first principles: the definition, a tiny concrete example, each building on the one before.                                                                                                                                      |
| `build_up`      | How those ideas meet in this question: what is given, what is asked, which idea turns one into the other.                                                                                                                                       |
| `steps`         | 3–8 steps of working with the actual numbers.                                                                                                                                                                                                   |
| `answer`        | The final answer, equal to the key.                                                                                                                                                                                                             |
| `likely_slip`   | Wrong answers: `your_answer` names the calculation that gives the learner's answer, checked so it really does; `hypothesis` starts with "Possibly". Skipped: where to start. `null` when it adds nothing.                                       |
| `remember`      | 1–3 rules to carry into the exam.                                                                                                                                                                                                               |
| `similar`       | 2 original questions, never a reworded PYQ: one `application` with new numbers, one `boundary` or `recognition` aimed at the trap. MCQ with 4 choices and a one-letter key, MSQ with a list of letters, or NAT with a number and a `tolerance`. |

Text supports paragraphs, `- ` and `1. ` lists, `**bold**`, and maths as `$…$` or a paragraph of
`$$…$$`. Nothing is read as HTML.

The learner's own notes (their reason, fix and flag) are shown separately. Never copy them into
`likely_slip`, and never present a guess as their reasoning.

**Checking similar questions.** Solve each one again without looking at your key and compute every
number with `python3 -c`. For MCQ confirm exactly one choice is right; for MSQ check every choice.
`checked_by` says how, for example "Solved twice; arithmetic checked in Python".

**Follow-ups.** `needs_follow_up` lists walkthroughs whose similar questions are all answered and
where the learner said "Still shaky", missed the last one, or got the original wrong again. Write
one new question that differs from `similar_so_far` and aims at what was missed, check it, and
save it with `add-similar UID FILE` as `{"similar": [ … ]}`.

Never put keys or explanations in a run's report, use a hosted site, or send study data anywhere.
