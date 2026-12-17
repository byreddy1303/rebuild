import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/fastapi-client';
import { QUICK_DIAGNOSIS_CAUSES } from '@/lib/quick-diagnosis';

/**
 * The re-attempt debrief kept by the local app (`/v1/reattempt-debrief`): a day's re-attempts,
 * a walkthrough for each one that needs it, and similar questions to answer. Keys and
 * explanations of similar questions arrive only with an answer.
 */

export type DebriefConfidence = 'high' | 'medium' | 'low';
export type DebriefType = 'MCQ' | 'MSQ' | 'NAT';
export type DebriefAnswer = string | string[] | number;
export type DebriefCategory =
  'wrong-sure' | 'wrong-unsure' | 'right-unsure' | 'skipped' | 'right-sure' | 'ungraded';
export type DebriefFeeling = 'clear' | 'shaky';
export type WalkthroughState = 'not-needed' | 'waiting' | 'ready';

export interface DebriefFirstAttempt {
  attempted_at: string;
  selected: DebriefAnswer | null;
  confidence: DebriefConfidence | null;
  time_spent_sec: number | null;
  correct: boolean | null;
}

/** What the learner wrote in rebuild themselves. Never an assistant guess. */
export interface DebriefLearnerNote {
  reason: string | null;
  fix: string | null;
  pattern: string | null;
  flag: string | null;
  note: string | null;
}

export interface DebriefReattempt {
  attempt_id: string;
  day: string;
  attempted_at: string;
  question_uid: string;
  /** None for an answer given in a test rather than a re-attempt. */
  reattempt_id: string | null;
  round: number | null;
  paper_label: string;
  question_number: string | null;
  year: number | null;
  subject: string;
  topic: string | null;
  type: DebriefType;
  marks: number | null;
  question_html: string;
  image_path: string | null;
  selected: DebriefAnswer | null;
  key: DebriefAnswer | null;
  tolerance: number | null;
  outcome: 'wrong' | 'right' | 'skipped' | 'ungraded';
  confidence: DebriefConfidence | null;
  time_spent_sec: number | null;
  category: DebriefCategory;
  /** Filled on the question view only. */
  first_attempt: DebriefFirstAttempt | null;
  learner_note: DebriefLearnerNote | null;
}

export interface DebriefCounts {
  questions: number;
  answered: number;
  wrong: number;
  wrong_sure: number;
  right: number;
  right_unsure: number;
  skipped: number;
  medium: number;
  low: number;
}

export interface DebriefPractice {
  total: number;
  answered: number;
  right: number;
}

export interface DebriefItem {
  reattempt: DebriefReattempt;
  receipts: number;
  walkthrough: WalkthroughState;
  title: string | null;
  practice: DebriefPractice;
  feeling: DebriefFeeling | null;
  done: boolean;
}

export interface DebriefCheck {
  day: string;
  checked_at: string;
  status: 'ok' | 'hold';
  message: string | null;
}

export interface DebriefDay {
  day: string;
  today: string;
  check: DebriefCheck | null;
  counts: DebriefCounts;
  items: DebriefItem[];
  next_check_at: string | null;
  hold: string | null;
}

export interface DebriefDaySummary {
  day: string;
  counts: DebriefCounts;
  ready: number;
  waiting: number;
}

export interface SimilarResult {
  answer: DebriefAnswer;
  confidence: DebriefConfidence;
  correct: boolean;
  answered_at: string;
  time_spent_sec: number | null;
  key: DebriefAnswer;
  tolerance: number | null;
  /** What the question tests. Older questions have none. */
  idea: string | null;
  explanation: string;
  /** Why each choice is right or wrong, in order. MCQ and MSQ only. */
  choice_notes: string[] | null;
  trap: string | null;
  /** The picture behind the question. Questions written before 17 December have none. */
  intuition?: string | null;
  /** The fastest safe route in the exam. */
  gate_trick?: string | null;
  /** Lines worth memorising. */
  remember?: string[] | null;
  checked_by: string;
}

export type SimilarKind =
  'recognition' | 'application' | 'boundary' | 'nuance' | 'approach' | 'reverse';
export type SimilarDifficulty = 'moderate' | 'hard' | 'toughest';

