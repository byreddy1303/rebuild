import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { usePreviousTests } from '@/components/tests/usePreviousTests';
import { useDelayed } from '@/components/debrief/useDelayed';
import { dateText, headlineFact, kindLine } from '@/components/tests/previous-test-text';
import './previous-tests.css';

const SHOWN = 3;

/** Tests page: the latest finished tests, each opening its debrief, and a way to all of them. */
export default function PreviousTestsSection() {
  const { tests, importsPending } = usePreviousTests();
  const latest = tests?.slice(0, SHOWN) ?? [];
  const total = tests?.length ?? 0;
  const pending = !tests || (total === 0 && importsPending);
  const showLoader = useDelayed(pending);

  return (
    <section className="ptests ptests-card" aria-labelledby="tests-previous">
      <div className="ptests-recent__head">
        <h2 id="tests-previous" className="ptests-recent__title">
          Previous tests
        </h2>
        <Link to="/tests/previous" className="ptests-action ptests-action--quiet">
          {total > 0 ? `See all ${total}` : 'See all'}
        </Link>
      </div>
      {pending ? (
        <div className="ptests-skeleton-rows" aria-hidden>
          {showLoader ? <div className="ptests-skeleton" style={{ width: '55%' }} /> : null}
        </div>
      ) : total === 0 ? (
        <p className="ptests-recent__empty">
          When you finish a test, its score and debrief appear here.
        </p>
      ) : (
        <ul className="ptests-rows">
          {latest.map((test) => (
            <li key={test.id}>
              <Link to={test.href} className="ptests-item ptests-item--fact">
                <span className="ptests-item__main">
                  <span className="ptests-item__title">{test.title}</span>
                  <span className="ptests-sub">
                    {dateText(test)}. {kindLine(test)}
                  </span>
                </span>
                {headlineFact(test) ? (
                  <span className="ptests-item__fact">{headlineFact(test)}</span>
                ) : (
                  <span className="ptests-sub">Not recorded</span>
                )}
                <ChevronRight className="ptests-chevron" size={16} strokeWidth={1.7} aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
