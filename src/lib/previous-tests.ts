// Previous tests: every test the learner has finished, from four places, as one history.
//
// - Exams taken in rebuild (coaching tests and PYQ exams): a completed exam-mode PYQ session.
//   Its debrief is the session report.
// - PYQ practice sets: a completed practice-mode PYQ session, also with its session report.
// - Test reviews imported from screenshots: a saved test analysis, its log session and the
//   question rows saved with it. Its debrief is the test analysis page.
// - Mock scores logged by hand on the Mock tests page.
//
// Only recorded facts are counted. A question whose result was never saved is "not recorded",
// never guessed as right, wrong or skipped.
import type { MockTestRow, PyqAttemptRow, PyqSessionRow, QuestionRow, SessionRow } from '@/types';
import type { TestAnalysisSummary } from '@/lib/test-analysis';
import type { TestSeriesKind } from '@/lib/test-series';
import { buildPyqSessionSummary } from '@/lib/pyq-summary';
import { calendarDateInTimeZone } from '@/lib/utils';
import { buildQuestionBreakdown, type BreakdownQuestion } from '@/lib/test-breakdown';

export {
  breakdownInsights,
  buildQuestionBreakdown,
  formatDuration,
  formatMarks,
  questionResult,
  type BreakdownQuestion,
  type QuestionBreakdown,
  type QuestionResult
} from '@/lib/test-breakdown';

export type PreviousTestKind = 'full' | 'subject' | 'topic' | 'practice' | 'other';
export type PreviousTestSource = 'exam' | 'practice' | 'imported' | 'logged';

// Key order is the order of the type filter.
export const PREVIOUS_TEST_KIND_LABELS: Record<PreviousTestKind, string> = {
  full: 'Full mocks',
  subject: 'Subject tests',
  topic: 'Topic tests',
  practice: 'PYQ practice sets',
  other: 'Other tests'
};

export const PREVIOUS_TEST_KIND_SINGULAR: Record<PreviousTestKind, string> = {
  full: 'Full mock',
  subject: 'Subject test',
  topic: 'Topic test',
  practice: 'Practice set',
  other: 'Other test'
};

export interface PreviousTest {
  /** Unique across sources. */
  id: string;
  source: PreviousTestSource;
  title: string;
  /** Where the paper came from, as a phrase: "from GO Classes", "logged by hand". */
  origin: string;
  kind: PreviousTestKind;
  /** Calendar day the test was taken, yyyy-MM-dd. */
  date: string;
  /** Instant or day used to order tests taken on the same day. */
  sortKey: string;
  questions: number;
  correct: number;
  wrong: number;
  skipped: number;
  /** Questions whose result was not saved. */
  notRecorded: number;
  /**
   * Practice sets only: questions still unanswered when the set was ended. An exam counts
   * these as skipped, because the paper was submitted with them blank.
   */
  notAnswered: number;
  score: number | null;
  maxMarks: number | null;
  timeSec: number | null;
  /** The test's debrief. */
  href: string;
}

export type PreviousTestSort = 'newest' | 'oldest' | 'accuracy-high' | 'accuracy-low';

export const PREVIOUS_TEST_SORT_LABELS: Record<PreviousTestSort, string> = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  'accuracy-high': 'Highest accuracy',
  'accuracy-low': 'Lowest accuracy'
};

/** Correct share of the questions answered; null when nothing answered was recorded. */
export function previousTestAccuracy(test: Pick<PreviousTest, 'correct' | 'wrong'>): number | null {
  const answered = test.correct + test.wrong;
  return answered > 0 ? test.correct / answered : null;
}

// ---------------------------------------------------------------------------
// Sources

const KIND_FROM_SERIES: Record<TestSeriesKind, PreviousTestKind> = {
  'full-length': 'full',
  subject: 'subject',
  topic: 'topic',
  'multi-subject': 'other',
  demo: 'other',
  other: 'other'
};

function subjectLabelOf(attempts: readonly PyqAttemptRow[]): string | null {
  const labels = new Set(
    attempts.map((attempt) => attempt.question_snapshot?.subject).filter(Boolean) as string[]
  );
  return labels.size === 1 ? [...labels][0] : null;
}

