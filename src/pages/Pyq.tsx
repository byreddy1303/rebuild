import { backendConfig } from '@/lib/backend-config';
import { prepareLocalLearningActivity } from '@/lib/local-learning-engine';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import '@/workflow-surfaces.css';
import '@/components/pyq/pyq-library.css';
import {
  PyqLibraryTabs,
  PyqSessionShelf,
  PyqTestSeriesLibrary,
  type PyqLibraryTab
} from '@/components/pyq/PyqLibrary';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from '@/lib/db-hooks';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bookmark,
  BookOpenCheck,
  Check,
  CheckCircle2,
  Clock3,
  ExternalLink,
  FileQuestion,
  LockKeyhole,
  Pause,
  Route,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Shuffle,
  SlidersHorizontal,
  XCircle
} from 'lucide-react';
import type {
  MarkDecision,
  Outcome,
  PyqAttemptRow,
  PyqExamConfidence,
  PyqHistoryFilter,
  PyqSelectedAnswer,
  PyqSessionConfig,
  PyqSessionRow,
  QuestionRow,
  SessionRow
} from '@/types';
import type { SourceDraft } from '@/components/tags/sourceDraft';
import type { TagDraft } from '@/components/tags/TagFlow';
import PageHeader from '@/components/layout/PageHeader';
import ScientificCalculator, { CalculatorTrigger } from '@/components/shared/ScientificCalculator';
import PyqExamWorkspace from '@/components/pyq/PyqExamWorkspace';
import { loadTestSeriesPaper, testSeriesSessionInfo } from '@/lib/test-series';
import { pyqExamSectionSummaries } from '@/lib/pyq-exam-screen';
import PyqPracticeViewControl from '@/components/pyq/PyqPracticeViewControl';
import PyqPracticeSheet from '@/components/pyq/PyqPracticeSheet';
import PyqPracticeAnswer from '@/components/pyq/PyqPracticeAnswer';
import { pyqPracticeChoices, pyqPracticeQuestionStem } from '@/components/pyq/pyqPracticeQuestion';
import PyqImprovementInsights from '@/components/pyq/PyqImprovementInsights';
import PyqEvidenceLedger from '@/components/pyq/PyqEvidenceLedger';
import PyqRecommendedSetup, {
  PyqRecommendationOptions
} from '@/components/pyq/PyqRecommendedSetup';
import PyqQuestionContent from '@/components/pyq/PyqQuestionContent';
import PyqSessionHistory from '@/components/pyq/PyqSessionHistory';
import PyqConversationHistory from '@/components/pyq/PyqConversationHistory';
import QuestionAttemptTimeline from '@/components/pyq/QuestionAttemptTimeline';
import PracticeWrapUp from '@/components/practice/PracticeWrapUp';
import QuickPracticeSignals from '@/components/practice/QuickPracticeSignals';
import QuickDiagnosis from '@/components/practice/QuickDiagnosis';
import { needsQuickDiagnosis, type QuickDiagnosisResult } from '@/lib/quick-diagnosis';
import PendingDiagnoses from '@/components/practice/PendingDiagnoses';
import RecoveryCreditNote from '@/components/practice/RecoveryCreditNote';
import SimilarQuestionOffer from '@/components/practice/SimilarQuestionOffer';
import {
  PracticeFocusHeader,
  PracticeFocusQuestion,
  type FocusDot
} from '@/components/pyq/PracticeFocus';
import { useUiStore } from '@/stores/ui';
import FastAnswerCheck from '@/components/practice/FastAnswerCheck';
import { fastAnswerInputs, needsFastAnswerCheck, type FastAnswer } from '@/lib/fast-answer';
import { similarUnseenQuestion } from '@/lib/similar-question';
import ThinkingReviewDrawer, { type DebriefContext } from '@/components/pyq/ThinkingReviewDrawer';
import MemoryPracticeResult from '@/components/memory/MemoryPracticeResult';
import MemoryPracticeStart from '@/components/memory/MemoryPracticeStart';
import { attachMemoryRepairSession, loadMemoryQuestions } from '@/lib/study-memory-practice';
import { getMemoryEntry } from '@/lib/study-memory';
import { apiRequest } from '@/lib/fastapi-client';
import { simulateSkippingGuesses, thirdsToMarks } from '@/lib/negative-marking';
import TagFlow from '@/components/tags/TagFlow';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { Dialog } from '@/components/ui/Dialog';
import { db, hydrateTables } from '@/lib/db';
import { useAuth } from '@/hooks/useAuth';
import { useTimer } from '@/hooks/useTimer';
import { writeLocal, writeLocalBatch } from '@/lib/sync';
import { createReattemptRow, needsReattempt, scheduleReattempt } from '@/lib/reattempt';
import { apiConfigured } from '@/lib/api-client';
import { reconcileQuestionPattern } from '@/lib/patterns';
import { targetTimeSecForMarks } from '@/lib/constants';
import {
  answerFreePyqImageUrl,
  firstPyqImage,
  formatPyqAnswer,
  inferPyqBookSlug,
  isPyqAutoGradable,
  pyqMarksLabel,
  inferPyqDirectOutcome,
  pyqQuestionSnapshotDataUrl,
  resolvePyqJournalImageUrl,
  loadPyqManifest,
  loadPyqQuestions,
  matchesPyqBookScope,
  matchesPyqTopicScope,
  pyqPlainText,
  pyqSourceRef,
  type PyqManifest,
  type PyqQuestion
} from '@/lib/pyq';
import {
  formatPyqAttemptKey,
  pyqAttemptGradingNote,
  abandonPyqSession,
  advancePyqSessionProgress,
  completePyqSession,
  endPausedPyqPracticeSession,
  createPyqAttemptRow,
  aggregatePyqAttemptScores,
  createPyqSessionRow,
  nextPyqAttemptNumber,
  getPyqPracticeDraft,
  navigatePyqPracticeQuestion,
  pausePyqPracticeSession,
  pausePyqSession,
  pyqAttemptScorePresentation,
  pyqJournalQuestionId,
  pyqPracticeSessionRow,
  pyqPracticeSubject,
  startPyqSessionQuestion
} from '@/lib/pyq-session';
import { reconcilePyqPracticeSessions } from '@/lib/sessions';
import { capturePyqSnapshot } from '@/lib/pyq-capture';
import { uniquePyqPracticeQuestions } from '@/lib/pyq-integrity';
import { isCoreSetupOnlyUsername } from '@/lib/core-only';
import { cn, plural, secondsToClock, todayISOInTimeZone, uuid } from '@/lib/utils';
import { analyzedAttemptIds, filterPyqByHistory, PYQ_HISTORY_OPTIONS } from '@/lib/pyq-history';
import { attachPlannerPyqSession, reconcilePlannerExecutions } from '@/lib/planner-execution';
import { loadDayPlan } from '@/lib/planner-storage';
import { queuePlannerCloudWrite } from '@/lib/planner-cloud';
import {
  checkpointPyqExamSession,
  createPyqExamConfig,
  finalizePyqExam,
  isPyqExamAnswerPresent,
  pausePyqExamSession,
  pyqExamPaletteCounts,
  pyqExamRemainingSeconds,
  resumePyqExamSession,
  setPyqExamConfidence,
  setPyqExamResponse,
  setPyqExamReviewMark
} from '@/lib/pyq-exam';
import {
  derivePyqBenchmarkPaperManifests,
  pyqBenchmarkPaperExposure,
  type PyqBenchmarkPaper,
  type PyqBenchmarkPaperManifest
} from '@/lib/pyq-benchmark';
import { mockTestFromFinalizedPyqExam } from '@/lib/pyq-mock-evidence';
import { buildPyqSessionSummary } from '@/lib/pyq-summary';
import {
  captureWeakPyqAttempt,
  markLearningAnalysisCompleted,
  needsRecoveryCapture,
  type PracticeCredit
} from '@/lib/learning-recovery';
import {
  recommendPyqSelection,
  type PyqRecommendationCohort,
  type PyqRecommendationPriorityEvidence,
  type RecommendedPyqSelection
} from '@/lib/pyq-recommended-selection';
import {
  usePyqPreferencesStore,
  type PyqPresetPreference,
  type PyqSavedPrescription
} from '@/stores/pyq-preferences';
import { buildPyqEvidenceInsights, type PyqEvidenceInsights } from '@/lib/pyq-evidence-insights';
import {
  PYQ_PRACTICE_ORDER_OPTIONS,
  arrangePyqPracticeQuestions,
  latestPyqAttemptTimes,
  pickPyqPracticeQuestions,
  pyqPracticeOrder,
  type PyqPracticeOrder
} from '@/lib/pyq-practice-order';

type CountChoice = '5' | '10' | '15' | '25' | '50' | 'all';
type TypeFilter = PyqSessionConfig['type'];
type AttemptConfig = PyqSessionConfig & { bookSlug?: string };

const RECOMMENDATION_PRESETS: readonly PyqPresetPreference[] = [
  'custom',
  'learn',
  'diagnose',
  'repair',
  'speed',
  'transfer',
  'mixed-gate',
  'full-paper'
];
const RECOMMENDATION_COHORTS: readonly PyqRecommendationCohort[] = [
  'all',
  'unseen',
  'wrong',
  'high-confidence-wrong',
  'guessed-correct',
  'slow-correct',
  'due',
  'transfer',
  'exact-uid'
];

// Accounts previewed as "core-only": they never see the Recommended set
// controls and every visit starts from the GATE CSE core catalogue (all
// subjects, all topics). See the allow-list in lib/core-only.
function recommendedPresetParam(value: string | null): PyqPresetPreference | null {
  return RECOMMENDATION_PRESETS.includes(value as PyqPresetPreference)
    ? (value as PyqPresetPreference)
    : null;
}

function recommendationCohortParam(value: string | null): PyqRecommendationCohort | null {
  return RECOMMENDATION_COHORTS.includes(value as PyqRecommendationCohort)
    ? (value as PyqRecommendationCohort)
    : null;
}

function countForRecommendation(config: AttemptConfig): number | 'all' {
  return config.count === 'all' ? 'all' : Number(config.count);
}

function recommendationConfig(
  preset: PyqPresetPreference,
  current: AttemptConfig,
  manifest: PyqManifest
): AttemptConfig {
  const common: AttemptConfig = {
    ...current,
    recommendationPreset: preset,
    examState: undefined,
    practiceDraft: undefined,
    practiceDrafts: undefined
  };
  if (preset === 'custom') {
    const coreBook = manifest.books.find((book) => book.slug === 'gate-cse');
    return {
      ...common,
      bookSlug: 'gate-cse',
      fromYear: coreBook?.firstYear ?? 1990,
      toYear: coreBook?.lastYear ?? 2026,
      count: current.examKind === 'full-paper' ? '10' : current.count,
      examKind: current.mode === 'exam' ? 'timed-set' : undefined,
      benchmarkPaperId: undefined
    };
  }
  if (preset === 'full-paper') {
    const listed = manifest.benchmarkPapers.find(
      (candidate) => candidate.id === current.benchmarkPaperId
    );
    // A paper derived from the bank is not in the manifest's reserve list; keep the choice.
    const paper =
      listed ??
      (current.benchmarkPaperId
        ? {
            id: current.benchmarkPaperId,
            bookSlug: 'gate-cse' as const,
            year: current.fromYear,
            set: null
          }
        : (manifest.benchmarkPapers.find(
            (candidate) => pyqBenchmarkPaperExposure(candidate, []).sealed
          ) ?? manifest.benchmarkPapers[0]));
    return {
      ...common,
      mode: 'exam',
      examKind: 'full-paper',
      benchmarkPaperId: paper?.id,
      bookSlug: paper?.bookSlug ?? manifest.defaultBookSlug,
      subjectSlug: 'all',
      subjectSlugs: undefined,
      topicSlug: 'all',
      fromYear: paper?.year ?? manifest.firstYear,
      toYear: paper?.year ?? manifest.lastYear,
      type: 'all',
      history: 'all',
      order: 'oldest',
      count: 'all'
    };
  }
  const count = current.examKind === 'full-paper' ? '10' : current.count;
  return {
    ...common,
    mode: current.mode ?? 'practice',
    examKind: current.mode === 'exam' ? 'timed-set' : undefined,
    benchmarkPaperId: undefined,
    bookSlug: 'gate-cse',
    subjectSlug: preset === 'diagnose' || preset === 'mixed-gate' ? 'all' : current.subjectSlug,
    subjectSlugs:
      preset === 'diagnose' || preset === 'mixed-gate' ? undefined : current.subjectSlugs,
    topicSlug: preset === 'diagnose' || preset === 'mixed-gate' ? 'all' : current.topicSlug,
    history:
      preset === 'learn'
        ? 'unseen'
        : preset === 'speed'
          ? 'slow'
          : preset === 'repair'
            ? 'incorrect'
            : 'all',
    order: 'newest',
    count
  };
}

function commaSeparatedQuestionUids(searchParams: URLSearchParams): string[] {
  const raw =
    searchParams.get('questionUids') ??
    searchParams.get('question_uids') ??
    searchParams.get('uids') ??
    '';
  return [
    ...new Set(
      raw
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
    )
  ];
}

function pauseStoredPyqSession(session: PyqSessionRow): PyqSessionRow {
  if (session.config.mode === 'exam') return pausePyqExamSession(session);
  if (!session.current_question_uid) return pausePyqSession(session);
  const savedDraft = getPyqPracticeDraft(session, session.current_question_uid);
  if (!savedDraft && session.completed_question_uids.includes(session.current_question_uid)) {
    return pausePyqSession(session);
  }
  return pausePyqPracticeSession(session, {
    questionUid: session.current_question_uid,
    selectedAnswer:
      savedDraft?.question_uid === session.current_question_uid ? savedDraft.selected_answer : null,
    markDecision:
      savedDraft?.question_uid === session.current_question_uid ? savedDraft.mark_decision : null,
    confidence:
      savedDraft?.question_uid === session.current_question_uid ? savedDraft.confidence : null
  });
}

function latestQuestionAttempt(
  attempts: PyqAttemptRow[],
  questionUid: string
): PyqAttemptRow | null {
  for (let index = attempts.length - 1; index >= 0; index -= 1) {
    if (attempts[index].question_uid === questionUid) return attempts[index];
  }
  return null;
}

function pyqAttemptBookSlug(attempt: PyqAttemptRow): string {
  const snapshot = attempt.question_snapshot as
    (NonNullable<PyqAttemptRow['question_snapshot']> & { book_slug?: string }) | null;
  return snapshot?.book_slug ?? inferPyqBookSlug(snapshot?.paper_label ?? 'GATE CSE');
}

function answerInputType(question: PyqQuestion): 'MCQ' | 'MSQ' | 'NAT' {
  if (question.type === 'MSQ' || question.type === 'NAT') return question.type;
  return 'MCQ';
}

function answerText(question: PyqQuestion): string {
  const formatted = formatPyqAnswer(question);
  return question.answerStatus === 'available' ? `Answer key: ${formatted}` : formatted;
}

function sourceDraft(question: PyqQuestion, screenshot: string | null): SourceDraft {
  const format = ['MCQ', 'MSQ', 'NAT'].includes(question.type)
    ? (question.type as 'MCQ' | 'MSQ' | 'NAT')
    : null;
  return {
    subject: question.subject,
    subtopic: question.topic,
    kind: 'pyq',
    year: question.year,
    set: question.set === 1 || question.set === 2 ? question.set : null,
    questionNumber: question.number,
    marks: question.marks,
    format,
    questionText: pyqPlainText(question.html),
    answerText: answerText(question),
    imageDataUrl: screenshot ?? firstPyqImage(question.html)
  };
}

let fullPaperCache: {
  bankVersion: string;
  promise: Promise<PyqBenchmarkPaperManifest[]>;
} | null = null;

/**
 * Every complete, fully scorable GATE CSE paper in the bank (65 questions, 100 marks).
 * The manifest lists only the sealed reserve; older papers are derived from the bank.
 */
function loadFullPapers(manifest: PyqManifest): Promise<PyqBenchmarkPaperManifest[]> {
  if (fullPaperCache?.bankVersion === manifest.bankVersion) return fullPaperCache.promise;
  const book = manifest.books.find((candidate) => candidate.slug === 'gate-cse');
  const promise = book
    ? loadPyqQuestions(book.subjects, manifest.bankVersion).then((rows) => {
        const byId = new Map(
          derivePyqBenchmarkPaperManifests(rows).map((paper) => [paper.id, paper])
        );
        for (const paper of manifest.benchmarkPapers) byId.set(paper.id, paper);
        return [...byId.values()];
      })
    : Promise.resolve(manifest.benchmarkPapers);
  fullPaperCache = { bankVersion: manifest.bankVersion, promise };
  promise.catch(() => {
    fullPaperCache = null;
  });
  return promise;
}

/** Older unseen papers first, so the newest sets stay fresh for the final weeks. */
function suggestedFullPaper(
  papers: readonly PyqBenchmarkPaper[],
  reservedIds: ReadonlySet<string>
): PyqBenchmarkPaper | null {
  const open = papers
    .filter((paper) => paper.sealed && !reservedIds.has(paper.id))
    .slice()
    .sort((left, right) => left.year - right.year || (left.set ?? 0) - (right.set ?? 0));
  // Papers from 2014 on carry numerical-answer questions, so they feel like the real exam.
  return (
    open.find((paper) => paper.year >= 2014) ??
    open[0] ??
    papers.find((paper) => paper.sealed) ??
    papers[0] ??
    null
  );
}

function benchmarkFreshnessLabel(paper: PyqBenchmarkPaper): string {
  if (paper.freshness === 'unseen') return 'Sealed · unseen';
  if (paper.freshness === 'repeated') return 'Fully exposed';
  return `${paper.priorExposureCount} of ${paper.questionCount} seen`;
}

