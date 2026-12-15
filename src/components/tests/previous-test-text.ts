import {
  PREVIOUS_TEST_KIND_SINGULAR,
  formatDuration,
  formatMarks,
  previousTestAccuracy,
  type PreviousTest
} from '@/lib/previous-tests';
import { formatDate } from '@/lib/utils';

/** "Full mock from GO Classes", "Topic test imported from screenshots". */
export function kindLine(test: PreviousTest): string {
  return `${PREVIOUS_TEST_KIND_SINGULAR[test.kind]} ${test.origin}`;
}

export function dateText(test: PreviousTest): string {
  return formatDate(test.date, 'd MMM yyyy');
}

export function scoreText(test: PreviousTest): string | null {
  if (test.score === null) return null;
  return test.maxMarks !== null
    ? `${formatMarks(test.score)} / ${formatMarks(test.maxMarks)}`
    : formatMarks(test.score);
}

export function accuracyText(test: PreviousTest): string | null {
  const accuracy = previousTestAccuracy(test);
  return accuracy === null ? null : `${Math.round(accuracy * 100)}%`;
}

export function timeText(test: PreviousTest): string | null {
  return test.timeSec === null ? null : formatDuration(test.timeSec);
}

export function recordedCount(test: PreviousTest): number {
  return test.correct + test.wrong + test.skipped;
}

/** Said only when some results are missing, so a gap never reads as a zero. */
export function notRecordedText(test: PreviousTest): string | null {
  if (test.notRecorded === 0) return null;
  if (recordedCount(test) === 0) return 'Answers were not recorded';
  return `${test.notRecorded} ${test.notRecorded === 1 ? 'result' : 'results'} not recorded`;
}

/** A practice set ended early: "17 of 58 left unanswered". */
export function notAnsweredText(test: PreviousTest): string | null {
  if (test.notAnswered === 0) return null;
  return `${test.notAnswered} of ${test.questions} left unanswered`;
}

/** One sentence of facts for a narrow row: score, then right, wrong and skipped. */
export function factsSentence(test: PreviousTest): string {
  const parts: string[] = [];
  const score = scoreText(test);
  if (score) parts.push(`Score ${score.replace(' / ', ' of ')}.`);
  if (recordedCount(test) > 0) {
    parts.push(`${test.correct} right, ${test.wrong} wrong, ${test.skipped} skipped.`);
    const unanswered = notAnsweredText(test);
    if (unanswered) parts.push(`${unanswered}.`);
  } else if (test.notAnswered === test.questions) {
    parts.push(`${test.questions} questions, none answered.`);
  } else {
    parts.push(`${test.questions} questions, answers not recorded.`);
  }
  return parts.join(' ');
}

/** Short label for the latest tests on the Tests page; null when nothing was recorded. */
export function headlineFact(test: PreviousTest): string | null {
  const score = scoreText(test);
  if (score) return score;
  const accuracy = accuracyText(test);
  return accuracy ? `${accuracy} right` : null;
}