/** Finished exams taken in rebuild. */
export function previousTestsFromExams(
  sessions: readonly PyqSessionRow[],
  attempts: readonly PyqAttemptRow[],
  options: { timeZone: string; seriesKinds?: ReadonlyMap<string, TestSeriesKind> }
): PreviousTest[] {
  const attemptsBySession = new Map<string, PyqAttemptRow[]>();
  for (const attempt of attempts) {
    if (!attempt.pyq_session_id) continue;
    const list = attemptsBySession.get(attempt.pyq_session_id) ?? [];
    list.push(attempt);
    attemptsBySession.set(attempt.pyq_session_id, list);
  }

  return sessions
    .filter((session) => session.config.mode === 'exam' && session.status === 'completed')
    .map((session): PreviousTest => {
      const own = attemptsBySession.get(session.id) ?? [];
      const summary = buildPyqSessionSummary(session, own);
      const series = session.config.testSeries;
      const fullPaper = session.config.examKind === 'full-paper';
      const finishedAt = session.completed_at ?? session.updated_at;
      const subject = subjectLabelOf(own);

      let kind: PreviousTestKind;
      if (series) {
        const seriesKind = options.seriesKinds?.get(series.key);
        kind = seriesKind ? KIND_FROM_SERIES[seriesKind] : series.fullLength ? 'full' : 'other';
      } else if (fullPaper) {
        kind = 'full';
      } else if (
        session.config.subjectSlug !== 'all' &&
        (session.config.topicSlug ?? 'all') !== 'all'
      ) {
        kind = 'topic';
      } else if (session.config.subjectSlug !== 'all') {
        kind = 'subject';
      } else {
        kind = 'other';
      }

      const paperLabel = own.find((attempt) => attempt.question_snapshot?.paper_label)
        ?.question_snapshot?.paper_label;
      const title = series
        ? series.shortTitle
        : fullPaper
          ? (paperLabel ?? 'GATE full paper')
          : `Timed PYQ set, ${subject ?? 'mixed subjects'}`;

      const scored = summary.scoringCoverageCount > 0;
      return {
        id: `exam:${session.id}`,
        source: 'exam',
        title,
        origin: series ? `from ${series.seriesLabel}` : 'from GATE PYQs',
        kind,
        date: calendarDateInTimeZone(finishedAt, options.timeZone),
        sortKey: finishedAt,
        questions: summary.totalQuestions,
        correct: summary.correct + summary.bonus,
        wrong: summary.wrong,
        skipped: summary.skipped + summary.notSubmitted,
        notRecorded: summary.unscorable + summary.notEvaluated,
        notAnswered: 0,
        score: scored ? summary.resultantMarks : null,
        maxMarks: series?.maxMarks ?? (scored ? summary.knownMaxMarks : null),
        timeSec: summary.elapsedSec > 0 ? summary.elapsedSec : null,
        href: `/session/${session.id}/review`
      };
    });
}

export interface PyqLabels {
  subjects?: ReadonlyMap<string, string>;
  topics?: ReadonlyMap<string, string>;
  books?: ReadonlyMap<string, string>;
}

