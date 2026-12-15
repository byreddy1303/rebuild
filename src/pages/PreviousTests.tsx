import { useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronRight, Search, X } from 'lucide-react';
import PageHeader from '@/components/layout/PageHeader';
import { usePreviousTests } from '@/components/tests/usePreviousTests';
import { useDelayed } from '@/components/debrief/useDelayed';
import {
  accuracyText,
  dateText,
  factsSentence,
  kindLine,
  notAnsweredText,
  notRecordedText,
  recordedCount,
  scoreText,
  timeText
} from '@/components/tests/previous-test-text';
import {
  DEFAULT_PREVIOUS_TEST_FILTERS,
  PREVIOUS_TEST_KIND_LABELS,
  PREVIOUS_TEST_SORT_LABELS,
  filterPreviousTests,
  groupPreviousTestsByMonth,
  hasActivePreviousTestFilters,
  type PreviousTest,
  type PreviousTestFilters,
  type PreviousTestKind,
  type PreviousTestSort
} from '@/lib/previous-tests';
import '@/components/tests/previous-tests.css';

/**
 * Pattern 1 (List / Index): every finished test, newest first and grouped by month, each row
 * opening that test's debrief.
 */

const PAGE_SIZE = 25;
const KINDS = Object.keys(PREVIOUS_TEST_KIND_LABELS) as PreviousTestKind[];
const SORTS = Object.keys(PREVIOUS_TEST_SORT_LABELS) as PreviousTestSort[];

function readFilters(params: URLSearchParams): PreviousTestFilters {
  const kind = params.get('type');
  const sort = params.get('sort');
  return {
    search: params.get('q') ?? '',
    kind: KINDS.includes(kind as PreviousTestKind) ? (kind as PreviousTestKind) : 'all',
    sort: SORTS.includes(sort as PreviousTestSort) ? (sort as PreviousTestSort) : 'newest'
  };
}

