import { describe, expect, it } from 'vitest';
import {
  checkpointPyqExamSession,
  createPyqExamConfig,
  finalizePyqExam,
  setPyqExamResponse
} from '@/lib/pyq-exam';
import type { PyqQuestion } from '@/lib/pyq';
import { createPyqSessionRow } from '@/lib/pyq-session';
import {
  breakdownInsights,
  buildQuestionBreakdown,
  filterPreviousTests,
  formatDuration,
  groupPreviousTestsByMonth,
  previousTestAccuracy,
  previousTestsFromExams,
  previousTestsFromImports,
  previousTestsFromLoggedMocks,
  previousTestsFromPracticeSets,
  questionResult,
  sortPreviousTests,
  type BreakdownQuestion,
  type PreviousTest
} from '@/lib/previous-tests';
import type { MockTestRow, PyqAttemptRow, PyqSessionConfig, PyqSessionRow } from '@/types';

// Synthetic rows only: no study records or coaching content belong in tests.
const START_MS = Date.parse('2026-12-10T04:30:00.000Z');

const baseConfig: PyqSessionConfig = {
  subjectSlug: 'algorithms',
  topicSlug: 'all',
  fromYear: 2020,
  toYear: 2026,
  type: 'all',
  order: 'unseen',
  count: '5'
};

function question(id: string, overrides: Partial<PyqQuestion> = {}): PyqQuestion {
  return {
    year: 2026,
    set: 1,
    number: id,
    paperLabel: 'GATE CSE 2026 Set 1',
    subject: 'Algorithms',
    subjectSlug: 'algorithms',
    topic: 'Sorting',
    topicSlug: 'sorting',
    subtopics: [],
    marks: 1,
    type: 'MCQ',
    answer: 'B',
    tolerance: null,
    answerStatus: 'available',
    html: `<p>${id}</p>`,
    sourceUrl: `https://example.test/${id}`,
    answerSource: null,
    ...overrides,
    id
  };
}

function finishedExam(config: Partial<PyqSessionConfig> = {}) {
  const questions = [question('q1'), question('q2'), question('q3', { marks: 2 })];
  let session: PyqSessionRow = createPyqSessionRow(
    'user-1',
    'bank-1',
    createPyqExamConfig(
      { ...baseConfig, ...config },
      questions.map((q) => q.id),
      START_MS
    ),
    questions,
    new Date(START_MS).toISOString()
  );
  session = setPyqExamResponse(session, questions[0], 'B', START_MS + 1_000);
  session = checkpointPyqExamSession(session, 'q2', START_MS + 60_000);
  session = setPyqExamResponse(session, questions[1], 'A', START_MS + 61_000);
  session = checkpointPyqExamSession(session, 'q3', START_MS + 120_000);
  return finalizePyqExam({
    userId: 'user-1',
    session,
    questions,
    bankVersion: 'bank-1',
    reason: 'manual',
    nowMs: START_MS + 180_000
  });
}

function breakdownQuestion(overrides: Partial<BreakdownQuestion> = {}): BreakdownQuestion {
  return {
    subject: 'Operating Systems',
    subtopic: 'Paging',
    outcome: 'R',
    mark_decision: 'MARK',
    time_spent_sec: 120,
    target_time_sec: 120,
    duration_source: 'reported',
    ...overrides
  };
}

function entry(overrides: Partial<PreviousTest>): PreviousTest {
  return {
    id: 'x',
    source: 'exam',
    title: 'Test',
    origin: 'from GATE PYQs',
    kind: 'other',
    date: '2026-12-01',
    sortKey: '2026-12-01',
    questions: 10,
    correct: 5,
    wrong: 5,
    skipped: 0,
    notRecorded: 0,
    notAnswered: 0,
    score: null,
    maxMarks: null,
    timeSec: null,
    href: '/',
    ...overrides
  };
}

