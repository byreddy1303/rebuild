import type { PyqSessionConfig } from '@/types/db';

/**
 * How a PYQ practice set is laid out. Newest year first is the default everywhere; Random and
 * Oldest first apply only when the learner picks them in the Order menu of a custom set.
 */
export type PyqPracticeOrder = 'newest' | 'oldest' | 'random';

export const PYQ_PRACTICE_ORDER_OPTIONS: ReadonlyArray<{ value: PyqPracticeOrder; label: string }> =
  [
    { value: 'newest', label: 'Newest first' },
    { value: 'oldest', label: 'Oldest first' },
    { value: 'random', label: 'Random' }
  ];

type OrderableQuestion = { id: string; year: number; set: number | null; number: string };

/** Saved sets and older links may say 'unseen', which is now laid out newest first. */
export function pyqPracticeOrder(
  value: PyqSessionConfig['order'] | string | null | undefined
): PyqPracticeOrder {
  return value === 'oldest' || value === 'random' ? value : 'newest';
}

function seededHash(value: string): number {
  let result = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    result ^= value.charCodeAt(index);
    result = Math.imul(result, 0x01000193);
  }
  return result >>> 0;
}

/** The same seed always gives the same shuffle, so a resumed or shared set keeps its order. */
export function shufflePyqQuestions<T extends { id: string }>(
  rows: readonly T[],
  seed: string
): T[] {
  return [...rows].sort(
    (left, right) =>
      seededHash(`${seed}\u0000${left.id}`) - seededHash(`${seed}\u0000${right.id}`) ||
      left.id.localeCompare(right.id)
  );
}

function paperPosition(left: OrderableQuestion, right: OrderableQuestion): number {
  return (
    (left.set ?? 0) - (right.set ?? 0) ||
    left.number.localeCompare(right.number, undefined, { numeric: true })
  );
}

/** Lays out a practice set: newest year first unless the learner chose Random or Oldest first. */
export function arrangePyqPracticeQuestions<T extends OrderableQuestion>(
  rows: readonly T[],
  order: PyqSessionConfig['order'] | string | null | undefined,
  seed: string
): T[] {
  const chosen = pyqPracticeOrder(order);
  if (chosen === 'random') return shufflePyqQuestions(rows, seed);
  const direction = chosen === 'oldest' ? 1 : -1;
  return [...rows].sort(
    (left, right) => direction * (left.year - right.year) || paperPosition(left, right)
  );
}

/** When each question was last answered, keyed by question UID. */
export function latestPyqAttemptTimes(
  attempts: ReadonlyArray<{ question_uid: string; attempted_at: string }>
): Map<string, number> {
  const latest = new Map<string, number>();
  for (const attempt of attempts) {
    const at = Date.parse(attempt.attempted_at);
    if (!Number.isFinite(at)) continue;
    if (at > (latest.get(attempt.question_uid) ?? Number.NEGATIVE_INFINITY)) {
      latest.set(attempt.question_uid, at);
    }
  }
  return latest;
}

/**
 * Chooses which questions fill a set when more match than it holds. Random draws a seeded sample.
 * Every other order takes unseen questions first, then the ones answered longest ago, then the
 * newest years, so repeated sets move through the bank instead of showing the same questions.
 */
export function pickPyqPracticeQuestions<T extends OrderableQuestion>(
  rows: readonly T[],
  count: number | 'all',
  order: PyqSessionConfig['order'] | string | null | undefined,
  seed: string,
  lastAnsweredAt: ReadonlyMap<string, number>
): T[] {
  const limit = count === 'all' ? rows.length : Math.max(0, count);
  if (pyqPracticeOrder(order) === 'random') {
    return shufflePyqQuestions(rows, seed).slice(0, limit);
  }
  return [...rows]
    .sort((left, right) => {
      const leftAt = lastAnsweredAt.get(left.id);
      const rightAt = lastAnsweredAt.get(right.id);
      if (leftAt === undefined || rightAt === undefined) {
        if (leftAt !== rightAt) return leftAt === undefined ? -1 : 1;
      } else if (leftAt !== rightAt) {
        return leftAt - rightAt;
      }
      return right.year - left.year || paperPosition(left, right);
    })
    .slice(0, limit);
}
