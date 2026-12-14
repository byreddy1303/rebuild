import { useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, CircleHelp, Eye, EyeOff, Minus, X } from 'lucide-react';
import MathText from '@/components/shared/MathText';
import { apiRequest } from '@/lib/fastapi-client';
import type { TestArtifact, TestQuestion } from '@/lib/test-analysis';
import { formatDuration, questionResult, type QuestionResult } from '@/lib/test-breakdown';
import './previous-tests.css';

/** A saved question row as the API returns it: the live outcome and skip decision. */
type QuestionRecord = TestArtifact & { outcome?: string | null };

type Filter = 'all' | QuestionResult;

const RESULT_LABEL: Record<QuestionResult, string> = {
  correct: 'Right',
  wrong: 'Wrong',
  skipped: 'Skipped',
  'not-recorded': 'Not recorded'
};

const FILTERS: Filter[] = ['all', 'correct', 'wrong', 'skipped', 'not-recorded'];

/** The learner's own label for a result, in words. */
const OUTCOME_DETAIL: Record<string, string> = {
  R: 'Right',
  RBS: 'Right but slow',
  RBG: 'Right by guess',
  'W-C': 'Wrong, logged as a concept gap',
  'W-E': 'Wrong, logged as an execution slip',
  'W-R': 'Wrong, logged as misreading'
};

function ResultMark({ result }: { result: QuestionResult }) {
  const Icon =
    result === 'correct'
      ? Check
      : result === 'wrong'
        ? X
        : result === 'skipped'
          ? Minus
          : CircleHelp;
  return (
    <span className="ptests-result" data-result={result}>
      <Icon size={16} strokeWidth={2} aria-hidden />
      {RESULT_LABEL[result]}
    </span>
  );
}

/** The key stays hidden until asked for: these questions are also on the re-attempt ladder. */
function AnswerKey({ answer }: { answer: string | null }) {
  const [shown, setShown] = useState(false);
  const key = answer?.trim() ?? '';
  return (
    <div className="ptests-key">
      <div className="ptests-key__main">
        <span className="ptests-key__label">Answer key</span>
        <span className={shown && key ? 'ptests-key__value' : 'ptests-secondary'}>
          {!key ? (
            'No answer key was saved with this question.'
          ) : shown ? (
            <MathText>{key}</MathText>
          ) : (
            'Hidden so you can still re-attempt this question.'
          )}
        </span>
      </div>
      {key ? (
        <button
          type="button"
          className="ptests-action"
          aria-expanded={shown}
          onClick={() => setShown((value) => !value)}
        >
          {shown ? (
            <EyeOff size={16} strokeWidth={1.75} aria-hidden />
          ) : (
            <Eye size={16} strokeWidth={1.75} aria-hidden />
          )}
          {shown ? 'Hide answer' : 'Show answer'}
        </button>
      ) : null}
    </div>
  );
}

/** "Q12" → 12, so the paper reads in order whatever order the capture saved. */
function paperNumber(ref: string): number {
  const match = /(\d+)/.exec(ref);
  return match ? Number(match[1]) : Number.POSITIVE_INFINITY;
}

/** The question's first line, without a repeated "Q12." prefix. */
function preview(text: string | null): string {
  const first = (text ?? '').trim().split('\n')[0] ?? '';
  return first.replace(/^Q\d+[.:)]?\s*/i, '');
}

interface Item {
  question: TestQuestion;
  record: QuestionRecord | undefined;
  result: QuestionResult;
  outcome: string | null;
}

/**
 * Every question of an imported test in paper order, filterable by result. Each one opens to its
 * text, screenshot, the answer given in the test and the key, which stays hidden until asked for:
 * these questions are also on the re-attempt ladder.
 */
