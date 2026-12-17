import { ChevronRight, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import PageHeader from '@/components/layout/PageHeader';
import {
  daySentence,
  debriefPath,
  debriefTestPath,
  longDay,
  testName,
  testTopics,
  useDebriefTest
} from '@/lib/reattempt-debrief';
import DebriefQueue from './DebriefQueue';
import { useDelayed } from './useDelayed';

/**
 * Pattern 10 (Inbox / Activity Feed, variant A): every answer of a finished test as a queue to
 * work through, in paper order, with To do, Done and All. Wrong and unsure ones are written first.
 */
export default function DebriefTestView({ testId }: { testId: string }) {
  const query = useDebriefTest(testId);
  const loading = useDelayed(query.isPending);
  const view = query.data;
  const name = view ? testName(view) : 'Test';
  const topics = view ? testTopics(view) : null;

  return (
    <div className="debrief debrief-page">
      <nav aria-label="Breadcrumb" className="debrief-crumbs">
        <Link to="/reattempts">Mistakes</Link>
        <ChevronRight size={14} strokeWidth={1.7} aria-hidden />
        <Link to={debriefPath()}>Debrief</Link>
        <ChevronRight size={14} strokeWidth={1.7} aria-hidden />
        <span aria-current="page">{name}</span>
      </nav>
      <PageHeader
        title={name}
        description={
          view
            ? `${view.day ? `${longDay(view.day)}. ` : ''}${topics ? `${topics}. ` : ''}Every answer gets a walkthrough and similar questions to try, wrong and unsure ones first.`
            : 'Every answer gets a walkthrough and similar questions to try, wrong and unsure ones first.'
        }
      />

      <div className="debrief-summary">
        {view ? (
          <p className="debrief-lede">{daySentence(view.counts, false, 'question')}</p>
        ) : loading ? (
          <div className="debrief-skeleton" style={{ width: '60%' }} />
        ) : null}
        {view ? (
          <p className="debrief-secondary">
            Your answers in the test stay as you gave them. Only the similar questions are new.
          </p>
        ) : null}
      </div>

      {view?.hold ? (
        <p className="debrief-note" role="status">
          <Info size={16} strokeWidth={1.7} aria-hidden />
          {view.hold}
        </p>
      ) : null}
      {query.error ? (
        <p className="debrief-note debrief-note--error" role="alert">
          {query.error.message} Go back to the debrief and open the test again.
        </p>
      ) : null}

      {query.error ? null : (
        <DebriefQueue
          items={view?.items}
          pending={query.isPending}
          loading={loading}
          linkTo={(item) => debriefTestPath(testId, item.reattempt.question_uid)}
          waiting={() => 'No walkthrough yet'}
          empty={
            <>
              <p className="debrief-subhead">No answers to go over</p>
              <p className="debrief-secondary">
                None of the answered questions here has a key yet.
              </p>
              <Link className="debrief-action" to={debriefPath()}>
                Go to the debrief
              </Link>
            </>
          }
        />
      )}
    </div>
  );
}
