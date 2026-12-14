import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronDown, Clock3, Play, Search } from 'lucide-react';
import PageHeader from '@/components/layout/PageHeader';
import PreviousTestsSection from '@/components/tests/PreviousTestsSection';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { Empty } from '@/components/ui/Empty';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useAuth } from '@/hooks/useAuth';
import { db } from '@/lib/db';
import { useLiveQuery } from '@/lib/db-hooks';
import { loadPyqManifest } from '@/lib/pyq';
import {
  DEFAULT_TEST_SERIES_FILTERS,
  EMPTY_TEST_SERIES_PROGRESS,
  TEST_SERIES_KIND_LABELS,
  filterTestSeries,
  formatTestMarks,
  hasActiveTestSeriesFilters,
  loadTestSeriesIndex,
  organizeTestSeries,
  testSeriesProgress,
  type TestSeriesFilters,
  type TestSeriesGroup,
  type TestSeriesIndex,
  type TestSeriesKind,
  type TestSeriesProgress,
  type TestSeriesSummary
} from '@/lib/test-series';
import { cn } from '@/lib/utils';

const FILTER_KEYS = ['search', 'series', 'kind', 'subject', 'status'] as const;

const STATUS_OPTIONS = [
  ['all', 'Any status'],
  ['new', 'Not attempted'],
  ['in-progress', 'In progress'],
  ['attempted', 'Attempted'],
  ['reserved', 'Reserved']
] as const;

const KIND_SECTION_LABELS: Record<TestSeriesKind, string> = {
  topic: 'Topic tests',
  demo: 'Short demo tests',
  subject: 'Whole-subject tests',
  'multi-subject': 'Multi-subject tests',
  other: 'Other tests',
  'full-length': 'Full-length mocks'
};

type OpenTest = (test: TestSeriesSummary, allowReserved?: boolean) => void;

function readFilters(params: URLSearchParams): TestSeriesFilters {
  const filters = { ...DEFAULT_TEST_SERIES_FILTERS };
  for (const key of FILTER_KEYS) {
    const value = params.get(key);
    if (value) filters[key] = value;
  }
  return filters;
}