describe('previous tests from exams taken here', () => {
  it('lists a submitted exam with its score, results, time and report link', () => {
    const { session, attempts } = finishedExam({
      testSeries: {
        key: 'zz/sample-1',
        series: 'zz',
        seriesLabel: 'Sample Series',
        shortTitle: 'Sample Test 1',
        fullLength: false,
        durationMin: 30,
        maxMarks: 4,
        sections: {}
      }
    });
    const [test] = previousTestsFromExams([session], attempts, {
      timeZone: 'Asia/Kolkata',
      seriesKinds: new Map([['zz/sample-1', 'topic']])
    });

    expect(test).toMatchObject({
      id: `exam:${session.id}`,
      source: 'exam',
      title: 'Sample Test 1',
      origin: 'from Sample Series',
      kind: 'topic',
      date: '2026-12-10',
      questions: 3,
      correct: 1,
      wrong: 1,
      skipped: 1,
      notRecorded: 0,
      maxMarks: 4,
      timeSec: 180,
      href: `/session/${session.id}/review`
    });
    expect(test.score).toBeCloseTo(1 - 1 / 3);
  });

  it('leaves out practice sets and exams that were never submitted', () => {
    const { session, attempts } = finishedExam();
    const open = { ...session, id: 'open', status: 'paused' as const };
    const practice = {
      ...session,
      id: 'practice',
      config: { ...session.config, mode: 'practice' as const }
    };
    expect(previousTestsFromExams([open, practice], attempts, { timeZone: 'UTC' })).toEqual([]);
  });

  it('names a timed PYQ set by its subject when no coaching test is attached', () => {
    const { session, attempts } = finishedExam();
    const [test] = previousTestsFromExams([session], attempts, { timeZone: 'UTC' });
    expect(test.title).toBe('Timed PYQ set, Algorithms');
    expect(test.kind).toBe('subject');
  });
});

describe('previous tests imported from screenshots', () => {
  const analysis = {
    id: 'analysis-1',
    name: 'Sample mock',
    test_date: '2026-12-06',
    summary: 'Synthetic',
    version: 1,
    question_count: 4,
    missing_information: [],
    capture_origin: 'app' as const
  };
  const sessions = [{ id: 'log-1', test_analysis_id: 'analysis-1' }];
  const questions = [
    { ...breakdownQuestion({ outcome: 'R' }), session_id: 'log-1' },
    { ...breakdownQuestion({ outcome: 'W-E' }), session_id: 'log-1' },
    { ...breakdownQuestion({ outcome: 'U', mark_decision: 'SKIP' }), session_id: 'log-1' },
    { ...breakdownQuestion({ outcome: 'U', mark_decision: null }), session_id: 'log-1' },
    { ...breakdownQuestion({ outcome: 'R' }), session_id: 'other-session' }
  ];

  it('counts only the saved results of its own questions', () => {
    const [test] = previousTestsFromImports([analysis], sessions, questions, []);
    expect(test).toMatchObject({
      id: 'imported:analysis-1',
      title: 'Sample mock',
      date: '2026-12-06',
      questions: 4,
      correct: 1,
      wrong: 1,
      skipped: 1,
      notRecorded: 1,
      score: null,
      timeSec: 480,
      href: '/mocks/analysis/analysis-1'
    });
  });

  it('uses a saved score sheet for the totals when there is one', () => {
    const mock = {
      id: 'mock-1',
      test_analysis_id: 'analysis-1',
      total_questions: 65,
      correct: 30,
      wrong: 10,
      skipped: 25,
      total_marks: 41.67,
      max_marks: 100,
      duration_min: 180,
      paper_scope: 'full_length'
    } as MockTestRow & { test_analysis_id: string };
    const [test] = previousTestsFromImports([analysis], sessions, questions, [mock]);
    expect(test).toMatchObject({
      kind: 'full',
      questions: 65,
      correct: 30,
      wrong: 10,
      skipped: 25,
      notRecorded: 0,
      score: 41.67,
      maxMarks: 100,
      timeSec: 10_800
    });
    // The same score sheet is not listed a second time as a hand-logged mock.
    expect(previousTestsFromLoggedMocks([mock])).toEqual([]);
  });

  it('shows a review without saved questions as not recorded, not as zero', () => {
    const [test] = previousTestsFromImports([analysis], [], [], []);
    expect(test).toMatchObject({ correct: 0, wrong: 0, skipped: 0, notRecorded: 4 });
    expect(previousTestAccuracy(test)).toBeNull();
  });
});