export interface SimilarQuestion {
  id: string;
  position: number;
  type: DebriefType;
  kind: SimilarKind;
  /** Older questions were written before levels and have none. */
  difficulty: SimilarDifficulty | null;
  prompt: string;
  choices: string[] | null;
  unit: string | null;
  added_at: string;
  result: SimilarResult | null;
}

export interface WalkthroughStep {
  title: string;
  work: string;
  why: string | null;
}

/** Walkthroughs written before 15 December have plain steps and none of the optional parts. */
export interface Walkthrough {
  question_uid: string;
  title: string;
  question_text: string | null;
  intuition?: string | null;
  basics: { name: string; body: string }[];
  notation?: { symbol: string; meaning: string }[] | null;
  build_up: string;
  steps: (string | WalkthroughStep)[];
  answer: string;
  cross_check?: string | null;
  nuances?: string[] | null;
  /** GATE tricks and tips. Walkthroughs written before 17 December have none. */
  gate_tricks?: string[] | null;
  likely_slip: { your_answer: string; hypothesis: string } | null;
  remember: string[];
  provenance: string;
  created_at: string;
  updated_at: string;
  revised_at?: string | null;
  similar: SimilarQuestion[];
  feeling: DebriefFeeling | null;
}

export interface DebriefQuestion {
  day: string;
  /** The re-attempt, or for a question opened from a test, the answer given in it. */
  reattempt: DebriefReattempt;
  /** Every re-attempt of this question, newest first; for a test, the test's answer. */
  history: DebriefReattempt[];
  walkthrough: Walkthrough | null;
  walkthrough_state: WalkthroughState;
  next_check_at: string | null;
  hold: string | null;
  /** Set when the question was opened from a finished test. */
  test?: DebriefTestSummary | null;
}

/** A finished PYQ practice set or exam. */
export interface DebriefTestSummary {
  test_id: string;
  subject: string;
  /** Topic names in lower case; empty when the test covered every topic. */
  topics: string[];
  mode: 'practice' | 'exam';
  day: string | null;
  started_at: string | null;
  completed_at: string | null;
}

export interface DebriefTestListing extends DebriefTestSummary {
  counts: DebriefCounts;
  /** Answers that get a walkthrough: every answered question in the test. */
  needing: number;
  ready: number;
  done: number;
}

export interface DebriefTest extends DebriefTestSummary {
  counts: DebriefCounts;
  /** Every answered question in the test, in paper order. */
  items: DebriefItem[];
  hold: string | null;
}

const BASE = '/v1/reattempt-debrief';
const uid = (questionUid: string) => encodeURIComponent(questionUid);
const json = (body: unknown): RequestInit => ({
  body: JSON.stringify(body),
  headers: { 'Content-Type': 'application/json' }
});

export const debriefApi = {
  days: () => apiRequest<DebriefDaySummary[]>(`${BASE}/days`),
  day: (day: string) => apiRequest<DebriefDay>(`${BASE}/days/${day}`),
  question: (questionUid: string, day?: string) =>
    apiRequest<DebriefQuestion>(
      `${BASE}/questions/${uid(questionUid)}${day ? `?day=${encodeURIComponent(day)}` : ''}`
    ),
  tests: () => apiRequest<DebriefTestListing[]>(`${BASE}/tests`),
  test: (testId: string) => apiRequest<DebriefTest>(`${BASE}/tests/${encodeURIComponent(testId)}`),
  testQuestion: (testId: string, questionUid: string) =>
    apiRequest<DebriefQuestion>(
      `${BASE}/tests/${encodeURIComponent(testId)}/questions/${uid(questionUid)}`
    ),
  answer: (
    similarId: string,
    body: { answer: DebriefAnswer; confidence: DebriefConfidence; time_spent_sec?: number }
  ) =>
    apiRequest<SimilarQuestion>(`${BASE}/similar/${encodeURIComponent(similarId)}/answer`, {
      method: 'POST',
      ...json(body)
    }),
  feeling: (questionUid: string, feeling: DebriefFeeling) =>
    apiRequest<{ question_uid: string; feeling: DebriefFeeling }>(
      `${BASE}/questions/${uid(questionUid)}/feeling`,
      { method: 'PUT', ...json({ feeling }) }
    )
};

