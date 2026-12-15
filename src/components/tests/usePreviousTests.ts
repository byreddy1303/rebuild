import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { db } from '@/lib/db';
import { useLiveQuery } from '@/lib/db-hooks';
import { apiRequest } from '@/lib/fastapi-client';
import {
  previousTestsFromExams,
  previousTestsFromImports,
  previousTestsFromLoggedMocks,
  previousTestsFromPracticeSets,
  sortPreviousTests,
  type PreviousTest,
  type PyqLabels
} from '@/lib/previous-tests';
import { loadPyqManifest } from '@/lib/pyq';
import type { TestAnalysisList, TestAnalysisSummary } from '@/lib/test-analysis';
import { loadTestSeriesIndex, type TestSeriesKind } from '@/lib/test-series';
import { useSyncStatusStore } from '@/stores/sync-status';

async function loadAllTestAnalyses(signal: AbortSignal): Promise<TestAnalysisSummary[]> {
  const items: TestAnalysisSummary[] = [];
  let cursor: string | null = null;
  // A learner has tens of saved reviews, not thousands; stop well before a runaway loop.
  for (let page = 0; page < 20; page += 1) {
    const query: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
    const result: TestAnalysisList = await apiRequest<TestAnalysisList>(
      `/v1/test-analyses?limit=100${query}`,
      { signal }
    );
    items.push(...result.items);
    if (!result.next_cursor) break;
    cursor = result.next_cursor;
  }
  return items;
}

export interface PreviousTestsState {
  /** Newest first. Null until the in-app records have loaded. */
  tests: PreviousTest[] | null;
  /** Imported reviews are still loading; the rest may already be shown. */
  importsPending: boolean;
  /** Imported reviews could not load; exams taken here still show. */
  importsError: string | null;
  retryImports: () => void;
}

/** Every finished test: exams and practice sets taken here, imported reviews, logged scores. */
export function usePreviousTests(): PreviousTestsState {
  const { userId, profile } = useAuth();
  const timeZone = profile?.timezone ?? 'Asia/Kolkata';
  const [analyses, setAnalyses] = useState<TestAnalysisSummary[] | null>(null);
  const [importsError, setImportsError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [seriesKinds, setSeriesKinds] = useState<Map<string, TestSeriesKind>>(() => new Map());
  const [pyqLabels, setPyqLabels] = useState<PyqLabels>({});
  // Until the first download of saved records finishes, a test would look unrecorded.
  const firstLoad = useSyncStatusStore((state) => state.syncing && state.lastSyncedAt === null);

  const records = useLiveQuery(
    async () => {
      if (!userId) return null;
      const [sessions, attempts, logSessions, questions, mocks] = await Promise.all([
        db.pyq_sessions.where('user_id').equals(userId).toArray(),
        db.pyq_attempts.where('user_id').equals(userId).toArray(),
        db.sessions.where('user_id').equals(userId).toArray(),
        db.questions.where('user_id').equals(userId).toArray(),
        db.mock_tests.where('user_id').equals(userId).toArray()
      ]);
      return { sessions, attempts, logSessions, questions, mocks };
    },
    [userId],
    null
  );

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    setImportsError(null);
    loadAllTestAnalyses(controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setAnalyses(items);
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        setImportsError(
          cause instanceof Error ? cause.message : 'Imported test reviews could not load.'
        );
      });
    return () => controller.abort();
  }, [userId, retry]);

  useEffect(() => {
    let active = true;
    // Only used to sort coaching tests into topic, subject and full mocks.
    loadTestSeriesIndex()
      .then((index) => {
        if (active) setSeriesKinds(new Map(index.tests.map((test) => [test.key, test.kind])));
      })
      .catch(() => undefined);
    // Subject and topic names for practice-set titles; saved questions cover most of them.
    loadPyqManifest()
      .then((manifest) => {
        if (!active) return;
        const subjects = new Map<string, string>();
        const topics = new Map<string, string>();
        const books = new Map<string, string>();
        for (const book of manifest.books) {
          books.set(book.slug, book.shortLabel || book.label);
          for (const subject of book.subjects) {
            if (!subjects.has(subject.slug)) subjects.set(subject.slug, subject.label);
            for (const topic of subject.topics) {
              if (!topics.has(topic.slug)) topics.set(topic.slug, topic.label);
            }
          }
        }
        setPyqLabels({ subjects, topics, books });
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const tests = useMemo(() => {
    if (!records || firstLoad) return null;
    const exams = previousTestsFromExams(records.sessions, records.attempts, {
      timeZone,
      seriesKinds
    });
    const practice = previousTestsFromPracticeSets(records.sessions, records.attempts, {
      timeZone,
      labels: pyqLabels
    });
    const imported = analyses
      ? previousTestsFromImports(analyses, records.logSessions, records.questions, records.mocks)
      : [];
    const logged = previousTestsFromLoggedMocks(records.mocks);
    return sortPreviousTests([...exams, ...practice, ...imported, ...logged], 'newest');
  }, [analyses, firstLoad, pyqLabels, records, seriesKinds, timeZone]);

  return {
    tests,
    importsPending: analyses === null && importsError === null,
    importsError,
    retryImports: () => setRetry((value) => value + 1)
  };
}
