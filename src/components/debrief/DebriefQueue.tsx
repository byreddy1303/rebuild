import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CATEGORY_LABEL,
  attemptLine,
  paperRef,
  topicLine,
  type DebriefItem
} from '@/lib/reattempt-debrief';
import { CategoryMark } from './StatusMark';

/**
 * The queue inside Pattern 10 (Inbox / Activity Feed, variant A): questions to work through,
 * with To do, Done and All. Used by a day's re-attempts (wrong, unsure and skipped ones) and by a
 * finished test (every answer).
 */

type Show = 'todo' | 'done' | 'all';

/** What a row says on its right: how far its walkthrough and similar questions have come. */
function stateText(item: DebriefItem, waiting: string): string {
  if (item.walkthrough === 'not-needed') return 'Nothing to go over';
  if (item.walkthrough === 'waiting') return waiting;
  const { total, answered, right } = item.practice;
  if (item.feeling === 'shaky' && answered === total) return 'Two more similar questions coming';
  if (answered === 0) return 'Walkthrough ready';
  if (answered < total) return `Similar questions: ${answered} of ${total} done`;
  return `Similar questions: ${right} of ${total} right`;
}

function Row({ item, to, waiting }: { item: DebriefItem; to: string; waiting: string }) {
  const r = item.reattempt;
  const ready = item.walkthrough === 'ready' && !item.done;
  return (
    <li>
      <Link className="debrief-row" to={to}>
        <CategoryMark category={r.category} />
        <span className="debrief-row__main">
          <span className="debrief-row__label">{CATEGORY_LABEL[r.category]}</span>
          <span className="debrief-row__title">{item.title ?? paperRef(r)}</span>
          <span className="debrief-row__meta">
            {item.title ? `${paperRef(r)}. ` : ''}
            {topicLine(r)}
          </span>
          <span className="debrief-row__meta">{attemptLine(r)}</span>
        </span>
        <span className="debrief-row__state" data-ready={ready || undefined}>
          {stateText(item, waiting)}
        </span>
        <ChevronRight className="debrief-row__chevron" size={16} strokeWidth={1.7} aria-hidden />
      </Link>
    </li>
  );
}

export default function DebriefQueue({
  items,
  pending,
  loading,
  linkTo,
  waiting,
  empty
}: {
  /** Undefined while loading. */
  items: DebriefItem[] | undefined;
  pending: boolean;
  /** True once loading has taken long enough to show skeletons. */
  loading: boolean;
  linkTo: (item: DebriefItem) => string;
  /** What a row whose walkthrough is not written yet says. */
  waiting: (item: DebriefItem) => string;
  /** Shown when there are no questions at all. */
  empty: ReactNode;
}) {
  const [search, setSearch] = useSearchParams();
  const todo = items?.filter((item) => !item.done) ?? [];
  const done = items?.filter((item) => item.done) ?? [];
  const requested = search.get('show') as Show | null;
  const show: Show = requested ?? (todo.length > 0 || !items ? 'todo' : 'all');
  const shown = show === 'todo' ? todo : show === 'done' ? done : (items ?? []);
  const setShow = (next: Show) =>
    setSearch(next === 'todo' ? {} : { show: next }, { replace: true });

  return (
    <section aria-labelledby="debrief-queue" className="debrief-queue">
      <h2 id="debrief-queue" className="sr-only">
        Questions
      </h2>
      <div className="debrief-filter" role="group" aria-label="Show">
        {(
          [
            ['todo', 'To do', todo.length],
            ['done', 'Done', done.length],
            ['all', 'All', items?.length ?? 0]
          ] as const
        ).map(([value, label, count]) => (
          <button
            key={value}
            type="button"
            className="debrief-filter__button"
            aria-pressed={show === value}
            onClick={() => setShow(value)}
          >
            {label}
            <span className="debrief-filter__count">{count}</span>
          </button>
        ))}
      </div>

      <div className="debrief-card">
        {pending && !loading ? (
          <div className="debrief-card__pending" aria-busy="true" />
        ) : pending ? (
          <ul className="debrief-rows" aria-busy="true">
            {[0, 1, 2].map((index) => (
              <li key={index} className="debrief-row debrief-row--skeleton">
                <span
                  className="debrief-skeleton"
                  style={{ width: 24, height: 24, borderRadius: 12 }}
                />
                <span className="debrief-row__main">
                  <span className="debrief-skeleton" style={{ width: '45%' }} />
                  <span className="debrief-skeleton" style={{ width: '70%' }} />
                </span>
              </li>
            ))}
          </ul>
        ) : shown.length > 0 ? (
          <ul className="debrief-rows">
            {shown.map((item) => (
              <Row
                key={item.reattempt.question_uid}
                item={item}
                to={linkTo(item)}
                waiting={waiting(item)}
              />
            ))}
          </ul>
        ) : (
          <div className="debrief-empty">
            {items && items.length === 0 ? (
              empty
            ) : show === 'todo' ? (
              <>
                <p className="debrief-subhead">Everything here is done</p>
                <p className="debrief-secondary">
                  Each walkthrough is read and its similar questions answered.
                </p>
                <button type="button" className="debrief-action" onClick={() => setShow('all')}>
                  Show all questions
                </button>
              </>
            ) : items ? (
              <>
                <p className="debrief-subhead">Nothing finished yet</p>
                <p className="debrief-secondary">
                  A question moves here once its similar questions are answered.
                </p>
                <button type="button" className="debrief-action" onClick={() => setShow('todo')}>
                  Show what is left
                </button>
              </>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