function reserveDate(until: string | null): Date | null {
  if (!until) return null;
  const date = new Date(`${until}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function reservedLabel(until: string | null): string {
  const date = reserveDate(until);
  return date ? `Reserved for ${date.toLocaleString('en-US', { month: 'long' })}` : 'Reserved';
}

/** Consecutive runs of tests sharing a heading, in the order given. */
function sectionsBy(
  tests: readonly TestSeriesSummary[],
  heading: (test: TestSeriesSummary) => string
): { heading: string; tests: TestSeriesSummary[] }[] {
  const sections: { heading: string; tests: TestSeriesSummary[] }[] = [];
  for (const test of tests) {
    const name = heading(test);
    const last = sections[sections.length - 1];
    if (last?.heading === name) last.tests.push(test);
    else sections.push({ heading: name, tests: [test] });
  }
  return sections;
}

export default function TestSeries() {
  const navigate = useNavigate();
  const { userId } = useAuth();
  const [params, setParams] = useSearchParams();
  const filters = useMemo(() => readFilters(params), [params]);
  const expanded = useMemo(
    () => new Set((params.get('open') ?? '').split(',').filter(Boolean)),
    [params]
  );
  const [index, setIndex] = useState<TestSeriesIndex | null>(null);
  const [error, setError] = useState<{ message: string; missing: boolean } | null>(null);
  const [retry, setRetry] = useState(0);
  const [subjectOrder, setSubjectOrder] = useState<{ slug: string; label: string }[]>([]);
  const [confirmReserved, setConfirmReserved] = useState<TestSeriesSummary | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    loadTestSeriesIndex()
      .then((payload) => {
        if (active) setIndex(payload);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        const status = (cause as { status?: number }).status;
        setError({
          message: cause instanceof Error ? cause.message : 'Could not load the tests.',
          missing: status === 404
        });
      });
    // Subject names and syllabus order; the manifest is cached and shared with practice.
    loadPyqManifest()
      .then((manifest) => {
        if (active) {
          setSubjectOrder(
            manifest.subjects.map((subject) => ({ slug: subject.slug, label: subject.label }))
          );
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [retry]);

  const sessions = useLiveQuery(
    async () => (userId ? db.pyq_sessions.where('user_id').equals(userId).toArray() : []),
    [userId],
    []
  );
  const attempts = useLiveQuery(
    async () => (userId ? db.pyq_attempts.where('user_id').equals(userId).toArray() : []),
    [userId],
    []
  );
  const progress = useMemo(() => testSeriesProgress(sessions, attempts), [sessions, attempts]);

  const tests = useMemo(() => index?.tests ?? [], [index]);
  const subjectLabels = useMemo(
    () => new Map(subjectOrder.map((subject) => [subject.slug, subject.label])),
    [subjectOrder]
  );
  const options = useMemo(() => {
    const series = new Map<string, string>();
    const kinds = new Set<TestSeriesKind>();
    const subjects = new Set<string>();
    for (const test of tests) {
      series.set(test.series, test.seriesLabel);
      kinds.add(test.kind);
      for (const slug of test.focusSubjectSlugs ?? test.subjectSlugs) subjects.add(slug);
    }
    return {
      series: [...series],
      kinds: (Object.keys(TEST_SERIES_KIND_LABELS) as TestSeriesKind[]).filter((kind) =>
        kinds.has(kind)
      ),
      subjects: [...subjects]
        .map((slug) => [slug, subjectLabels.get(slug) ?? slug.replace(/-/g, ' ')] as const)
        .sort((a, b) => a[1].localeCompare(b[1]))
    };
  }, [subjectLabels, tests]);
  const filtering = hasActiveTestSeriesFilters(filters);
  const visible = useMemo(
    () => (filtering ? filterTestSeries(tests, filters, progress) : []),
    [filtering, filters, progress, tests]
  );
  const organized = useMemo(
    () => organizeTestSeries(tests, progress, subjectOrder),
    [progress, subjectOrder, tests]
  );
  const attemptedCount = tests.filter(
    (test) => progress.get(test.key)?.status === 'attempted'
  ).length;

  function updateParams(change: (next: URLSearchParams) => void) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        change(next);
        return next;
      },
      { replace: true }
    );
  }

  function setFilter(key: keyof TestSeriesFilters, value: string) {
    updateParams((next) => {
      if (value === DEFAULT_TEST_SERIES_FILTERS[key]) next.delete(key);
      else next.set(key, value);
    });
  }

  function toggleGroup(id: string) {
    updateParams((next) => {
      const open = new Set(expanded);
      if (open.has(id)) open.delete(id);
      else open.add(id);
      if (open.size) next.set('open', [...open].join(','));
      else next.delete('open');
    });
  }

  const openTest: OpenTest = (test, allowReserved = false) => {
    const testProgress = progress.get(test.key) ?? EMPTY_TEST_SERIES_PROGRESS;
    if (testProgress.openSession) {
      navigate(`/pyq?resumeSession=${encodeURIComponent(testProgress.openSession.id)}`);
      return;
    }
    if (test.reservedNow && !allowReserved) {
      setConfirmReserved(test);
      return;
    }
    const reserved = allowReserved ? '&allowReserved=1' : '';
    navigate(`/pyq?testSeries=${encodeURIComponent(test.key)}${reserved}`);
  };

  const header = (
    <>
      <PageHeader
        title="Tests"
        description="Coaching test series imported on this computer. Each test runs as a timed exam with its own time limit."
      />
      <PreviousTestsSection />
    </>
  );

  if (error) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <Card>
          {error.missing ? (
            <Empty
              title="No test series imported yet"
              hint="Run scripts/import-test-series.py on this computer, then reopen this page."
            />
          ) : (
            <Empty
              title="Tests could not be loaded"
              hint={error.message}
              action={<Button onClick={() => setRetry((value) => value + 1)}>Try again</Button>}
            />
          )}
        </Card>
      </div>
    );
  }

  if (!index) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <Card>
          <p className="py-12 text-center text-[13px] text-text-faint" role="status">
            Loading tests…
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {header}
      <Card className="flex flex-col gap-3 p-3 sm:p-4">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))]">
          <label className="relative block">
            <span className="sr-only">Search tests</span>
            <Search
              size={15}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-faint"
              aria-hidden="true"
            />
            <Input
              type="search"
              value={filters.search}
              placeholder="Search tests"
              className="pl-9"
              onChange={(event) => setFilter('search', event.target.value)}
            />
          </label>
          <Select
            aria-label="Series"
            value={filters.series}
            onChange={(event) => setFilter('series', event.target.value)}
          >
            <option value="all">All series</option>
            {options.series.map(([slug, label]) => (
              <option key={slug} value={slug}>
                {label}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Type"
            value={filters.kind}
            onChange={(event) => setFilter('kind', event.target.value)}
          >
            <option value="all">All types</option>
            {options.kinds.map((kind) => (
              <option key={kind} value={kind}>
                {TEST_SERIES_KIND_LABELS[kind]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Subject"
            value={filters.subject}
            onChange={(event) => setFilter('subject', event.target.value)}
          >
            <option value="all">All subjects</option>
            {options.subjects.map(([slug, label]) => (
              <option key={slug} value={slug}>
                {label}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Status"
            value={filters.status}
            onChange={(event) => setFilter('status', event.target.value)}
          >
            {STATUS_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12px] text-text-faint" aria-live="polite">
            {filtering
              ? `Showing ${visible.length} of ${tests.length} tests`
              : `${tests.length} tests · ${attemptedCount} attempted`}
          </p>
          {filtering && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => updateParams((next) => FILTER_KEYS.forEach((key) => next.delete(key)))}
            >
              Clear filters
            </Button>
          )}
        </div>
      </Card>

      {filtering ? (
        visible.length === 0 ? (
          <Card>
            <Empty title="No tests match these filters" hint="Clear a filter to see more tests." />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <TestList
              label="Matching tests"
              tests={visible}
              progress={progress}
              onOpen={openTest}
            />
          </Card>
        )
      ) : (
        <>
          {organized.continueTests.length > 0 && (
            <section aria-labelledby="tests-continue" className="flex flex-col gap-2">
              <h2 id="tests-continue" className="u-label px-1">
                Continue
              </h2>
              <Card className="overflow-hidden">
                <TestList
                  label="Tests in progress"
                  tests={organized.continueTests}
                  progress={progress}
                  onOpen={openTest}
                />
              </Card>
            </section>
          )}

          <GroupCard
            group={organized.mocks}
            hint="65 questions · 3 hours · exam conditions"
            expanded={expanded.has('mocks')}
            onToggle={() => toggleGroup('mocks')}
            onOpen={openTest}
          >
            <GroupSections
              sections={sectionsBy(organized.mocks.tests, (test) => test.seriesLabel)}
              progress={progress}
              onOpen={openTest}
              showSeries={false}
            />
          </GroupCard>

          <section aria-labelledby="tests-subjects" className="flex flex-col gap-2">
            <h2 id="tests-subjects" className="u-label px-1 pt-1">
              By subject
            </h2>
            <div className="flex flex-col gap-2">
              {organized.subjects.map((group) => (
                <GroupCard
                  key={group.id}
                  group={group}
                  expanded={expanded.has(group.id)}
                  onToggle={() => toggleGroup(group.id)}
                  onOpen={openTest}
                >
                  <GroupSections
                    sections={sectionsBy(group.tests, (test) => KIND_SECTION_LABELS[test.kind])}
                    progress={progress}
                    onOpen={openTest}
                  />
                </GroupCard>
              ))}
            </div>
          </section>

          {organized.mixed.tests.length > 0 && (
            <GroupCard
              group={organized.mixed}
              hint="Several subjects in one paper"
              expanded={expanded.has('mixed')}
              onToggle={() => toggleGroup('mixed')}
              onOpen={openTest}
            >
              <GroupSections
                sections={sectionsBy(
                  organized.mixed.tests,
                  (test) => KIND_SECTION_LABELS[test.kind]
                )}
                progress={progress}
                onOpen={openTest}
              />
            </GroupCard>
          )}
        </>
      )}

      <Dialog
        open={confirmReserved !== null}
        onClose={() => setConfirmReserved(null)}
        title="Start a reserved mock?"
        className="max-w-md"
      >
        <p className="text-[13px] leading-relaxed text-text-muted">
          {confirmReserved?.shortTitle} is kept unseen until{' '}
          {reserveDate(confirmReserved?.reservedUntil ?? null)?.toLocaleDateString('en-GB', {
            day: 'numeric',
            month: 'long',
            year: 'numeric'
          }) ?? 'later'}{' '}
          so it can measure your readiness fresh. Starting it now uses it up.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmReserved(null)}>
            Keep it reserved
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              const test = confirmReserved;
              setConfirmReserved(null);
              if (test) openTest(test, true);
            }}
          >
            Start anyway
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function GroupCard({
  group,
  hint,
  expanded,
  onToggle,
  onOpen,
  children
}: {
  group: TestSeriesGroup;
  hint?: string;
  expanded: boolean;
  onToggle: () => void;
  onOpen: OpenTest;
  children: ReactNode;
}) {
  const total = group.tests.length;
  const percent = total ? Math.round((group.doneCount / total) * 100) : 0;
  const panelId = `test-group-${group.id}`;
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 p-3 sm:px-4">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-controls={panelId}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <ChevronDown
            size={16}
            aria-hidden="true"
            className={cn(
              'shrink-0 text-text-faint transition-transform',
              expanded ? 'rotate-0' : '-rotate-90'
            )}
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-display text-[14px] font-semibold text-text">
              {group.label}
            </span>
            <span className="mt-0.5 block truncate text-[11.5px] text-text-faint">
              {total} {total === 1 ? 'test' : 'tests'} · {group.doneCount} done
              {hint ? ` · ${hint}` : ''}
            </span>
            <span
              className="mt-1.5 block h-1 w-full max-w-[220px] overflow-hidden rounded-full bg-bg-overlay"
              role="progressbar"
              aria-label={`${group.label}: ${group.doneCount} of ${total} done`}
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={group.doneCount}
            >
              <span
                className="block h-full rounded-full bg-success"
                style={{ width: `${percent}%` }}
              />
            </span>
          </span>
        </button>
        {group.next ? (
          <NextButton test={group.next} resume={group.nextIsOpen} onOpen={onOpen} />
        ) : (
          <span className="shrink-0 text-[11.5px] text-text-faint">
            {group.doneCount === total
              ? 'All done'
              : group.tests.some((test) => test.reservedNow)
                ? 'Rest reserved'
                : 'Nothing to start'}
          </span>
        )}
      </div>
      {expanded && (
        <div id={panelId} className="border-t border-border">
          {children}
        </div>
      )}
    </Card>
  );
}

function NextButton({
  test,
  resume,
  onOpen
}: {
  test: TestSeriesSummary;
  resume: boolean;
  onOpen: OpenTest;
}) {
  const verb = resume ? 'Resume' : 'Next';
  return (
    <Button
      size="sm"
      variant={resume ? 'primary' : 'secondary'}
      className="max-w-[46%] shrink-0"
      onClick={() => onOpen(test)}
      title={`${verb}: ${test.title}`}
      aria-label={`${resume ? 'Resume test' : 'Next test'}: ${test.shortTitle}`}
    >
      <Play size={13} aria-hidden="true" />
      <span className="truncate">
        <span className="hidden sm:inline">{verb}: </span>
        {test.shortTitle}
      </span>
    </Button>
  );
}

function GroupSections({
  sections,
  progress,
  onOpen,
  showSeries = true
}: {
  sections: { heading: string; tests: TestSeriesSummary[] }[];
  progress: ReadonlyMap<string, TestSeriesProgress>;
  onOpen: OpenTest;
  showSeries?: boolean;
}) {
  return (
    <div className="flex flex-col">
      {sections.map((section) => (
        <div key={section.heading} className="border-b border-border/70 last:border-b-0">
          <p className="bg-bg-overlay/45 px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-text-faint">
            {section.heading} · {section.tests.length}
          </p>
          <TestList
            label={section.heading}
            tests={section.tests}
            progress={progress}
            onOpen={onOpen}
            showSeries={showSeries}
          />
        </div>
      ))}
    </div>
  );
}

function TestList({
  label,
  tests,
  progress,
  onOpen,
  showSeries = true
}: {
  label: string;
  tests: TestSeriesSummary[];
  progress: ReadonlyMap<string, TestSeriesProgress>;
  onOpen: OpenTest;
  showSeries?: boolean;
}) {
  return (
    <ul aria-label={label} className="divide-y divide-border/70">
      {tests.map((test) => (
        <TestRow
          key={test.key}
          test={test}
          progress={progress.get(test.key) ?? EMPTY_TEST_SERIES_PROGRESS}
          onOpen={onOpen}
          showSeries={showSeries}
        />
      ))}
    </ul>
  );
}

function TestRow({
  test,
  progress,
  onOpen,
  showSeries
}: {
  test: TestSeriesSummary;
  progress: TestSeriesProgress;
  onOpen: OpenTest;
  showSeries: boolean;
}) {
  const action =
    progress.status === 'in-progress'
      ? 'Resume'
      : progress.status === 'attempted'
        ? 'Retake'
        : 'Start';
  const unavailable = !test.available && !progress.openSession;
  const left = test.sourceQuestionCount - test.questionCount;
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold text-text" title={test.title}>
          {test.shortTitle}
        </p>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-text-faint">
          {showSeries && <span>{test.seriesLabel}</span>}
          <span className="u-num inline-flex items-center gap-1">
            <Clock3 size={11} aria-hidden="true" />
            {test.durationMin} min
          </span>
          <span className="u-num">{test.questionCount} questions</span>
          <span className="u-num">{test.maxMarks} marks</span>
          {progress.bestScore !== null && (
            <span className="u-num font-semibold text-text">
              Best {formatTestMarks(progress.bestScore)} / {test.maxMarks}
              {progress.completedCount > 1 && progress.firstScore !== null
                ? ` · First ${formatTestMarks(progress.firstScore)}`
                : ''}
            </span>
          )}
          {progress.status === 'in-progress' && <Badge tone="accent">In progress</Badge>}
          {test.reservedNow && <Badge tone="warn">{reservedLabel(test.reservedUntil)}</Badge>}
          {!test.hasSolutions && <Badge>No solutions</Badge>}
          {!test.keyComplete && <Badge tone="warn">Key incomplete</Badge>}
          {left > 0 && (
            <Badge tone="warn">
              {left} question{left === 1 ? '' : 's'} left out
            </Badge>
          )}
          {unavailable && <Badge tone="danger">Re-run the import</Badge>}
        </div>
      </div>
      <Button
        size="sm"
        variant={progress.status === 'in-progress' ? 'primary' : 'secondary'}
        disabled={unavailable}
        onClick={() => onOpen(test)}
        aria-label={`${action} ${test.shortTitle}`}
      >
        {action}
      </Button>
    </li>
  );
}