export default function TestQuestionList({
  questions,
  recordsByRef,
  analysisId
}: {
  questions: readonly TestQuestion[];
  recordsByRef: ReadonlyMap<string, QuestionRecord>;
  analysisId: string;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [openRefs, setOpenRefs] = useState<Set<string>>(() => new Set());

  const items = useMemo(
    () =>
      questions
        .map((question, index) => {
          const record = recordsByRef.get(question.ref);
          // The saved row is live (an outcome confirmed later shows here); the capture is the fallback.
          const outcome = record?.outcome ?? question.outcome ?? null;
          return {
            index,
            item: {
              question,
              record,
              outcome,
              result: questionResult({
                outcome: outcome as never,
                mark_decision: record?.mark_decision ?? null
              })
            } satisfies Item
          };
        })
        .sort(
          (a, b) =>
            paperNumber(a.item.question.ref) - paperNumber(b.item.question.ref) || a.index - b.index
        )
        .map(({ item }) => item),
    [questions, recordsByRef]
  );

  const counts = useMemo(() => {
    const value: Record<Filter, number> = {
      all: items.length,
      correct: 0,
      wrong: 0,
      skipped: 0,
      'not-recorded': 0
    };
    for (const item of items) value[item.result] += 1;
    return value;
  }, [items]);

  const shown = filter === 'all' ? items : items.filter((item) => item.result === filter);
  const allOpen = shown.length > 0 && shown.every((item) => openRefs.has(item.question.ref));

  function setOpen(ref: string, open: boolean) {
    setOpenRefs((current) => {
      if (current.has(ref) === open) return current;
      const next = new Set(current);
      if (open) next.add(ref);
      else next.delete(ref);
      return next;
    });
  }

  function toggleAll() {
    setOpenRefs((current) => {
      const next = new Set(current);
      for (const item of shown) {
        if (allOpen) next.delete(item.question.ref);
        else next.add(item.question.ref);
      }
      return next;
    });
  }

  return (
    <section className="ptests ptests-card" aria-labelledby="test-questions-heading">
      <div className="ptests-recent__head">
        <h2 id="test-questions-heading" className="ptests-recent__title">
          Questions
        </h2>
        {shown.length > 0 ? (
          <button type="button" className="ptests-action ptests-action--quiet" onClick={toggleAll}>
            {allOpen ? 'Close all' : 'Open all'}
          </button>
        ) : null}
      </div>

      {items.length === 0 ? (
        <p className="ptests-recent__empty">No question text was saved with this test.</p>
      ) : (
        <>
          <div className="ptests-filter" role="group" aria-label="Show questions">
            {FILTERS.filter((id) => id === 'all' || counts[id] > 0).map((id) => (
              <button
                key={id}
                type="button"
                className="ptests-filter__button"
                aria-pressed={filter === id}
                onClick={() => setFilter(id)}
              >
                {id === 'all' ? 'All' : RESULT_LABEL[id]}
                <span className="ptests-filter__count">{counts[id]}</span>
              </button>
            ))}
          </div>
          <ul className="ptests-rows" aria-label="Questions in paper order">
            {shown.map((item) => (
              <li key={item.question.ref}>
                <QuestionRow
                  item={item}
                  analysisId={analysisId}
                  open={openRefs.has(item.question.ref)}
                  onOpenChange={(open) => setOpen(item.question.ref, open)}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function QuestionRow({
  item,
  analysisId,
  open,
  onOpenChange
}: {
  item: Item;
  analysisId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { question: q, record, result, outcome } = item;
  const [image, setImage] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const questionId = record?.id;
  const hasImage = record?.has_image;
  const topic = [q.subject, q.topic].filter(Boolean).join(', ');
  const detail = outcome ? OUTCOME_DETAIL[outcome] : undefined;

  useEffect(() => {
    if (!open || !hasImage || !questionId || image) return;
    const controller = new AbortController();
    setError('');
    void apiRequest<{ image_url: string | null }>(
      `/v1/test-analyses/${encodeURIComponent(analysisId)}/questions/${encodeURIComponent(questionId)}/image`,
      { signal: controller.signal }
    )
      .then((value) => {
        if (controller.signal.aborted) return;
        if (value.image_url) setImage(value.image_url);
        else setError('This question screenshot is unavailable.');
      })
      .catch((cause) => {
        if (!controller.signal.aborted)
          setError(cause instanceof Error ? cause.message : 'Question screenshot could not load.');
      });
    return () => controller.abort();
  }, [analysisId, questionId, hasImage, image, open, refresh]);

  return (
    <details
      className="ptests-q"
      open={open}
      onToggle={(event) => onOpenChange(event.currentTarget.open)}
    >
      <summary className="ptests-q__summary">
        <span className="ptests-q__ref">{q.ref}</span>
        <span className="ptests-q__main">
          <span className="ptests-q__topic">{topic || 'Subject not saved'}</span>
          <span className="ptests-q__preview">
            <MathText>{preview(q.question_text)}</MathText>
          </span>
        </span>
        <ResultMark result={result} />
        <span className="ptests-q__time">
          {q.time_spent_sec === null ? '' : formatDuration(q.time_spent_sec)}
        </span>
        <ChevronDown className="ptests-q__chevron" size={16} strokeWidth={1.7} aria-hidden />
      </summary>
      {open ? (
        <div className="ptests-q__body">
          {q.question_text ? (
            <p className="ptests-q__text">
              <MathText>{q.question_text}</MathText>
            </p>
          ) : null}
          {hasImage && !image && !error ? (
            <p role="status" className="ptests-secondary">
              Loading question screenshot…
            </p>
          ) : null}
          {image ? (
            <img
              src={image}
              alt={`${q.ref} question screenshot without the answer`}
              loading="lazy"
              className="ptests-q__image"
            />
          ) : null}
          {error ? (
            <p role="alert" className="ptests-note ptests-note--error">
              <span>{error}</span>
              <button
                type="button"
                className="ptests-action"
                onClick={() => setRefresh((value) => value + 1)}
              >
                Retry screenshot
              </button>
            </p>
          ) : null}
          <dl className="ptests-facts ptests-q__facts">
            <div>
              <dt>Result</dt>
              <dd>{detail ?? RESULT_LABEL[result]}</dd>
            </div>
            <div>
              <dt>Your answer in the test</dt>
              <dd>
                {q.learner_answer ? (
                  <MathText>{q.learner_answer}</MathText>
                ) : result === 'skipped' ? (
                  'Left blank'
                ) : (
                  'Not recorded'
                )}
              </dd>
            </div>
            <div>
              <dt>Time</dt>
              <dd>
                {q.time_spent_sec === null ? 'Not recorded' : formatDuration(q.time_spent_sec)}
              </dd>
            </div>
          </dl>
          <AnswerKey answer={q.answer_text} />
          {q.capture_note ? (
            <p className="ptests-secondary ptests-q__note">
              <MathText>{q.capture_note}</MathText>
            </p>
          ) : null}
          {q.root_cause || q.pattern_name ? (
            <p className="ptests-secondary">
              {q.analysis_provenance === 'learner_reported'
                ? 'Your reflection'
                : 'Suggested diagnosis'}
              : <MathText>{[q.root_cause, q.pattern_name].filter(Boolean).join(', ')}</MathText>
            </p>
          ) : null}
        </div>
      ) : null}
    </details>
  );
}
