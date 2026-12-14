import { ChevronLeft, ChevronRight, Info } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import PageHeader from '@/components/layout/PageHeader';
import {
  CATEGORY_LABEL,
  attemptLine,
  clockTime,
  daySentence,
  debriefPath,
  longDay,
  paperRef,
  shiftDay,
  shortDay,
  topicLine,
  useDebriefDay,
  useDebriefDays,
  type DebriefDay,
  type DebriefItem
} from '@/lib/reattempt-debrief';
import { useDelayed } from './useDelayed';
import { CategoryMark } from './StatusMark';

/**
 * Pattern 10 (Inbox / Activity Feed, variant A): one day's re-attempts as a queue to work
 * through, most urgent first, with To do, Done and All.
 */

type Show = 'todo' | 'done' | 'all';

function stateText(item: DebriefItem, nextCheckAt: string | null): string {
  if (item.walkthrough === 'not-needed') return 'Nothing to go over';
  if (item.walkthrough === 'waiting') {
    return nextCheckAt
      ? `Walkthrough at the ${clockTime(nextCheckAt)} check`
      : 'Walkthrough at the next check';
  }
  const { total, answered, right } = item.practice;
  if (item.feeling === 'shaky' && answered === total) return 'One more similar question is coming';
  if (answered === 0) return 'Walkthrough ready';
  if (answered < total) return `Similar questions: ${answered} of ${total} done`;
  return `Similar questions: ${right} of ${total} right`;
}

function Row({
  item,
  day,
  nextCheckAt
}: {
  item: DebriefItem;
  day: string;
  nextCheckAt: string | null;
}) {
  const r = item.reattempt;
  const ready = item.walkthrough === 'ready' && !item.done;
  return (
    <li>
      <Link className="debrief-row" to={debriefPath(day, r.question_uid)}>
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
          {stateText(item, nextCheckAt)}
        </span>
        <ChevronRight className="debrief-row__chevron" size={16} strokeWidth={1.7} aria-hidden />
      </Link>
    </li>
  );
}

function CheckLine({ view }: { view: DebriefDay }) {
  const parts = ['Walkthroughs are written at 1 PM, 5 PM, 9 PM and 11 PM.'];
  if (view.check) parts.push(`Last check ${clockTime(view.check.checked_at)}.`);
  if (view.next_check_at) parts.push(`Next at ${clockTime(view.next_check_at)}.`);
  return <p className="debrief-secondary">{parts.join(' ')}</p>;
}

function DayNav({ day, today }: { day: string; today: string }) {
  const navigate = useNavigate();
  const days = useDebriefDays();
  const options = [...new Set([...(days.data?.map((row) => row.day) ?? []), today, day])]
    .sort()
    .reverse();
  const previous = shiftDay(day, -1);
  const next = shiftDay(day, 1);
  const to = (target: string) => (target === today ? debriefPath() : debriefPath(target));
  return (
    <nav className="debrief-day-nav" aria-label="Choose a day">
      <Link
        className="debrief-icon-button debrief-tip debrief-tip--start"
        to={to(previous)}
        aria-label={`Go to the previous day, ${shortDay(previous)}`}
        data-tip={`Go to the previous day, ${shortDay(previous)}`}
      >
        <ChevronLeft size={16} strokeWidth={1.7} aria-hidden />
      </Link>
      <label className="debrief-day-nav__select">
        <span>Day</span>
        <select
          className="u-control"
          value={day}
          onChange={(event) => navigate(to(event.target.value))}
        >
          {options.map((option) => (
            <option key={option} value={option}>
              {option === today ? `Today, ${shortDay(option)}` : longDay(option)}
            </option>
          ))}
        </select>
      </label>
      {day < today ? (
        <Link
          className="debrief-icon-button debrief-tip debrief-tip--end"
          to={to(next)}
          aria-label={`Go to the next day, ${shortDay(next)}`}
          data-tip={`Go to the next day, ${shortDay(next)}`}
        >
          <ChevronRight size={16} strokeWidth={1.7} aria-hidden />
        </Link>
      ) : (
        <span
          className="debrief-icon-button debrief-tip debrief-tip--end"
          role="link"
          aria-disabled="true"
          tabIndex={0}
          aria-label="This is today; there is no next day yet"
          data-tip="This is today; there is no next day yet"
        >
          <ChevronRight size={16} strokeWidth={1.7} aria-hidden />
        </span>
      )}
      {day !== today ? (
        <Link className="debrief-action debrief-action--quiet" to={debriefPath()}>
          Go to today
        </Link>
      ) : null}
    </nav>
  );
}