describe('hand-logged mocks', () => {
  it('lists manual scores but not ones copied from an exam taken here', () => {
    const base = {
      user_id: 'user-1',
      name: 'Logged mock',
      test_date: '2026-11-20',
      total_marks: 50,
      max_marks: 100,
      total_questions: 65,
      correct: 35,
      wrong: 10,
      skipped: 20,
      duration_min: 180,
      subject_scores: [],
      mistakes: [],
      planner_date: null,
      planner_block_id: null,
      created_at: '2026-11-20T10:00:00.000Z',
      updated_at: '2026-11-20T10:00:00.000Z'
    };
    const tests = previousTestsFromLoggedMocks([
      { ...base, id: 'manual', source_kind: 'manual', paper_scope: 'full_length' },
      { ...base, id: 'copied', source_kind: 'pyq_exam', source_pyq_session_id: 'exam-1' }
    ]);
    expect(tests.map((test) => test.id)).toEqual(['logged:manual']);
    expect(tests[0]).toMatchObject({ kind: 'full', score: 50, timeSec: 10_800 });
  });
});

describe('question breakdown', () => {
  it('reads results from outcome and skip decisions without guessing missing ones', () => {
    expect(questionResult({ outcome: 'RBG', mark_decision: 'MARK' })).toBe('correct');
    expect(questionResult({ outcome: 'W-C', mark_decision: 'MARK' })).toBe('wrong');
    expect(questionResult({ outcome: 'U', mark_decision: 'SKIP' })).toBe('skipped');
    expect(questionResult({ outcome: 'U', mark_decision: null })).toBe('not-recorded');
  });

  it('builds per-subject results, reasons and time, and states only recorded facts', () => {
    const breakdown = buildQuestionBreakdown([
      breakdownQuestion({ subject: 'Operating Systems', outcome: 'R', time_spent_sec: 60 }),
      breakdownQuestion({ subject: 'Operating Systems', outcome: 'W-E', time_spent_sec: 200 }),
      breakdownQuestion({ subject: 'Operating Systems', outcome: 'W-E', time_spent_sec: 200 }),
      breakdownQuestion({ subject: 'Databases', outcome: 'R', time_spent_sec: 90 }),
      breakdownQuestion({ subject: 'Databases', outcome: 'RBS', time_spent_sec: 300 }),
      breakdownQuestion({
        subject: 'Databases',
        outcome: 'U',
        mark_decision: 'SKIP',
        time_spent_sec: 75
      }),
      breakdownQuestion({ subject: 'Databases', outcome: 'U', duration_source: 'unknown' })
    ]);
    expect(breakdown).toMatchObject({
      questions: 7,
      correct: 3,
      wrong: 2,
      skipped: 1,
      notRecorded: 1,
      wrongByReason: { concept: 0, execution: 2, reading: 0 },
      rightButSlow: 1,
      timedCount: 6,
      timeSec: 925,
      skippedTimeSec: 75,
      overTargetCount: 3,
      answeredTimedCount: 5
    });
    expect(breakdown.subjects.map((s) => [s.subject, s.correct, s.wrong])).toEqual([
      ['Operating Systems', 1, 2],
      ['Databases', 2, 0]
    ]);
    expect(breakdownInsights(breakdown)).toEqual([
      'You left 1 of 7 questions unanswered. You spent 1 min 15 s on them before moving on.',
      'Operating Systems had the lowest accuracy: 1 right out of 3 answered.',
      'Databases was your strongest: 2 right out of 2 answered.',
      'You logged 2 of 2 wrong answers as execution slips.',
      '3 of 5 answered questions went over their target time.'
    ]);
  });
});