export default function PreviousTests() {
  const { tests, importsPending, importsError, retryImports } = usePreviousTests();
  // Local reads are usually instant; a loader shows only if they take longer than 100 ms.
  const showLoader = useDelayed(!tests || importsPending);
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readFilters(params), [params]);
  const searchRef = useRef<HTMLInputElement>(null);

  // "/" jumps to search, as in the other lists.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      event.preventDefault();
      searchRef.current?.focus();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function update(change: (next: URLSearchParams) => void) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        change(next);
        return next;
      },
      { replace: true }
    );
  }

  function clearFilters() {
    update((next) => {
      next.delete('q');
      next.delete('type');
      next.delete('page');
    });
  }

  function setFilter(key: 'q' | 'type' | 'sort', value: string, fallback: string) {
    update((next) => {
      if (value === fallback) next.delete(key);
      else next.set(key, value);
      next.delete('page');
    });
  }

  const visible = useMemo(
    () => (tests ? filterPreviousTests(tests, filters) : []),
    [filters, tests]
  );
  const filtering = hasActivePreviousTestFilters(filters);
  const pageCount = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const page = Math.min(pageCount, Math.max(1, Number(params.get('page')) || 1));
  const pageTests = visible.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const byDate = filters.sort === 'newest' || filters.sort === 'oldest';
  const groups = byDate
    ? groupPreviousTestsByMonth(pageTests)
    : [{ month: 'all', label: '', tests: pageTests }];

  const total = tests?.length ?? 0;
  const statusText = !tests
    ? 'Loading your tests'
    : filtering
      ? `${visible.length} of ${total} ${total === 1 ? 'test' : 'tests'} match`
      : `${total} ${total === 1 ? 'test' : 'tests'} finished`;

  return (
    <div className="ptests ptests-page">
      <nav aria-label="Breadcrumb" className="ptests-crumbs">
        <Link to="/tests">Tests</Link>
        <ChevronRight size={14} strokeWidth={1.7} aria-hidden />
        <span aria-current="page">Previous tests</span>
      </nav>
      <PageHeader
        title="Previous tests"
        description="Every test and PYQ practice set you have finished, newest first. Open one to see its results, time and questions."
      />

      {importsError ? (
        <p className="ptests-note" role="alert">
          <span>
            Tests imported from screenshots could not load, so only tests taken here are listed.
            Nothing was changed.
          </span>
          <button type="button" className="ptests-action" onClick={retryImports}>
            Try again
          </button>
        </p>
      ) : null}

      <section className="ptests-card" aria-labelledby="ptests-list-label">
        <h2 id="ptests-list-label" className="sr-only">
          Finished tests
        </h2>
        <div className="ptests-toolbar" role="search">
          <label className="ptests-field">
            Search
            <span className="ptests-field__control">
              <Search size={16} strokeWidth={1.75} aria-hidden />
              <input
                ref={searchRef}
                type="search"
                value={filters.search}
                placeholder="Test name or series"
                aria-keyshortcuts="/"
                onChange={(event) => setFilter('q', event.target.value, '')}
              />
              <kbd aria-hidden>/</kbd>
            </span>
          </label>
          <label className="ptests-field">
            Type
            <select
              value={filters.kind}
              onChange={(event) => setFilter('type', event.target.value, 'all')}
            >
              <option value="all">All types</option>
              {KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {PREVIOUS_TEST_KIND_LABELS[kind]}
                </option>
              ))}
            </select>
          </label>
          <label className="ptests-field">
            Sort
            <select
              value={filters.sort}
              onChange={(event) =>
                setFilter('sort', event.target.value, DEFAULT_PREVIOUS_TEST_FILTERS.sort)
              }
            >
              {SORTS.map((sort) => (
                <option key={sort} value={sort}>
                  {PREVIOUS_TEST_SORT_LABELS[sort]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="ptests-status-line">
          <span aria-live="polite">
            {statusText}
            {tests && importsPending ? '. Still loading imported tests.' : ''}
          </span>
          {filtering ? (
            <span className="ptests-chips">
              {filters.search.trim() ? (
                <button
                  type="button"
                  className="ptests-chip"
                  aria-label={`Remove search for ${filters.search.trim()}`}
                  onClick={() => setFilter('q', '', '')}
                >
                  Search: {filters.search.trim()}
                  <X size={14} strokeWidth={1.75} aria-hidden />
                </button>
              ) : null}
              {filters.kind !== 'all' ? (
                <button
                  type="button"
                  className="ptests-chip"
                  aria-label={`Remove type filter ${PREVIOUS_TEST_KIND_LABELS[filters.kind]}`}
                  onClick={() => setFilter('type', 'all', 'all')}
                >
                  Type: {PREVIOUS_TEST_KIND_LABELS[filters.kind]}
                  <X size={14} strokeWidth={1.75} aria-hidden />
                </button>
              ) : null}
              <button
                type="button"
                className="ptests-action ptests-action--quiet"
                onClick={clearFilters}
              >
                Clear all
              </button>
            </span>
          ) : null}
        </div>

        {!tests ? (
          showLoader ? (
            <div className="ptests-skeleton-rows" aria-hidden>
              {[62, 48, 55].map((width) => (
                <div key={width} className="ptests-skeleton" style={{ width: `${width}%` }} />
              ))}
            </div>
          ) : (
            <div className="ptests-skeleton-rows" aria-hidden />
          )
        ) : visible.length === 0 ? (
          filtering ? (
            <div className="ptests-empty">
              <p className="ptests-empty__title">No tests match these filters</p>
              <p className="ptests-secondary">Clear the search or pick another type.</p>
              <button type="button" className="ptests-action" onClick={clearFilters}>
                Clear filters
              </button>
            </div>
          ) : importsPending ? (
            <div className="ptests-skeleton-rows" aria-hidden>
              {showLoader ? <div className="ptests-skeleton" style={{ width: '58%' }} /> : null}
            </div>
          ) : (
            <div className="ptests-empty">
              <p className="ptests-empty__title">No finished tests yet</p>
              <p className="ptests-secondary">
                When you finish a test, its score and debrief appear here.
              </p>
              <Link to="/tests" className="ptests-action">
                Choose a test
              </Link>
            </div>
          )
        ) : (
          <>
            <TestsTable groups={groups} sort={filters.sort} showMonths={byDate} />
            <TestsStack groups={groups} showMonths={byDate} />
          </>
        )}

        <div className="ptests-footer">
          <span>
            {!tests
              ? 'Showing tests once they load'
              : visible.length > 0
                ? `Showing ${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, visible.length)} of ${visible.length}`
                : 'Showing 0 of 0'}
          </span>
          <span className="ptests-footer__pages">
            <button
              type="button"
              className="ptests-action"
              disabled={page <= 1}
              onClick={() => update((next) => next.set('page', String(page - 1)))}
            >
              Go to previous page
            </button>
            <button
              type="button"
              className="ptests-action"
              disabled={page >= pageCount}
              onClick={() => update((next) => next.set('page', String(page + 1)))}
            >
              Go to next page
            </button>
          </span>
        </div>
      </section>
    </div>
  );
}

type Group = { month: string; label: string; tests: PreviousTest[] };

function Dash({ label }: { label: string }) {
  return (
    <span className="ptests-muted" aria-label={label}>
      —
    </span>
  );
}

function TestsTable({
  groups,
  sort,
  showMonths
}: {
  groups: Group[];
  sort: PreviousTestSort;
  showMonths: boolean;
}) {
  const navigate = useNavigate();
  return (
    <table className="ptests-table">
      <caption className="sr-only">Finished tests with score, results and time</caption>
      <thead>
        <tr>
          <th scope="col">Test</th>
          <th
            scope="col"
            aria-sort={
              sort === 'newest' ? 'descending' : sort === 'oldest' ? 'ascending' : undefined
            }
          >
            Date
          </th>
          <th scope="col">Score</th>
          <th scope="col">Right</th>
          <th scope="col">Wrong</th>
          <th scope="col">Skipped</th>
          <th
            scope="col"
            aria-sort={
              sort === 'accuracy-high'
                ? 'descending'
                : sort === 'accuracy-low'
                  ? 'ascending'
                  : undefined
            }
          >
            Accuracy
          </th>
          <th scope="col">Time</th>
          <th scope="col">
            <span className="sr-only">Open</span>
          </th>
        </tr>
      </thead>
      {groups.map((group) => (
        <tbody key={group.month}>
          {showMonths ? (
            <tr className="ptests-month">
              <th scope="rowgroup" colSpan={9}>
                {group.label}
              </th>
            </tr>
          ) : null}
          {group.tests.map((test) => {
            const recorded = recordedCount(test) > 0;
            const missing = notRecordedText(test);
            const unanswered = notAnsweredText(test);
            const accuracy = accuracyText(test);
            return (
              <tr
                key={test.id}
                className="ptests-row"
                // The title is the link; the rest of the row is a larger mouse target for it.
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest('a')) return;
                  navigate(test.href);
                }}
              >
                <td className="ptests-cell-test">
                  <Link to={test.href} className="ptests-title">
                    {test.title}
                  </Link>
                  <span className="ptests-sub">{kindLine(test)}</span>
                  {missing ? <span className="ptests-sub">{missing}</span> : null}
                  {unanswered ? <span className="ptests-sub">{unanswered}</span> : null}
                </td>
                <td>{dateText(test)}</td>
                <td className="ptests-strong">
                  {scoreText(test) ?? (
                    <Dash
                      label={
                        test.source === 'practice'
                          ? 'Practice sets have no score'
                          : 'No score saved'
                      }
                    />
                  )}
                </td>
                <td>{recorded ? test.correct : <Dash label="Not recorded" />}</td>
                <td>{recorded ? test.wrong : <Dash label="Not recorded" />}</td>
                <td>{recorded ? test.skipped : <Dash label="Not recorded" />}</td>
                <td>
                  {accuracy ? (
                    <>
                      <span className="ptests-strong">{accuracy}</span>
                      <span className="ptests-sub">
                        {test.correct} of {test.correct + test.wrong}
                      </span>
                    </>
                  ) : (
                    <Dash label="Not recorded" />
                  )}
                </td>
                <td>{timeText(test) ?? <Dash label="Time not recorded" />}</td>
                <td>
                  <ChevronRight
                    className="ptests-chevron"
                    size={16}
                    strokeWidth={1.7}
                    aria-hidden
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}

function TestsStack({ groups, showMonths }: { groups: Group[]; showMonths: boolean }) {
  return (
    <div className="ptests-stack">
      {groups.map((group) => (
        <section key={group.month} aria-label={showMonths ? group.label : 'Finished tests'}>
          {showMonths ? (
            <h3 className="ptests-stack__month" aria-hidden>
              {group.label}
            </h3>
          ) : null}
          <ul className="ptests-stack">
            {group.tests.map((test) => (
              <li key={test.id}>
                <PreviousTestLink test={test} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** A narrow row: the whole row is the link to the test's debrief. */
export function PreviousTestLink({ test }: { test: PreviousTest }) {
  const accuracy = accuracyText(test);
  return (
    <Link to={test.href} className="ptests-item">
      <span className="ptests-item__main">
        <span className="ptests-meta">{dateText(test)}</span>
        <span className="ptests-item__title">{test.title}</span>
        <span className="ptests-sub">{kindLine(test)}</span>
        <span className="ptests-item__facts">
          {factsSentence(test)}
          {accuracy ? ` Accuracy ${accuracy}.` : ''}
        </span>
      </span>
      <ChevronRight className="ptests-chevron" size={16} strokeWidth={1.7} aria-hidden />
    </Link>
  );
}