const FIVE_MINUTES = 5 * 60 * 1000;
const keys = {
  all: ['reattempt-debrief'] as const,
  days: () => [...keys.all, 'days'] as const,
  day: (day: string) => [...keys.all, 'day', day] as const,
  question: (questionUid: string, day?: string) =>
    [...keys.all, 'question', questionUid, day ?? ''] as const,
  tests: () => [...keys.all, 'tests'] as const,
  test: (testId: string) => [...keys.all, 'test', testId] as const,
  testQuestion: (testId: string, questionUid: string) =>
    [...keys.all, 'test', testId, questionUid] as const
};

export function useDebriefDays() {
  return useQuery({
    queryKey: keys.days(),
    queryFn: debriefApi.days,
    refetchInterval: FIVE_MINUTES
  });
}

export function useDebriefDay(day: string) {
  return useQuery({
    queryKey: keys.day(day),
    queryFn: () => debriefApi.day(day),
    refetchInterval: FIVE_MINUTES
  });
}

/** One question: from a day's re-attempts, or from a finished test when `testId` is given. */
export function useDebriefQuestion(questionUid: string, day?: string, testId?: string) {
  return useQuery({
    queryKey: testId ? keys.testQuestion(testId, questionUid) : keys.question(questionUid, day),
    queryFn: () =>
      testId ? debriefApi.testQuestion(testId, questionUid) : debriefApi.question(questionUid, day),
    refetchInterval: FIVE_MINUTES
  });
}

export function useDebriefTests() {
  return useQuery({ queryKey: keys.tests(), queryFn: debriefApi.tests });
}

export function useDebriefTest(testId: string) {
  return useQuery({
    queryKey: keys.test(testId),
    queryFn: () => debriefApi.test(testId),
    refetchInterval: FIVE_MINUTES
  });
}

export function useAnswerSimilar() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      similarId,
      ...body
    }: {
      similarId: string;
      answer: DebriefAnswer;
      confidence: DebriefConfidence;
      time_spent_sec?: number;
    }) => debriefApi.answer(similarId, body),
    onSettled: () => client.invalidateQueries({ queryKey: keys.all })
  });
}

export function useDebriefFeeling(questionUid: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (feeling: DebriefFeeling) => debriefApi.feeling(questionUid, feeling),
    onSettled: () => client.invalidateQueries({ queryKey: keys.all })
  });
}

// -------------------------------------------------------------------------------------------
// Words

const dayFormat = new Intl.DateTimeFormat('en-GB', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC'
});
const shortFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC'
});
const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
const instantFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

/** "Monday 14 December" for a YYYY-MM-DD day. */
export const longDay = (day: string) =>
  dayFormat.format(new Date(`${day}T00:00:00Z`)).replace(',', '');
/** "14 Dec" for a YYYY-MM-DD day. */
export const shortDay = (day: string) => shortFormat.format(new Date(`${day}T00:00:00Z`));
/** "9:21 PM" on this computer's clock. */
export const clockTime = (iso: string) => timeFormat.format(new Date(iso));
/** "16 Oct" on this computer's clock. */
export const dateOf = (iso: string) => instantFormat.format(new Date(iso));

export function shiftDay(day: string, by: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + by)).toISOString().slice(0, 10);
}

export function duration(seconds: number | null): string | null {
  if (seconds === null || seconds === undefined) return null;
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return s % 60 === 0 ? `${m} min` : `${m} min ${s % 60} s`;
}

export function answerText(value: DebriefAnswer | null): string {
  if (value === null || value === undefined) return 'no answer';
  return Array.isArray(value) ? value.join(', ') : String(value);
}

const capital = (word: string) => word[0].toUpperCase() + word.slice(1);
/** Level 1 is a moderate GATE question; level 3 is as hard as GATE gets. */
export const LEVEL: Record<SimilarDifficulty, { number: number; label: string }> = {
  moderate: { number: 1, label: 'Level 1, GATE moderate' },
  hard: { number: 2, label: 'Level 2, GATE hard' },
  toughest: { number: 3, label: 'Level 3, GATE toughest' }
};

/** What a similar question asks you to do. */
export const KIND_WORD: Record<SimilarKind, string> = {
  recognition: 'Spot the idea',
  application: 'Use the idea',
  boundary: 'Edge case',
  nuance: 'Subtle point',
  approach: 'Pick the method',
  reverse: 'Work backwards'
};

