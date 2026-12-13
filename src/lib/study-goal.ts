import { useEffect, useState } from 'react';
import { apiRequest } from '@/lib/fastapi-client';
import { subscribeDb, type SyncedTableName } from '@/lib/db';
import { LEARNING_UPDATED_EVENT } from '@/lib/local-learning-engine';

/** The dated PYQ goal kept by the local app (`/v1/study-goal`). */
export interface StudyGoalSet {
  label: string;
  mode: 'practice' | 'exam';
  /** Passes 2 and 3 work paper by paper; pass 1 sets have no paper. */
  paper: string | null;
  question_uids: string[];
  subjects: string[];
  topics: string[];
  minutes: number;
}

export interface StudyGoalMock {
  paper_id: string;
  label: string;
  on: string;
  due: boolean;
}

export interface StudyGoalPass {
  pass: number;
  done: number;
  total: number;
  starts_on: string;
  due_on: string;
  gained_today: number;
}

export interface StudyGoalTopic {
  subject: string;
  topic: string;
  why: string;
  basis: 'your-reasons' | 'numbers' | 'assistant-hypothesis';
}

export interface StudyGoalReview {
  day: string;
  covers: string;
  summary: string;
  topics: StudyGoalTopic[];
  question_uids: string[];
  question_uids_left: string[];
  question_note: string;
  written_at: string;
}

export interface StudyGoalDaySummary {
  day: string;
  answered: number;
  questions: number;
  correct: number;
  wrong: number;
  guessed_right: number;
  unsure_right: number;
  slow_right: number;
  skipped: number;
  minutes: number;
  median_seconds: number | null;
}

export interface StudyGoalNumbersTopic {
  subject: string;
  topic: string;
  answered: number;
  wrong: number;
  guessed_right: number;
  unsure_right: number;
  slow_right: number;
  reasons: Record<string, number>;
}

export interface StudyGoalStatus {
  goal: {
    title: string;
    starts_on: string;
    ends_on: string;
    from_year: number;
    to_year: number;
    passes: number;
    total: number;
    papers: number;
    excluded_subjects: string[];
    excluded_topics: string[];
    review_time: string;
  };
  today: string;
  days_left: number;
  state: 'not-started' | 'active' | 'finished' | 'overdue';
  working_pass: number | null;
  passes: StudyGoalPass[];
  pace: {
    pass: number;
    gap: number;
    days: number;
    state: 'ahead' | 'on-pace' | 'behind';
    per_day: number;
  } | null;
  today_progress: {
    pass: number;
    target: number;
    gained: number;
    answered: number;
    other_passes: number;
    focus: {
      kind: 'subjects' | 'mock' | 'papers' | 'catch-up';
      style: 'learn' | 'recall' | 'speed';
      subjects: string[];
      mock: { paper_id: string; label: string; sealed: boolean } | null;
    } | null;
  } | null;
  held_for_exam: boolean;
  next: { main: StudyGoalSet | null; aptitude: StudyGoalSet | null; mocks: StudyGoalMock[] } | null;
  retry: string[];
  topics: StudyGoalNumbersTopic[];
  yesterday: StudyGoalDaySummary | null;
  review: StudyGoalReview | null;
}

export type StudyGoalResponse = { goal: null } | StudyGoalStatus;

export function hasStudyGoal(value: StudyGoalResponse | null): value is StudyGoalStatus {
  return Boolean(value && value.goal);
}

/** A Practice link that opens exactly these questions, laid out newest year first. */
export function studyGoalSetHref(
  goal: Pick<StudyGoalStatus['goal'], 'from_year' | 'to_year'>,
  questionUids: readonly string[],
  options: { mode?: 'practice' | 'exam'; seed: string }
): string {
  const params = new URLSearchParams({
    preset: 'custom',
    cohort: 'exact-uid',
    subjectSlug: 'all',
    topic: 'all',
    fromYear: String(goal.from_year),
    toYear: String(goal.to_year),
    type: 'all',
    order: 'newest',
    count: 'all',
    history: 'all',
    mode: options.mode ?? 'practice',
    protectSealed: '1',
    seed: options.seed,
    questionUids: questionUids.join(',')
  });
  return `/pyq?${params.toString()}`;
}

const GOAL_TABLES: readonly SyncedTableName[] = ['pyq_attempts', 'pyq_sessions', 'questions'];
const GOAL_EVENTS = [LEARNING_UPDATED_EVENT, 'rebuild:workspace-changed', 'focus'];

/** The goal's live status, refreshed whenever answers are saved or the window comes back. */
export function useStudyGoal(enabled: boolean) {
  const [status, setStatus] = useState<StudyGoalResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let controller: AbortController | null = null;
    let debounce: ReturnType<typeof setTimeout>;
    const load = async () => {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const value = await apiRequest<StudyGoalResponse>('/v1/study-goal', {
          signal: request.signal
        });
        if (!active || request.signal.aborted) return;
        setStatus(value);
        setError(null);
      } catch (reason) {
        if (!active || request.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : 'The goal could not load.');
      }
    };
    const refresh = () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => void load(), 400);
    };
    const visible = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    void load();
    const unsubscribe = subscribeDb(refresh, GOAL_TABLES);
    for (const event of GOAL_EVENTS) window.addEventListener(event, refresh);
    document.addEventListener('visibilitychange', visible);
    // The day changes at midnight and the morning review lands at 9:00 without any local edit.
    const tick = setInterval(refresh, 5 * 60_000);
    return () => {
      active = false;
      controller?.abort();
      clearTimeout(debounce);
      clearInterval(tick);
      unsubscribe();
      for (const event of GOAL_EVENTS) window.removeEventListener(event, refresh);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [enabled, retry]);

  return { status, error, retry: () => setRetry((value) => value + 1) };
}
