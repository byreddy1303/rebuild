// Question-level results of one test: right, wrong, skipped and not recorded, per subject, with
// time and a few observations. Kept free of PYQ bank code so any test page can use it.
//
// Only recorded facts are counted. A question whose result was never saved is "not recorded",
// never guessed as right, wrong or skipped.
import type { QuestionRow } from '@/types';

/** "17.33", "50", "-2.67": marks without trailing zeros. */
export function formatMarks(marks: number): string {
  return (Math.round(marks * 100) / 100).toFixed(2).replace(/\.?0+$/, '');
}

/** "2 h 40 min", "38 min", "2 min 28 s", "45 s". */
export function formatDuration(totalSec: number): string {
  const sec = Math.max(0, Math.round(totalSec));
  if (sec < 60) return `${sec} s`;
  if (sec < 600) {
    const rest = sec % 60;
    return rest === 0 ? `${sec / 60} min` : `${Math.floor(sec / 60)} min ${rest} s`;
  }
  const minutes = Math.round(sec / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export type BreakdownQuestion = Pick<
  QuestionRow,
  'subject' | 'subtopic' | 'outcome' | 'mark_decision' | 'time_spent_sec' | 'target_time_sec'
> & { duration_source?: QuestionRow['duration_source'] };

export type QuestionResult = 'correct' | 'wrong' | 'skipped' | 'not-recorded';

export function questionResult(
  question: Pick<BreakdownQuestion, 'outcome' | 'mark_decision'>
): QuestionResult {
  const outcome = question.outcome as string | null | undefined;
  if (question.mark_decision === 'SKIP' || outcome === 'S' || outcome === 'L') return 'skipped';
  if (outcome === 'R' || outcome === 'RBS' || outcome === 'RBG') return 'correct';
  if (outcome === 'W-C' || outcome === 'W-E' || outcome === 'W-R') return 'wrong';
  return 'not-recorded';
}

export interface ResultCounts {
  questions: number;
  correct: number;
  wrong: number;
  skipped: number;
  notRecorded: number;
}

export interface SubjectBreakdown extends ResultCounts {
  subject: string;
  /** Reported seconds on this subject's questions; null when none were reported. */
  timeSec: number | null;
}

export interface QuestionBreakdown extends ResultCounts {
  subjects: SubjectBreakdown[];
  wrongByReason: { concept: number; execution: number; reading: number };
  rightButSlow: number;
  rightByGuess: number;
  /** Questions with a reported time. */
  timedCount: number;
  /** Reported seconds across all questions; null when none were reported. */
  timeSec: number | null;
  /** Reported seconds on questions that were then skipped. */
  skippedTimeSec: number;
  /** Answered questions with a reported time above their target time. */
  overTargetCount: number;
  answeredTimedCount: number;
}

function emptyCounts(): ResultCounts {
  return { questions: 0, correct: 0, wrong: 0, skipped: 0, notRecorded: 0 };
}

function addResult(counts: ResultCounts, result: QuestionResult) {
  counts.questions += 1;
  if (result === 'correct') counts.correct += 1;
  else if (result === 'wrong') counts.wrong += 1;
  else if (result === 'skipped') counts.skipped += 1;
  else counts.notRecorded += 1;
}

function hasReportedTime(question: BreakdownQuestion): boolean {
  return question.duration_source !== 'unknown' && question.time_spent_sec > 0;
}

export function buildQuestionBreakdown(questions: readonly BreakdownQuestion[]): QuestionBreakdown {
  const total = emptyCounts();
  const bySubject = new Map<string, SubjectBreakdown>();
  const wrongByReason = { concept: 0, execution: 0, reading: 0 };
  let rightButSlow = 0;
  let rightByGuess = 0;
  let timedCount = 0;
  let timeSec = 0;
  let skippedTimeSec = 0;
  let overTargetCount = 0;
  let answeredTimedCount = 0;

  for (const question of questions) {
    const result = questionResult(question);
    addResult(total, result);
    const name = question.subject?.trim() || 'Unknown subject';
    let subject = bySubject.get(name);
    if (!subject) {
      subject = { subject: name, ...emptyCounts(), timeSec: null };
      bySubject.set(name, subject);
    }
    addResult(subject, result);

    const outcome = question.outcome as string | null;
    if (result === 'wrong') {
      if (outcome === 'W-C') wrongByReason.concept += 1;
      else if (outcome === 'W-E') wrongByReason.execution += 1;
      else if (outcome === 'W-R') wrongByReason.reading += 1;
    }
    if (result === 'correct' && outcome === 'RBS') rightButSlow += 1;
    if (result === 'correct' && outcome === 'RBG') rightByGuess += 1;

    if (hasReportedTime(question)) {
      timedCount += 1;
      timeSec += question.time_spent_sec;
      subject.timeSec = (subject.timeSec ?? 0) + question.time_spent_sec;
      if (result === 'skipped') skippedTimeSec += question.time_spent_sec;
      if (result === 'correct' || result === 'wrong') {
        answeredTimedCount += 1;
        if (question.target_time_sec > 0 && question.time_spent_sec > question.target_time_sec) {
          overTargetCount += 1;
        }
      }
    }
  }

  return {
    ...total,
    subjects: [...bySubject.values()],
    wrongByReason,
    rightButSlow,
    rightByGuess,
    timedCount,
    timeSec: timedCount > 0 ? timeSec : null,
    skippedTimeSec,
    overTargetCount,
    answeredTimedCount
  };
}

/** Short, factual observations drawn only from the recorded breakdown. */
export function breakdownInsights(breakdown: QuestionBreakdown): string[] {
  const insights: string[] = [];
  if (breakdown.questions > 0 && breakdown.skipped > 0) {
    insights.push(
      `You left ${breakdown.skipped} of ${breakdown.questions} questions unanswered.` +
        (breakdown.skippedTimeSec >= 60
          ? ` You spent ${formatDuration(breakdown.skippedTimeSec)} on them before moving on.`
          : '')
    );
  }
  const ranked = breakdown.subjects
    .filter((subject) => subject.correct + subject.wrong >= 2)
    .map((subject) => ({ subject, accuracy: subject.correct / (subject.correct + subject.wrong) }))
    .sort((a, b) => a.accuracy - b.accuracy || b.subject.wrong - a.subject.wrong);
  const weakest = ranked[0];
  const strongest = ranked[ranked.length - 1];
  if (weakest && weakest.subject.wrong > 0) {
    const s = weakest.subject;
    insights.push(
      `${s.subject} had the lowest accuracy: ${s.correct} right out of ${s.correct + s.wrong} answered.`
    );
  }
  if (strongest && strongest !== weakest && strongest.accuracy > (weakest?.accuracy ?? 0)) {
    const s = strongest.subject;
    insights.push(
      `${s.subject} was your strongest: ${s.correct} right out of ${s.correct + s.wrong} answered.`
    );
  }

  const reasons = breakdown.wrongByReason;
  const reasonTotal = reasons.concept + reasons.execution + reasons.reading;
  if (reasonTotal > 0) {
    const top = (
      [
        ['concept gaps', reasons.concept],
        ['execution slips', reasons.execution],
        ['misreading', reasons.reading]
      ] as const
    ).reduce((best, entry) => (entry[1] > best[1] ? entry : best));
    // These are the learner's own labels, not a checked cause.
    insights.push(`You logged ${top[1]} of ${breakdown.wrong} wrong answers as ${top[0]}.`);
  }
  if (breakdown.answeredTimedCount > 0 && breakdown.overTargetCount > 0) {
    insights.push(
      `${breakdown.overTargetCount} of ${breakdown.answeredTimedCount} answered questions went over their target time.`
    );
  }
  return insights;
}
