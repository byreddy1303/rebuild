import { ChevronRight, ClipboardList } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  debriefTestPath,
  longDay,
  testName,
  testTopics,
  useDebriefTests,
  type DebriefTestListing
} from '@/lib/reattempt-debrief';
import './debrief.css';

/** "5 to do, 16 still being written" until every answer has its walkthrough. */
function testProgress(test: DebriefTestListing): string {
  const left = test.ready - test.done;
  const coming = test.needing - test.ready;
  if (test.ready === 0) return `${coming} being written`;
  const now = left === 0 ? `All ${test.ready} done` : `${left} of ${test.ready} to do`;
  return coming > 0 ? `${now}, ${coming} still being written` : now;
}

/**
 * Finished tests and their walkthroughs: every answered question gets one, the wrong and unsure
 * answers first. Shown on Mistakes and on the Debrief day page.
 */
export default function DebriefTests() {
  const tests = useDebriefTests();
  if (!tests.data || tests.data.length === 0) return null;
  return (
    <section aria-labelledby="debrief-tests" className="debrief debrief-tests">
      <h2 id="debrief-tests" className="debrief-heading">
        From your practice sets and tests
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
                  {test.counts.wrong} wrong of {test.counts.questions} answered. Every answer gets a
                  walkthrough, wrong ones first.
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
