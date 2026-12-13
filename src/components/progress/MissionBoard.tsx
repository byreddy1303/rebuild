import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { Check } from 'lucide-react';
import PhaseTimeline from '@/components/progress/PhaseTimeline';
import type { StudySignals } from '@/hooks/useStudySignals';
import {
  APTITUDE_ID,
  FULL_MOCK_HREF,
  PACE_FROM_YEAR,
  practiceHref,
  type PaceTarget
} from '@/lib/study-signals';
import { BACKLOG_PER_DAY } from '@/lib/recovery-housekeeping';
import { addDaysISO, formatDate, plural } from '@/lib/utils';
import '@/components/dashboard/today.css';
import './study-signals.css';

interface MissionBoardProps {
  signals: StudySignals | null;
  today: string;
  bankLoaded: boolean;
  bankError: string | null;
  lastYear: number | null;
  /** Newest year in the paced set; later papers stay sealed for mocks. */
  paceLastYear: number | null;
  onRetryBank: () => void;
}

const number = new Intl.NumberFormat('en-IN');

/** A set size that fits what is left today: sets of 10, or 5 near the end. */
function setSize(target: number | null, done: number): number {
  const left = Math.max(0, (target ?? 10) - done);
  return left > 5 ? 10 : 5;
}

/** One row of today's plan: a done mark, what it is, where it stands, and one way in. */
function PlanRow({
  title,
  done,
  meta,
  children
}: {
  title: string;
  done: boolean;
  meta: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="today-row" data-state={done ? 'done' : 'open'}>
      <span className="today-row__mark" aria-hidden>
        {done && <Check size={12} strokeWidth={2.5} />}
      </span>
      <div className="today-row__body">
        <p className="today-row__title">
          {title}
          {done && <span className="sr-only"> (done)</span>}
        </p>
        <p className="today-row__meta">{meta}</p>
      </div>
      {children && <div className="today-row__actions">{children}</div>}
    </li>
  );
}

function PaceRow({
  title,
  pace,
  ready,
  href,
  actionLabel
}: {
  title: string;
  pace: PaceTarget;
  /** False until the bank's question counts are known. */
  ready: boolean;
  href: string;
  actionLabel: string;
}) {
  const target = pace.dailyTarget;
  const met =
    ready && target !== null && pace.doneToday >= target && (target > 0 || pace.remaining === 0);
  const older = pace.olderToday > 0 ? ` Plus ${pace.olderToday} older today.` : '';
  if (!ready)
    return (
      <PlanRow title={title} done={false} meta={`${pace.doneToday} today. Counting unseen PYQs…`} />
    );
  if (pace.mockDay)
    return (
      <PlanRow
        title={title}
        done={false}
        meta={`Mock day: today's mock is the practice, and new PYQs resume tomorrow${
          pace.doneToday > 0 ? ` (${pace.doneToday} done anyway)` : ''
        }.`}
      >
        {pace.remaining > 0 && (
          <Link className="today-action" to={href}>
            Practise anyway
          </Link>
        )}
      </PlanRow>
    );
  const unseen =
    pace.remaining === 0
      ? `Every PYQ from ${PACE_FROM_YEAR} is attempted.`
      : `${number.format(pace.remaining)} unseen since ${PACE_FROM_YEAR}.`;
  return (
    <PlanRow
      title={title}
      done={met}
      meta={
        target === null
          ? `Mocks first now. ${unseen}${older}`
          : `${pace.doneToday} of ${target} today${met ? ', target met' : ''}. ${unseen}${older}`
      }
    >
      {pace.remaining > 0 && (
        <Link className="today-action" to={href}>
          {met ? 'Start another set' : actionLabel}
        </Link>
      )}
    </PlanRow>
  );
}