function FullPaperSetup({
  papers,
  reservedIds,
  selectedPaperId,
  closedBookConfirmed,
  loading,
  error,
  onSelectPaper,
  onClosedBookConfirmed,
  onStart
}: {
  papers: PyqBenchmarkPaper[];
  reservedIds: ReadonlySet<string>;
  selectedPaperId: string | null;
  closedBookConfirmed: boolean;
  loading: boolean;
  error: string | null;
  onSelectPaper: (paper: PyqBenchmarkPaper) => void;
  onClosedBookConfirmed: (confirmed: boolean) => void;
  onStart: () => void;
}) {
  const selectedPaper = papers.find((paper) => paper.id === selectedPaperId) ?? null;
  const canQualify = selectedPaper?.sealed === true && closedBookConfirmed;
  const byExamOrder = (left: PyqBenchmarkPaper, right: PyqBenchmarkPaper) =>
    left.year - right.year || (left.set ?? 0) - (right.set ?? 0);
  const openPapers = papers.filter((paper) => !reservedIds.has(paper.id)).sort(byExamOrder);
  const reservedPapers = papers.filter((paper) => reservedIds.has(paper.id)).sort(byExamOrder);
  const unseenCount = openPapers.filter((paper) => paper.sealed).length;
  const paperButton = (paper: PyqBenchmarkPaper) => {
    const selected = paper.id === selectedPaperId;
    return (
      <button
        key={paper.id}
        type="button"
        aria-pressed={selected}
        onClick={() => onSelectPaper(paper)}
        className={cn(
          'flex min-h-[78px] flex-col justify-between gap-2 rounded border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-guess-faint',
          selected
            ? 'border-ink-violet/55 bg-guess-faint shadow-card'
            : 'border-border bg-bg-raised hover:border-border-hover'
        )}
      >
        <span className="flex items-start justify-between gap-2">
          <span className="font-display text-[14.5px] font-bold leading-snug text-text">
            {paper.paperLabel.replace(/^GATE CSE /, '')}
          </span>
          {paper.sealed ? (
            <ShieldCheck size={16} className="shrink-0 text-success" aria-hidden="true" />
          ) : (
            <ShieldAlert size={16} className="shrink-0 text-warn" aria-hidden="true" />
          )}
        </span>
        <span className="text-[11px] leading-snug text-text-muted">
          {paper.sealed
            ? 'Unseen · counts as a qualified mock'
            : `${benchmarkFreshnessLabel(paper)} · supporting`}
        </span>
      </button>
    );
  };

  return (
    <Card className="overflow-hidden border-ink-violet/25">
      <div className="border-b border-border bg-guess-faint/55 p-4 sm:p-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="u-label text-ink-violet">Step 2 · Select an official paper</p>
            <h2 className="mt-1 font-display text-[20px] font-bold tracking-tight text-text">
              {papers.length} complete GATE CSE {papers.length === 1 ? 'paper' : 'papers'}
            </h2>
            <p className="mt-1 max-w-2xl text-[12.5px] leading-relaxed text-text-muted">
              Each opens in official order with one 180-minute countdown, and keys stay hidden until
              final submission. {unseenCount} are still unseen. Start with older papers and keep the
              newest sets for the last weeks.
            </p>
          </div>
          <div className="grid shrink-0 grid-cols-3 gap-px overflow-hidden rounded border border-ink-violet/20 bg-ink-violet/20 text-center">
            {[
              ['65', 'questions'],
              ['100', 'marks'],
              ['180', 'minutes']
            ].map(([value, label]) => (
              <div key={label} className="min-w-[68px] bg-bg-raised px-2 py-2">
                <p className="u-num text-[17px] font-bold text-text">{value}</p>
                <p className="text-[9px] uppercase tracking-wide text-text-faint">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <CardBody className="flex flex-col gap-5 p-4 sm:p-5">
        {papers.length === 0 ? (
          <div className="rounded border border-warn/30 bg-warn-faint p-4">
            <p className="text-[13px] font-semibold text-text">No qualified paper in this bank</p>
            <p className="mt-1 text-[12px] leading-relaxed text-text-muted">
              A paper appears here only when all 65 questions, all 100 marks, supported answer
              types, and official keys are present.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {openPapers.map(paperButton)}
            </div>
            {reservedPapers.length > 0 ? (
              <div className="flex flex-col gap-2">
                <p className="text-[12px] font-semibold text-text">
                  Keep for the final 10 days{' '}
                  <span className="font-normal text-text-muted">
                    · these never appear in practice sets or re-attempt transfers
                  </span>
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {reservedPapers.map(paperButton)}
                </div>
              </div>
            ) : null}
          </div>
        )}

        <label className="flex cursor-pointer items-start gap-3 rounded border border-border bg-bg-overlay/30 p-3.5">
          <input
            type="checkbox"
            checked={closedBookConfirmed}
            onChange={(event) => onClosedBookConfirmed(event.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-border text-accent focus:ring-accent"
          />
          <span>
            <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-text">
              <LockKeyhole size={14} className="text-ink-violet" /> Closed-book conditions
            </span>
            <span className="mt-1 block text-[11.5px] leading-relaxed text-text-muted">
              I will use no notes, answer keys, search, or outside help. Pausing later is allowed
              for recovery, but it changes this run to supporting evidence.
            </span>
          </span>
        </label>

        <div className="rounded border border-border bg-bg-overlay/20 p-3">
          <p className="flex items-center gap-2 text-[12px] font-semibold text-text">
            {canQualify ? (
              <ShieldCheck size={15} className="text-success" />
            ) : (
              <ShieldAlert size={15} className="text-warn" />
            )}
            {canQualify
              ? 'Eligible to become qualified evidence'
              : 'This start is supporting evidence'}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-text-faint">
            Qualification is decided again at submission from exposure, pause history, visit
            coverage, active time, and exact scoring coverage. A label is never inferred from the
            score alone.
          </p>
        </div>

        {error && (
          <p role="alert" className="text-[12px] text-danger">
            {error}
          </p>
        )}
        <Button
          variant="primary"
          className="w-full sm:self-end sm:w-auto"
          onClick={onStart}
          disabled={loading || !selectedPaper}
        >
          <Clock3 size={17} />
          {loading ? 'Opening official paper…' : 'Start 3-hour full paper'}
        </Button>
      </CardBody>
    </Card>
  );
}

function PracticeSetup({
  manifest,
  attempts,
  activeSession,
  savedSessions,
  completedSessions,
  evidenceInsights,
  config,
  setConfig,
  recommendationPreset,
  showRecommendedSetup,
  isCoreOnly,
  recommendedSelection,
  recommendationLoading,
  recommendationError,
  savedPrescriptions,
  includeReservedBenchmarkQuestions,
  closedBookConfirmed,
  loading,
  error,
  onResume,
  onSave,
  onEndAndSave,
  onEndStale,
  onDiscard,
  onReview,
  onIncludeReservedBenchmarkQuestions,
  onClosedBookConfirmed,
  onRecommendationPreset,
  onRegenerateSeed,
  onSavePrescription,
  onLoadPrescription,
  onDeletePrescription,
  onPracticeEvidenceSubset,
  onAddEvidenceToRecovery,
  onAnalyzeEvidenceFirst,
  onPlanEvidenceRepair,
  onTryEvidenceTransfer,
  onStartTestSeries,
  onStart
}: {
  manifest: PyqManifest;
  attempts: PyqAttemptRow[];
  activeSession: PyqSessionRow | null;
  savedSessions: PyqSessionRow[];
  completedSessions: PyqSessionRow[];
  evidenceInsights: PyqEvidenceInsights;
  config: AttemptConfig;
  setConfig: (next: AttemptConfig) => void;
  recommendationPreset: PyqPresetPreference;
  showRecommendedSetup: boolean;
  isCoreOnly: boolean;
  recommendedSelection: RecommendedPyqSelection | null;
  recommendationLoading: boolean;
  recommendationError: string | null;
  savedPrescriptions: PyqSavedPrescription[];
  includeReservedBenchmarkQuestions: boolean;
  closedBookConfirmed: boolean;
  loading: boolean;
  error: string | null;
  onResume: (session: PyqSessionRow) => void;
  onSave: (session: PyqSessionRow) => void;
  onEndAndSave: (session: PyqSessionRow) => void;
  onEndStale: (sessions: PyqSessionRow[]) => void;
  onDiscard: (session: PyqSessionRow) => void;
  onReview: (session: PyqSessionRow) => void;
  onIncludeReservedBenchmarkQuestions: (included: boolean) => void;
  onClosedBookConfirmed: (confirmed: boolean) => void;
  onRecommendationPreset: (preset: PyqPresetPreference) => void;
  onRegenerateSeed: () => void;
  onSavePrescription: (name: string) => void;
  onLoadPrescription: (prescription: PyqSavedPrescription) => void;
  onDeletePrescription: (id: string) => void;
  onPracticeEvidenceSubset: (questionUids: string[]) => void;
  onAddEvidenceToRecovery: (questionUids: string[]) => void;
  onAnalyzeEvidenceFirst: (questionUid: string) => void;
  onPlanEvidenceRepair: (questionUids: string[]) => void;
  onTryEvidenceTransfer: (questionUids: string[]) => void;
  onStartTestSeries: (bookSlug: string) => void;
  onStart: () => void;
}) {
  const practiceBooks = manifest.practicePolicy
    ? manifest.books.filter((book) => book.sourceClass === 'official-exam')
    : [];
  const selectedBook =
    practiceBooks.find((book) => !isCoreOnly && book.slug === config.bookSlug) ??
    manifest.books.find((book) => book.slug === 'gate-cse');
  const selectedBookSlug = selectedBook?.slug ?? 'gate-cse';
  const catalogSubjects = selectedBook?.subjects ?? manifest.subjects;
  const catalogYears = selectedBook?.years ?? manifest.years;
  const catalogQuestionCount = selectedBook?.count ?? manifest.questionCount;
  const fullPaperSelected = config.mode === 'exam' && config.examKind === 'full-paper';
  const [derivedPapers, setDerivedPapers] = useState<PyqBenchmarkPaperManifest[] | null>(null);
  useEffect(() => {
    if (config.mode !== 'exam') return;
    let live = true;
    void loadFullPapers(manifest)
      .then((papers) => {
        if (live) setDerivedPapers(papers);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [config.mode, manifest]);
  const reservedPaperIds = useMemo(
    () => new Set(manifest.benchmarkPapers.map((paper) => paper.id)),
    [manifest.benchmarkPapers]
  );
  const benchmarkPapers = useMemo(
    () =>
      (derivedPapers ?? manifest.benchmarkPapers).map((paper) => ({
        ...paper,
        ...pyqBenchmarkPaperExposure(paper, attempts)
      })),
    [attempts, derivedPapers, manifest.benchmarkPapers]
  );
  const selectedBenchmarkPaper =
    benchmarkPapers.find((paper) => paper.id === config.benchmarkPaperId) ??
    suggestedFullPaper(benchmarkPapers, reservedPaperIds);
  const sealedBenchmarkCount = benchmarkPapers.filter((paper) => paper.sealed).length;
  const attemptedIds = useMemo(
    () =>
      new Set(
        attempts
          .filter((attempt) => pyqAttemptBookSlug(attempt) === selectedBookSlug)
          .map((attempt) => attempt.question_uid)
      ),
    [attempts, selectedBookSlug]
  );
  const seenBySubject = useMemo(() => {
    const ids = new Map<string, Set<string>>();
    for (const attempt of attempts) {
      if (pyqAttemptBookSlug(attempt) !== selectedBookSlug) continue;
      const subjectSlug =
        attempt.question_snapshot?.subject_slug ??
        manifest.subjects.find((subject) => subject.label === attempt.subject)?.slug ??
        attempt.subject;
      const subjectIds = ids.get(subjectSlug) ?? new Set<string>();
      subjectIds.add(attempt.question_uid);
      ids.set(subjectSlug, subjectIds);
    }
    return new Map([...ids].map(([subject, subjectIds]) => [subject, subjectIds.size]));
  }, [attempts, manifest.subjects, selectedBookSlug]);
  const selectedSubject = catalogSubjects.find((subject) => subject.slug === config.subjectSlug);
  const selectedTopics = selectedSubject?.topics ?? [];
  const selectedTopicSlug = config.topicSlug ?? 'all';
  const [libraryTab, setLibraryTab] = useState<PyqLibraryTab>('pyqs');
  const testBooks = manifest.books.filter(
    (book) => book.sourceClass === 'user-import' && book.playAs !== 'tests'
  );
  const usesRecommendedSet =
    showRecommendedSetup && recommendationPreset !== 'custom' && !fullPaperSelected;
  const recommendationReady =
    !usesRecommendedSet ||
    (!recommendationLoading &&
      !recommendationError &&
      recommendedSelection?.preset.id === recommendationPreset &&
      recommendedSelection.questions.length > 0);
  const recommendationControls = showRecommendedSetup ? (
    <PyqRecommendedSetup
      preset={recommendationPreset}
      selection={recommendedSelection}
      loading={recommendationLoading}
      error={recommendationError}
      onPreset={onRecommendationPreset}
    />
  ) : null;
  const selectedTopicLabels =
    selectedTopicSlug === 'all'
      ? []
      : selectedTopics
          .filter((topic) => selectedTopicSlug.split(',').includes(topic.slug))
          .map((topic) => topic.label);
  const advancedSummary = [
    selectedTopicLabels.length ? selectedTopicLabels.join(', ') : 'All topics',
    `${config.fromYear}–${config.toYear}`,
    config.type === 'all' ? 'All types' : config.type,
    ...(recommendationPreset === 'custom'
      ? [
          PYQ_HISTORY_OPTIONS.find((option) => option.value === (config.history ?? 'all'))?.label,
          {
            unseen: 'Unseen first',
            random: 'Random',
            newest: 'Newest first',
            oldest: 'Oldest first'
          }[config.order]
        ]
      : [])
  ]
    .filter(Boolean)
    .join(' · ');

  function changeMode(mode: 'practice' | 'exam') {
    const leavingPaper = fullPaperSelected || recommendationPreset === 'full-paper';
    const base = leavingPaper ? recommendationConfig('custom', config, manifest) : config;
    if (leavingPaper) onRecommendationPreset('custom');
    setConfig({
      ...base,
      mode,
      examKind: mode === 'exam' ? 'timed-set' : undefined,
      count: mode === 'exam' && base.count === 'all' ? '15' : base.count,
      benchmarkPaperId: undefined,
      examState: undefined,
      practiceDraft: undefined,
      practiceDrafts: undefined
    });
  }
  return (
    <div className="workflow-page pyq-workbench practice-library flex flex-col gap-4">
      <PageHeader
        compact={backendConfig.isLocal}
        title="Practice"
        description="Your questions, your pace. Pick a set and find your focus."
        showMobileMark={false}
      />

      <PyqSessionShelf
        manifest={manifest}
        activeSession={activeSession}
        savedSessions={savedSessions}
        loading={loading}
        onResume={onResume}
        onSave={onSave}
        onEndAndSave={onEndAndSave}
        onEndStale={onEndStale}
        onDiscard={onDiscard}
      />
      {error && (
        <p role="alert" className="practice-library-error">
          {error}
        </p>
      )}
      <PyqLibraryTabs value={libraryTab} onChange={setLibraryTab} />

      <section
        id="practice-panel-series"
        role="tabpanel"
        aria-labelledby="practice-tab-series"
        hidden={libraryTab !== 'series'}
      >
        <PyqTestSeriesLibrary books={testBooks} loading={loading} onStart={onStartTestSeries} />
      </section>

      <section
        id="practice-panel-pyqs"
        role="tabpanel"
        aria-labelledby="practice-tab-pyqs"
        hidden={libraryTab !== 'pyqs'}
        className="practice-library-panel"
      >
        <div className="practice-library-section-title">
          <div>
            <h2>GATE PYQs</h2>
            <p>
              {catalogQuestionCount.toLocaleString()} questions ·{' '}
              {attemptedIds.size.toLocaleString()} seen
            </p>
          </div>
          <span className="practice-library-bank">
            <BookOpenCheck size={15} aria-hidden="true" />
            {selectedBook?.label ?? 'Question bank'}
          </span>
        </div>
        <section className="practice-mode-bar" aria-labelledby="pyq-mode-heading">
          <div className="practice-mode-bar__heading">
            <h2 id="pyq-mode-heading">Choose how you want to work</h2>
            <div className="practice-mode-switch" role="group" aria-label="Session mode">
              <button
                type="button"
                aria-pressed={(config.mode ?? 'practice') === 'practice'}
                onClick={() => changeMode('practice')}
              >
                <BookOpenCheck size={16} aria-hidden="true" />
                Practice mode
              </button>
              <button
                type="button"
                aria-pressed={config.mode === 'exam'}
                onClick={() => changeMode('exam')}
              >
                <Clock3 size={16} aria-hidden="true" />
                Exam mode
              </button>
            </div>
          </div>
          <p>
            {config.mode === 'exam'
              ? 'Timed practice · Answer keys after final submission.'
              : 'Immediate feedback · No overall time limit.'}
          </p>
        </section>

        {config.mode === 'exam' && (
          <div className="practice-exam-formats" role="group" aria-label="Exam format">
            <button
              type="button"
              aria-pressed={(config.examKind ?? 'timed-set') === 'timed-set'}
              onClick={() => changeMode('exam')}
            >
              <span>Timed set</span>
              <small>3 min / question</small>
            </button>
            <button
              type="button"
              aria-pressed={config.examKind === 'full-paper'}
              onClick={() => {
                const paper = selectedBenchmarkPaper;
                onRecommendationPreset('full-paper');
                setConfig({
                  ...config,
                  mode: 'exam',
                  examKind: 'full-paper',
                  benchmarkPaperId: paper?.id,
                  bookSlug: paper?.bookSlug ?? 'gate-cse',
                  subjectSlug: 'all',
                  subjectSlugs: undefined,
                  topicSlug: 'all',
                  fromYear: paper?.year ?? config.fromYear,
                  toYear: paper?.year ?? config.toYear,
                  type: 'all',
                  history: 'all',
                  order: 'oldest',
                  count: 'all'
                });
              }}
            >
              <span>Official full paper</span>
              <small>65Q · 100M · 180m</small>
            </button>
          </div>
        )}

        {fullPaperSelected ? (
          <FullPaperSetup
            papers={benchmarkPapers}
            reservedIds={reservedPaperIds}
            selectedPaperId={selectedBenchmarkPaper?.id ?? null}
            closedBookConfirmed={closedBookConfirmed}
            loading={loading}
            error={null}
            onSelectPaper={(paper) =>
              setConfig({
                ...config,
                benchmarkPaperId: paper.id,
                bookSlug: paper.bookSlug,
                subjectSlug: 'all',
                subjectSlugs: undefined,
                topicSlug: 'all',
                fromYear: paper.year,
                toYear: paper.year,
                type: 'all',
                history: 'all',
                order: 'oldest',
                count: 'all'
              })
            }
            onClosedBookConfirmed={onClosedBookConfirmed}
            onStart={onStart}
          />
        ) : (
          <div className="practice-library-surface practice-builder">
            <div className="practice-builder__body">
              <div className="practice-builder__fields">
                <label>
                  Subject
                  <Select
                    value={config.subjectSlug}
                    onChange={(event) =>
                      setConfig({
                        ...config,
                        subjectSlug: event.target.value,
                        subjectSlugs: undefined,
                        topicSlug: 'all'
                      })
                    }
                  >
                    <option value="all">Mixed subjects</option>
                    {catalogSubjects.map((subject) => (
                      <option key={subject.slug} value={subject.slug}>
                        {subject.label}
                      </option>
                    ))}
                  </Select>
                </label>
                <label>
                  Questions
                  <Select
                    value={config.count}
                    onChange={(event) =>
                      setConfig({ ...config, count: event.target.value as CountChoice })
                    }
                  >
                    {['5', '10', '15', '25', '50'].map((count) => (
                      <option key={count} value={count}>
                        {count}
                      </option>
                    ))}
                    {config.mode !== 'exam' && <option value="all">All matching</option>}
                  </Select>
                </label>
              </div>
              {selectedSubject && (
                <p className="practice-library-muted text-[12px]">
                  {seenBySubject.get(selectedSubject.slug) ?? 0} / {selectedSubject.count} seen in{' '}
                  {selectedSubject.label}
                </p>
              )}
              {recommendationControls}

              <details className="practice-advanced">
                <summary>
                  <span>
                    <SlidersHorizontal size={15} aria-hidden="true" />
                    More settings
                  </span>
                  <small>{advancedSummary}</small>
                </summary>
                {selectedSubject && selectedTopics.length > 1 && (
                  <fieldset className="practice-topic-picker">
                    <legend>
                      Topics <span>Choose one or more</span>
                    </legend>
                    <div>
                      <button
                        type="button"
                        aria-pressed={selectedTopicSlug === 'all'}
                        onClick={() => setConfig({ ...config, topicSlug: 'all' })}
                      >
                        All {selectedSubject.label}
                        <span>{selectedSubject.count}</span>
                      </button>
                      {selectedTopics.map((topic) => {
                        const activeList =
                          selectedTopicSlug === 'all' ? [] : selectedTopicSlug.split(',');
                        const active = activeList.includes(topic.slug);
                        return (
                          <button
                            key={topic.slug}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              const next = active
                                ? activeList.filter((slug) => slug !== topic.slug)
                                : [...activeList, topic.slug];
                              setConfig({
                                ...config,
                                topicSlug: next.length ? next.join(',') : 'all'
                              });
                            }}
                          >
                            {topic.label}
                            <span>{topic.count}</span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                )}
                <div className="practice-builder__fields practice-builder__fields--advanced">
                  {!isCoreOnly && practiceBooks.length > 1 && !usesRecommendedSet ? (
                    <label>
                      Question source
                      <Select
                        value={selectedBookSlug}
                        onChange={(event) => {
                          const book = practiceBooks.find(
                            ({ slug }) => slug === event.target.value
                          );
                          if (!book) return;
                          setConfig({
                            ...config,
                            bookSlug: book.slug,
                            subjectSlug: 'all',
                            subjectSlugs: undefined,
                            topicSlug: 'all',
                            fromYear: book.firstYear,
                            toYear: book.lastYear
                          });
                        }}
                      >
                        {practiceBooks.map((book) => (
                          <option key={book.slug} value={book.slug}>
                            {book.label}
                          </option>
                        ))}
                      </Select>
                    </label>
                  ) : null}
                  <label>
                    From year
                    <Select
                      value={config.fromYear}
                      onChange={(event) =>
                        setConfig({ ...config, fromYear: Number(event.target.value) })
                      }
                    >
                      {catalogYears
                        .slice()
                        .reverse()
                        .map(({ year }) => (
                          <option key={year}>{year}</option>
                        ))}
                    </Select>
                  </label>
                  <label>
                    To year
                    <Select
                      value={config.toYear}
                      onChange={(event) =>
                        setConfig({ ...config, toYear: Number(event.target.value) })
                      }
                    >
                      {catalogYears.map(({ year }) => (
                        <option key={year}>{year}</option>
                      ))}
                    </Select>
                  </label>
                  <label>
                    Question type
                    <Select
                      value={config.type}
                      onChange={(event) =>
                        setConfig({ ...config, type: event.target.value as TypeFilter })
                      }
                    >
                      <option value="all">All types</option>
                      <option value="MCQ">MCQ</option>
                      <option value="MSQ">MSQ</option>
                      <option value="NAT">NAT</option>
                    </Select>
                  </label>
                  {recommendationPreset === 'custom' && (
                    <>
                      <label>
                        Question history
                        <Select
                          value={config.history ?? 'all'}
                          onChange={(event) =>
                            setConfig({
                              ...config,
                              history: event.target.value as PyqHistoryFilter
                            })
                          }
                        >
                          {PYQ_HISTORY_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </Select>
                      </label>
                      <label>
                        Order
                        <Select
                          value={pyqPracticeOrder(config.order)}
                          onChange={(event) =>
                            setConfig({
                              ...config,
                              order: event.target.value as PyqPracticeOrder
                            })
                          }
                        >
                          {PYQ_PRACTICE_ORDER_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </Select>
                      </label>
                    </>
                  )}
                </div>
                {(config.mode ?? 'practice') === 'practice' && (
                  <div className="practice-builder__view">
                    <p>Practice view</p>
                    <PyqPracticeViewControl
                      value={config.practiceView}
                      onChange={(practiceView) => setConfig({ ...config, practiceView })}
                    />
                  </div>
                )}
                {!isCoreOnly && sealedBenchmarkCount > 0 && (
                  <label className="practice-reserve-control">
                    <input
                      type="checkbox"
                      checked={includeReservedBenchmarkQuestions}
                      onChange={(event) =>
                        onIncludeReservedBenchmarkQuestions(event.target.checked)
                      }
                    />
                    <span>
                      Allow sealed benchmark questions in this regular set
                      <small>
                        Off by default. {sealedBenchmarkCount} unseen full-paper reserves stay
                        protected.
                      </small>
                    </span>
                  </label>
                )}
                {showRecommendedSetup && (
                  <PyqRecommendationOptions
                    preset={recommendationPreset}
                    onPreset={onRecommendationPreset}
                    onRegenerate={onRegenerateSeed}
                    savedPrescriptions={savedPrescriptions}
                    onSavePrescription={onSavePrescription}
                    onLoadPrescription={onLoadPrescription}
                    onDeletePrescription={onDeletePrescription}
                  />
                )}
              </details>
            </div>
            <div className="practice-library-launch">
              <div>
                <p>
                  {config.count === 'all'
                    ? 'All matching questions'
                    : `Up to ${config.count} questions`}{' '}
                  · {config.mode === 'exam' ? 'Timed exam' : 'Practice'}
                </p>
                <span>
                  {config.mode === 'exam'
                    ? 'Keys stay hidden until final submission.'
                    : 'Commit an answer to reveal its key.'}
                </span>
              </div>
              <Button
                variant="primary"
                onClick={onStart}
                disabled={loading || !recommendationReady}
              >
                {loading
                  ? 'Opening question bank…'
                  : config.mode === 'exam'
                    ? 'Start timed exam'
                    : 'Start practice set'}
                <ArrowRight size={16} aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </section>

      <section
        id="practice-panel-history"
        role="tabpanel"
        aria-labelledby="practice-tab-history"
        hidden={libraryTab !== 'history'}
        className="practice-library-panel"
      >
        {completedSessions.length > 0 ? (
          <PyqSessionHistory
            sessions={completedSessions}
            attempts={attempts}
            subjectLabels={Object.fromEntries(
              manifest.subjects.map((subject) => [subject.slug, subject.label])
            )}
            onReview={onReview}
          />
        ) : (
          <div className="practice-library-empty">
            <Bookmark size={26} aria-hidden="true" />
            <h2>A place for your progress</h2>
            <p>Finished sessions appear here. Resume an open set above, or start a new one.</p>
          </div>
        )}
        <PyqConversationHistory attempts={attempts} />
        {attempts.length > 0 && (
          <PyqEvidenceLedger
            insights={evidenceInsights}
            onPractice={onPracticeEvidenceSubset}
            onAddToRecovery={onAddEvidenceToRecovery}
            onAnalyzeFirst={onAnalyzeEvidenceFirst}
            onPlanRepair={onPlanEvidenceRepair}
            onTryTransfer={onTryEvidenceTransfer}
          />
        )}
      </section>
    </div>
  );
}

function AnswerPad({
  question,
  choices,
  numeric,
  disabled,
  onChoices,
  onNumeric
}: {
  question: PyqQuestion;
  choices: string[];
  numeric: string;
  disabled: boolean;
  onChoices: (choices: string[]) => void;
  onNumeric: (value: string) => void;
}) {
  const inputType = answerInputType(question);
  const answerChoices = pyqPracticeChoices(question);
  if (inputType === 'NAT') {
    return (
      <label className="block text-[12px] font-medium text-text-muted">
        Your numeric answer
        <input
          type="number"
          inputMode="decimal"
          step="any"
          value={numeric}
          disabled={disabled}
          onChange={(event) => onNumeric(event.target.value)}
          placeholder="Enter a number"
          className="u-control mt-1 h-12 w-full rounded border border-border bg-bg-raised px-3 font-mono text-[16px] text-text shadow-sm focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent-faint"
        />
      </label>
    );
  }

  return (
    <fieldset disabled={disabled}>
      <legend className="u-label mb-2">
        Your answer {inputType === 'MSQ' ? '— select all that apply' : ''}
      </legend>
      <div
        className={cn(
          'grid gap-2',
          answerChoices.length > 4 ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-4'
        )}
      >
        {answerChoices.map((choice) => {
          const active = choices.includes(choice);
          return (
            <button
              key={choice}
              type="button"
              aria-pressed={active}
              onClick={() => {
                if (inputType === 'MCQ') onChoices([choice]);
                else
                  onChoices(
                    active ? choices.filter((item) => item !== choice) : [...choices, choice]
                  );
              }}
              className={cn(
                'h-12 rounded border font-mono text-[15px] font-semibold transition-all',
                active
                  ? 'border-accent bg-accent text-accent-contrast shadow-key'
                  : 'border-border bg-bg-raised text-text-muted hover:-translate-y-px hover:border-accent/40 hover:text-text'
              )}
            >
              {choice}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function PracticeConfidenceButtons({
  confidence,
  decision,
  disabled,
  onChange
}: {
  confidence: PyqExamConfidence | null;
  decision: MarkDecision | null;
  disabled: boolean;
  onChange: (confidence: PyqExamConfidence | null, decision: MarkDecision) => void;
}) {
  const options: {
    confidence: PyqExamConfidence | null;
    decision: MarkDecision;
    label: string;
    hint: string;
    ariaLabel: string;
    tone: 'success' | 'guess' | 'neutral';
  }[] = [
    {
      confidence: 'high',
      decision: 'MARK',
      label: 'High',
      hint: 'Answered',
      ariaLabel: 'Answered: committed',
      tone: 'success'
    },
    {
      confidence: 'medium',
      decision: 'FIFTY_FIFTY',
      label: 'Medium',
      hint: '50/50',
      ariaLabel: 'Guessed 50/50: uncertain',
      tone: 'guess'
    },
    {
      confidence: 'low',
      decision: 'FIFTY_FIFTY',
      label: 'Low',
      hint: 'Guessed',
      ariaLabel: 'Guessed: uncertain',
      tone: 'guess'
    },
    {
      confidence: null,
      decision: 'SKIP',
      label: 'Skip',
      hint: 'Left blank',
      ariaLabel: 'Left blank: skipped',
      tone: 'neutral'
    }
  ];
  return (
    <fieldset disabled={disabled}>
      <legend className="text-[13px] font-semibold text-text">How confident do you feel?</legend>
      <p className="mt-0.5 text-[11.5px] text-text-faint">
        Optional — leave unset if you prefer to keep solving.
      </p>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {options.map((option) => {
          const isSelected =
            option.decision === 'SKIP'
              ? decision === 'SKIP'
              : decision !== 'SKIP' && confidence !== null && confidence === option.confidence;

          return (
            <button
              key={option.label}
              type="button"
              aria-label={option.ariaLabel}
              aria-pressed={isSelected}
              onClick={() => onChange(option.confidence, option.decision)}
              className={cn(
                'flex flex-col items-center justify-center rounded border p-2 text-center transition-all',
                isSelected
                  ? option.tone === 'success'
                    ? 'border-accent bg-accent-faint text-accent shadow-sm font-semibold'
                    : option.tone === 'guess'
                      ? 'border-ink-violet/50 bg-guess-faint text-ink-violet shadow-sm font-semibold'
                      : 'border-border-hover bg-bg-overlay text-text shadow-sm font-semibold'
                  : 'border-border bg-bg-raised text-text-muted hover:border-border-hover hover:text-text'
              )}
            >
              <span className="text-[13px] font-semibold">{option.label}</span>
              <span className="mt-0.5 text-[10.5px] text-text-faint">{option.hint}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function ResultPanel({ question, attempt }: { question: PyqQuestion; attempt: PyqAttemptRow }) {
  const skipped = attempt.mark_decision === 'SKIP';
  const available = question.answerStatus === 'available';
  const tone =
    skipped || attempt.mark_correct == null ? 'warn' : attempt.mark_correct ? 'success' : 'danger';
  const title = skipped
    ? 'Left blank'
    : !available || attempt.mark_correct == null
      ? 'Not automatically graded'
      : attempt.mark_correct
        ? 'Correct'
        : 'Not correct';
  const Icon =
    skipped || attempt.mark_correct == null
      ? FileQuestion
      : attempt.mark_correct
        ? CheckCircle2
        : XCircle;
  const learnerAnswer =
    attempt.capture_version === 2 || attempt.capture_version === 3
      ? attempt.mark_decision === 'SKIP'
        ? 'Left blank'
        : formatAttemptAnswer(attempt.selected_answer)
      : 'Legacy attempt — learner response not verified';
  const capturedKey =
    attempt.answer_status === 'available'
      ? formatPyqAttemptKey(attempt)
      : answerText(question).replace(/^Answer key:\s*/i, '');
  const score = pyqAttemptScorePresentation(attempt);
  const gradingNote = pyqAttemptGradingNote(attempt);
  const effectiveConfidence =
    attempt.confidence_source === 'decision_inferred' ? null : attempt.confidence;
  const sureWord =
    effectiveConfidence === 'high'
      ? 'Sure'
      : effectiveConfidence === 'medium'
        ? 'Unsure'
        : effectiveConfidence === 'low'
          ? 'Guess'
          : null;
  const scoreNote =
    !score.covered && question.marks != null && question.marks > 2
      ? `This historical question carries ${question.marks} marks. Its original scoring scheme is not included in the modern GATE score.`
      : score.detail;
  return (
    <section aria-label="PYQ attempt receipt" className="answer-receipt" data-tone={tone}>
      <div className="answer-receipt__head">
        <p className="answer-receipt__title">
          <Icon size={20} aria-hidden />
          {title}
        </p>
        <span className="answer-receipt__time">{secondsToClock(attempt.time_spent_sec)}</span>
      </div>
      <dl className="answer-receipt__facts">
        <div>
          <dt>Your answer</dt>
          <dd>{learnerAnswer}</dd>
        </div>
        <div>
          <dt>Correct answer</dt>
          <dd>{capturedKey}</dd>
        </div>
        <div>
          <dt>Marks</dt>
          {/* The note under the facts names the marking rule, so the value is just the marks. */}
          <dd>{score.covered ? score.label.replace(/^(?:Score|GATE) /, '') : score.label}</dd>
        </div>
        {sureWord ? (
          <div>
            <dt>How sure</dt>
            <dd>{sureWord}</dd>
          </div>
        ) : null}
      </dl>
      {gradingNote ? <p className="answer-receipt__note">{gradingNote}</p> : null}
      {question.type === 'NAT' && question.tolerance?.abs != null && question.tolerance.abs > 0 ? (
        <p className="answer-receipt__note">Accepted tolerance: ±{question.tolerance.abs}</p>
      ) : null}
      {scoreNote ? <p className="answer-receipt__note">{scoreNote}</p> : null}
      {attempt.mark_correct && attempt.mark_decision === 'FIFTY_FIFTY' ? (
        <p className="answer-receipt__note">
          You were not sure, so it stays out of right first try and comes back as a re-attempt.
        </p>
      ) : null}
      <p className="answer-receipt__note">
        Saved {new Date(attempt.attempted_at).toLocaleString()}.
      </p>
      <a
        href={question.sourceUrl}
        target="_blank"
        rel="noreferrer"
        className="answer-receipt__link"
      >
        Open source question <ExternalLink size={14} aria-hidden />
      </a>
    </section>
  );
}

/** Sure commits the answer; Unsure and Guess keep it out of "right first try". */
function decisionForConfidence(confidence: PyqExamConfidence | null): MarkDecision {
  return confidence === 'medium' || confidence === 'low' ? 'FIFTY_FIFTY' : 'MARK';
}

function formatAttemptAnswer(value: PyqSelectedAnswer): string {
  if (value == null) return 'Unavailable';
  return Array.isArray(value) ? value.join(', ') : String(value);
}

const PracticeTimerBadge = memo(function PracticeTimerBadge({
  startedAt,
  submittedSec,
  draftElapsedSec
}: {
  startedAt: number | null;
  submittedSec?: number;
  draftElapsedSec: number;
}) {
  const liveSeconds = useTimer(submittedSec !== undefined ? null : startedAt);
  const total = submittedSec ?? draftElapsedSec + liveSeconds;
  return (
    <span
      role="timer"
      aria-label={`${secondsToClock(total)} active time on this question`}
      aria-atomic="true"
      className="inline-flex items-center gap-1 font-mono text-[12px] text-text-faint"
    >
      <Clock3 size={13} />
      {secondsToClock(total)}
    </span>
  );
});

export default function Pyq() {
  const { userId, profile, sandbox } = useAuth();
  const [searchParams] = useSearchParams();
  const coreSetupOnly =
    isCoreSetupOnlyUsername(profile?.username) ||
    (import.meta.env.DEV && sandbox && searchParams.get('preview') === 'rishi');
  const navigate = useNavigate();
  const timeZone = profile?.timezone ?? 'Asia/Kolkata';
  const [manifest, setManifest] = useState<PyqManifest | null>(null);
  const [manifestError, setManifestError] = useState<string | null>(null);
  const [bankRetry, setBankRetry] = useState(0);
  const [config, setConfig] = useState<AttemptConfig>(() => ({
    bookSlug: 'gate-cse',
    subjectSlug: 'discrete-mathematics',
    topicSlug: 'all',
    fromYear: 1990,
    toYear: 2026,
    type: 'all',
    order: 'newest',
    count: (['5', '10', '15', '25', '50', 'all'].includes(searchParams.get('count') ?? '')
      ? searchParams.get('count')
      : '10') as CountChoice,
    history: (PYQ_HISTORY_OPTIONS.some((option) => option.value === searchParams.get('history'))
      ? searchParams.get('history')
      : 'all') as PyqHistoryFilter,
    mode: 'practice'
  }));
  const storedLastConfig = usePyqPreferencesStore((state) => state.lastConfig);
  const storedLastPreset = usePyqPreferencesStore((state) => state.lastPreset);
  const storedSelectionSeed = usePyqPreferencesStore((state) => state.selectionSeed);
  const savedPrescriptions = usePyqPreferencesStore((state) => state.savedPrescriptions);
  const rememberPyqPreferences = usePyqPreferencesStore((state) => state.remember);
  const savePyqPrescription = usePyqPreferencesStore((state) => state.savePrescription);
  const deletePyqPrescription = usePyqPreferencesStore((state) => state.deletePrescription);
  const [selectedRecommendationPreset, setRecommendationPreset] = useState<PyqPresetPreference>(
    () => usePyqPreferencesStore.getState().lastPreset
  );
  const recommendationPreset = coreSetupOnly ? 'custom' : selectedRecommendationPreset;
  const [selectionSeed, setSelectionSeed] = useState(
    () => usePyqPreferencesStore.getState().selectionSeed || `pyq-${todayISOInTimeZone(timeZone)}`
  );
  const [recommendedSelection, setRecommendedSelection] = useState<RecommendedPyqSelection | null>(
    null
  );
  const [recommendationLoading, setRecommendationLoading] = useState(false);
  const [recommendationError, setRecommendationError] = useState<string | null>(null);
  const [preferencesReady, setPreferencesReady] = useState(false);
  const [includeReservedBenchmarkQuestions, setIncludeReservedBenchmarkQuestions] = useState(false);
  const [closedBookConfirmed, setClosedBookConfirmed] = useState(false);
  const [questions, setQuestions] = useState<PyqQuestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [choices, setChoices] = useState<string[]>([]);
  const [numeric, setNumeric] = useState('');
  const [decision, setDecision] = useState<MarkDecision | null>(null);
  const [confidence, setConfidence] = useState<PyqExamConfidence | null>(null);
  const [submitted, setSubmitted] = useState<PyqAttemptRow | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState<PyqAttemptRow[]>([]);
  const [finished, setFinished] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [journalSaved, setJournalSaved] = useState(false);
  const [recoveryCredit, setRecoveryCredit] = useState<{
    attemptId: string;
    credit: PracticeCredit;
  } | null>(null);
  const [similar, setSimilar] = useState<{
    attemptId: string;
    question: PyqQuestion | null;
    added: boolean;
  } | null>(null);
  const similarAttemptRef = useRef<string | null>(null);
  // A commit under eight seconds pauses for one question about how it was solved.
  const [fastCheck, setFastCheck] = useState<{
    questionUid: string;
    seconds: number;
    committedAtMs: number;
  } | null>(null);
  const [analyzedCount, setAnalyzedCount] = useState(0);
  const [questionScreenshot, setQuestionScreenshot] = useState<string | null>(null);
  const [pyqSessionId, setPyqSessionId] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [loadedSession, setLoadedSession] = useState<PyqSessionRow | null>(null);
  const [examSubmitOpen, setExamSubmitOpen] = useState(false);
  const [calcOpen, setCalcOpen] = useState(false);
  const [debriefCtx, setDebriefCtx] = useState<DebriefContext | null>(null);
  const [debriefOpen, setDebriefOpen] = useState(false);
  const [debriefQueue, setDebriefQueue] = useState<DebriefContext[]>([]);

  function queueOrOpenDebrief(ctx: DebriefContext) {
    if (debriefOpen) {
      setDebriefQueue((q) => [...q, ctx]);
      return;
    }
    setDebriefCtx(ctx);
    setDebriefOpen(true);
  }

  function closeDebrief() {
    const [next, ...rest] = debriefQueue;
    setDebriefQueue(rest);
    if (next) {
      setDebriefCtx(next);
      setDebriefOpen(true);
    } else {
      setDebriefOpen(false);
      setDebriefCtx(null);
    }
  }

  const questionCaptureRef = useRef<HTMLDivElement>(null);
  const submittingRef = useRef(false);
  const pendingPracticeAttemptRef = useRef<PyqAttemptRow | null>(null);
  const pausingSessionRef = useRef(false);
  const startingRef = useRef(false);
  const questionStartRef = useRef<{ questionUid: string; startedAtMs: number } | null>(null);
  const completedRef = useRef(completed);
  const loadedSessionRef = useRef<PyqSessionRow | null>(loadedSession);
  const examWriteQueueRef = useRef<Promise<void>>(Promise.resolve());
  const practiceWriteQueueRef = useRef<Promise<void>>(Promise.resolve());
  const finalizeExamRef = useRef<(reason: 'manual' | 'time-expired') => Promise<void>>(
    async () => {}
  );
  const resumeSessionRef = useRef<(session: PyqSessionRow) => Promise<void>>(async () => {});
  const appliedPreferenceSignatureRef = useRef<string | null>(null);
  const autoResumeHandledRef = useRef<string | null>(null);
  const testSeriesHandledRef = useRef<string | null>(null);
  const startTestSeriesRef = useRef<(key: string, allowReserved: boolean) => Promise<void>>(
    async () => {}
  );
  completedRef.current = completed;
  loadedSessionRef.current = loadedSession;

  async function reconcileLinkedPlannerReceipt(
    plannerDate: string | null,
    plannerBlockId: string | null
  ) {
    if (!userId || !plannerDate || !plannerBlockId) return;
    const changed = await reconcilePlannerExecutions(userId);
    if (changed <= 0 || sandbox) return;
    const plan = loadDayPlan(plannerDate);
    if (plan) void queuePlannerCloudWrite(userId, plan);
  }

  const attempts = useLiveQuery(
    async () => (userId ? db.pyq_attempts.where('user_id').equals(userId).toArray() : []),
    [userId],
    [],
    ['pyq_attempts']
  );
  const activePyqSession = useLiveQuery(
    async () => {
      if (!userId) return null;
      const rows = await db.pyq_sessions
        .where('[user_id+status]')
        .equals([userId, 'active'])
        .toArray();
      return rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0] ?? null;
    },
    [userId],
    null,
    ['pyq_sessions']
  );
  const pausedPyqSessions = useLiveQuery(
    async () => {
      if (!userId) return [];
      const rows = await db.pyq_sessions
        .where('[user_id+status]')
        .equals([userId, 'paused'])
        .toArray();
      return rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    },
    [userId],
    [],
    ['pyq_sessions']
  );
  const completedPyqSessions = useLiveQuery(
    async () => {
      if (!userId) return [];
      const rows = await db.pyq_sessions
        .where('[user_id+status]')
        .equals([userId, 'completed'])
        .toArray();
      return rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    },
    [userId],
    [],
    ['pyq_sessions']
  );
  const patterns = useLiveQuery(
    async () => (userId ? db.patterns.where('user_id').equals(userId).toArray() : []),
    [userId],
    [],
    ['patterns']
  );
  const journalQuestions = useLiveQuery(
    async () => (userId ? db.questions.where('user_id').equals(userId).toArray() : []),
    [userId],
    [],
    ['questions']
  );
  const learningItems = useLiveQuery(
    async () => (userId ? db.learning_items.where('user_id').equals(userId).toArray() : []),
    [userId],
    [],
    ['learning_items']
  );
  const learningEvents = useLiveQuery(
    async () => (userId ? db.learning_events.where('user_id').equals(userId).toArray() : []),
    [userId],
    [],
    ['learning_events']
  );
  const currentWeeklyReview = useLiveQuery(
    async () => {
      if (!userId) return null;
      const rows = await db.weekly_reviews.where('user_id').equals(userId).toArray();
      const today = todayISOInTimeZone(timeZone);
      return (
        rows
          .filter((row) => row.week_start <= today)
          .sort((left, right) => right.week_start.localeCompare(left.week_start))[0] ?? null
      );
    },
    [timeZone, userId],
    null,
    ['weekly_reviews']
  );
  const pyqEvidenceInsights = useMemo(
    () =>
      buildPyqEvidenceInsights({
        attempts,
        analyzedAttemptIds: analyzedAttemptIds(journalQuestions, attempts)
      }),
    [attempts, journalQuestions]
  );

  useEffect(() => {
    if (!userId) return;
    void reconcilePyqPracticeSessions(userId, timeZone);
  }, [userId, timeZone]);

  useEffect(() => {
    let active = true;
    setManifestError(null);
    loadPyqManifest()
      .then((value) => {
        if (!active) return;
        setManifest(value);
        setConfig((current) => {
          const defaultBook = value.books.find((book) => book.slug === 'gate-cse');
          const defaultSubjects = defaultBook?.subjects ?? value.subjects;
          const requestedSubject = searchParams.get('subject');
          const requested = requestedSubject
            ? defaultSubjects.find(
                (subject) =>
                  subject.label.toLocaleLowerCase() === requestedSubject.toLocaleLowerCase()
              )
            : null;
          const currentSubjectSlugs = (current.subjectSlugs ?? []).filter((slug) =>
            defaultSubjects.some((subject) => subject.slug === slug)
          );
          return {
            ...current,
            bookSlug: 'gate-cse',
            subjectSlug:
              requested?.slug ??
              (defaultSubjects.some((subject) => subject.slug === current.subjectSlug)
                ? current.subjectSlug
                : 'all'),
            subjectSlugs:
              requested || currentSubjectSlugs.length === 0 ? undefined : currentSubjectSlugs,
            topicSlug: 'all',
            fromYear: defaultBook?.firstYear ?? value.firstYear,
            toYear: defaultBook?.lastYear ?? value.lastYear
          };
        });
      })
      .catch((error: unknown) => {
        if (active)
          setManifestError(
            error instanceof Error ? error.message : 'Could not open the question bank.'
          );
      });
    return () => {
      active = false;
    };
  }, [searchParams, bankRetry]);

  useEffect(() => {
    if (!manifest || !userId) return;
    const preferenceSignature = `${userId}\u0000${coreSetupOnly}\u0000${searchParams.toString()}`;
    if (appliedPreferenceSignatureRef.current === preferenceSignature) return;
    const explicitKeys = [
      'plannerDate',
      'plannerBlock',
      'book',
      'subject',
      'subjectSlug',
      'subjectSlugs',
      'topic',
      'fromYear',
      'toYear',
      'type',
      'order',
      'count',
      'history',
      'preset',
      'cohort',
      'seed',
      'mode',
      'examKind',
      'protectSealed',
      'plannerPrescription',
      'duration',
      'questionUids',
      'question_uids',
      'uids'
    ];
    const hasExplicitPrescription = explicitKeys.some((key) => searchParams.has(key));
    const plannerLinked = searchParams.has('plannerDate') && searchParams.has('plannerBlock');

    setConfig((current) => {
      const remembered =
        !hasExplicitPrescription && storedLastConfig
          ? ({
              ...storedLastConfig,
              examState: undefined,
              practiceDraft: undefined,
              practiceDrafts: undefined
            } as AttemptConfig)
          : current;
      const selectedBook = manifest.books.find((book) => book.slug === 'gate-cse');
      const catalogSubjects = selectedBook?.subjects ?? manifest.subjects;
      const requestedSubjectSlug = searchParams.get('subjectSlug');
      const requestedSubjectSlugsParam = searchParams.get('subjectSlugs');
      const requestedSubjectSlugs = [
        ...new Set(
          (requestedSubjectSlugsParam ?? '')
            .split(',')
            .map((value) => value.trim())
            .filter((value) => catalogSubjects.some((subject) => subject.slug === value))
        )
      ];
      const rememberedSubjectSlugs = (remembered.subjectSlugs ?? []).filter((value) =>
        catalogSubjects.some((subject) => subject.slug === value)
      );
      const requestedSubjectLabel = searchParams.get('subject');
      const requestedSubject = catalogSubjects.find(
        (subject) =>
          subject.slug === requestedSubjectSlug ||
          subject.label.toLocaleLowerCase() === requestedSubjectLabel?.toLocaleLowerCase()
      );
      const requestedTopic = searchParams.get('topic');
      const subjectSlug =
        requestedSubjectSlugs.length > 1
          ? 'all'
          : (requestedSubjectSlugs[0] ??
            requestedSubject?.slug ??
            (catalogSubjects.some((subject) => subject.slug === remembered.subjectSlug)
              ? remembered.subjectSlug
              : 'all'));
      const subjectSlugs =
        subjectSlug === 'all'
          ? requestedSubjectSlugsParam !== null
            ? requestedSubjectSlugs
            : rememberedSubjectSlugs
          : [];
      const subject = catalogSubjects.find((candidate) => candidate.slug === subjectSlug);
      const topicSlug =
        requestedTopic === 'all' || subject?.topics.some((topic) => topic.slug === requestedTopic)
          ? (requestedTopic ?? remembered.topicSlug ?? 'all')
          : (remembered.topicSlug ?? 'all');
      const fromYearParam = searchParams.get('fromYear');
      const toYearParam = searchParams.get('toYear');
      const fromYear = fromYearParam == null ? Number.NaN : Number(fromYearParam);
      const toYear = toYearParam == null ? Number.NaN : Number(toYearParam);
      const type = searchParams.get('type');
      const order = searchParams.get('order');
      const count = searchParams.get('count');
      const history = searchParams.get('history');
      const requestedMode = searchParams.get('mode');
      const requestedExamKind = searchParams.get('examKind');
      const requestedDuration = Number(searchParams.get('duration'));
      const hydratedConfig: AttemptConfig = {
        ...remembered,
        bookSlug: 'gate-cse',
        subjectSlug,
        subjectSlugs: subjectSlugs.length > 0 ? subjectSlugs : undefined,
        topicSlug,
        fromYear: Number.isInteger(fromYear)
          ? fromYear
          : (remembered.fromYear ?? selectedBook?.firstYear ?? manifest.firstYear),
        toYear: Number.isInteger(toYear)
          ? toYear
          : (remembered.toYear ?? selectedBook?.lastYear ?? manifest.lastYear),
        type: ['all', 'MCQ', 'MSQ', 'NAT'].includes(type ?? '')
          ? (type as AttemptConfig['type'])
          : remembered.type,
        // Newest first on every visit. Random applies only when picked in the Order menu, so
        // neither a link nor the last set's order turns it on.
        order: order === 'oldest' ? 'oldest' : 'newest',
        count: ['5', '10', '15', '25', '50', 'all'].includes(count ?? '')
          ? (count as CountChoice)
          : remembered.count,
        history: PYQ_HISTORY_OPTIONS.some((option) => option.value === history)
          ? (history as PyqHistoryFilter)
          : (remembered.history ?? 'all'),
        mode:
          requestedMode === 'practice' || requestedMode === 'exam'
            ? requestedMode
            : (remembered.mode ?? 'practice'),
        examKind:
          requestedMode === 'exam' &&
          (requestedExamKind === 'timed-set' || requestedExamKind === 'full-paper')
            ? requestedExamKind
            : requestedMode === 'exam'
              ? 'timed-set'
              : undefined,
        plannerPrescriptionId: searchParams.get('plannerPrescription') ?? undefined,
        plannerTimeBudgetMin:
          Number.isFinite(requestedDuration) && requestedDuration > 0
            ? Math.max(5, Math.min(480, Math.round(requestedDuration)))
            : undefined
      };
      if (!coreSetupOnly) return hydratedConfig;
      return {
        ...recommendationConfig('custom', hydratedConfig, manifest),
        bookSlug: 'gate-cse',
        subjectSlug: 'all',
        subjectSlugs: undefined,
        topicSlug: 'all',
        type: 'all',
        count:
          (remembered.examKind === 'full-paper' || requestedExamKind === 'full-paper') && !count
            ? '10'
            : hydratedConfig.count,
        history: 'all',
        order: 'newest',
        recommendationReasons: undefined,
        savedPrescriptionId: undefined,
        savedPrescriptionName: undefined
      };
    });
    const requestedPreset = recommendedPresetParam(searchParams.get('preset'));
    setRecommendationPreset(
      coreSetupOnly
        ? 'custom'
        : (requestedPreset ??
            (plannerLinked
              ? searchParams.get('history') === 'unseen'
                ? 'learn'
                : 'diagnose'
              : storedLastPreset))
    );
    setSelectionSeed(
      searchParams.get('seed') ||
        storedSelectionSeed ||
        `${plannerLinked ? `planner-${searchParams.get('plannerDate')}-${searchParams.get('plannerBlock')}` : 'pyq'}-${todayISOInTimeZone(timeZone)}`
    );
    setIncludeReservedBenchmarkQuestions(searchParams.get('protectSealed') === '0');
    appliedPreferenceSignatureRef.current = preferenceSignature;
    setPreferencesReady(true);
  }, [
    coreSetupOnly,
    manifest,
    searchParams,
    storedLastConfig,
    storedLastPreset,
    storedSelectionSeed,
    timeZone,
    userId
  ]);

  useEffect(() => {
    if (!preferencesReady || !userId) return;
    rememberPyqPreferences(
      {
        ...config,
        examState: undefined,
        practiceDraft: undefined,
        practiceDrafts: undefined,
        selectionSeed,
        recommendationPreset
      },
      recommendationPreset,
      selectionSeed
    );
  }, [
    config,
    preferencesReady,
    recommendationPreset,
    rememberPyqPreferences,
    selectionSeed,
    userId
  ]);

  useEffect(() => {
    if (!manifest || recommendationPreset === 'custom' || recommendationPreset === 'full-paper') {
      setRecommendedSelection(null);
      setRecommendationLoading(false);
      setRecommendationError(null);
      return;
    }
    let active = true;
    setRecommendationLoading(true);
    setRecommendationError(null);

    const resolve = async () => {
      const restrictedSubjectSlugs =
        config.subjectSlug === 'all' && config.subjectSlugs?.length
          ? new Set(config.subjectSlugs)
          : null;
      const selectedSubjects = restrictedSubjectSlugs
        ? manifest.subjects.filter((subject) => restrictedSubjectSlugs.has(subject.slug))
        : config.subjectSlug === 'all'
          ? manifest.subjects
          : manifest.subjects.filter((subject) => subject.slug === config.subjectSlug);
      const bankRows = await loadPyqQuestions(
        selectedSubjects.length > 0 ? selectedSubjects : manifest.subjects,
        manifest.bankVersion
      );
      const today = todayISOInTimeZone(timeZone);
      const dueQuestionUids = learningItems.flatMap((item) =>
        item.question_uid &&
        !item.mastered_at &&
        item.scheduled_date != null &&
        item.scheduled_date <= today
          ? [item.question_uid]
          : []
      );
      const pendingTransfers = new Map<string, string>();
      for (const event of [...learningEvents].sort(
        (left, right) =>
          left.occurred_at.localeCompare(right.occurred_at) || left.id.localeCompare(right.id)
      )) {
        if (event.event_type === 'transfer_assigned') {
          const uid = event.metadata['transfer_question_uid'];
          if (typeof uid === 'string' && uid.trim()) {
            pendingTransfers.set(event.learning_item_id, uid);
          }
        } else if (
          event.event_type === 'transfer_passed' ||
          event.event_type === 'transfer_failed'
        ) {
          pendingTransfers.delete(event.learning_item_id);
        }
      }
      const latestAttemptByUid = new Map<string, PyqAttemptRow>();
      for (const attempt of attempts) {
        const currentAttempt = latestAttemptByUid.get(attempt.question_uid);
        if (!currentAttempt || attempt.attempted_at > currentAttempt.attempted_at) {
          latestAttemptByUid.set(attempt.question_uid, attempt);
        }
      }
      const itemByUid = new Map(
        learningItems.flatMap((item) => (item.question_uid ? [[item.question_uid, item]] : []))
      );
      const weeklyFocus =
        `${currentWeeklyReview?.weakest_concept ?? ''} ${currentWeeklyReview?.this_weeks_fix ?? ''}`
          .trim()
          .toLocaleLowerCase();
      const plannerLinked = searchParams.has('plannerDate') && searchParams.has('plannerBlock');
      const plannerQuestionUids = commaSeparatedQuestionUids(searchParams);
      const requestedCohort = recommendationCohortParam(searchParams.get('cohort'));
      const plannerQuestionUidSet = new Set(plannerQuestionUids);
      const priorityByQuestionUid: Record<string, PyqRecommendationPriorityEvidence> = {};
      for (const question of bankRows) {
        const item = itemByUid.get(question.id);
        const latestAttempt = latestAttemptByUid.get(question.id);
        const flags = new Set(item?.reason_flags ?? []);
        const weakness =
          flags.has('wrong') || flags.has('high-confidence-wrong')
            ? 1
            : flags.has('skipped') || flags.has('low-confidence')
              ? 0.85
              : flags.has('guessed-correct') || flags.has('slow-correct')
                ? 0.65
                : latestAttempt?.mark_correct === false
                  ? 0.75
                  : 0;
        const daysSinceAttempt = latestAttempt
          ? Math.max(
              0,
              Math.floor((Date.now() - Date.parse(latestAttempt.attempted_at)) / 86_400_000)
            )
          : 0;
        const focusTerms = [
          question.subject,
          question.subjectSlug,
          question.topic,
          question.topicSlug
        ]
          .map((value) => value.trim().toLocaleLowerCase())
          .filter((value) => value.length >= 4);
        const isWeeklyFocus =
          weeklyFocus.length > 0 && focusTerms.some((term) => weeklyFocus.includes(term));
        const plannerPriority = plannerQuestionUidSet.has(question.id)
          ? 100
          : plannerLinked
            ? 60
            : 0;
        if (
          weakness > 0 ||
          (item?.lapse_count ?? 0) > 0 ||
          daysSinceAttempt > 0 ||
          isWeeklyFocus ||
          plannerPriority > 0
        ) {
          priorityByQuestionUid[question.id] = {
            weakness,
            lapseCount: item?.lapse_count ?? 0,
            daysSinceAttempt,
            weeklyFocus: isWeeklyFocus,
            plannerPriority
          };
        }
      }
      const topicSlugs =
        (config.topicSlug ?? 'all') === 'all'
          ? undefined
          : config.topicSlug
              ?.split(',')
              .map((topic) => topic.trim())
              .filter(Boolean);
      return recommendPyqSelection({
        questions: bankRows,
        attempts,
        preset: recommendationPreset,
        cohorts:
          plannerQuestionUids.length > 0
            ? ['exact-uid']
            : requestedCohort
              ? [requestedCohort]
              : undefined,
        requestedCount: countForRecommendation(config),
        seed: selectionSeed,
        scope: {
          subjectSlugs:
            config.subjectSlug === 'all'
              ? config.subjectSlugs?.length
                ? config.subjectSlugs
                : undefined
              : [config.subjectSlug],
          topicSlugs,
          fromYear: Math.min(config.fromYear, config.toYear),
          toYear: Math.max(config.fromYear, config.toYear),
          bookSlugs: ['gate-cse'],
          types: config.type === 'all' ? undefined : [config.type]
        },
        dueQuestionUids,
        transferQuestionUids:
          pendingTransfers.size > 0
            ? [...new Set(pendingTransfers.values())]
            : bankRows
                .filter(
                  (question) =>
                    matchesPyqBookScope(question, { bookSlug: 'gate-cse' }) &&
                    !latestAttemptByUid.has(question.id)
                )
                .map((question) => question.id),
        exactQuestionUids: plannerQuestionUids.length > 0 ? plannerQuestionUids : undefined,
        primaryBookSlug: manifest.defaultBookSlug,
        benchmarkPapers: manifest.benchmarkPapers,
        reserve: {
          protectSealedPapers: searchParams.get('protectSealed') !== '0',
          includeReserved: includeReservedBenchmarkQuestions
        },
        priorityByQuestionUid
      });
    };

    void resolve()
      .then((selection) => {
        if (active) setRecommendedSelection(selection);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setRecommendedSelection(null);
        setRecommendationError(
          error instanceof Error ? error.message : 'Could not calculate the recommended set.'
        );
      })
      .finally(() => {
        if (active) setRecommendationLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    attempts,
    config,
    currentWeeklyReview,
    includeReservedBenchmarkQuestions,
    learningEvents,
    learningItems,
    manifest,
    recommendationPreset,
    searchParams,
    selectionSeed,
    timeZone
  ]);

  const current = questions[index] ?? null;
  const currentId = current?.id ?? null;
  const latestCurrentAttempt = currentId ? latestQuestionAttempt(completed, currentId) : null;
  // One question per screen: the app frame steps aside while a practice set is open.
  const setPracticeFocus = useUiStore((state) => state.setPracticeFocus);
  const practiceFocusOn =
    !!current &&
    !finished &&
    !journalOpen &&
    loadedSession?.status === 'active' &&
    loadedSession.config.mode !== 'exam' &&
    loadedSession.config.practiceView !== 'multiple';
  useEffect(() => {
    setPracticeFocus(practiceFocusOn);
  }, [practiceFocusOn, setPracticeFocus]);
  useEffect(() => () => setPracticeFocus(false), [setPracticeFocus]);
  // After a miss in plain practice, find one unseen PYQ on the same topic to offer next.
  const submittedMissId =
    submitted && submitted.mark_correct === false && submitted.question_uid === currentId
      ? submitted.id
      : null;
  useEffect(() => {
    if (!submittedMissId || !current || !manifest) return;
    if (similarAttemptRef.current === submittedMissId) return;
    const session = loadedSessionRef.current;
    if (
      !session ||
      session.config.mode === 'exam' ||
      session.config.plannerPrescriptionId ||
      'memoryRepairId' in session.config
    )
      return;
    similarAttemptRef.current = submittedMissId;
    const missId = submittedMissId;
    const missed = current;
    void (async () => {
      let question: PyqQuestion | null = null;
      try {
        const bank = await loadPyqQuestions(
          manifest.subjects.filter((subject) => subject.slug === missed.subjectSlug),
          manifest.bankVersion
        );
        const sealed = manifest.benchmarkPapers
          .filter((paper) => pyqBenchmarkPaperExposure(paper, attempts).sealed)
          .flatMap((paper) => paper.questionUids);
        question = similarUnseenQuestion(missed, bank, {
          attempted: new Set(attempts.map((attempt) => attempt.question_uid)),
          exclude: new Set([...(loadedSessionRef.current?.question_uids ?? []), ...sealed])
        });
      } catch {
        question = null;
      }
      if (similarAttemptRef.current === missId)
        setSimilar({ attemptId: missId, question, added: false });
    })();
  }, [submittedMissId, current, manifest, attempts]);
  useEffect(() => {
    if (!currentId) return;
    const openSession = loadedSessionRef.current;
    if (openSession?.config.practiceView === 'multiple' && openSession.config.mode !== 'exam') {
      const article = document.getElementById(`practice-question-${index}`);
      article?.scrollIntoView?.({ block: 'start', behavior: 'auto' });
      article?.focus({ preventScroll: true });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    if (openSession?.config.mode === 'exam' && openSession.config.examState) {
      const savedAnswer = openSession.config.examState.responses[currentId];
      setStartedAt(null);
      setChoices(
        Array.isArray(savedAnswer)
          ? savedAnswer.map(String)
          : typeof savedAnswer === 'string' && answerInputType(questions[index]) !== 'NAT'
            ? [savedAnswer]
            : []
      );
      setNumeric(
        answerInputType(questions[index]) === 'NAT' && savedAnswer != null
          ? String(savedAnswer)
          : ''
      );
      setDecision(null);
      setConfidence(null);
      setSubmitted(null);
      setSubmitting(false);
      setJournalOpen(false);
      setJournalSaved(false);
      setQuestionScreenshot(firstPyqImage(questions[index].html));
      setSubmitError(null);
      return;
    }
    const priorAttempt = latestQuestionAttempt(completedRef.current, currentId);
    const lockedAttempt = priorAttempt?.mark_decision === 'SKIP' ? null : priorAttempt;
    const practiceDraft =
      !lockedAttempt && openSession && openSession.config.mode !== 'exam'
        ? getPyqPracticeDraft(openSession, currentId)
        : null;
    const persistedStart = questionStartRef.current;
    setStartedAt(
      lockedAttempt
        ? null
        : persistedStart?.questionUid === currentId
          ? persistedStart.startedAtMs
          : Date.now()
    );
    questionStartRef.current = null;
    const savedAnswer = lockedAttempt?.selected_answer ?? practiceDraft?.selected_answer;
    setChoices(
      Array.isArray(savedAnswer)
        ? savedAnswer.map(String)
        : typeof savedAnswer === 'string' && answerInputType(questions[index]) !== 'NAT'
          ? [savedAnswer]
          : []
    );
    setNumeric(answerInputType(questions[index]) === 'NAT' ? String(savedAnswer ?? '') : '');
    const savedDecision = lockedAttempt?.mark_decision ?? practiceDraft?.mark_decision ?? null;
    const savedConfidence = lockedAttempt?.confidence ?? practiceDraft?.confidence ?? null;
    setDecision(savedDecision);
    setConfidence(savedConfidence);
    setSubmitted(lockedAttempt ?? null);
    setSubmitting(false);
    setJournalOpen(false);
    setJournalSaved(false);
    setQuestionScreenshot(
      firstPyqImage(questions[index].html) ??
        answerFreePyqImageUrl(lockedAttempt?.screenshot_url) ??
        null
    );
    setSubmitError(null);
  }, [currentId, index, questions]);

  useEffect(() => {
    if (journalOpen) window.scrollTo({ top: 0, behavior: 'auto' });
  }, [journalOpen]);

  const practiceDraftElapsedSec =
    !submitted && loadedSession && currentId
      ? Math.floor((getPyqPracticeDraft(loadedSession, currentId)?.elapsed_ms ?? 0) / 1000)
      : 0;
  const timedExamActive =
    loadedSession?.config.mode === 'exam' &&
    loadedSession.status === 'active' &&
    questions.length > 0 &&
    !finished;
  const examStartedMs = timedExamActive
    ? Date.parse(loadedSession.current_question_started_at ?? '')
    : Number.NaN;
  useTimer(Number.isFinite(examStartedMs) ? examStartedMs : null);
  const examRemainingSec =
    timedExamActive && loadedSession ? pyqExamRemainingSeconds(loadedSession) : 0;

  useEffect(() => {
    if (
      !timedExamActive ||
      examRemainingSec > 0 ||
      submittingRef.current ||
      pausingSessionRef.current
    ) {
      return;
    }
    void finalizeExamRef.current('time-expired');
  }, [examRemainingSec, timedExamActive]);

  function setLoadedExamSession(next: PyqSessionRow, persist = true) {
    loadedSessionRef.current = next;
    setLoadedSession(next);
    if (!persist) return;
    const queued = examWriteQueueRef.current
      .catch(() => undefined)
      .then(() => writeLocal('pyq_sessions', next));
    examWriteQueueRef.current = queued;
    void queued.catch((error: unknown) => {
      setSubmitError(
        error instanceof Error
          ? `Exam draft was not saved: ${error.message}`
          : 'Exam draft was not saved. Try the action again.'
      );
    });
  }

  async function questionsForSession(session: PyqSessionRow): Promise<PyqQuestion[]> {
    if (!manifest) return [];
    const testSeriesKey = session.config.testSeries?.key;
    // An imported test loads only its own questions; the session already
    // exists, so a reserved mock that was started early stays resumable.
    const rows = testSeriesKey
      ? (await loadTestSeriesPaper(testSeriesKey, { allowReserved: true })).questions
      : await loadPyqQuestions(manifest.subjects, manifest.bankVersion);
    const byId = new Map(rows.map((question) => [question.id, question]));
    return session.question_uids.flatMap((id) => {
      const question = byId.get(id);
      return question ? [question] : [];
    });
  }

  async function resumeSession(session: PyqSessionRow) {
    if (!manifest || loading) return;
    setLoading(true);
    setStartError(null);
    try {
      const rows = await questionsForSession(session);
      if (rows.length !== session.question_uids.length) {
        throw new Error(
          'This older set contains questions still awaiting source checks. Your work is saved; start a checked set from Practice.'
        );
      }
      // If resuming a paused set, auto-pause the currently active set first
      if (session.status === 'paused' && userId) {
        const activeRows = await db.pyq_sessions
          .where('[user_id+status]')
          .equals([userId, 'active'])
          .toArray();
        for (const activeRow of activeRows) {
          await writeLocal('pyq_sessions', pauseStoredPyqSession(activeRow));
        }
        if (pyqSessionId && activeRows.some((r) => r.id === pyqSessionId)) {
          setQuestions([]);
          setFinished(false);
          setIndex(0);
          setPyqSessionId(null);
        }
      }

      const isExam = session.config.mode === 'exam';
      const savedPracticeQuestionUid = isExam
        ? null
        : (session.current_question_uid ?? session.config.practiceDraft?.question_uid ?? null);
      const hasResumablePracticeQuestion =
        savedPracticeQuestionUid !== null &&
        rows.some((question) => question.id === savedPracticeQuestionUid);
      const exhausted =
        !isExam &&
        rows.every((question) => session.completed_question_uids.includes(question.id)) &&
        !hasResumablePracticeQuestion;
      // Bank rebuilds can add coverage or correct taxonomy without removing a
      // saved set's questions. Once every durable question ID resolves, move
      // the set to the current version instead of stranding it permanently.
      const compatibleSession =
        session.bank_version === manifest.bankVersion
          ? session
          : {
              ...session,
              bank_version: manifest.bankVersion,
              updated_at: new Date().toISOString()
            };
      // Reactivate paused sessions
      const activatedSession: PyqSessionRow = isExam
        ? compatibleSession.status === 'paused'
          ? resumePyqExamSession(compatibleSession)
          : compatibleSession
        : compatibleSession.status !== 'active'
          ? { ...compatibleSession, status: 'active', updated_at: new Date().toISOString() }
          : compatibleSession;
      const durableSession = exhausted ? completePyqSession(activatedSession) : activatedSession;
      const savedAttempts = (
        await db.pyq_attempts.where('user_id').equals(session.user_id).toArray()
      )
        .filter((attempt) => attempt.pyq_session_id === session.id)
        .sort((a, b) => a.attempted_at.localeCompare(b.attempted_at));
      const existingCanonical = await db.sessions.get(session.id);
      const canonical = pyqPracticeSessionRow(
        durableSession,
        pyqPracticeSubject(rows),
        timeZone,
        existingCanonical
      );
      await writeLocalBatch([
        ...(durableSession !== session
          ? ([{ name: 'pyq_sessions', row: durableSession }] as const)
          : []),
        { name: 'sessions', row: canonical }
      ]);
      const resumablePracticeQuestionUid = isExam
        ? null
        : (durableSession.current_question_uid ??
          durableSession.config.practiceDraft?.question_uid ??
          null);
      const resumablePracticeIndex = resumablePracticeQuestionUid
        ? rows.findIndex((question) => question.id === resumablePracticeQuestionUid)
        : -1;
      const nextIndex =
        resumablePracticeIndex >= 0
          ? resumablePracticeIndex
          : isExam
            ? Math.min(durableSession.current_index, Math.max(0, rows.length - 1))
            : Math.max(
                0,
                rows.findIndex(
                  (question) => !durableSession.completed_question_uids.includes(question.id)
                )
              );
      let resumedSession = durableSession;
      if (!exhausted) {
        resumedSession = isExam
          ? durableSession.current_question_uid
            ? durableSession
            : checkpointPyqExamSession(durableSession, rows[nextIndex].id)
          : startPyqSessionQuestion(durableSession, rows[nextIndex].id);
        if (resumedSession !== durableSession) await writeLocal('pyq_sessions', resumedSession);
        if (!isExam) {
          const resumedAt = Date.parse(resumedSession.current_question_started_at ?? '');
          questionStartRef.current = {
            questionUid: rows[nextIndex].id,
            startedAtMs: Number.isFinite(resumedAt) ? resumedAt : Date.now()
          };
        }
      }
      const resumedConfig = resumedSession.config as AttemptConfig;
      setConfig({
        ...resumedConfig,
        bookSlug: resumedConfig.bookSlug ?? 'all',
        topicSlug: resumedConfig.topicSlug ?? 'all',
        history: resumedConfig.history ?? 'all'
      });
      setClosedBookConfirmed(resumedSession.config.examState?.closed_book_confirmed === true);
      setQuestions(rows);
      setIndex(nextIndex);
      setCompleted(savedAttempts);
      setFinished(exhausted);
      setAnalyzedCount(0);
      setPyqSessionId(session.id);
      loadedSessionRef.current = resumedSession;
      setLoadedSession(resumedSession);
    } catch (error) {
      setStartError(error instanceof Error ? error.message : 'Could not resume that PYQ set.');
    } finally {
      setLoading(false);
    }
  }

  resumeSessionRef.current = resumeSession;

  useEffect(() => {
    const requestedSessionId = searchParams.get('resumeSession');
    if (
      !manifest ||
      !userId ||
      !requestedSessionId ||
      loading ||
      autoResumeHandledRef.current === requestedSessionId
    ) {
      return;
    }
    autoResumeHandledRef.current = requestedSessionId;
    let active = true;
    void db.pyq_sessions
      .get(requestedSessionId)
      .then(async (session) => {
        if (!active) return;
        if (!session || session.user_id !== userId) {
          throw new Error('That planned PYQ session is unavailable for this account.');
        }
        if (session.status === 'completed' && session.config.mode === 'practice') {
          navigate(`/session/${session.id}/review`, { replace: true });
          return;
        }
        if (session.status !== 'active' && session.status !== 'paused') {
          throw new Error('That planned PYQ session is already closed.');
        }
        await resumeSessionRef.current(session);
      })
      .catch((error: unknown) => {
        if (!active) return;
        autoResumeHandledRef.current = null;
        setStartError(
          error instanceof Error ? error.message : 'Could not resume the planned PYQ session.'
        );
      });
    return () => {
      active = false;
    };
  }, [loading, manifest, navigate, searchParams, userId]);

  /** Open an imported coaching test as a timed exam, resuming an open run of
   * the same test instead of starting a second one. */
  async function startTestSeries(key: string, allowReserved: boolean) {
    if (!manifest || !userId || loading || startingRef.current) return;
    const open = (await db.pyq_sessions.where('user_id').equals(userId).toArray())
      .filter(
        (session) =>
          session.config.testSeries?.key === key &&
          (session.status === 'active' || session.status === 'paused')
      )
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    if (open[0]) {
      autoResumeHandledRef.current = open[0].id;
      navigate(`/pyq?resumeSession=${encodeURIComponent(open[0].id)}`, { replace: true });
      await resumeSession(open[0]);
      return;
    }
    startingRef.current = true;
    setLoading(true);
    setStartError(null);
    try {
      const paper = await loadTestSeriesPaper(key, { allowReserved });
      if (paper.bankVersion !== manifest.bankVersion) {
        throw new Error('The question bank changed since this page opened. Refresh and try again.');
      }
      const { test, questions: rows } = paper;
      if (!rows.length || rows.some((question) => !isPyqAutoGradable(question))) {
        throw new Error('This test has questions that cannot be marked yet. Re-run the import.');
      }
      const uids = rows.map((question) => question.id);
      const attemptedBefore = new Set(attempts.map((attempt) => attempt.question_uid));
      const years = rows.map((question) => question.year).filter(Number.isFinite);
      const sessionConfig = createPyqExamConfig(
        {
          // Built afresh, not spread from the setup form, so no practice or
          // planner link from an earlier set leaks into this exam.
          mode: 'exam',
          examKind: 'timed-set',
          practiceView: config.practiceView,
          bookSlug: test.bookSlug,
          subjectSlug: 'all',
          topicSlug: 'all',
          fromYear: years.length ? Math.min(...years) : config.fromYear,
          toYear: years.length ? Math.max(...years) : config.toYear,
          type: 'all',
          history: 'all',
          order: 'oldest',
          count: 'all',
          recommendationPreset: 'custom',
          recommendationReasons: [`${test.seriesLabel} test series`, 'Source paper order'],
          hideTopicLabels: true,
          testSeries: testSeriesSessionInfo(test)
        },
        uids,
        {
          durationSec: test.durationMin * 60,
          priorExposureQuestionUids: uids.filter((uid) => attemptedBefore.has(uid))
        }
      );
      const activeRows = await db.pyq_sessions
        .where('[user_id+status]')
        .equals([userId, 'active'])
        .toArray();
      for (const activeRow of activeRows) {
        await writeLocal('pyq_sessions', pauseStoredPyqSession(activeRow));
      }
      const session = createPyqSessionRow(userId, manifest.bankVersion, sessionConfig, rows);
      await writeLocalBatch([
        { name: 'pyq_sessions', row: session },
        {
          name: 'sessions',
          row: pyqPracticeSessionRow(session, pyqPracticeSubject(rows), timeZone)
        }
      ]);
      setConfig(sessionConfig);
      setClosedBookConfirmed(false);
      setPyqSessionId(session.id);
      loadedSessionRef.current = session;
      setLoadedSession(session);
      setQuestions(rows);
      setIndex(0);
      setCompleted([]);
      setFinished(false);
      setAnalyzedCount(0);
      // A reload now resumes this run instead of starting the test again.
      autoResumeHandledRef.current = session.id;
      navigate(`/pyq?resumeSession=${encodeURIComponent(session.id)}`, { replace: true });
    } catch (error) {
      setStartError(error instanceof Error ? error.message : 'Could not open this test.');
    } finally {
      startingRef.current = false;
      setLoading(false);
    }
  }

  startTestSeriesRef.current = startTestSeries;

  useEffect(() => {
    const key = searchParams.get('testSeries');
    if (!manifest || !userId || !key || loading || testSeriesHandledRef.current === key) return;
    testSeriesHandledRef.current = key;
    void startTestSeriesRef.current(key, searchParams.get('allowReserved') === '1');
  }, [loading, manifest, searchParams, userId]);

  async function discardSession(session: PyqSessionRow) {
    if (loading) return;
    setLoading(true);
    setStartError(null);
    try {
      const abandoned = abandonPyqSession(session);
      const sessionAttempts = (
        await db.pyq_attempts.where('user_id').equals(session.user_id).toArray()
      ).filter((attempt) => attempt.pyq_session_id === session.id);
      const existingCanonical = await db.sessions.get(session.id);
      await writeLocalBatch([
        { name: 'pyq_sessions', row: abandoned },
        {
          name: 'sessions',
          row: pyqPracticeSessionRow(
            abandoned,
            sessionAttempts.length > 0
              ? pyqPracticeSubject(sessionAttempts)
              : (existingCanonical?.subject ?? 'PYQ practice'),
            timeZone,
            existingCanonical
          )
        }
      ]);
      if (pyqSessionId === session.id) {
        setQuestions([]);
        setFinished(false);
        setIndex(0);
        setPyqSessionId(null);
        loadedSessionRef.current = null;
        setLoadedSession(null);
      }
    } catch (error) {
      setStartError(error instanceof Error ? error.message : 'Could not discard that PYQ set.');
    } finally {
      setLoading(false);
    }
  }

  async function endAndSaveSession(
    session: PyqSessionRow,
    { navigateAfter = true }: { navigateAfter?: boolean } = {}
  ) {
    if (!userId || loading || submittingRef.current || pausingSessionRef.current) return;
    submittingRef.current = true;
    setLoading(true);
    setStartError(null);
    try {
      // Reconcile a submission whose response may have been lost before
      // creating new immutable receipts with a different commit timestamp.
      await hydrateTables(userId, ['pyq_sessions', 'sessions', 'pyq_attempts', 'mock_tests']);
      const persistedSession = await db.pyq_sessions.get(session.id);
      if (!persistedSession || persistedSession.user_id !== userId) {
        throw new Error('That session is unavailable for this account.');
      }
      if (persistedSession.status === 'completed' && persistedSession.config.mode === 'exam') {
        navigate(`/session/${session.id}/review`);
        return;
      }
      if (persistedSession.status !== 'paused' && persistedSession.status !== 'completed') {
        throw new Error('This session is no longer paused. Refresh its saved state and try again.');
      }
      if (persistedSession.config.mode === 'exam') {
        if (!manifest) throw new Error('The question bank is still loading. Try again shortly.');
        const examQuestions = await questionsForSession(persistedSession);
        if (examQuestions.length !== persistedSession.question_uids.length) {
          throw new Error('A saved exam question is unavailable. Your exam is still paused.');
        }
        const nowMs = Date.now();
        // A zero-length in-memory resume lets the finalizer use the frozen
        // countdown. The persisted exam remains paused until atomic submission.
        const finalized = finalizePyqExam({
          userId,
          session: resumePyqExamSession(persistedSession, nowMs),
          questions: examQuestions,
          bankVersion: persistedSession.bank_version,
          reason: 'manual',
          nowMs
        });
        await persistFinalizedExam(finalized, examQuestions);
      } else {
        const completedSession = endPausedPyqPracticeSession(persistedSession);
        const existingCanonical = await db.sessions.get(session.id);
        // These tables use separate requests. Save the review row first so
        // a failed write leaves practice paused and available to retry.
        await writeLocalBatch([
          {
            name: 'sessions',
            row: pyqPracticeSessionRow(
              completedSession,
              existingCanonical?.subject ??
                manifest?.subjects.find(
                  (subject) => subject.slug === completedSession.config.subjectSlug
                )?.label ??
                'PYQ practice',
              timeZone,
              existingCanonical
            )
          }
        ]);
        if (persistedSession.status !== 'completed') {
          await writeLocalBatch([{ name: 'pyq_sessions', row: completedSession }]);
        }
        await reconcileLinkedPlannerReceipt(
          existingCanonical?.planner_date ?? null,
          existingCanonical?.planner_block_id ?? null
        );
      }
      if (navigateAfter) navigate(`/session/${session.id}/review`);
    } catch (error) {
      setStartError(
        error instanceof Error
          ? `Could not end and save this session: ${error.message}`
          : 'Could not end and save this session. Your paused work is still available.'
      );
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  }

  /** End and save stale paused practice sets in one pass; answers stay, the sets leave Today. */
  async function endStaleSessions(sessions: PyqSessionRow[]) {
    for (const session of sessions) {
      if (session.config.mode === 'exam') continue;
      await endAndSaveSession(session, { navigateAfter: false });
    }
  }

  async function saveSession(session: PyqSessionRow) {
    const pausingExam = session.config.mode === 'exam';
    const pausingOpenSession = pyqSessionId === session.id && questions.length > 0;
    let pauseFailed = false;
    if (loading || pausingSessionRef.current || submittingRef.current) return;
    pausingSessionRef.current = true;
    if (pausingExam) {
      setSubmitting(true);
    }
    setLoading(true);
    if (pausingOpenSession) setSubmitError(null);
    else setStartError(null);
    try {
      await Promise.all([
        examWriteQueueRef.current.catch(() => undefined),
        practiceWriteQueueRef.current.catch(() => undefined)
      ]);
      const persistedSession = await db.pyq_sessions.get(session.id);
      const currentSession =
        persistedSession ??
        (loadedSessionRef.current?.id === session.id ? loadedSessionRef.current : session);
      const pauseNowMs = Date.now();
      const visiblePracticeQuestion =
        currentSession.config.mode !== 'exam' && current && !submitted ? current : null;
      const practicePauseTarget =
        visiblePracticeQuestion &&
        currentSession.current_question_uid !== visiblePracticeQuestion.id
          ? {
              ...currentSession,
              current_question_uid: visiblePracticeQuestion.id,
              current_question_started_at: new Date(
                Math.min(startedAt ?? pauseNowMs, pauseNowMs)
              ).toISOString()
            }
          : currentSession;
      const savedDraft = practicePauseTarget.current_question_uid
        ? getPyqPracticeDraft(practicePauseTarget, practicePauseTarget.current_question_uid)
        : undefined;
      const reviewingCommitted = pausingOpenSession && !!submitted;
      const paused =
        currentSession.config.mode === 'exam'
          ? pausePyqExamSession(currentSession, pauseNowMs)
          : practicePauseTarget.current_question_uid && !reviewingCommitted
            ? pausePyqPracticeSession(
                practicePauseTarget,
                {
                  questionUid: practicePauseTarget.current_question_uid,
                  selectedAnswer:
                    visiblePracticeQuestion?.id === practicePauseTarget.current_question_uid
                      ? selectedAnswer(visiblePracticeQuestion)
                      : (savedDraft?.selected_answer ?? null),
                  markDecision:
                    visiblePracticeQuestion?.id === practicePauseTarget.current_question_uid
                      ? decision
                      : (savedDraft?.mark_decision ?? null),
                  confidence:
                    visiblePracticeQuestion?.id === practicePauseTarget.current_question_uid
                      ? confidence
                      : (savedDraft?.confidence ?? null)
                },
                pauseNowMs
              )
            : pausePyqSession(practicePauseTarget, new Date(pauseNowMs).toISOString());
      await writeLocal('pyq_sessions', paused);
      if (pyqSessionId === session.id) {
        setQuestions([]);
        setFinished(false);
        setIndex(0);
        setPyqSessionId(null);
        loadedSessionRef.current = null;
        setLoadedSession(null);
      }
    } catch (error) {
      pauseFailed = true;
      const message = error instanceof Error ? error.message : 'Could not pause that PYQ session.';
      const pauseMessage = pausingExam ? `Exam was not paused: ${message}` : message;
      if (pausingOpenSession) setSubmitError(pauseMessage);
      else setStartError(pauseMessage);
    } finally {
      if (pausingExam) {
        setSubmitting(false);
      }
      pausingSessionRef.current = false;
      setLoading(false);
      const resumableExam = loadedSessionRef.current;
      if (
        pausingExam &&
        pauseFailed &&
        resumableExam?.config.mode === 'exam' &&
        resumableExam.status === 'active' &&
        pyqExamRemainingSeconds(resumableExam) <= 0
      ) {
        void finalizeExamRef.current('time-expired');
      }
    }
  }

  function selectRecommendationPreset(preset: PyqPresetPreference) {
    if (!manifest) return;
    setRecommendationPreset(preset);
    setStartError(null);
    setConfig((current) => recommendationConfig(preset, current, manifest));
  }

  function regenerateSelectionSeed() {
    setSelectionSeed(
      `${recommendationPreset}-${todayISOInTimeZone(timeZone)}-${uuid().slice(0, 8)}`
    );
  }

  function savePrescription(name: string) {
    const now = new Date().toISOString();
    const id = uuid();
    const prescription: PyqSavedPrescription = {
      id,
      name: name.trim(),
      preset: recommendationPreset,
      config: {
        ...config,
        recommendationPreset,
        selectionSeed,
        savedPrescriptionId: id,
        savedPrescriptionName: name.trim(),
        examState: undefined,
        practiceDraft: undefined,
        practiceDrafts: undefined
      },
      selectionSeed,
      createdAt: now,
      updatedAt: now
    };
    savePyqPrescription(prescription);
    setConfig((current) => ({
      ...current,
      savedPrescriptionId: id,
      savedPrescriptionName: prescription.name
    }));
  }

  function loadPrescription(prescription: PyqSavedPrescription) {
    setRecommendationPreset(prescription.preset);
    setSelectionSeed(prescription.selectionSeed);
    setConfig({
      ...(prescription.config as AttemptConfig),
      order: pyqPracticeOrder(prescription.config.order),
      bookSlug: 'gate-cse',
      recommendationPreset: prescription.preset,
      selectionSeed: prescription.selectionSeed,
      savedPrescriptionId: prescription.id,
      savedPrescriptionName: prescription.name,
      examState: undefined,
      practiceDraft: undefined,
      practiceDrafts: undefined
    });
    setStartError(null);
  }

  function latestEvidenceAttempts(questionUids: readonly string[]): PyqAttemptRow[] {
    const requested = new Set(questionUids);
    const latest = new Map<string, PyqAttemptRow>();
    for (const attempt of attempts) {
      if (!requested.has(attempt.question_uid)) continue;
      const currentAttempt = latest.get(attempt.question_uid);
      if (
        !currentAttempt ||
        attempt.attempted_at > currentAttempt.attempted_at ||
        (attempt.attempted_at === currentAttempt.attempted_at &&
          attempt.attempt_number > currentAttempt.attempt_number)
      ) {
        latest.set(attempt.question_uid, attempt);
      }
    }
    return [...latest.values()];
  }

  function practiceEvidenceSubset(questionUids: string[]) {
    if (!manifest || questionUids.length === 0) return;
    const seed = `repair-${todayISOInTimeZone(timeZone)}-${uuid().slice(0, 8)}`;
    setRecommendationPreset('repair');
    setSelectionSeed(seed);
    setConfig((current) => ({
      ...current,
      bookSlug: 'gate-cse',
      subjectSlug: 'all',
      subjectSlugs: undefined,
      topicSlug: 'all',
      fromYear: manifest.firstYear,
      toYear: manifest.lastYear,
      type: 'all',
      history: 'all',
      order: 'newest',
      count: questionUids.length <= 5 ? '5' : questionUids.length <= 10 ? '10' : 'all',
      mode: 'practice',
      recommendationPreset: 'repair',
      selectionSeed: seed,
      examKind: undefined,
      benchmarkPaperId: undefined,
      examState: undefined,
      practiceDraft: undefined,
      practiceDrafts: undefined
    }));
    navigate(`/pyq?questionUids=${encodeURIComponent(questionUids.join(','))}`);
  }

  async function addEvidenceToRecovery(questionUids: string[]) {
    const rows = latestEvidenceAttempts(questionUids);
    for (const attempt of rows) {
      await captureWeakPyqAttempt({ attempt, timeZone });
    }
    navigate('/reattempts');
  }

  function analyzeEvidenceFirst(questionUid: string) {
    const attempt = latestEvidenceAttempts([questionUid])[0];
    if (!attempt) return;
    navigate(`/journal?sourceAttempt=${encodeURIComponent(attempt.id)}`);
  }

  function planEvidenceRepair(questionUids: string[]) {
    if (questionUids.length === 0) return;
    const params = new URLSearchParams({
      date: todayISOInTimeZone(timeZone),
      addPyqRepair: '1',
      questionUids: questionUids.join(','),
      duration: String(Math.max(15, Math.ceil(questionUids.length * 3)))
    });
    navigate(`/planner?${params.toString()}`);
  }

  function tryEvidenceTransfer(questionUids: string[]) {
    if (!manifest || questionUids.length === 0) return;
    const sourceAttempts = latestEvidenceAttempts(questionUids);
    const subjectSlugs = new Set(
      sourceAttempts
        .map((attempt) => attempt.question_snapshot?.subject_slug)
        .filter((value): value is string => Boolean(value))
    );
    const topicSlugs = new Set(
      sourceAttempts
        .map((attempt) => attempt.question_snapshot?.topic_slug)
        .filter((value): value is string => Boolean(value))
    );
    const seed = `transfer-${todayISOInTimeZone(timeZone)}-${uuid().slice(0, 8)}`;
    setRecommendationPreset('transfer');
    setSelectionSeed(seed);
    setConfig((current) => ({
      ...current,
      bookSlug: 'gate-cse',
      subjectSlug: subjectSlugs.size === 1 ? [...subjectSlugs][0] : 'all',
      subjectSlugs: undefined,
      topicSlug: topicSlugs.size === 1 ? [...topicSlugs][0] : 'all',
      fromYear: manifest.firstYear,
      toYear: manifest.lastYear,
      type: 'all',
      history: 'unseen',
      order: 'newest',
      count: questionUids.length <= 5 ? '5' : '10',
      mode: 'practice',
      recommendationPreset: 'transfer',
      selectionSeed: seed,
      examKind: undefined,
      benchmarkPaperId: undefined,
      examState: undefined,
      practiceDraft: undefined,
      practiceDrafts: undefined
    }));
    navigate('/pyq?job=transfer');
  }

  async function startPractice(testBookSlug?: string) {
    if (!manifest || loading || !userId || startingRef.current) return;
    startingRef.current = true;
    setLoading(true);
    setStartError(null);
    try {
      const attemptedIds = new Set(attempts.map((attempt) => attempt.question_uid));
      const isFullPaper = config.mode === 'exam' && config.examKind === 'full-paper';
      let skillManaged = false;
      let rows: PyqQuestion[];
      let sessionConfig: AttemptConfig;

      const testBook = testBookSlug
        ? manifest.books.find(
            (book) =>
              book.slug === testBookSlug &&
              book.sourceClass === 'user-import' &&
              book.playAs !== 'tests'
          )
        : undefined;
      if (testBookSlug && !testBook)
        throw new Error('This local test series is unavailable. Refresh the question bank.');
      const memoryRepairId = testBook ? null : searchParams.get('memoryRepairId');
      if (testBook) {
        rows = (await loadPyqQuestions(testBook.subjects, manifest.bankVersion))
          .filter(
            (question) =>
              matchesPyqBookScope(question, { bookSlug: testBook.slug }) &&
              isPyqAutoGradable(question)
          )
          .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));
        if (!rows.length) throw new Error('This test series has no answerable questions.');
        sessionConfig = {
          ...config,
          bookSlug: testBook.slug,
          subjectSlug: testBook.subjects.length === 1 ? testBook.subjects[0].slug : 'all',
          subjectSlugs: undefined,
          topicSlug: 'all',
          fromYear: testBook.firstYear,
          toYear: testBook.lastYear,
          mode: 'practice',
          count: 'all',
          type: 'all',
          history: 'all',
          order: 'oldest',
          recommendationPreset: 'custom',
          recommendationReasons: undefined,
          savedPrescriptionId: undefined,
          savedPrescriptionName: undefined,
          examKind: undefined,
          benchmarkPaperId: undefined,
          examState: undefined,
          practiceDraft: undefined,
          practiceDrafts: undefined
        };
      } else if (memoryRepairId) {
        let { entry } = await getMemoryEntry(memoryRepairId);
        if (entry.data.skill_id) {
          skillManaged = true;
          entry = await prepareLocalLearningActivity(memoryRepairId);
          const savedSessionId =
            typeof entry.data.active_session_id === 'string' ? entry.data.active_session_id : null;
          if (savedSessionId) {
            navigate(`/pyq?resumeSession=${encodeURIComponent(savedSessionId)}`);
            return;
          }
        }
        if (entry.kind !== 'repair')
          throw new Error('This memory record is not a practice repair.');
        rows = await loadMemoryQuestions(entry, userId);
        if (!rows.length)
          throw new Error(
            'The repair has no eligible selected questions. Return to Learning Memory and choose an available set.'
          );
        if (!Array.isArray(entry.data.question_uids) || !entry.data.question_uids.length)
          throw new Error('Select the repair’s questions in Learning Memory before starting.');
        rows = arrangePyqPracticeQuestions(rows, config.order, selectionSeed);
        sessionConfig = {
          ...config,
          bookSlug: 'gate-cse',
          subjectSlug: 'all',
          subjectSlugs: undefined,
          topicSlug: 'all',
          mode: 'practice',
          count: 'all',
          history: 'all',
          recommendationPreset: 'custom',
          examKind: undefined,
          benchmarkPaperId: undefined,
          examState: undefined,
          practiceDraft: undefined,
          practiceDrafts: undefined
        };
      } else if (
        !isFullPaper &&
        recommendationPreset === 'custom' &&
        commaSeparatedQuestionUids(searchParams).length
      ) {
        const requestedUids = commaSeparatedQuestionUids(searchParams);
        const bank = await loadPyqQuestions(manifest.subjects, manifest.bankVersion);
        const byId = new Map(bank.map((question) => [question.id, question]));
        rows = requestedUids.flatMap((uid) => {
          const question = byId.get(uid);
          return question && isPyqAutoGradable(question) ? [question] : [];
        });
        if (rows.length !== requestedUids.length)
          throw new Error(
            'Some selected questions are unavailable. Return to the source and prepare the set again.'
          );
        if (!includeReservedBenchmarkQuestions) {
          const reserved = new Set(
            manifest.benchmarkPapers
              .filter((paper) => pyqBenchmarkPaperExposure(paper, attempts).sealed)
              .flatMap((paper) => paper.questionUids)
          );
          if (rows.some((question) => reserved.has(question.id)))
            throw new Error(
              'This selection includes a sealed benchmark. Explicitly allow sealed questions or choose another set.'
            );
        }
        rows = arrangePyqPracticeQuestions(rows, config.order, selectionSeed);
        const selectedConfig: AttemptConfig = {
          ...config,
          count: 'all',
          history: 'all',
          subjectSlug: 'all',
          subjectSlugs: undefined,
          topicSlug: 'all',
          recommendationPreset: 'custom',
          benchmarkPaperId: undefined,
          practiceDraft: undefined,
          practiceDrafts: undefined,
          examState: undefined,
          examKind: config.mode === 'exam' ? 'timed-set' : undefined
        };
        sessionConfig =
          config.mode === 'exam'
            ? createPyqExamConfig(
                selectedConfig,
                rows.map((question) => question.id)
              )
            : selectedConfig;
      } else if (isFullPaper) {
        const paper = (await loadFullPapers(manifest)).find(
          (candidate) => candidate.id === config.benchmarkPaperId
        );
        if (!paper) throw new Error('Select a verified full paper before starting.');
        const paperBook = manifest.books.find((book) => book.slug === paper.bookSlug);
        if (!paperBook) throw new Error('The selected paper book is unavailable in this bank.');
        const paperRows = await loadPyqQuestions(paperBook.subjects, manifest.bankVersion);
        const byId = new Map(paperRows.map((question) => [question.id, question]));
        rows = paper.questionUids.flatMap((questionUid) => {
          const question = byId.get(questionUid);
          return question ? [question] : [];
        });
        const maxMarks = rows.reduce(
          (sum, question) =>
            sum + (question.marks === 1 || question.marks === 2 ? question.marks : 0),
          0
        );
        const exactPaper =
          rows.length === paper.questionCount &&
          new Set(rows.map((question) => question.id)).size === paper.questionCount &&
          maxMarks === paper.maxMarks &&
          rows.every(
            (question) =>
              matchesPyqBookScope(question, { bookSlug: paper.bookSlug }) &&
              question.paperLabel === paper.paperLabel &&
              question.year === paper.year &&
              question.set === paper.set &&
              question.practiceReady !== false &&
              ((['MCQ', 'MSQ', 'NAT'].includes(question.type) &&
                question.answerStatus === 'available') ||
                (question.type === 'MARKS_TO_ALL' && question.answerStatus === 'marks-to-all'))
          );
        if (!exactPaper) {
          throw new Error(
            'This benchmark no longer resolves to the verified 65-question, 100-mark paper. Refresh the online question bank before starting.'
          );
        }
        sessionConfig = createPyqExamConfig(
          {
            ...config,
            bookSlug: paper.bookSlug,
            subjectSlug: 'all',
            subjectSlugs: undefined,
            topicSlug: 'all',
            fromYear: paper.year,
            toYear: paper.year,
            type: 'all',
            history: 'all',
            order: 'oldest',
            count: 'all',
            recommendationPreset: 'full-paper',
            selectionSeed,
            recommendationReasons: ['Full Paper preset', 'Official paper order'],
            examKind: 'full-paper',
            benchmarkPaperId: paper.id,
            practiceDraft: undefined,
            practiceDrafts: undefined
          },
          paper.questionUids,
          {
            paperMetadata: {
              questionCount: paper.questionCount,
              maxMarks: paper.maxMarks
            },
            priorExposureQuestionUids: paper.questionUids.filter((questionUid) =>
              attemptedIds.has(questionUid)
            ),
            closedBookConfirmed
          }
        );
      } else if (recommendationPreset !== 'custom') {
        if (recommendationLoading) {
          throw new Error(
            'The exact recommended set is still being calculated. Try again once the preflight settles.'
          );
        }
        if (!recommendedSelection || recommendedSelection.questions.length === 0) {
          throw new Error(
            recommendationError ??
              'No questions are available for this recommended job. Widen the scope or choose Custom.'
          );
        }
        rows = recommendedSelection.questions.filter((question) =>
          matchesPyqBookScope(question, { bookSlug: 'gate-cse' })
        );
        if (rows.length === 0)
          throw new Error(
            'No GATE CSE Core questions match this setup. Choose another subject or filter.'
          );
        // Recommended sets have no Order menu, so they are always laid out newest first.
        rows = arrangePyqPracticeQuestions(rows, 'newest', selectionSeed);
        const recommendationReasons = [
          ...recommendedSelection.preflight.reasonChips.map((reason) => reason.label),
          ...rows.flatMap(
            (question) => recommendedSelection.priorityReasonsByQuestionUid[question.id] ?? []
          )
        ].filter((reason, reasonIndex, reasons) => reasons.indexOf(reason) === reasonIndex);
        const recommendedConfig: AttemptConfig = {
          ...config,
          recommendationPreset,
          selectionSeed,
          recommendationReasons,
          examKind: config.mode === 'exam' ? 'timed-set' : undefined,
          benchmarkPaperId: undefined,
          examState: undefined,
          practiceDraft: undefined,
          practiceDrafts: undefined
        };
        sessionConfig =
          config.mode === 'exam'
            ? createPyqExamConfig(
                recommendedConfig,
                rows.map((question) => question.id)
              )
            : recommendedConfig;
      } else {
        const selectedBook =
          manifest.books.find(
            (book) =>
              manifest.practicePolicy &&
              !coreSetupOnly &&
              book.sourceClass === 'official-exam' &&
              book.slug === config.bookSlug
          ) ?? manifest.books.find((book) => book.slug === 'gate-cse');
        const bookSlug = selectedBook?.slug ?? 'gate-cse';
        const catalogSubjects = selectedBook?.subjects ?? manifest.subjects;
        const restrictedSubjectSlugs =
          config.subjectSlug === 'all' && config.subjectSlugs?.length
            ? new Set(config.subjectSlugs)
            : null;
        const subjects = restrictedSubjectSlugs
          ? catalogSubjects.filter((subject) => restrictedSubjectSlugs.has(subject.slug))
          : config.subjectSlug === 'all'
            ? catalogSubjects
            : catalogSubjects.filter((subject) => subject.slug === config.subjectSlug);
        const low = Math.min(config.fromYear, config.toYear);
        const high = Math.max(config.fromYear, config.toYear);
        rows = (await loadPyqQuestions(subjects, manifest.bankVersion)).filter(
          (question) =>
            isPyqAutoGradable(question) &&
            matchesPyqBookScope(question, { bookSlug }) &&
            matchesPyqTopicScope(question, config) &&
            question.year >= low &&
            question.year <= high &&
            (config.type === 'all' || question.type === config.type)
        );
        if (!includeReservedBenchmarkQuestions) {
          const reservedQuestionUids = new Set(
            manifest.benchmarkPapers
              .filter((paper) => pyqBenchmarkPaperExposure(paper, attempts).sealed)
              .flatMap((paper) => paper.questionUids)
          );
          rows = rows.filter((question) => !reservedQuestionUids.has(question.id));
        }
        rows = filterPyqByHistory(rows, config.history ?? 'all', attempts, journalQuestions);
        rows = uniquePyqPracticeQuestions(rows);
        rows = arrangePyqPracticeQuestions(
          pickPyqPracticeQuestions(
            rows,
            config.count === 'all' ? 'all' : Number(config.count),
            config.order,
            selectionSeed,
            latestPyqAttemptTimes(attempts)
          ),
          config.order,
          selectionSeed
        );
        if (rows.length === 0) {
          throw new Error(
            includeReservedBenchmarkQuestions
              ? 'No questions match those filters. Widen the subject, year, type, or history filter.'
              : 'No non-reserved questions match those filters. Widen the filters or explicitly allow sealed benchmark questions.'
          );
        }
        sessionConfig =
          config.mode === 'exam'
            ? createPyqExamConfig(
                {
                  ...config,
                  bookSlug,
                  examKind: 'timed-set',
                  benchmarkPaperId: undefined,
                  practiceDraft: undefined,
                  practiceDrafts: undefined
                },
                rows.map((question) => question.id)
              )
            : {
                ...config,
                bookSlug,
                recommendationPreset: 'custom',
                selectionSeed,
                mode: 'practice',
                examKind: undefined,
                benchmarkPaperId: undefined,
                examState: undefined,
                practiceDraft: undefined,
                practiceDrafts: undefined
              };
      }
      // Auto-pause any active set so the user can start a fresh one
      const activeRows = await db.pyq_sessions
        .where('[user_id+status]')
        .equals([userId, 'active'])
        .toArray();
      for (const activeRow of activeRows) {
        await writeLocal('pyq_sessions', pauseStoredPyqSession(activeRow));
      }
      if (pyqSessionId && activeRows.some((r) => r.id === pyqSessionId)) {
        setQuestions([]);
        setFinished(false);
        setIndex(0);
        setPyqSessionId(null);
      }
      sessionConfig = { ...sessionConfig, bookSlug: sessionConfig.bookSlug ?? 'gate-cse' };
      const linkedConfig = {
        ...sessionConfig,
        ...(memoryRepairId ? { memoryRepairId } : {}),
        hideTopicLabels:
          searchParams.get('hideTopics') === '1' ||
          sessionConfig.recommendationPreset === 'mixed-gate'
      };
      const session = createPyqSessionRow(userId!, manifest.bankVersion, linkedConfig, rows);
      const plannerDate = searchParams.get('plannerDate');
      const plannerBlockId = searchParams.get('plannerBlock');
      const canonical: SessionRow = {
        ...pyqPracticeSessionRow(session, pyqPracticeSubject(rows), timeZone),
        planner_date: plannerDate,
        planner_block_id: plannerBlockId
      };
      await writeLocalBatch([
        { name: 'pyq_sessions', row: session },
        {
          name: 'sessions',
          row: canonical
        }
      ]);
      if (memoryRepairId && !skillManaged) {
        // The session carries the link even if this optional index update fails.
        void attachMemoryRepairSession(memoryRepairId, session.id).catch((cause: unknown) => {
          console.warn('[memory] Practice is saved; repair index update needs retry.', cause);
        });
      }
      if (plannerDate && plannerBlockId) {
        const linkedPlan = attachPlannerPyqSession({
          plannerDate,
          plannerBlockId,
          prescriptionId: session.config.plannerPrescriptionId,
          pyqSessionId: session.id,
          resolvedQuestionUids: session.question_uids,
          startedAt: session.started_at
        });
        if (linkedPlan && !sandbox) void queuePlannerCloudWrite(userId, linkedPlan);
      }
      if (session.config.mode !== 'exam') {
        const firstStartedAt = Date.parse(session.current_question_started_at ?? '');
        questionStartRef.current = {
          questionUid: rows[0].id,
          startedAtMs: Number.isFinite(firstStartedAt) ? firstStartedAt : Date.now()
        };
      }
      setConfig(linkedConfig);
      setPyqSessionId(session.id);
      loadedSessionRef.current = session;
      setLoadedSession(session);
      setQuestions(rows);
      setIndex(0);
      setCompleted([]);
      setFinished(false);
      setAnalyzedCount(0);
      if (memoryRepairId) {
        autoResumeHandledRef.current = session.id;
        navigate(`/pyq?resumeSession=${encodeURIComponent(session.id)}`, { replace: true });
      }
    } catch (error) {
      setStartError(error instanceof Error ? error.message : 'Could not build this practice set.');
    } finally {
      startingRef.current = false;
      setLoading(false);
    }
  }

  async function repeatCurrentSet() {
    if (!manifest || !userId || loading || questions.length === 0 || startingRef.current) return;
    startingRef.current = true;
    setLoading(true);
    setStartError(null);
    try {
      const activeRows = await db.pyq_sessions
        .where('[user_id+status]')
        .equals([userId, 'active'])
        .toArray();
      for (const activeRow of activeRows) {
        await writeLocal('pyq_sessions', pauseStoredPyqSession(activeRow));
      }
      let repeatedConfig: AttemptConfig;
      if (config.mode === 'exam' && config.examKind === 'full-paper') {
        const paper = (await loadFullPapers(manifest)).find(
          (candidate) => candidate.id === config.benchmarkPaperId
        );
        if (!paper) throw new Error('The original benchmark paper is no longer available.');
        const exposed = new Set([...attempts, ...completed].map((attempt) => attempt.question_uid));
        repeatedConfig = createPyqExamConfig(
          { ...config, practiceDraft: undefined, practiceDrafts: undefined },
          questions.map((question) => question.id),
          {
            paperMetadata: {
              questionCount: paper.questionCount,
              maxMarks: paper.maxMarks
            },
            priorExposureQuestionUids: paper.questionUids.filter((questionUid) =>
              exposed.has(questionUid)
            ),
            closedBookConfirmed
          }
        );
      } else if (config.mode === 'exam') {
        repeatedConfig = createPyqExamConfig(
          {
            ...config,
            examKind: 'timed-set',
            benchmarkPaperId: undefined,
            practiceDraft: undefined,
            practiceDrafts: undefined
          },
          questions.map((question) => question.id)
        );
      } else {
        repeatedConfig = {
          ...config,
          mode: 'practice',
          examKind: undefined,
          benchmarkPaperId: undefined,
          examState: undefined,
          practiceDraft: undefined,
          practiceDrafts: undefined
        };
      }
      const session = createPyqSessionRow(userId, manifest.bankVersion, repeatedConfig, questions);
      await writeLocalBatch([
        { name: 'pyq_sessions', row: session },
        {
          name: 'sessions',
          row: pyqPracticeSessionRow(session, pyqPracticeSubject(questions), timeZone)
        }
      ]);
      if (session.config.mode !== 'exam') {
        const firstStartedAt = Date.parse(session.current_question_started_at ?? '');
        questionStartRef.current = {
          questionUid: questions[0].id,
          startedAtMs: Number.isFinite(firstStartedAt) ? firstStartedAt : Date.now()
        };
      }
      setConfig(repeatedConfig);
      setPyqSessionId(session.id);
      loadedSessionRef.current = session;
      setLoadedSession(session);
      // Replace the array even when the repeated set has one question so the
      // per-question hydration effect cannot retain the completed receipt.
      setQuestions([...questions]);
      setIndex(0);
      setCompleted([]);
      setChoices([]);
      setNumeric('');
      setDecision(null);
      setConfidence(null);
      setSubmitted(null);
      setSubmitError(null);
      setFinished(false);
      setAnalyzedCount(0);
    } catch (error) {
      setStartError(error instanceof Error ? error.message : 'Could not repeat that exact set.');
    } finally {
      startingRef.current = false;
      setLoading(false);
    }
  }

  function questionRowFromAttempt(
    attempt: PyqAttemptRow,
    draft: TagDraft | undefined,
    imageUrl: string | null,
    sourceQuestion: PyqQuestion | null = current
  ): QuestionRow {
    if (!sourceQuestion) throw new Error('No active question');
    const outcome =
      draft?.outcome ??
      (attempt.mark_correct === true
        ? inferPyqDirectOutcome(sourceQuestion, attempt.mark_decision, attempt.time_spent_sec)
        : 'W-C');
    return {
      id: uuid(),
      user_id: attempt.user_id,
      session_id: attempt.pyq_session_id,
      subject: attempt.subject,
      subject_id: attempt.subject_id ?? null,
      subtopic: sourceQuestion.topic,
      source_year: sourceQuestion.year,
      source_ref: pyqSourceRef(sourceQuestion),
      question_text: pyqPlainText(sourceQuestion.html),
      answer_text: answerText(sourceQuestion),
      image_url: imageUrl,
      time_spent_sec: attempt.time_spent_sec,
      target_time_sec: targetTimeSecForMarks(sourceQuestion.marks),
      outcome,
      pattern_name: draft?.pattern_name ?? null,
      trigger_sentence: draft?.trigger_sentence ?? null,
      root_cause: draft?.root_cause ?? null,
      mark_decision: attempt.mark_decision,
      mark_correct: attempt.mark_correct,
      source_pyq_attempt_id: attempt.id,
      created_at: attempt.attempted_at
    };
  }

  async function safeQuestionImageUrl(): Promise<string | null> {
    if (!current) return null;
    return resolvePyqJournalImageUrl(current.html).catch(() => firstPyqImage(current.html));
  }

  async function persistJournalRow(row: QuestionRow, patternName: string | null, outcome: Outcome) {
    const writes: Parameters<typeof writeLocalBatch>[0] = [{ name: 'questions', row }];
    if (needsReattempt(outcome) && !apiConfigured) {
      const existing = await db.reattempts.where('question_id').equals(row.id).first();
      if (!existing || existing.stage === 'MASTERED') {
        writes.push({ name: 'reattempts', row: createReattemptRow(userId!, row.id) });
      }
    }
    await writeLocalBatch(writes);
    if (needsReattempt(outcome) && apiConfigured) await scheduleReattempt(userId!, row.id);
    if (patternName) await reconcileQuestionPattern(userId!, row.subject, patternName);
    setJournalSaved(true);
    setAnalyzedCount((count) => count + 1);
  }

  async function journalImageUrl(
    draft?: TagDraft,
    screenshot: string | null = questionScreenshot
  ): Promise<string | null> {
    if (screenshot) return screenshot;
    if (!current) return null;
    const embedded = await resolvePyqJournalImageUrl(
      current.html,
      draft?.source.imageDataUrl ?? null
    ).catch(() => null);
    return embedded ?? pyqQuestionSnapshotDataUrl(current);
  }

  function selectedAnswer(question: PyqQuestion): PyqSelectedAnswer {
    if (decision === 'SKIP') return null;
    const inputType = answerInputType(question);
    if (inputType === 'NAT') return numeric.trim() === '' ? null : numeric.trim();
    if (inputType === 'MSQ') return choices.slice().sort();
    return choices[0] ?? null;
  }

  function changeExamChoices(nextChoices: string[]) {
    if (submittingRef.current || pausingSessionRef.current) return;
    setChoices(nextChoices);
    const session = loadedSessionRef.current;
    if (!current || !session || session.config.mode !== 'exam') return;
    const answer = answerInputType(current) === 'MSQ' ? nextChoices : nextChoices[0];
    setLoadedExamSession(setPyqExamResponse(session, current, answer));
  }

  function changeExamNumeric(value: string) {
    if (submittingRef.current || pausingSessionRef.current) return;
    setNumeric(value);
    const session = loadedSessionRef.current;
    if (!current || !session || session.config.mode !== 'exam') return;
    setLoadedExamSession(
      setPyqExamResponse(
        session,
        current,
        value.trim() !== '' && Number.isFinite(Number(value)) ? value.trim() : undefined
      )
    );
  }

  function changeExamConfidence(confidence: PyqExamConfidence) {
    const session = loadedSessionRef.current;
    if (
      !current ||
      !session ||
      session.config.mode !== 'exam' ||
      submittingRef.current ||
      pausingSessionRef.current
    ) {
      return;
    }
    setLoadedExamSession(setPyqExamConfidence(session, current.id, confidence));
  }

  function navigateExam(nextIndex: number) {
    const session = loadedSessionRef.current;
    if (
      !session ||
      session.config.mode !== 'exam' ||
      submittingRef.current ||
      pausingSessionRef.current
    ) {
      return;
    }
    const boundedIndex = Math.max(0, Math.min(nextIndex, questions.length - 1));
    const nextQuestion = questions[boundedIndex];
    if (!nextQuestion) return;
    const nextSession = checkpointPyqExamSession(session, nextQuestion.id);
    setLoadedExamSession(nextSession);
    setIndex(boundedIndex);
  }

  function markExamForReviewAndNext() {
    const session = loadedSessionRef.current;
    if (
      !current ||
      !session ||
      session.config.mode !== 'exam' ||
      submittingRef.current ||
      pausingSessionRef.current
    ) {
      return;
    }
    const marked = setPyqExamReviewMark(session, current.id, true);
    const nextIndex = Math.min(index + 1, questions.length - 1);
    const nextQuestion = questions[nextIndex];
    const nextSession = nextQuestion ? checkpointPyqExamSession(marked, nextQuestion.id) : marked;
    setLoadedExamSession(nextSession);
    if (nextIndex !== index) setIndex(nextIndex);
  }

  function clearExamResponse() {
    const session = loadedSessionRef.current;
    if (
      !current ||
      !session ||
      session.config.mode !== 'exam' ||
      submittingRef.current ||
      pausingSessionRef.current
    ) {
      return;
    }
    setChoices([]);
    setNumeric('');
    const cleared = setPyqExamResponse(session, current, undefined);
    setLoadedExamSession(setPyqExamConfidence(cleared, current.id, null));
  }

  function saveExamAndNext() {
    if (submittingRef.current || pausingSessionRef.current) return;
    if (index + 1 >= questions.length) {
      setExamSubmitOpen(true);
      return;
    }
    navigateExam(index + 1);
  }

  async function persistFinalizedExam(
    finalized: ReturnType<typeof finalizePyqExam>,
    examQuestions: PyqQuestion[]
  ) {
    if (!userId) throw new Error('Sign in before saving this exam.');
    const mockTest = mockTestFromFinalizedPyqExam({
      session: finalized.session,
      attempts: finalized.attempts,
      timeZone
    });
    const existingCanonical = await db.sessions.get(finalized.session.id);
    const canonicalSession = pyqPracticeSessionRow(
      finalized.session,
      pyqPracticeSubject(examQuestions),
      timeZone,
      existingCanonical
    );
    // Receipts and completion share a transaction for active or paused exams.
    await apiRequest('/v1/study-memory/exams/submit', {
      method: 'POST',
      body: JSON.stringify({
        session: finalized.session,
        attempts: finalized.attempts,
        canonical_session: canonicalSession,
        mock_test: mockTest
      })
    });
    await hydrateTables(userId, ['pyq_attempts', 'pyq_sessions', 'sessions', 'mock_tests']);
    for (const attempt of finalized.attempts) {
      if (!needsRecoveryCapture(attempt)) continue;
      const sourceQuestion = examQuestions.find((question) => question.id === attempt.question_uid);
      if (!sourceQuestion) continue;
      const compatibilityQuestion = {
        ...questionRowFromAttempt(attempt, undefined, attempt.screenshot_url, sourceQuestion),
        id: pyqJournalQuestionId(attempt.id)
      };
      void captureWeakPyqAttempt({ attempt, timeZone, compatibilityQuestion }).catch(
        (captureError: unknown) => {
          // The immutable exam receipt is already safe. Login/resume backfill
          // retries recovery capture without making the whole paper look lost.
          console.warn('[air] Exam recovery capture is waiting to retry.', captureError);
        }
      );
    }
    const finalizedCanonical = await db.sessions.get(finalized.session.id);
    await reconcileLinkedPlannerReceipt(
      finalizedCanonical?.planner_date ?? null,
      finalizedCanonical?.planner_block_id ?? null
    );
  }

  async function submitExam(reason: 'manual' | 'time-expired') {
    const session = loadedSessionRef.current;
    if (
      !manifest ||
      !userId ||
      !session ||
      session.config.mode !== 'exam' ||
      session.status !== 'active' ||
      questions.length === 0 ||
      submittingRef.current ||
      pausingSessionRef.current
    ) {
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setExamSubmitOpen(false);
    setSubmitError(null);
    try {
      await examWriteQueueRef.current.catch(() => undefined);
      const finalized = finalizePyqExam({
        userId,
        session: loadedSessionRef.current ?? session,
        questions,
        bankVersion: manifest.bankVersion,
        reason
      });
      await persistFinalizedExam(finalized, questions);
      loadedSessionRef.current = finalized.session;
      setLoadedSession(finalized.session);
      setCompleted(finalized.attempts);
      setFinished(true);
      // Review derives every question from this exam's durable receipts.
      navigate(`/session/${session.id}/review`);
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? `Exam was not submitted: ${error.message}`
          : 'Exam was not submitted. Your saved responses are still available.'
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  finalizeExamRef.current = submitExam;

  async function submitAnswer(
    options: { fastAnswer?: FastAnswer; committedAtMs?: number; skip?: boolean } = {}
  ) {
    // Skip commits at once, before the state update that records it has landed.
    const effectiveDecision: MarkDecision | null = options.skip ? 'SKIP' : decision;
    const effectiveConfidence = options.skip ? null : confidence;
    if (
      !current ||
      !userId ||
      !manifest ||
      !effectiveDecision ||
      submitted ||
      submitting ||
      submittingRef.current ||
      pausingSessionRef.current
    )
      return;
    const selected = effectiveDecision === 'SKIP' ? null : selectedAnswer(current);
    if (
      effectiveDecision !== 'SKIP' &&
      (selected == null ||
        (Array.isArray(selected) && selected.length === 0) ||
        (typeof selected === 'number' && !Number.isFinite(selected)))
    ) {
      return;
    }
    const committedAtMs = options.committedAtMs ?? Date.now();
    const activeSegmentStartedAtMs = Math.min(startedAt ?? committedAtMs, committedAtMs);
    setSubmitError(null);
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await practiceWriteQueueRef.current.catch(() => undefined);
      const session = pyqSessionId ? await db.pyq_sessions.get(pyqSessionId) : null;
      if (!session) {
        setSubmitError('The active set could not be found. Return to PYQ setup and resume it.');
        return;
      }
      const practiceDraft =
        session.config.mode !== 'exam' ? getPyqPracticeDraft(session, current.id) : null;
      const firstStartedAtMs = Date.parse(practiceDraft?.first_started_at ?? '');
      const questionStartedAtMs = Number.isFinite(firstStartedAtMs)
        ? Math.min(firstStartedAtMs, committedAtMs)
        : activeSegmentStartedAtMs;
      const timeSpentMs = practiceDraft
        ? practiceDraft.elapsed_ms + Math.max(0, committedAtMs - activeSegmentStartedAtMs)
        : undefined;
      const questionAttempts = await db.pyq_attempts
        .where('[pyq_session_id+question_uid]')
        .equals([session.id, current.id])
        .toArray();
      const priorAttempt = latestQuestionAttempt(questionAttempts, current.id);
      const attemptNumber = nextPyqAttemptNumber(questionAttempts, session.id, current.id);
      // A prior batch may have saved the immutable receipt before a later
      // session/journal write failed. Repair it instead of creating a new attempt.
      const existing =
        priorAttempt &&
        (priorAttempt.mark_decision !== 'SKIP' ||
          priorAttempt.id === pendingPracticeAttemptRef.current?.id ||
          !session.completed_question_uids.includes(current.id))
          ? priorAttempt
          : null;
      const elapsedMs = timeSpentMs ?? committedAtMs - questionStartedAtMs;
      if (
        !existing &&
        !options.fastAnswer &&
        session.config.mode !== 'exam' &&
        needsFastAnswerCheck(elapsedMs, effectiveDecision)
      ) {
        setFastCheck({
          questionUid: current.id,
          seconds: Math.max(1, Math.round(elapsedMs / 1000)),
          committedAtMs
        });
        return;
      }
      setFastCheck(null);
      const inputs = fastAnswerInputs(options.fastAnswer, effectiveDecision, effectiveConfidence);
      const screenshot =
        existing?.screenshot_url ?? (await capturePyqSnapshot(current, questionCaptureRef.current));
      setQuestionScreenshot(screenshot);
      const attempt: PyqAttemptRow = existing ?? {
        ...createPyqAttemptRow({
          userId,
          session,
          question: current,
          selectedAnswer: selected,
          decision: inputs.decision,
          confidence: inputs.confidence,
          bankVersion: manifest.bankVersion,
          questionStartedAtMs,
          committedAtMs,
          timeSpentMs,
          screenshotUrl: screenshot,
          attemptNumber,
          retryingSkippedAttempt: priorAttempt?.mark_decision === 'SKIP'
        }),
        ...inputs.extra
      };
      const nextSession =
        existing &&
        session.completed_question_uids.includes(current.id) &&
        session.current_question_uid !== current.id
          ? session
          : advancePyqSessionProgress(
              session,
              current.id,
              index + 1,
              attempt.time_spent_sec,
              attempt.attempted_at
            );
      const writes: Parameters<typeof writeLocalBatch>[0] = [
        { name: 'pyq_attempts', row: attempt },
        { name: 'pyq_sessions', row: nextSession }
      ];
      const recoveryNeeded = needsRecoveryCapture(attempt);
      let autoJournalSaved = false;
      let compatibilityQuestion: QuestionRow | null = null;
      if (attempt.mark_correct === true || recoveryNeeded) {
        const row = {
          ...questionRowFromAttempt(attempt, undefined, firstPyqImage(current.html) ?? screenshot),
          id: pyqJournalQuestionId(attempt.id)
        };
        writes.push({ name: 'questions', row });
        compatibilityQuestion = row;
        // Weak receipts are safely captured, but remain explicitly pending
        // analysis so the learner can still open TagFlow.
        autoJournalSaved = attempt.mark_correct === true && !recoveryNeeded;
      }
      pendingPracticeAttemptRef.current = attempt;
      await writeLocalBatch(writes);
      pendingPracticeAttemptRef.current = null;
      // A later answer to an already-scheduled question also moves its re-attempt ladder.
      const scheduled =
        !recoveryNeeded && apiConfigured
          ? await db.learning_items
              .where('[user_id+question_uid]')
              .equals([userId, current.id])
              .first()
          : undefined;
      if (compatibilityQuestion && (recoveryNeeded || scheduled)) {
        void captureWeakPyqAttempt({ attempt, timeZone, compatibilityQuestion })
          .then((captured) => {
            if (captured?.credit)
              setRecoveryCredit({ attemptId: attempt.id, credit: captured.credit });
          })
          .catch((captureError: unknown) => {
            // The answer receipt remains committed; account bootstrap retries
            // this idempotent recovery write after refresh or reconnection.
            console.warn('[air] Practice recovery capture is waiting to retry.', captureError);
          });
      }
      loadedSessionRef.current = nextSession;
      setLoadedSession(nextSession);
      setSubmitted(attempt);
      setCompleted((rows) =>
        rows.some((row) => row.id === attempt.id)
          ? rows.map((row) => (row.id === attempt.id ? attempt : row))
          : [...rows, attempt]
      );
      if (autoJournalSaved) {
        setJournalSaved(true);
        setAnalyzedCount((count) => count + 1);
      }
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? `Could not finish saving your answer: ${error.message}. Retry to finish saving.`
          : 'Could not finish saving your answer. Your selection is still here; try again.'
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function saveJournalAnalysis(draft: TagDraft) {
    if (!current || !submitted || !userId) return;
    const imageUrl = (await safeQuestionImageUrl()) ?? (await journalImageUrl(draft));
    const row = {
      ...questionRowFromAttempt(submitted, draft, imageUrl),
      id: pyqJournalQuestionId(submitted.id)
    };
    await persistJournalRow(row, draft.pattern_name, draft.outcome);
    await markLearningAnalysisCompleted({
      userId,
      sourceAttemptId: submitted.id,
      timeZone
    });
    setJournalOpen(false);
  }

  /** Save a 15-second reason for any answer in this set, current or earlier. */
  async function saveQuickDiagnosis(
    attempt: PyqAttemptRow,
    question: PyqQuestion,
    diagnosis: QuickDiagnosisResult
  ) {
    if (!userId) return;
    const isCurrent = attempt.id === submitted?.id && question.id === current?.id;
    const imageUrl = isCurrent
      ? ((await safeQuestionImageUrl()) ?? (await journalImageUrl()))
      : ((await resolvePyqJournalImageUrl(question.html).catch(() =>
          firstPyqImage(question.html)
        )) ?? pyqQuestionSnapshotDataUrl(question));
    const row: QuestionRow = {
      ...questionRowFromAttempt(attempt, undefined, imageUrl, question),
      id: pyqJournalQuestionId(attempt.id),
      outcome: diagnosis.outcome,
      root_cause: diagnosis.rootCause,
      trigger_sentence: diagnosis.fix
    };
    await persistJournalRow(row, null, diagnosis.outcome);
    await markLearningAnalysisCompleted({ userId, sourceAttemptId: attempt.id, timeZone });
  }

  async function markSessionComplete() {
    if (!pyqSessionId) throw new Error('The active Practice session could not be found.');
    await practiceWriteQueueRef.current.catch(() => undefined);
    const session = await db.pyq_sessions.get(pyqSessionId);
    if (!session) throw new Error('The active Practice session could not be found.');
    if (session.status === 'completed') return;
    if (session.status !== 'active') {
      throw new Error('This Practice session is no longer active. Resume it before finishing.');
    }
    if (!session.question_uids.every((uid) => session.completed_question_uids.includes(uid))) {
      throw new Error('Answer or explicitly skip every question before finishing the set.');
    }
    const completedSession = completePyqSession(session);
    const existingCanonical = await db.sessions.get(session.id);
    await writeLocalBatch([
      { name: 'pyq_sessions', row: completedSession },
      {
        name: 'sessions',
        row: pyqPracticeSessionRow(
          completedSession,
          pyqPracticeSubject(questions),
          timeZone,
          existingCanonical
        )
      }
    ]);
    await reconcileLinkedPlannerReceipt(
      existingCanonical?.planner_date ?? null,
      existingCanonical?.planner_block_id ?? null
    );
    loadedSessionRef.current = completedSession;
    setLoadedSession(completedSession);
  }

  async function navigatePractice(nextIndex: number, incomingChoices?: string[]) {
    if (
      nextIndex < 0 ||
      nextIndex >= questions.length ||
      loading ||
      submittingRef.current ||
      pausingSessionRef.current
    )
      return;
    const target = questions[nextIndex];
    const targetAttempt = latestQuestionAttempt(completedRef.current, target.id);
    if (incomingChoices && targetAttempt && targetAttempt.mark_decision !== 'SKIP') return;
    if (nextIndex === index) {
      document.getElementById(`practice-question-${index}`)?.scrollIntoView?.({ block: 'start' });
      return;
    }
    setFastCheck(null);
    setSubmitError(null);
    try {
      const session =
        loadedSessionRef.current ?? (pyqSessionId ? await db.pyq_sessions.get(pyqSessionId) : null);
      if (!session || !current) throw new Error('The active practice set could not be found.');
      const nowMs = Date.now();
      const outgoing = !submitted
        ? {
            questionUid: current.id,
            selectedAnswer: selectedAnswer(current),
            markDecision: decision,
            confidence
          }
        : null;
      const alignedSession = outgoing
        ? {
            ...session,
            current_question_uid: current.id,
            current_question_started_at: new Date(Math.min(startedAt ?? nowMs, nowMs)).toISOString()
          }
        : session;
      let next = navigatePyqPracticeQuestion(
        alignedSession,
        questions[nextIndex].id,
        outgoing,
        nowMs
      );
      if (incomingChoices) {
        const previousDraft = getPyqPracticeDraft(next, target.id);
        const incomingDraft = {
          question_uid: target.id,
          selected_answer:
            answerInputType(target) === 'MSQ'
              ? incomingChoices.slice().sort()
              : (incomingChoices[0] ?? null),
          mark_decision: incomingChoices.length ? ('MARK' as const) : null,
          confidence: null,
          elapsed_ms: previousDraft?.elapsed_ms ?? 0,
          first_started_at: previousDraft?.first_started_at ?? new Date(nowMs).toISOString()
        };
        // Hydration reads this checkpoint after the active card changes. Save the
        // clicked option with both draft aliases so it cannot restore an old answer.
        next = {
          ...next,
          config: {
            ...next.config,
            practiceDraft: incomingDraft,
            practiceDrafts: { ...next.config.practiceDrafts, [target.id]: incomingDraft }
          }
        };
      }
      loadedSessionRef.current = next;
      setLoadedSession(next);
      questionStartRef.current = { questionUid: questions[nextIndex].id, startedAtMs: nowMs };
      setIndex(nextIndex);

      const queued = practiceWriteQueueRef.current
        .catch(() => undefined)
        .then(() => writeLocal('pyq_sessions', next));
      practiceWriteQueueRef.current = queued;
      void queued.catch((error: unknown) => {
        setSubmitError(
          error instanceof Error
            ? `Practice draft was not saved: ${error.message}`
            : 'Practice draft was not saved. Try the action again.'
        );
      });
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? `Could not change questions: ${error.message}`
          : 'Could not change questions. Your draft is still here.'
      );
    }
  }

  async function changePracticeView(practiceView: 'single' | 'multiple') {
    if (!pyqSessionId || loading || submittingRef.current || pausingSessionRef.current) return;
    try {
      const session = loadedSessionRef.current ?? (await db.pyq_sessions.get(pyqSessionId));
      if (!session) throw new Error('The active practice set could not be found.');
      const next = {
        ...session,
        config: { ...session.config, practiceView },
        updated_at: new Date().toISOString()
      };
      loadedSessionRef.current = next;
      setLoadedSession(next);
      setConfig((currentConfig) => ({ ...currentConfig, practiceView }));
      setSubmitError(null);

      const queued = practiceWriteQueueRef.current
        .catch(() => undefined)
        .then(() => writeLocal('pyq_sessions', next));
      practiceWriteQueueRef.current = queued;
      void queued.catch((error: unknown) => {
        setSubmitError(
          error instanceof Error ? error.message : 'Could not save the practice view. Try again.'
        );
      });
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : 'Could not save the practice view. Try again.'
      );
    }
  }

  /** Insert an unseen same-topic question straight after the current one. */
  async function addSimilarNext(question: PyqQuestion) {
    if (!pyqSessionId) throw new Error('The active practice set could not be found.');
    if (loading || submittingRef.current || pausingSessionRef.current)
      throw new Error('Wait for the current save to finish, then try again.');
    const session = loadedSessionRef.current ?? (await db.pyq_sessions.get(pyqSessionId));
    if (!session) throw new Error('The active practice set could not be found.');
    if (!session.question_uids.includes(question.id)) {
      const position = Math.min(index + 1, session.question_uids.length);
      const next: PyqSessionRow = {
        ...session,
        question_uids: [
          ...session.question_uids.slice(0, position),
          question.id,
          ...session.question_uids.slice(position)
        ],
        updated_at: new Date().toISOString()
      };
      loadedSessionRef.current = next;
      setLoadedSession(next);
      setQuestions((rows) =>
        rows.some((row) => row.id === question.id)
          ? rows
          : [...rows.slice(0, position), question, ...rows.slice(position)]
      );
      const queued = practiceWriteQueueRef.current
        .catch(() => undefined)
        .then(() => writeLocal('pyq_sessions', next));
      practiceWriteQueueRef.current = queued;
      await queued;
    }
    setSimilar((value) =>
      value && value.question?.id === question.id ? { ...value, added: true } : value
    );
  }

  async function goNext() {
    if (loading || submittingRef.current || pausingSessionRef.current) return;
    const allCompleted = questions.every((question) =>
      completed.some((attempt) => attempt.question_uid === question.id)
    );
    if (
      index + 1 < questions.length &&
      !(loadedSession?.config.practiceView === 'multiple' && allCompleted)
    ) {
      await navigatePractice(index + 1);
      return;
    }
    const unansweredIndex = questions.findIndex(
      (question) => !completed.some((attempt) => attempt.question_uid === question.id)
    );
    if (unansweredIndex >= 0) {
      await navigatePractice(unansweredIndex);
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await markSessionComplete();
      window.scrollTo({ top: 0, behavior: 'auto' });
      setFinished(true);
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? `Could not continue this practice set: ${error.message}`
          : 'Could not finish this practice set. Try again.'
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  function goPrevious() {
    void navigatePractice(index - 1);
  }

  function exitSet() {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setQuestions([]);
    setFinished(false);
    setIndex(0);
    setPyqSessionId(null);
    loadedSessionRef.current = null;
    setLoadedSession(null);
  }

  if (!manifest) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="GATE PYQs" description="Opening the online question bank…" />
        <Card>
          <CardBody className="py-12 text-center text-[13px] text-text-faint">
            <p>{manifestError ?? 'Checking 37 years of papers…'}</p>
            {manifestError ? (
              <Button className="mt-4" onClick={() => setBankRetry((value) => value + 1)}>
                Retry question bank
              </Button>
            ) : null}
          </CardBody>
        </Card>
      </div>
    );
  }

  if (questions.length === 0 && searchParams.get('testSeries')) {
    return (
      <div className="flex flex-col gap-4">
        <PageHeader title="Tests" description="Opening the test as a timed exam…" />
        <Card>
          <CardBody className="flex flex-col items-center gap-3 py-12 text-center text-[13px]">
            <p className={startError ? 'text-danger' : 'text-text-faint'} role="status">
              {startError ?? 'Loading questions…'}
            </p>
            {startError ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  disabled={loading}
                  onClick={() =>
                    void startTestSeries(
                      searchParams.get('testSeries')!,
                      searchParams.get('allowReserved') === '1'
                    )
                  }
                >
                  Try again
                </Button>
                <Button variant="ghost" onClick={() => navigate('/tests')}>
                  Back to Tests
                </Button>
              </div>
            ) : null}
          </CardBody>
        </Card>
      </div>
    );
  }

  if (questions.length === 0) {
    const memoryRepairId = searchParams.get('memoryRepairId');
    if (memoryRepairId)
      return (
        <MemoryPracticeStart
          repairId={memoryRepairId}
          loading={loading}
          error={startError}
          onStart={() => void startPractice()}
        />
      );
    return (
      <PracticeSetup
        manifest={manifest}
        attempts={attempts}
        activeSession={activePyqSession ?? null}
        savedSessions={(pausedPyqSessions ?? []).filter(
          (session) =>
            !manifest?.practiceQuestionUids ||
            session.question_uids.every((uid) => manifest.practiceQuestionUids!.includes(uid))
        )}
        completedSessions={completedPyqSessions ?? []}
        evidenceInsights={pyqEvidenceInsights}
        config={config}
        setConfig={setConfig}
        recommendationPreset={recommendationPreset}
        showRecommendedSetup={!coreSetupOnly}
        isCoreOnly={coreSetupOnly}
        recommendedSelection={recommendedSelection}
        recommendationLoading={recommendationLoading}
        recommendationError={recommendationError}
        savedPrescriptions={savedPrescriptions}
        includeReservedBenchmarkQuestions={includeReservedBenchmarkQuestions}
        closedBookConfirmed={closedBookConfirmed}
        loading={loading}
        error={startError}
        onResume={(session) => void resumeSession(session)}
        onSave={(session) => void saveSession(session)}
        onEndAndSave={(session) => void endAndSaveSession(session)}
        onEndStale={(sessions) => void endStaleSessions(sessions)}
        onDiscard={(session) => void discardSession(session)}
        onReview={(session) => navigate(`/session/${session.id}/review`)}
        onIncludeReservedBenchmarkQuestions={setIncludeReservedBenchmarkQuestions}
        onClosedBookConfirmed={setClosedBookConfirmed}
        onRecommendationPreset={selectRecommendationPreset}
        onRegenerateSeed={regenerateSelectionSeed}
        onSavePrescription={savePrescription}
        onLoadPrescription={loadPrescription}
        onDeletePrescription={deletePyqPrescription}
        onPracticeEvidenceSubset={practiceEvidenceSubset}
        onAddEvidenceToRecovery={(questionUids) => void addEvidenceToRecovery(questionUids)}
        onAnalyzeEvidenceFirst={analyzeEvidenceFirst}
        onPlanEvidenceRepair={planEvidenceRepair}
        onTryEvidenceTransfer={tryEvidenceTransfer}
        onStart={() => void startPractice()}
        onStartTestSeries={(bookSlug) => void startPractice(bookSlug)}
      />
    );
  }

  if (finished) {
    const graded = completed.filter((attempt) => attempt.mark_correct != null);
    const correct = graded.filter((attempt) => attempt.mark_correct).length;
    const skipped = completed.filter((attempt) => attempt.mark_decision === 'SKIP').length;
    const exactScores = aggregatePyqAttemptScores(completed);
    const guessSim = simulateSkippingGuesses(completed);
    const completionSummary = loadedSession
      ? buildPyqSessionSummary(loadedSession, completed)
      : null;
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <PageHeader
          title="Practice set complete"
          description={`${completed.length} immutable ${plural(completed.length, 'attempt')} saved without exposing a key early.`}
        />
        <PendingDiagnoses attempts={completed} questions={questions} onSave={saveQuickDiagnosis} />
        {loadedSession && <PracticeWrapUp sessionId={loadedSession.id} />}
        {loadedSession && <MemoryPracticeResult session={loadedSession} attempts={completed} />}
        <Card>
          <CardBody className="p-6 sm:p-8">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-success-faint text-success">
                <Check size={23} />
              </span>
              <div>
                <p className="font-display text-[21px] font-bold text-text">Set closed cleanly</p>
                <p className="text-[13px] text-text-muted">
                  Your answers are saved. Reflection is optional.
                </p>
              </div>
            </div>
            <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['Submitted', completed.length],
                ['Correct', correct],
                ['Left blank', skipped],
                ['Journal records', analyzedCount]
              ].map(([label, value]) => (
                <div
                  key={String(label)}
                  className="rounded border border-border bg-bg-overlay/35 p-3"
                >
                  <p className="u-label">{label}</p>
                  <p className="u-num mt-1 text-[24px] font-semibold text-text">{value}</p>
                </div>
              ))}
            </div>
            <p className="mt-4 text-[12px] text-text-faint">
              Graded accuracy:{' '}
              {graded.length
                ? `${Math.round((correct / graded.length) * 100)}% across ${graded.length} answered questions`
                : 'no graded answers in this set'}
              .
            </p>
            <p className="mt-2 text-[12px] text-text-muted">
              GATE-rule score from stored metadata:{' '}
              <span className="u-num font-semibold text-text">
                {exactScores.scoreMarks.toFixed(2).replace(/\.00$/, '')} /{' '}
                {exactScores.maxMarks.toFixed(2).replace(/\.00$/, '')}
              </span>{' '}
              marks across {exactScores.coveredCount} of {completed.length} receipts
              {exactScores.coveredCount < completed.length
                ? '; the rest are excluded because stored type/marks metadata is incomplete or inconsistent.'
                : '.'}
            </p>
            {guessSim.recoveredThirds > 0 ? (
              <p className="mt-2 text-[12px] text-text-muted">
                Guesses cost you{' '}
                <span className="u-num font-semibold text-warn">
                  {thirdsToMarks(guessSim.recoveredThirds).toFixed(2).replace(/\.00$/, '')} marks
                </span>{' '}
                across {guessSim.guessedWrong} {plural(guessSim.guessedWrong, 'guess')} — skipping
                them would have scored{' '}
                <span className="u-num font-semibold text-text">
                  {thirdsToMarks(guessSim.withoutGuessesThirds).toFixed(2).replace(/\.00$/, '')}
                </span>
                .
              </p>
            ) : null}
          </CardBody>
        </Card>

        {completionSummary ? (
          <PyqImprovementInsights questions={completionSummary.questions} />
        ) : null}

        <Card>
          <CardBody className="p-6 sm:p-8">
            <section aria-labelledby="practice-next-step">
              <h3 id="practice-next-step" className="font-display text-[17px] font-bold text-text">
                What would you like to do next?
              </h3>
              <p className="mt-1 text-[12px] text-text-muted">
                This session is already saved. Choose the destination that matches your next task.
              </p>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {pyqSessionId ? (
                  <button
                    type="button"
                    onClick={() => navigate(`/session/${pyqSessionId}/review`)}
                    className="group flex min-h-[92px] items-start gap-3 rounded border border-accent bg-accent p-4 text-left text-accent-contrast shadow-key transition-all hover:-translate-y-px hover:bg-accent-hover hover:shadow-key-hover focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent-faint"
                  >
                    <BarChart3 size={19} className="mt-0.5 shrink-0" />
                    <span>
                      <span className="block text-[13.5px] font-semibold">
                        View detailed report
                      </span>
                      <span className="mt-1 block text-[11px] leading-relaxed opacity-85">
                        Review your score, timing, and every submitted answer.
                      </span>
                    </span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() =>
                    tryEvidenceTransfer(completed.map((attempt) => attempt.question_uid))
                  }
                  className="group flex min-h-[92px] items-start gap-3 rounded border border-success bg-success-faint p-4 text-left text-text shadow-sm transition-all hover:-translate-y-px hover:shadow-card focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-success-faint"
                >
                  <Route size={18} className="mt-0.5 shrink-0 text-success" />
                  <span>
                    <span className="u-label block text-success">Recommended next</span>
                    <span className="mt-1 block text-[13.5px] font-semibold">
                      Try fresh transfer questions
                    </span>
                    <span className="mt-1 block text-[11px] leading-relaxed text-text-muted">
                      Test the same concepts on unseen questions—the stronger evidence of learning.
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void startPractice()}
                  disabled={loading}
                  className="group flex min-h-[92px] items-start gap-3 rounded border border-border bg-bg-raised p-4 text-left text-text shadow-sm transition-all hover:-translate-y-px hover:border-border-hover hover:shadow-card focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent-faint disabled:cursor-wait disabled:opacity-50"
                >
                  <Shuffle size={18} className="mt-0.5 shrink-0 text-ink-violet" />
                  <span>
                    <span className="block text-[13.5px] font-semibold">
                      Start a new set with the same filters
                    </span>
                    <span className="mt-1 block text-[11px] leading-relaxed text-text-muted">
                      Pull another batch from the same subject, years, type, and history.
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={exitSet}
                  className="group flex min-h-[92px] items-start gap-3 rounded border border-border bg-bg-overlay/25 p-4 text-left text-text transition-all hover:-translate-y-px hover:border-border-hover hover:bg-bg-overlay/50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent-faint"
                >
                  <SlidersHorizontal size={18} className="mt-0.5 shrink-0 text-text-muted" />
                  <span>
                    <span className="block text-[13.5px] font-semibold">
                      Choose a different set
                    </span>
                    <span className="mt-1 block text-[11px] leading-relaxed text-text-muted">
                      Return to setup to change the mode, subject, or filters.
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void repeatCurrentSet()}
                  disabled={loading}
                  className="group flex min-h-[76px] items-start gap-3 rounded border border-border bg-bg-overlay/20 p-4 text-left text-text-muted transition-colors hover:border-border-hover hover:bg-bg-overlay/45 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent-faint disabled:cursor-wait disabled:opacity-50 sm:col-span-2"
                >
                  <RotateCcw size={17} className="mt-0.5 shrink-0 text-text-faint" />
                  <span>
                    <span className="block text-[12.5px] font-semibold text-text">
                      Repeat this exact set · secondary drill
                    </span>
                    <span className="mt-1 block text-[10.5px] leading-relaxed text-text-faint">
                      Useful for mechanics, but repetition alone does not count as transfer or
                      durable mastery.
                    </span>
                  </span>
                </button>
              </div>
            </section>
          </CardBody>
        </Card>
      </div>
    );
  }

  if (!current) return null;
  const multiplePractice = loadedSession?.config.practiceView === 'multiple';
  const inputType = answerInputType(current);
  const hasAnswer =
    inputType === 'NAT'
      ? numeric.trim() !== '' && Number.isFinite(Number(numeric))
      : choices.length > 0;
  const canSubmit = !!decision && (decision === 'SKIP' || hasAnswer) && !submitting && !loading;
  const previouslySkipped = latestCurrentAttempt?.mark_decision === 'SKIP' && !submitted;

  if (
    loadedSession?.config.mode === 'exam' &&
    loadedSession.config.examState &&
    loadedSession.status === 'active'
  ) {
    const paletteCounts = pyqExamPaletteCounts(loadedSession, questions);
    const sectionSummaries = pyqExamSectionSummaries(loadedSession, questions);
    const currentHasAnswer = isPyqExamAnswerPresent(
      current,
      loadedSession.config.examState.responses[current.id]
    );
    return (
      <>
        <PyqExamWorkspace
          session={loadedSession}
          questions={questions}
          index={index}
          choices={choices}
          numeric={numeric}
          remainingSec={examRemainingSec}
          submitting={submitting}
          error={submitError}
          onChoices={changeExamChoices}
          onNumeric={changeExamNumeric}
          onConfidence={changeExamConfidence}
          onNavigate={navigateExam}
          onMarkAndNext={markExamForReviewAndNext}
          onClear={clearExamResponse}
          onSaveAndNext={saveExamAndNext}
          onPrevious={() => navigateExam(index - 1)}
          onSubmit={() => setExamSubmitOpen(true)}
          onPause={() => void saveSession(loadedSession)}
          shortcutsEnabled={!examSubmitOpen}
        />
        <Dialog
          open={examSubmitOpen}
          onClose={() => {
            if (!submitting) setExamSubmitOpen(false);
          }}
          title="Submit timed exam?"
          className="max-w-xl"
        >
          <p className="text-[13px] leading-relaxed text-text-muted">
            Submission locks every response and reveals the answer keys in your detailed report. You
            cannot edit this exam afterward.
          </p>
          {sectionSummaries.length > 1 ? (
            <div className="mt-4 overflow-x-auto rounded border border-border">
              <table className="w-full min-w-[460px] text-[12.5px]">
                <caption className="sr-only">Responses by section</caption>
                <thead>
                  <tr className="border-b border-border bg-bg-overlay/45 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-text-faint">
                    <th scope="col" className="px-3 py-2 text-left">
                      Section
                    </th>
                    <th scope="col" className="px-2 py-2 text-right">
                      Answered
                    </th>
                    <th scope="col" className="px-2 py-2 text-right">
                      Not answered
                    </th>
                    <th scope="col" className="px-2 py-2 text-right">
                      Marked
                    </th>
                    <th scope="col" className="px-3 py-2 text-right">
                      Not visited
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    ...sectionSummaries,
                    { name: 'Total', total: questions.length, counts: paletteCounts }
                  ].map(({ name, total, counts }) => (
                    <tr
                      key={name}
                      className={cn(
                        'border-b border-border/70 last:border-b-0',
                        name === 'Total' && 'bg-bg-overlay/30 font-semibold'
                      )}
                    >
                      <th scope="row" className="px-3 py-2 text-left font-medium text-text">
                        {name}{' '}
                        <span className="u-num text-[11px] font-normal text-text-faint">
                          ({total})
                        </span>
                      </th>
                      <td className="u-num px-2 py-2 text-right text-text">
                        {counts.answered + counts.answeredAndMarked}
                      </td>
                      <td className="u-num px-2 py-2 text-right text-text">{counts.notAnswered}</td>
                      <td className="u-num px-2 py-2 text-right text-text">
                        {counts.markedForReview}
                      </td>
                      <td className="u-num px-3 py-2 text-right text-text">{counts.notVisited}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="border-t border-border px-3 py-2 text-[11px] text-text-faint">
                Answered includes answered & marked for review; those answers are scored.
              </p>
            </div>
          ) : (
            <div className="mt-4 overflow-hidden rounded border border-border">
              <div className="grid grid-cols-[minmax(0,1fr)_70px] border-b border-border bg-bg-overlay/45 px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-faint">
                <span>Status</span>
                <span className="text-right">Questions</span>
              </div>
              {[
                ['Answered', paletteCounts.answered],
                ['Answered & marked for review', paletteCounts.answeredAndMarked],
                ['Not answered', paletteCounts.notAnswered],
                ['Marked for review', paletteCounts.markedForReview],
                ['Not visited', paletteCounts.notVisited]
              ].map(([label, value]) => (
                <div
                  key={String(label)}
                  className="grid grid-cols-[minmax(0,1fr)_70px] border-b border-border/70 px-3 py-2.5 text-[13px] last:border-b-0"
                >
                  <span className="text-text-muted">{label}</span>
                  <span className="u-num text-right font-semibold text-text">{value}</span>
                </div>
              ))}
            </div>
          )}
          <p className="mt-3 text-[11px] leading-relaxed text-text-faint">
            Question {index + 1} is {currentHasAnswer ? 'answered' : 'currently blank'}. You have{' '}
            <span className="u-num font-semibold text-text">
              {secondsToClock(examRemainingSec)}
            </span>{' '}
            remaining.
          </p>
          <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-border pt-4">
            <Button onClick={() => setExamSubmitOpen(false)} disabled={submitting}>
              Return to exam
            </Button>
            <Button
              variant="primary"
              onClick={() => void submitExam('manual')}
              disabled={submitting}
            >
              {submitting ? 'Submitting…' : 'Submit exam'}
            </Button>
          </div>
        </Dialog>
      </>
    );
  }

  if (journalOpen && submitted) {
    return (
      <div className="mx-auto w-full max-w-4xl">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <button
            type="button"
            onClick={() => setJournalOpen(false)}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-text-muted hover:text-text"
          >
            <ArrowLeft size={14} /> Back to answer
          </button>
          <div className="flex flex-col items-end">
            <Button
              variant="ghost"
              size="sm"
              disabled={loading || submitting || !loadedSession}
              onClick={() => {
                if (loadedSession) void saveSession(loadedSession);
              }}
              aria-label="Save and exit"
              aria-describedby="pyq-analysis-pause-hint"
              className="-mr-2 whitespace-nowrap"
            >
              <Pause size={14} />
              {loading ? 'Saving…' : 'Save and exit'}
            </Button>
            <span id="pyq-analysis-pause-hint" className="text-[9.5px] text-text-faint">
              Your answers and time so far are saved.
            </span>
          </div>
        </div>
        {submitError ? (
          <p role="alert" className="mb-3 text-[12px] leading-relaxed text-danger">
            {submitError}
          </p>
        ) : null}
        <Card>
          <CardBody className="p-5 sm:p-6">
            <TagFlow
              subject={current.subject}
              patterns={patterns}
              questionLabel={`${current.paperLabel} · Q ${current.number}`}
              timeSpentSec={submitted.time_spent_sec}
              initialSource={sourceDraft(current, questionScreenshot)}
              sourceLocked
              onSave={saveJournalAnalysis}
              onCancel={() => setJournalOpen(false)}
            />
          </CardBody>
        </Card>
      </div>
    );
  }

  function changePracticeChoices(nextChoices: string[]) {
    if (submitted || submittingRef.current || loading) return;
    if (
      choices.length === nextChoices.length &&
      choices.every((choice) => nextChoices.includes(choice))
    ) {
      return;
    }
    setChoices(nextChoices);
    // "How sure" belongs to an answer: changing an answer clears it, a first answer keeps it.
    const keptConfidence = choices.length === 0 ? confidence : null;
    setConfidence(keptConfidence);
    setDecision(nextChoices.length > 0 ? decisionForConfidence(keptConfidence) : null);
  }

  function changePracticeNumeric(nextNumeric: string) {
    if (submitted || submittingRef.current || loading || nextNumeric === numeric) return;
    setNumeric(nextNumeric);
    const keptConfidence = numeric.trim() === '' ? confidence : null;
    setConfidence(keptConfidence);
    setDecision(nextNumeric.trim().length > 0 ? decisionForConfidence(keptConfidence) : null);
  }

  // Weak answers get a 15-second reason before moving on; the reason feeds the re-attempt cue.
  const needsWhy =
    !!submitted && !journalSaved && needsQuickDiagnosis(submitted, needsRecoveryCapture(submitted));
  const activeQuestionWorkspace = (
    <div className="flex min-w-0 flex-col gap-4">
      <div ref={questionCaptureRef}>
        <Card className="overflow-hidden">
          <CardHeader
            title={
              <span className="flex flex-wrap items-center gap-2">
                <span>{current.paperLabel}</span>
                <span className="text-border-hover">/</span>
                <span>Q {current.number}</span>
              </span>
            }
            aside={
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="accent">
                  {loadedSession?.config.hideTopicLabels && !submitted
                    ? 'Mixed practice'
                    : current.subject}
                </Badge>
                <Badge>{current.type}</Badge>
                <Badge>{pyqMarksLabel(current)}</Badge>
              </div>
            }
          />
          <CardBody className="p-5 sm:p-7">
            <PyqQuestionContent
              html={multiplePractice ? pyqPracticeQuestionStem(current) : current.html}
            />
          </CardBody>
        </Card>
      </div>

      <QuestionAttemptTimeline
        questionUid={current.id}
        attempts={[...attempts, ...completed]}
        journalQuestions={journalQuestions}
      />

      {!isPyqAutoGradable(current) ? (
        <p role="status" className="rounded border border-warn/25 bg-warn-faint p-3 text-[13px]">
          This archived question has no automatically verifiable answer. Skip it to continue; it
          will not be counted as incorrect.
        </p>
      ) : null}
      <Card>
        <CardBody
          className={cn(
            'grid gap-5 p-4 sm:p-5',
            !multiplePractice && 'lg:grid-cols-[minmax(0,1fr)_minmax(310px,0.7fr)]'
          )}
        >
          {multiplePractice ? (
            <PyqPracticeAnswer
              question={current}
              choices={choices}
              numeric={numeric}
              disabled={!!submitted || submitting || loading}
              showStem={false}
              onChoices={changePracticeChoices}
              onNumeric={changePracticeNumeric}
            />
          ) : (
            <AnswerPad
              question={current}
              choices={choices}
              numeric={numeric}
              disabled={!!submitted || submitting || loading}
              onChoices={changePracticeChoices}
              onNumeric={changePracticeNumeric}
            />
          )}
          <div
            className={cn(
              'flex flex-col gap-4',
              !multiplePractice &&
                'border-t border-border pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0'
            )}
          >
            {!multiplePractice || hasAnswer ? (
              <PracticeConfidenceButtons
                confidence={confidence}
                decision={decision}
                disabled={!!submitted || submitting || loading}
                onChange={(newConfidence, newDecision) => {
                  setConfidence(newConfidence);
                  setDecision(newDecision);
                  if (newDecision === 'SKIP') {
                    setChoices([]);
                    setNumeric('');
                  }
                }}
              />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[12px] text-text-muted">
                  {decision === 'SKIP'
                    ? 'This question will be left blank.'
                    : 'Select an answer. Confidence is optional.'}
                </p>
                <Button
                  aria-label="Left blank: skipped"
                  aria-pressed={decision === 'SKIP'}
                  disabled={!!submitted || submitting || loading}
                  onClick={() => {
                    setChoices([]);
                    setNumeric('');
                    setConfidence(null);
                    setDecision('SKIP');
                  }}
                >
                  Skip question
                </Button>
              </div>
            )}
            {!submitted ? (
              <div>
                {previouslySkipped ? (
                  <p className="mb-3 rounded border border-warn/25 bg-warn-faint px-3 py-2 text-[12px] leading-relaxed text-text-muted">
                    Previously skipped — you can answer it now. Once committed, the answer is
                    locked.
                  </p>
                ) : null}
                {fastCheck?.questionUid === current.id ? (
                  <FastAnswerCheck
                    seconds={fastCheck.seconds}
                    busy={submitting}
                    onChoose={(choice) =>
                      void submitAnswer({
                        fastAnswer: choice,
                        committedAtMs: fastCheck.committedAtMs
                      })
                    }
                    onCancel={() => setFastCheck(null)}
                  />
                ) : (
                  <Button
                    variant="primary"
                    onClick={() => void submitAnswer()}
                    disabled={!canSubmit}
                    className="w-full"
                  >
                    {submitting ? 'Saving answer…' : 'Commit & reveal key'}
                  </Button>
                )}
                {!submitting && decision !== 'SKIP' && !canSubmit ? (
                  <p className="mt-2 text-[12px] text-text-muted">
                    {hasAnswer
                      ? 'Select an answer to check it.'
                      : 'Select an answer or skip this question to continue.'}
                  </p>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-2">
                  {index > 0 ? (
                    <Button onClick={goPrevious} disabled={submitting || loading}>
                      <ArrowLeft size={15} /> Previous question
                    </Button>
                  ) : null}
                  {previouslySkipped ? (
                    <Button onClick={() => void goNext()} disabled={submitting || loading}>
                      Keep skipped & next <ArrowRight size={15} />
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                <ResultPanel question={current} attempt={submitted} />
                {recoveryCredit?.attemptId === submitted.id ? (
                  <RecoveryCreditNote credit={recoveryCredit.credit} />
                ) : null}
                {needsWhy ? (
                  <QuickDiagnosis
                    key={submitted.id}
                    attempt={submitted}
                    saveLabel="Save and continue"
                    onSave={async (diagnosis) => {
                      await saveQuickDiagnosis(submitted, current, diagnosis);
                      await goNext();
                    }}
                    onLater={() => void goNext()}
                  />
                ) : (
                  <QuickPracticeSignals attemptId={submitted.id} />
                )}
                {similar?.attemptId === submitted.id ? (
                  <SimilarQuestionOffer
                    missed={current}
                    similar={similar.question}
                    added={similar.added}
                    onAdd={addSimilarNext}
                  />
                ) : null}
                <div className="flex flex-wrap gap-2">
                  {index > 0 ? (
                    <Button onClick={goPrevious} disabled={loading || submitting}>
                      <ArrowLeft size={15} /> Previous question
                    </Button>
                  ) : null}
                  <Button
                    variant={needsWhy ? 'secondary' : 'primary'}
                    onClick={goNext}
                    disabled={loading || submitting}
                  >
                    {loadedSession?.config.practiceView === 'multiple' &&
                    questions.every((question) =>
                      completed.some((attempt) => attempt.question_uid === question.id)
                    )
                      ? 'Finish set'
                      : index + 1 === questions.length
                        ? questions.every((question) =>
                            completed.some((attempt) => attempt.question_uid === question.id)
                          )
                          ? 'Finish set'
                          : 'Next unanswered question'
                        : 'Next question'}
                    <ArrowRight size={15} />
                  </Button>
                  <Button
                    variant="secondary"
                    onClick={() =>
                      queueOrOpenDebrief({
                        attemptId: submitted.id,
                        questionUid: current.id,
                        subject: current.subject,
                        topic: current.topic,
                        selectedOption: Array.isArray(submitted.selected_answer)
                          ? submitted.selected_answer.join(',')
                          : String(submitted.selected_answer ?? ''),
                        correctOption: Array.isArray(submitted.correct_answer)
                          ? submitted.correct_answer.join(',')
                          : String(submitted.correct_answer ?? ''),
                        timeSpentSeconds: submitted.time_spent_sec ?? 0
                      })
                    }
                    disabled={loading || submitting}
                  >
                    Debug thinking
                  </Button>
                  {journalSaved ? (
                    <Badge tone="success" className="self-center">
                      Saved to journal
                    </Badge>
                  ) : needsWhy ? (
                    <Button
                      variant="ghost"
                      onClick={() => setJournalOpen(true)}
                      disabled={loading || submitting}
                    >
                      Full analysis
                    </Button>
                  ) : submitted.mark_correct === false ? (
                    <Button onClick={() => setJournalOpen(true)} disabled={loading || submitting}>
                      Continue analysis
                    </Button>
                  ) : (
                    <Button onClick={() => setJournalOpen(true)} disabled={loading || submitting}>
                      Analyze in Journal
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        </CardBody>
      </Card>
    </div>
  );

  if (!multiplePractice) {
    const allCompleted = questions.every((question) =>
      completed.some((attempt) => attempt.question_uid === question.id)
    );
    const nextLabel =
      index + 1 === questions.length
        ? allCompleted
          ? 'Finish set'
          : 'Next unanswered question'
        : 'Next question';
    const focusDots: FocusDot[] = questions.map((question) => {
      const attempt = latestQuestionAttempt(completed, question.id);
      if (!attempt) return 'open';
      if (attempt.mark_decision === 'SKIP') return 'skipped';
      if (attempt.mark_correct === true) return 'right';
      if (attempt.mark_correct === false) return 'wrong';
      return 'answered';
    });
    const hideTopics = !!loadedSession?.config.hideTopicLabels;
    const typeWord =
      inputType === 'NAT'
        ? 'numerical answer'
        : inputType === 'MSQ'
          ? 'one or more answers'
          : 'one answer';
    const topicLabel =
      hideTopics && !submitted ? 'Mixed practice' : current.topic || current.subject;
    return (
      <div className="practice-focus">
        <PracticeFocusHeader
          title={
            hideTopics ? 'Mixed practice set' : `${pyqPracticeSubject(questions)} practice set`
          }
          index={index}
          total={questions.length}
          dots={focusDots}
          timer={
            <PracticeTimerBadge
              startedAt={startedAt}
              submittedSec={submitted?.time_spent_sec}
              draftElapsedSec={practiceDraftElapsedSec}
            />
          }
          busy={loading}
          disabled={loading || submitting || !loadedSession}
          onExit={() => {
            if (loadedSession) void saveSession(loadedSession);
          }}
        />
        <PracticeFocusQuestion
          key={current.id}
          question={current}
          meta={`${current.paperLabel}, question ${current.number}. ${topicLabel}, ${typeWord}, ${pyqMarksLabel(current)}.`}
          choices={choices}
          numeric={numeric}
          confidence={confidence}
          busy={submitting || loading}
          submitted={submitted}
          calcOpen={calcOpen}
          previouslySkipped={previouslySkipped}
          captureRef={questionCaptureRef}
          alert={
            submitError ? (
              <p role="alert" className="practice-focus__alert">
                {submitError}
              </p>
            ) : null
          }
          notice={
            <>
              {!isPyqAutoGradable(current) ? (
                <p role="status" className="practice-focus__note">
                  This archived question has no automatically verifiable answer. Skip it to
                  continue; it will not be counted as incorrect.
                </p>
              ) : null}
              {previouslySkipped ? (
                <p className="practice-focus__note">
                  Previously skipped. You can answer it now; once checked, the answer is locked.
                </p>
              ) : null}
            </>
          }
          fastCheck={
            fastCheck?.questionUid === current.id ? (
              <FastAnswerCheck
                seconds={fastCheck.seconds}
                busy={submitting}
                onChoose={(choice) =>
                  void submitAnswer({
                    fastAnswer: choice,
                    committedAtMs: fastCheck.committedAtMs
                  })
                }
                onCancel={() => setFastCheck(null)}
              />
            ) : undefined
          }
          receipt={
            submitted ? (
              <>
                <ResultPanel question={current} attempt={submitted} />
                {recoveryCredit?.attemptId === submitted.id ? (
                  <RecoveryCreditNote credit={recoveryCredit.credit} />
                ) : null}
                {needsWhy ? null : <QuickPracticeSignals attemptId={submitted.id} />}
                {similar?.attemptId === submitted.id ? (
                  <SimilarQuestionOffer
                    missed={current}
                    similar={similar.question}
                    added={similar.added}
                    onAdd={addSimilarNext}
                  />
                ) : null}
              </>
            ) : undefined
          }
          needsReason={needsWhy}
          nextLabel={nextLabel}
          canGoBack={index > 0}
          more={
            submitted ? (
              <>
                <Button
                  variant="ghost"
                  onClick={() =>
                    queueOrOpenDebrief({
                      attemptId: submitted.id,
                      questionUid: current.id,
                      subject: current.subject,
                      topic: current.topic,
                      selectedOption: Array.isArray(submitted.selected_answer)
                        ? submitted.selected_answer.join(',')
                        : String(submitted.selected_answer ?? ''),
                      correctOption: Array.isArray(submitted.correct_answer)
                        ? submitted.correct_answer.join(',')
                        : String(submitted.correct_answer ?? ''),
                      timeSpentSeconds: submitted.time_spent_sec ?? 0
                    })
                  }
                  disabled={loading || submitting}
                >
                  Debug thinking
                </Button>
                {journalSaved ? (
                  <span className="practice-focus__hint">Saved to journal.</span>
                ) : (
                  <Button
                    variant="ghost"
                    onClick={() => setJournalOpen(true)}
                    disabled={loading || submitting}
                  >
                    Analyze in Journal
                  </Button>
                )}
              </>
            ) : undefined
          }
          footer={
            <PyqPracticeViewControl
              value={loadedSession?.config.practiceView}
              onChange={(view) => void changePracticeView(view)}
              disabled={loading || submitting}
            />
          }
          onChoices={changePracticeChoices}
          onNumeric={changePracticeNumeric}
          onSure={(level) => {
            setConfidence(level);
            setDecision(decisionForConfidence(level));
          }}
          onCheck={() => void submitAnswer()}
          onSkip={() => {
            setChoices([]);
            setNumeric('');
            setConfidence(null);
            setDecision('SKIP');
            void submitAnswer({ skip: true });
          }}
          onKeepSkipped={() => void goNext()}
          onCalculator={() => setCalcOpen((open) => !open)}
          onNext={goNext}
          onPrevious={goPrevious}
          onSaveReason={async (diagnosis) => {
            if (submitted) await saveQuickDiagnosis(submitted, current, diagnosis);
          }}
        />
        <ScientificCalculator open={calcOpen} onClose={() => setCalcOpen(false)} />
        <ThinkingReviewDrawer ctx={debriefCtx} open={debriefOpen} onClose={closeDebrief} />
        {debriefQueue.length > 0 && (
          <div className="fixed bottom-4 left-4 z-40 rounded-lg border border-accent/30 bg-bg-raised px-3 py-2 text-[12px] text-text shadow-lift">
            {debriefQueue.length} more debrief{debriefQueue.length === 1 ? '' : 's'} queued. Finish
            this one to continue.
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="practice-solving mx-auto flex w-full max-w-5xl flex-col gap-4">
      <div className="practice-solving-toolbar flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col items-start">
          <Button
            variant="ghost"
            size="sm"
            disabled={loading || submitting || !loadedSession}
            onClick={() => {
              if (loadedSession) void saveSession(loadedSession);
            }}
            aria-label="Save and exit"
            aria-describedby="pyq-practice-pause-hint"
            className="-ml-2 whitespace-nowrap"
          >
            <Pause size={14} />
            {loading ? 'Saving…' : 'Save and exit'}
          </Button>
          <span
            id="pyq-practice-pause-hint"
            className="hidden pl-1 text-[9.5px] text-text-faint sm:block"
          >
            Your answers and time so far are saved.
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="u-num text-[12px] text-text-muted">
            Q {index + 1}/{questions.length}
          </span>
          <PracticeTimerBadge
            startedAt={startedAt}
            submittedSec={submitted?.time_spent_sec}
            draftElapsedSec={practiceDraftElapsedSec}
          />
          <CalculatorTrigger onClick={() => setCalcOpen((v) => !v)} active={calcOpen} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <PyqPracticeViewControl
          value={loadedSession?.config.practiceView}
          onChange={(view) => void changePracticeView(view)}
          disabled={loading || submitting}
        />
        <span className="text-[12px] text-text-muted">Feedback after each committed answer</span>
      </div>

      {submitError ? (
        <p
          role="alert"
          className="rounded border border-danger/25 bg-danger-faint px-3 py-2 text-[12px] leading-relaxed text-danger"
        >
          {submitError}
        </p>
      ) : null}

      {loadedSession?.config.practiceView === 'multiple' ? (
        <PyqPracticeSheet
          questions={questions}
          index={index}
          session={loadedSession}
          attempts={completed}
          disabled={loading || submitting}
          onNavigate={(nextIndex) => void navigatePractice(nextIndex)}
          onChoices={(nextIndex, nextChoices) => void navigatePractice(nextIndex, nextChoices)}
          activeQuestion={activeQuestionWorkspace}
        />
      ) : (
        activeQuestionWorkspace
      )}

      <ScientificCalculator open={calcOpen} onClose={() => setCalcOpen(false)} />
      <ThinkingReviewDrawer ctx={debriefCtx} open={debriefOpen} onClose={closeDebrief} />
      {debriefQueue.length > 0 && (
        <div className="fixed bottom-4 left-4 z-40 rounded-lg border border-accent/30 bg-bg-raised px-3 py-2 text-[12px] text-text shadow-lift">
          {debriefQueue.length} more debrief{debriefQueue.length === 1 ? '' : 's'} queued — finish
          this one to continue.
        </div>
      )}
    </div>
  );
}
