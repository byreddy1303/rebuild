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
  reattempt_id: string;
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
  explanation: string;
  checked_by: string;
}

export interface SimilarQuestion {
  id: string;
  position: number;
  type: DebriefType;
  kind: 'recognition' | 'application' | 'boundary';
  prompt: string;
  choices: string[] | null;
  unit: string | null;
  added_at: string;
  result: SimilarResult | null;
}

export interface Walkthrough {
  question_uid: string;
  title: string;
  question_text: string | null;
  basics: { name: string; body: string }[];
  build_up: string;
  steps: string[];
  answer: string;
  likely_slip: { your_answer: string; hypothesis: string } | null;
  remember: string[];
  provenance: string;
  created_at: string;
  updated_at: string;
  similar: SimilarQuestion[];
  feeling: DebriefFeeling | null;
}

export interface DebriefQuestion {
  day: string;
  reattempt: DebriefReattempt;
  /** Every re-attempt of this question, newest first. */
  history: DebriefReattempt[];
  walkthrough: Walkthrough | null;
  walkthrough_state: WalkthroughState;
  next_check_at: string | null;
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
    [...keys.all, 'question', questionUid, day ?? ''] as const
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

export function useDebriefQuestion(questionUid: string, day?: string) {
  return useQuery({
    queryKey: keys.question(questionUid, day),
    queryFn: () => debriefApi.question(questionUid, day),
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
export function daySentence(c: DebriefCounts, isToday: boolean): string {
  if (c.questions === 0)
    return isToday ? 'No re-attempts yet today.' : 'No re-attempts on this day.';
  const parts = [`${none(c.wrong)} wrong`];
  if (c.skipped > 0) parts.push(`${c.skipped} skipped`);
  parts.push(`${none(c.right)} right`);
  let text = `${plural(c.questions, 're-attempt')}: ${parts.join(', ')}.`;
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

/** Where the debrief lives in the app. */
export const debriefPath = (day?: string, questionUid?: string) =>
  questionUid
    ? `/reattempts/debrief/${day}/${encodeURIComponent(questionUid)}`
    : day
      ? `/reattempts/debrief/${day}`
      : '/reattempts/debrief';