/** Today's phase and four daily targets as a plan, and whether the pace still finishes in time. */
export default function MissionBoard({
  signals,
  today,
  bankLoaded,
  bankError,
  lastYear,
  paceLastYear,
  onRetryBank
}: MissionBoardProps) {
  if (!signals) {
    return (
      <section className="today-card" aria-label="Today's plan" aria-busy>
        <p role="status" className="today-card__text">
          Reading your saved work…
        </p>
      </section>
    );
  }
  const { phase, plan, reattempts, mock, subjects } = signals;
  const daysLeftInPhase = phase.endsOn
    ? differenceInCalendarDays(parseISO(phase.endsOn), parseISO(today)) + 1
    : null;
  const focus =
    subjects.find((subject) => subject.subjectId !== APTITUDE_ID && subject.stage === 'practise') ??
    subjects.find((subject) => subject.subjectId !== APTITUDE_ID) ??
    null;
  // From Consolidate on, sets mix every studied subject and hide topic labels, so each
  // question first asks which method applies (interleaved practice).
  const studied = subjects
    .filter((subject) => subject.subjectId !== APTITUDE_ID && subject.stage !== 'learn')
    .map((subject) => subject.subjectId);
  const mixed = (phase.id === 'consolidate' || phase.id === 'simulate') && studied.length >= 2;
  const coreSet = setSize(plan.core.pace, plan.core.doneToday);
  const coreHref = mixed
    ? practiceHref({
        subjectIds: studied,
        count: coreSet,
        toYear: lastYear,
        order: 'newest',
        hideTopics: true
      })
    : practiceHref({ subjectId: focus?.subjectId, count: coreSet, toYear: lastYear });
  const coreLabel =
    mixed || !focus ? `Start ${coreSet} mixed` : `Start ${coreSet} in ${focus.shortLabel}`;
  const aptitudeSet = setSize(plan.aptitude.dailyTarget, plan.aptitude.doneToday);
  const reviewTotal = reattempts.doneToday + reattempts.dueNow;
  const reviewsClear = reattempts.dueNow === 0;
  const backlog = reattempts.dueNow > BACKLOG_PER_DAY + 2;
  const remaining = plan.core.remaining + plan.aptitude.remaining;
  const pacing = plan.core.dailyTarget !== null;
  const finishBy = formatDate(addDaysISO(plan.core.deadline, -1), 'd MMM');
  const recentTotal = plan.core.lastSevenDays + plan.aptitude.lastSevenDays;
  const recentPerDay = Math.round((recentTotal / 7) * 10) / 10;
  const neededPerDay = (plan.core.pace ?? 0) + (plan.aptitude.pace ?? 0);

  return (
    <>
      <section className="today-card" data-phase={phase.id} aria-labelledby="today-plan-title">
        <h2 id="today-plan-title" className="today-card__title">
          Today&apos;s plan
        </h2>
        <p className="today-card__text">
          {phase.label} phase
          {daysLeftInPhase !== null &&
            `, ${daysLeftInPhase} ${plural(daysLeftInPhase, 'day')} left`}
          {phase.next
            ? `. ${phase.next.label} starts ${formatDate(phase.next.startsOn, 'd MMM')}.`
            : '.'}{' '}
          {phase.focus}
        </p>
        {phase.id !== 'done' && phase.id !== 'exam' && (
          <PhaseTimeline phase={phase} today={today} />
        )}

        <ol className="today-rows" aria-label="Today's targets">
          <PlanRow
            title="Re-attempts"
            done={reviewsClear && reviewTotal > 0}
            meta={
              <>
                {reviewTotal > 0
                  ? `${reattempts.doneToday} of ${reviewTotal} done today. `
                  : 'None due. '}
                {backlog
                  ? `That is a backlog: spread over the coming days it is ${BACKLOG_PER_DAY} a day, most urgent first.`
                  : reattempts.dueNow > 0
                    ? 'Re-attempt these before new questions.'
                    : reattempts.nextDueOn
                      ? `Next due ${formatDate(reattempts.nextDueOn, 'EEE d MMM')}.`
                      : 'Missed questions come back on the D3, D10, D30 ladder.'}
              </>
            }
          >
            {reattempts.dueNow > 0 && (
              <Link className="today-action" to="/reattempts">
                {backlog ? `Spread to ${BACKLOG_PER_DAY} a day` : 'Start re-attempts'}
              </Link>
            )}
          </PlanRow>

          <PaceRow
            title="New PYQs"
            pace={plan.core}
            ready={bankLoaded}
            href={coreHref}
            actionLabel={coreLabel}
          />

          <PaceRow
            title="General Aptitude"
            pace={plan.aptitude}
            ready={bankLoaded}
            href={practiceHref({ subjectId: APTITUDE_ID, count: aptitudeSet, toYear: lastYear })}
            actionLabel={`Start ${aptitudeSet} aptitude`}
          />

          <PlanRow
            title="Full mock"
            done={mock.doneToday}
            meta={
              mock.doneToday
                ? 'Done today. Debrief it before new work.'
                : mock.scheduledToday
                  ? 'Today: three hours, one sitting, then a debrief.'
                  : mock.nextOn
                    ? `Next on ${formatDate(mock.nextOn, 'EEE d MMM')}. ${mock.cadence}.`
                    : `None left. ${mock.cadence}.`
            }
          >
            {!mock.doneToday && (
              <Link className="today-action" to={FULL_MOCK_HREF}>
                {mock.scheduledToday ? 'Choose a paper' : 'See the papers'}
              </Link>
            )}
          </PlanRow>
        </ol>
      </section>

      <section className="today-card" aria-labelledby="today-finish-title">
        <h2 id="today-finish-title" className="today-card__title">
          Can I still finish?
        </h2>
        {bankError ? (
          <>
            <p className="today-card__text">
              The question bank could not load, so PYQ targets are paused.
            </p>
            <button type="button" className="today-action" onClick={onRetryBank}>
              Try again
            </button>
          </>
        ) : !bankLoaded ? (
          <p className="today-card__text">Counting PYQs in the bank…</p>
        ) : !pacing ? (
          <p className="today-card__text">
            {remaining > 0
              ? `${number.format(remaining)} PYQs from ${PACE_FROM_YEAR} remain unseen; meet them inside full mocks now.`
              : `Every PYQ from ${PACE_FROM_YEAR} has been attempted.`}
          </p>
        ) : remaining === 0 ? (
          <p className="today-card__text">
            Every PYQ from {PACE_FROM_YEAR} has been attempted. Use older papers and mixed sets.
          </p>
        ) : (
          <>
            <dl className="today-facts">
              <div>
                <dt>Still unseen</dt>
                <dd>
                  {number.format(remaining)} PYQs from {PACE_FROM_YEAR} to{' '}
                  {paceLastYear ?? lastYear ?? 'now'}
                </dd>
              </div>
              <div>
                <dt>Needed</dt>
                <dd>
                  {plan.core.pace} core on non-mock days and {plan.aptitude.pace} aptitude daily, to
                  finish by {finishBy}
                </dd>
              </div>
              <div>
                <dt>Last 7 days</dt>
                <dd>
                  {recentTotal} new {plural(recentTotal, 'PYQ')}, about {recentPerDay} a day
                </dd>
              </div>
            </dl>
            <p className="today-card__text">
              {recentPerDay >= neededPerDay
                ? 'Your last seven days kept up with the plan.'
                : `That is below the ${neededPerDay} a day the plan needs on practice days.`}
              {lastYear && paceLastYear && lastYear > paceLastYear
                ? ` ${lastYear} papers stay sealed for your final mocks.`
                : ''}
            </p>
            {plan.savedGoal && (
              <p
                className={
                  plan.savedGoal.afterExam || plan.savedGoal.afterDeadline
                    ? 'today-card__warning'
                    : 'today-card__text'
                }
              >
                {plan.savedGoal.afterExam
                  ? `At your saved goal of ${plan.savedGoal.perDay} a day they would run past the exam (to ${formatDate(plan.savedGoal.finishesOn, 'd MMM')}).`
                  : plan.savedGoal.afterDeadline
                    ? `At your saved goal of ${plan.savedGoal.perDay} a day you would finish on ${formatDate(plan.savedGoal.finishesOn, 'd MMM')}, inside the mock weeks.`
                    : `Your saved goal of ${plan.savedGoal.perDay} a day finishes them by ${formatDate(plan.savedGoal.finishesOn, 'd MMM')}.`}
              </p>
            )}
            <Link className="today-action" to="/settings">
              Change daily goal
            </Link>
          </>
        )}
      </section>
    </>
  );
}