export default function DebriefDayView({ day: requestedDay }: { day?: string }) {
  const [search, setSearch] = useSearchParams();
  const clientToday = new Date().toLocaleDateString('en-CA');
  const day = requestedDay ?? clientToday;
  const query = useDebriefDay(day);
  const loading = useDelayed(query.isPending);
  const view = query.data;
  const today = view?.today ?? clientToday;
  const isToday = day === today;

  const todo = view?.items.filter((item) => !item.done) ?? [];
  const done = view?.items.filter((item) => item.done) ?? [];
  const requested = search.get('show') as Show | null;
  const show: Show = requested ?? (todo.length > 0 || !view ? 'todo' : 'all');
  const shown = show === 'todo' ? todo : show === 'done' ? done : (view?.items ?? []);
  const setShow = (next: Show) =>
    setSearch(next === 'todo' ? {} : { show: next }, { replace: true });

  return (
    <div className="debrief debrief-page">
      <nav aria-label="Breadcrumb" className="debrief-crumbs">
        <Link to="/reattempts">Mistakes</Link>
        <ChevronRight size={14} strokeWidth={1.7} aria-hidden />
        <span aria-current="page">Debrief</span>
      </nav>
      <PageHeader
        title="Debrief"
        description={`${isToday ? 'Today, ' : ''}${longDay(day)}. Each wrong, unsure or skipped re-attempt gets a walkthrough and similar questions to try.`}
      />
      <DayNav day={day} today={today} />

      <div className="debrief-summary">
        {view ? (
          <p className="debrief-lede">{daySentence(view.counts, isToday)}</p>
        ) : loading ? (
          <div className="debrief-skeleton" style={{ width: '60%' }} />
        ) : null}
        {view ? <CheckLine view={view} /> : null}
      </div>

      {view?.hold ? (
        <p className="debrief-note" role="status">
          <Info size={16} strokeWidth={1.7} aria-hidden />
          {view.hold}
        </p>
      ) : null}
      {query.error ? (
        <p className="debrief-note debrief-note--error" role="alert">
          {query.error.message} Reload the page to try again; nothing was changed.
        </p>
      ) : null}

      <section aria-labelledby="debrief-queue" className="debrief-queue">
        <h2 id="debrief-queue" className="sr-only">
          Questions
        </h2>
        <div className="debrief-filter" role="group" aria-label="Show">
          {(
            [
              ['todo', 'To do', todo.length],
              ['done', 'Done', done.length],
              ['all', 'All', view?.items.length ?? 0]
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
          {query.isPending && !loading ? (
            <div className="debrief-card__pending" aria-busy="true" />
          ) : query.isPending ? (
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
                  day={day}
                  nextCheckAt={view?.next_check_at ?? null}
                />
              ))}
            </ul>
          ) : (
            <div className="debrief-empty">
              {view && view.items.length === 0 ? (
                <>
                  <p className="debrief-subhead">
                    {isToday ? 'No re-attempts yet today' : 'No re-attempts on this day'}
                  </p>
                  <p className="debrief-secondary">
                    {isToday
                      ? 'Your re-attempts show up here as you answer them. The next check writes their walkthroughs.'
                      : 'Pick another day above, or go back to today.'}
                  </p>
                  <Link className="debrief-action" to={isToday ? '/reattempts' : debriefPath()}>
                    {isToday ? 'Go to Mistakes' : 'Go to today'}
                  </Link>
                </>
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
              ) : view ? (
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
    </div>
  );
}
