# Study goal and the morning review

A dated goal over GATE PYQs: answer every question in a year range a set number of times by a
date. Today shows its live status, and a scheduled Claude run writes a review every morning.
Everything stays in the local desktop workspace.

## What counts

- **Questions:** the `gate-cse` book from `from_year` to `to_year`. Questions with no reliable
  key (marks to all, disputed keys) are left out, because Practice cannot grade them.
- **Exclusions:** `excluded_subjects` removes a subject. `excluded_topics` removes a topic, along
  with questions of that subject that carry the topic as a subtopic tag. A group-theory tag on a
  Digital Logic question does not exclude it.
- **Passes:** a question gains one pass for each calendar day (in the learner's time zone), from
  the goal's start, on which it was answered. Skips do not count, and two answers on the same day
  count once. Answers in a test count the same as answers in a practice set.
- **Sealed papers:** the benchmark papers in the manifest stay sealed until any of their questions
  has been answered. The goal plans them as full mocks (`mocks`) after the pass 1 practice days, so
  the first sight of them is a real exam. A sealed question is never put in a practice set or a
  review.

## The plan

- **Pass 1** (phase 1): practice days spread the open questions evenly, in `subject_order`, then
  topic order, newest paper first. Aptitude is its own daily stream. The full mocks follow on
  their dates.
- **Passes 2 and 3** (phases 2 and 3): paper by paper, newest first. Pass 3 sets open as timed
  sets.
- **Today's target** is what is left of the current phase's pass at the start of the day, divided
  by the days left in the phase, so it includes any catch-up. Pace compares the start of the day
  with the plan up to yesterday.
- **Re-attempts** list questions whose latest answer, two or more days ago, was wrong, a guess,
  unsure or over twice the target time (90 s for 1 mark, 180 s for 2).

## API (local workspace only)

| Call                                     | What it does                                                           |
| ---------------------------------------- | ---------------------------------------------------------------------- |
| `GET /v1/study-goal`                     | Live status, or `{"goal": null}`                                       |
| `PUT /v1/study-goal`                     | Save or replace the goal (`GoalDraft`)                                 |
| `GET /v1/study-goal/review-context?day=` | Status plus every answer of one day, for the review (409 in an exam)   |
| `POST /v1/study-goal/reviews`            | Save a review (`ReviewDraft`); one per morning, replaced if sent again |

The goal and its reviews are stored in the private `study_goal` collection, which the generic
records API cannot read or change. While an exam is open, the status keeps only the pass counts,
and reviews cannot be read or saved.

## The morning review

`backends/python/scripts/goal_review.py` ships inside the app at
`/Applications/rebuild.app/Contents/Resources/backend/scripts/goal_review.py`. Run it with the
app's own Python (`Contents/Resources/python-runtime/bin/python3.12 -B`). It opens the app in the
background if needed. It refuses any address that is not this Mac's loopback, and any app that
does not report local storage.

- `goal_review.py context` prints yesterday's answers with subject, topic, time, how sure, the
  one-key reason, and the question text for shaky answers.
- `goal_review.py save FILE` saves a review and checks that the app shows it.

A review has a `summary`, up to six `topics`, and up to 40 `question_uids` to re-attempt. Each
topic names its `basis`: `your-reasons` (the learner's own one-key reasons), `numbers`, or
`assistant-hypothesis` (a guess, which Today labels as not checked yet).

The scheduled task `rebuild-goal-morning-review` in the Claude desktop app runs this every morning
at 9:00 on Sonnet (the app starts it up to about 15 minutes late to spread the load). It runs while
the app is open and the Mac is awake; a run missed while the Mac slept happens on the next launch.
Its runs start in the app's default permission mode, so the first run may stop to ask before it
runs the script; approvals given there are kept for later runs. If an exam is open, the run writes
nothing.