/** "Normal Form", "A and B", "A, B and 2 more". */
function topicsPhrase(labels: readonly string[]): string {
  if (labels.length <= 1) return labels[0] ?? '';
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels[0]}, ${labels[1]} and ${labels.length - 2} more`;
}

/** "er-model" → "Er model", only when no saved label exists. */
function readableSlug(slug: string): string {
  const words = slug.replaceAll('-', ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : slug;
}

/** Finished PYQ practice sets. Each opens its session report, returning to Previous tests. */
export function previousTestsFromPracticeSets(
  sessions: readonly PyqSessionRow[],
  attempts: readonly PyqAttemptRow[],
  options: { timeZone: string; labels?: PyqLabels }
): PreviousTest[] {
  const attemptsBySession = new Map<string, PyqAttemptRow[]>();
  const subjectLabels = new Map(options.labels?.subjects);
  const topicLabels = new Map(options.labels?.topics);
  for (const attempt of attempts) {
    // Saved questions carry their own labels; the manifest fills in the rest.
    const snapshot = attempt.question_snapshot;
    if (snapshot?.subject_slug && snapshot.subject && !subjectLabels.has(snapshot.subject_slug)) {
      subjectLabels.set(snapshot.subject_slug, snapshot.subject);
    }
    if (snapshot?.topic_slug && snapshot.topic && !topicLabels.has(snapshot.topic_slug)) {
      topicLabels.set(snapshot.topic_slug, snapshot.topic);
    }
    if (!attempt.pyq_session_id) continue;
    const list = attemptsBySession.get(attempt.pyq_session_id) ?? [];
    list.push(attempt);
    attemptsBySession.set(attempt.pyq_session_id, list);
  }

  return sessions
    .filter((session) => session.config.mode !== 'exam' && session.status === 'completed')
    .map((session): PreviousTest => {
      const own = attemptsBySession.get(session.id) ?? [];
      const summary = buildPyqSessionSummary(session, own);
      // Dated by the day it was started, as its report is; a set can run past midnight.
      const startedAt = session.started_at || session.completed_at || session.updated_at;
      const { subjectSlug, subjectSlugs } = session.config;
      const subjects =
        subjectSlug !== 'all'
          ? [subjectSlug]
          : (subjectSlugs ?? []).filter((slug) => slug && slug !== 'all');
      const subject = subjects.length
        ? subjects.map((slug) => subjectLabels.get(slug) ?? readableSlug(slug)).join(' and ')
        : 'Mixed subjects';
      const topics = (session.config.topicSlug ?? 'all')
        .split(',')
        .map((slug) => slug.trim())
        .filter((slug) => slug && slug !== 'all')
        .map((slug) => topicLabels.get(slug) ?? readableSlug(slug));
      // The main GATE book reads as exams do; other books by their own short name.
      const bookSlug = session.config.bookSlug ?? 'gate-cse';
      const book =
        bookSlug === 'gate-cse'
          ? 'GATE PYQs'
          : (options.labels?.books?.get(bookSlug) ?? 'the PYQ bank');
      return {
        id: `practice:${session.id}`,
        source: 'practice',
        title: topics.length ? `${subject}: ${topicsPhrase(topics)}` : subject,
        origin: `from ${book}`,
        kind: 'practice',
        date: calendarDateInTimeZone(startedAt, options.timeZone),
        sortKey: startedAt,
        questions: summary.totalQuestions,
        correct: summary.correct + summary.bonus,
        wrong: summary.wrong,
        skipped: summary.skipped,
        notRecorded: summary.unscorable + summary.notEvaluated,
        notAnswered: summary.notSubmitted,
        // Practice has no paper total; accuracy is its result.
        score: null,
        maxMarks: null,
        timeSec: summary.elapsedSec > 0 ? summary.elapsedSec : null,
        href: `/session/${session.id}/review?from=tests`
      };
    });
}

type AnalysisSession = Pick<SessionRow, 'id'> & { test_analysis_id?: string | null };
type LinkedMock = MockTestRow & { test_analysis_id?: string | null };

function mockKind(scope: MockTestRow['paper_scope']): PreviousTestKind {
  if (scope === 'full_length') return 'full';
  if (scope === 'sectional') return 'subject';
  if (scope === 'topic') return 'topic';
  return 'other';
}

function inferredKind(questions: readonly BreakdownQuestion[], count: number): PreviousTestKind {
  const subjects = new Set(questions.map((question) => question.subject).filter(Boolean));
  const topics = new Set(questions.map((question) => question.subtopic).filter(Boolean));
  if (count >= 60 && subjects.size > 2) return 'full';
  if (subjects.size === 1 && topics.size === 1) return 'topic';
  if (subjects.size === 1) return 'subject';
  return 'other';
}

/** Test reviews imported from screenshots, with their saved questions and any score. */
export function previousTestsFromImports(
  analyses: readonly TestAnalysisSummary[],
  sessions: readonly AnalysisSession[],
  questions: readonly (BreakdownQuestion & Pick<QuestionRow, 'session_id'>)[],
  mocks: readonly LinkedMock[]
): PreviousTest[] {
  const sessionByAnalysis = new Map<string, string>();
  for (const session of sessions) {
    if (session.test_analysis_id) sessionByAnalysis.set(session.test_analysis_id, session.id);
  }
  const questionsBySession = new Map<string, BreakdownQuestion[]>();
  for (const question of questions) {
    if (!question.session_id) continue;
    const list = questionsBySession.get(question.session_id) ?? [];
    list.push(question);
    questionsBySession.set(question.session_id, list);
  }
  const mockByAnalysis = new Map<string, LinkedMock>();
  for (const mock of mocks) {
    if (mock.test_analysis_id) mockByAnalysis.set(mock.test_analysis_id, mock);
  }

  return analyses.map((analysis): PreviousTest => {
    const sessionId = sessionByAnalysis.get(analysis.id);
    const own = (sessionId && questionsBySession.get(sessionId)) || [];
    const breakdown = buildQuestionBreakdown(own);
    const mock = mockByAnalysis.get(analysis.id);
    const count = mock?.total_questions ?? Math.max(analysis.question_count, own.length);
    // A saved score sheet is the official total; otherwise count the saved questions.
    const counts = mock
      ? { correct: mock.correct, wrong: mock.wrong, skipped: mock.skipped, notRecorded: 0 }
      : {
          correct: breakdown.correct,
          wrong: breakdown.wrong,
          skipped: breakdown.skipped,
          notRecorded: Math.max(0, count - breakdown.correct - breakdown.wrong - breakdown.skipped)
        };
    return {
      id: `imported:${analysis.id}`,
      source: 'imported',
      title: analysis.name,
      origin: 'imported from screenshots',
      kind:
        mock?.paper_scope && mock.paper_scope !== 'unknown'
          ? mockKind(mock.paper_scope)
          : inferredKind(own, count),
      date: analysis.test_date,
      sortKey: analysis.test_date,
      questions: count,
      ...counts,
      notAnswered: 0,
      score: mock ? mock.total_marks : null,
      maxMarks: mock ? mock.max_marks : null,
      timeSec: mock?.duration_min ? mock.duration_min * 60 : breakdown.timeSec,
      href: `/mocks/analysis/${analysis.id}`
    };
  });
}

/** Mock scores logged by hand that no exam or imported review already covers. */
export function previousTestsFromLoggedMocks(mocks: readonly LinkedMock[]): PreviousTest[] {
  return mocks
    .filter(
      (mock) =>
        mock.source_kind !== 'pyq_exam' && !mock.source_pyq_session_id && !mock.test_analysis_id
    )
    .map((mock): PreviousTest => ({
      id: `logged:${mock.id}`,
      source: 'logged',
      title: mock.name,
      origin: 'logged by hand',
      kind: mockKind(mock.paper_scope),
      date: mock.test_date,
      sortKey: mock.created_at || mock.test_date,
      questions: mock.total_questions,
      correct: mock.correct,
      wrong: mock.wrong,
      skipped: mock.skipped,
      notRecorded: Math.max(0, mock.total_questions - mock.correct - mock.wrong - mock.skipped),
      notAnswered: 0,
      score: mock.total_marks,
      maxMarks: mock.max_marks,
      timeSec: mock.duration_min > 0 ? mock.duration_min * 60 : null,
      href: '/mocks'
    }));
}

// ---------------------------------------------------------------------------
// Organizing

export interface PreviousTestFilters {
  search: string;
  kind: PreviousTestKind | 'all';
  sort: PreviousTestSort;
}

export const DEFAULT_PREVIOUS_TEST_FILTERS: PreviousTestFilters = {
  search: '',
  kind: 'all',
  sort: 'newest'
};

function byNewest(a: PreviousTest, b: PreviousTest): number {
  return b.date.localeCompare(a.date) || b.sortKey.localeCompare(a.sortKey);
}

export function sortPreviousTests(
  tests: readonly PreviousTest[],
  sort: PreviousTestSort = 'newest'
): PreviousTest[] {
  const sorted = [...tests];
  if (sort === 'newest') return sorted.sort(byNewest);
  if (sort === 'oldest') return sorted.sort((a, b) => byNewest(b, a));
  const direction = sort === 'accuracy-high' ? -1 : 1;
  return sorted.sort((a, b) => {
    const left = previousTestAccuracy(a);
    const right = previousTestAccuracy(b);
    // Tests without a recorded answer go last in both directions.
    if (left === null || right === null) {
      return left === right ? byNewest(a, b) : left === null ? 1 : -1;
    }
    return (left - right) * direction || byNewest(a, b);
  });
}

export function filterPreviousTests(
  tests: readonly PreviousTest[],
  filters: PreviousTestFilters
): PreviousTest[] {
  const terms = filters.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matching = tests.filter((test) => {
    if (filters.kind !== 'all' && test.kind !== filters.kind) return false;
    if (!terms.length) return true;
    const haystack =
      `${test.title} ${test.origin} ${PREVIOUS_TEST_KIND_SINGULAR[test.kind]}`.toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
  return sortPreviousTests(matching, filters.sort);
}

export function hasActivePreviousTestFilters(filters: PreviousTestFilters): boolean {
  return filters.search.trim() !== '' || filters.kind !== 'all';
}

/** Consecutive runs of tests in the same month, in the order given. */
export function groupPreviousTestsByMonth(
  tests: readonly PreviousTest[]
): { month: string; label: string; tests: PreviousTest[] }[] {
  const groups: { month: string; label: string; tests: PreviousTest[] }[] = [];
  for (const test of tests) {
    const month = test.date.slice(0, 7);
    const last = groups[groups.length - 1];
    if (last?.month === month) {
      last.tests.push(test);
      continue;
    }
    const [year, monthNumber] = month.split('-').map(Number);
    const label = new Date(year, (monthNumber || 1) - 1, 1).toLocaleDateString('en-GB', {
      month: 'long',
      year: 'numeric'
    });
    groups.push({ month, label, tests: [test] });
  }
  return groups;
}
