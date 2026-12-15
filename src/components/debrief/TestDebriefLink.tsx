import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { debriefTestPath, useDebriefTests } from '@/lib/reattempt-debrief';
import './debrief.css';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** On a finished test's report: the way into its walkthroughs, once any are written. */
export default function TestDebriefLink({ testId }: { testId: string }) {
  const tests = useDebriefTests();
  const test = tests.data?.find((row) => row.test_id === testId);
  if (!test) return null;
  const left = test.ready - test.done;
  const coming = test.needing - test.ready;
  return (
    <Link to={debriefTestPath(testId)} className="debrief-entry">
      <span className="debrief-entry__text">
        <span className="debrief-entry__title">Walkthroughs for this test</span>
        <span className="debrief-entry__line">
          {plural(test.ready, 'wrong or unsure answer')} {test.ready === 1 ? 'has' : 'have'} a
          walkthrough and similar questions. {left === 0 ? 'All done.' : `${left} to do.`}
          {coming > 0 ? ` ${plural(coming, 'more is', 'more are')} being written.` : ''}
        </span>
      </span>
      <ChevronRight size={16} strokeWidth={1.7} aria-hidden />
    </Link>
  );
}