describe('organizing previous tests', () => {
  const tests = [
    entry({
      id: 'a',
      title: 'Older full mock',
      kind: 'full',
      date: '2026-11-03',
      correct: 9,
      wrong: 1
    }),
    entry({
      id: 'b',
      title: 'December topic test',
      kind: 'topic',
      date: '2026-12-06',
      correct: 2,
      wrong: 8
    }),
    entry({
      id: 'c',
      title: 'Nothing recorded',
      date: '2026-11-07',
      correct: 0,
      wrong: 0,
      notRecorded: 10
    })
  ];

  it('sorts newest first by default and by accuracy with unrecorded tests last', () => {
    expect(sortPreviousTests(tests).map((t) => t.id)).toEqual(['b', 'c', 'a']);
    expect(sortPreviousTests(tests, 'oldest').map((t) => t.id)).toEqual(['a', 'c', 'b']);
    expect(sortPreviousTests(tests, 'accuracy-high').map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(sortPreviousTests(tests, 'accuracy-low').map((t) => t.id)).toEqual(['b', 'a', 'c']);
  });

  it('filters by type and search words', () => {
    const base = { search: '', kind: 'all' as const, sort: 'newest' as const };
    expect(filterPreviousTests(tests, { ...base, kind: 'full' }).map((t) => t.id)).toEqual(['a']);
    expect(
      filterPreviousTests(tests, { ...base, search: 'december topic' }).map((t) => t.id)
    ).toEqual(['b']);
  });

  it('groups consecutive tests by month', () => {
    const groups = groupPreviousTestsByMonth(sortPreviousTests(tests));
    expect(groups.map((g) => [g.label, g.tests.length])).toEqual([
      ['December 2026', 1],
      ['November 2026', 2]
    ]);
  });

  it('formats durations for totals and averages', () => {
    expect(formatDuration(45)).toBe('45 s');
    expect(formatDuration(148)).toBe('2 min 28 s');
    expect(formatDuration(120)).toBe('2 min');
    expect(formatDuration(2_280)).toBe('38 min');
    expect(formatDuration(9_628)).toBe('2 h 40 min');
    expect(formatDuration(7_200)).toBe('2 h');
  });
});

function practiceSession(overrides: Partial<PyqSessionRow> = {}): PyqSessionRow {
  return {
    id: 'practice-1',
    user_id: 'user-1',
    bank_version: 'bank-1',
    config: {
      ...baseConfig,
      bookSlug: 'gate-cse',
      subjectSlug: 'databases',
      topicSlug: 'normal-form,er-model,indexing',
      mode: 'practice'
    },
    question_uids: ['p1', 'p2', 'p3', 'p4', 'p5'],
    completed_question_uids: ['p1', 'p2', 'p3'],
    current_index: 3,
    completed_count: 3,
    elapsed_sec: 600,
    status: 'completed',
    started_at: '2026-12-14T11:30:00.000Z',
    completed_at: '2026-12-14T11:40:00.000Z',
    created_at: '2026-12-14T11:30:00.000Z',
    updated_at: '2026-12-14T11:40:00.000Z',
    ...overrides
  } as PyqSessionRow;
}

function practiceAttempt(
  questionUid: string,
  result: 'right' | 'wrong' | 'skip',
  topic: [slug: string, label: string] = ['normal-form', 'Normal Form']
): PyqAttemptRow {
  return {
    id: `attempt-${questionUid}`,
    user_id: 'user-1',
    pyq_session_id: 'practice-1',
    question_uid: questionUid,
    subject: 'databases',
    year: 2020,
    attempt_number: 1,
    selected_answer: result === 'skip' ? null : 'A',
    correct_answer: 'A',
    capture_version: 3,
    question_snapshot: {
      question_uid: questionUid,
      year: 2020,
      set: 1,
      number: '1',
      paper_label: 'GATE CSE 2020',
      subject: 'Database Management System',
      subject_slug: 'databases',
      topic: topic[1],
      topic_slug: topic[0],
      subtopics: [],
      marks: 1,
      type: 'MCQ',
      tolerance: null,
      answer_status: 'available',
      answer_source: null,
      html: '<p>synthetic</p>',
      source_url: 'https://example.test'
    },
    answer_status: 'available',
    screenshot_url: null,
    mark_decision: result === 'skip' ? 'SKIP' : 'MARK',
    mark_correct: result === 'skip' ? null : result === 'right',
    question_started_at: null,
    time_spent_ms: 60_000,
    time_spent_sec: 60,
    bank_version: 'bank-1',
    attempted_at: '2026-12-14T11:35:00.000Z'
  } as PyqAttemptRow;
}

describe('PYQ practice sets', () => {
  const attempts = [
    practiceAttempt('p1', 'right'),
    practiceAttempt('p2', 'wrong', ['er-model', 'ER Model']),
    practiceAttempt('p3', 'skip')
  ];

  it('lists a finished set with its own type, results and the questions left unanswered', () => {
    const [test] = previousTestsFromPracticeSets([practiceSession()], attempts, {
      timeZone: 'Asia/Kolkata'
    });
    expect(test).toMatchObject({
      id: 'practice:practice-1',
      source: 'practice',
      kind: 'practice',
      title: 'Database Management System: Normal Form, ER Model and 1 more',
      origin: 'from GATE PYQs',
      date: '2026-12-14',
      questions: 5,
      correct: 1,
      wrong: 1,
      skipped: 1,
      notAnswered: 2,
      notRecorded: 0,
      score: null,
      href: '/session/practice-1/review?from=tests'
    });
    expect(previousTestAccuracy(test)).toBe(0.5);
  });

  it('uses manifest names for subjects, topics and other books', () => {
    const session = practiceSession();
    session.config = { ...session.config, bookSlug: 'gate-it' };
    const [test] = previousTestsFromPracticeSets([session], attempts, {
      timeZone: 'Asia/Kolkata',
      labels: {
        subjects: new Map([['databases', 'Databases']]),
        topics: new Map([['indexing', 'Indexing']]),
        books: new Map([['gate-it', 'GATE IT']])
      }
    });
    expect(test.title).toBe('Databases: Normal Form, ER Model and 1 more');
    expect(test.origin).toBe('from GATE IT');
  });

  it('dates a set by the day it was started, like its report', () => {
    const [test] = previousTestsFromPracticeSets(
      [
        practiceSession({
          started_at: '2026-12-14T17:47:00.000Z',
          completed_at: '2026-12-14T19:33:00.000Z'
        })
      ],
      attempts,
      { timeZone: 'Asia/Kolkata' }
    );
    // 23:17 on 14 Dec to 01:03 on 15 Dec in India.
    expect(test.date).toBe('2026-12-14');
  });

  it('leaves out exams and sets that were paused or abandoned', () => {
    const tests = previousTestsFromPracticeSets(
      [
        practiceSession({ id: 'paused', status: 'paused' }),
        practiceSession({ id: 'abandoned', status: 'abandoned' }),
        practiceSession({ id: 'exam', config: { ...baseConfig, mode: 'exam' } })
      ],
      attempts,
      { timeZone: 'Asia/Kolkata' }
    );
    expect(tests).toEqual([]);
  });

  it('filters by the practice type', () => {
    const tests = [entry({ id: 'a', kind: 'practice' }), entry({ id: 'b', kind: 'topic' })];
    expect(
      filterPreviousTests(tests, { search: '', kind: 'practice', sort: 'newest' }).map((t) => t.id)
    ).toEqual(['a']);
  });
});
