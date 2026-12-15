import { ChevronLeft, ChevronRight, ClipboardList, Info } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import PageHeader from '@/components/layout/PageHeader';
import {
  clockTime,
  daySentence,
  debriefPath,
  debriefTestPath,
  longDay,
  shiftDay,
  shortDay,
  testName,
  testTopics,
  useDebriefDay,
  useDebriefDays,
  useDebriefTests,
  type DebriefDay,
  type DebriefTestListing
} from '@/lib/reattempt-debrief';
import DebriefQueue from './DebriefQueue';
import { useDelayed } from './useDelayed';

/**
 * Pattern 10 (Inbox / Activity Feed, variant A): one day's re-attempts as a queue to work
 * through, most urgent first, with To do, Done and All.
 */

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

/** Finished tests whose wrong and unsure answers have walkthroughs. */
/** "5 to do, 16 still being written" until every answer has its walkthrough. */
function testProgress(test: DebriefTestListing): string {
  const left = test.ready - test.done;
  const coming = test.needing - test.ready;
  const now = left === 0 ? `All ${test.ready} done` : `${left} of ${test.ready} to do`;
  return coming > 0 ? `${now}, ${coming} still being written` : now;
}

function FromTests() {
  const tests = useDebriefTests();
  if (!tests.data || tests.data.length === 0) return null;
  return (
    <section aria-labelledby="debrief-tests" className="debrief-tests">
      <h2 id="debrief-tests" className="debrief-heading">
        From your tests
      </h2>
      <ul className="debrief-card debrief-rows">
        {tests.data.map((test) => (
          <li key={test.test_id}>
            <Link className="debrief-row" to={debriefTestPath(test.test_id)}>
              <ClipboardList
                className="debrief-row__icon"
                size={20}
                strokeWidth={1.7}
                aria-hidden
              />
              <span className="debrief-row__main">
                <span className="debrief-row__title">
                  {testName(test)}
                  {test.day ? `, ${longDay(test.day)}` : ''}
                </span>
                {testTopics(test) ? (
                  <span className="debrief-row__meta">{testTopics(test)}.</span>
                ) : null}
                <span className="debrief-row__meta">
                  {test.counts.wrong} wrong of {test.counts.questions} answered.
                </span>
              </span>
              <span className="debrief-row__state" data-ready={test.done < test.ready || undefined}>
                {testProgress(test)}
              </span>
              <ChevronRight
                className="debrief-row__chevron"
                size={16}
                strokeWidth={1.7}
                aria-hidden
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function DebriefDayView({ day: requestedDay }: { day?: string }) {
  const clientToday = new Date().toLocaleDateString('en-CA');
  const day = requestedDay ?? clientToday;
  const query = useDebriefDay(day);
  const loading = useDelayed(query.isPending);
  const view = query.data;
  const today = view?.today ?? clientToday;
  const isToday = day === today;
  const nextCheckAt = view?.next_check_at ?? null;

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

      <DebriefQueue
        items={view?.items}
        pending={query.isPending}
        loading={loading}
        linkTo={(item) => debriefPath(day, item.reattempt.question_uid)}
        waiting={() =>
          nextCheckAt
            ? `Walkthrough at the ${clockTime(nextCheckAt)} check`
            : 'Walkthrough at the next check'
        }
        empty={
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
        }
      />

      <FromTests />
    </div>
  );
}