/** The practice view's names for confidence. */
export const SURE_WORD: Record<DebriefConfidence, string> = {
  high: 'Sure',
  medium: 'Unsure',
  low: 'Guess'
};

export const CATEGORY_LABEL: Record<DebriefCategory, string> = {
  'wrong-sure': 'Wrong, high confidence',
  'wrong-unsure': 'Wrong',
  'right-unsure': 'Right, not sure',
  skipped: 'Skipped',
  'right-sure': 'Right',
  ungraded: 'No key'
};

/** The learner's saved reason, in the practice view's words. Unknown values show as saved. */
export function reasonWord(value: string): string {
  return (
    QUICK_DIAGNOSIS_CAUSES.find((cause) => cause.value === value)?.label ??
    capital(value.replace(/[_-]/g, ' '))
  );
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const none = (n: number) => (n === 0 ? 'none' : String(n));

/** One plain sentence for a day's numbers, built only from the counts given. */
export function daySentence(c: DebriefCounts, isToday: boolean, noun = 're-attempt'): string {
  if (c.questions === 0)
    return isToday ? 'No re-attempts yet today.' : 'No re-attempts on this day.';
  const parts = [`${none(c.wrong)} wrong`];
  if (c.skipped > 0) parts.push(`${c.skipped} skipped`);
  parts.push(`${none(c.right)} right`);
  let text = `${plural(c.questions, noun)}: ${parts.join(', ')}.`;
  if (c.wrong_sure > 0) {
    const who =
      c.wrong_sure === c.wrong
        ? c.wrong === 1
          ? 'The wrong one'
          : `All ${c.wrong} wrong ones`
        : `${c.wrong_sure} of the wrong ones`;
    text += ` ${who} had high confidence.`;
  }
  if (c.medium > 0 && c.low > 0)
    text += ` ${plural(c.medium, 'answer')} had medium confidence and ${c.low} low.`;
  else if (c.medium > 0) text += ` ${plural(c.medium, 'answer')} had medium confidence.`;
  else if (c.low > 0) text += ` ${plural(c.low, 'answer')} had low confidence.`;
  if (c.right_unsure > 0)
    text += ` ${plural(c.right_unsure, 'right answer')} came without high confidence.`;
  return text;
}

export const paperRef = (r: DebriefReattempt) => `${r.paper_label}, Q${r.question_number ?? '?'}`;

export function topicLine(r: DebriefReattempt): string {
  const topic =
    r.topic && r.topic.toLowerCase() !== r.subject.toLowerCase()
      ? `, ${r.topic.toLowerCase()}`
      : '';
  const marks = r.marks ? `, ${plural(r.marks, 'mark')}` : '';
  return `${r.subject}${topic}. ${r.type}${marks}.`;
}

export function attemptLine(r: DebriefReattempt): string {
  if (r.outcome === 'skipped') return `Skipped. Key ${answerText(r.key)}.`;
  const sure = r.confidence ? ` ${capital(r.confidence)} confidence.` : '';
  if (r.outcome === 'right') return `Your answer ${answerText(r.selected)}, right.${sure}`;
  return `Your answer ${answerText(r.selected)}, key ${answerText(r.key)}.${sure}`;
}

export const confidenceSentence = (value: DebriefConfidence | null) =>
  value ? ` ${capital(value)} confidence.` : '';

/** "Theory of Computation practice set" or "… exam". */
export const testName = (t: DebriefTestSummary) =>
  `${t.subject} ${t.mode === 'exam' ? 'exam' : 'practice set'}`;

/** "Regular expression, finite automata" from the test's topics, or null for all topics. */
export const testTopics = (t: DebriefTestSummary) =>
  t.topics.length > 0 ? capital(t.topics.join(', ')) : null;

/** Where a finished test's walkthroughs live. */
export const debriefTestPath = (testId: string, questionUid?: string) =>
  `/reattempts/debrief/tests/${encodeURIComponent(testId)}${
    questionUid ? `/${encodeURIComponent(questionUid)}` : ''
  }`;

/** Where the debrief lives in the app. */
export const debriefPath = (day?: string, questionUid?: string) =>
  questionUid
    ? `/reattempts/debrief/${day}/${encodeURIComponent(questionUid)}`
    : day
      ? `/reattempts/debrief/${day}`
      : '/reattempts/debrief';
