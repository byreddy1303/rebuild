import { useRef, type KeyboardEvent } from 'react';
import { ChevronRight, Info, Lightbulb, Telescope, Zap } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import PyqQuestionContent from '@/components/pyq/PyqQuestionContent';
import {
  CATEGORY_LABEL,
  answerText,
  attemptLine,
  clockTime,
  confidenceSentence,
  dateOf,
  debriefPath,
  debriefTestPath,
  duration,
  longDay,
  paperRef,
  reasonWord,
  testName,
  topicLine,
  useDebriefQuestion,
  type DebriefQuestion,
  type DebriefReattempt,
  type Walkthrough,
  type WalkthroughStep
} from '@/lib/reattempt-debrief';
import Prose from './Prose';
import SimilarPractice from './SimilarPractice';
import { CategoryMark, Mark } from './StatusMark';
import { useDelayed } from './useDelayed';

/**
 * Pattern 2 (Detail / Record): one re-attempted question. Its status and paper, then three
 * tabs: Walkthrough, Similar questions and Your answers.
 */

type Tab = 'walkthrough' | 'similar' | 'answers';
const TABS: Tab[] = ['walkthrough', 'similar', 'answers'];

const took = (seconds: number | null) => (duration(seconds) ? ` Took ${duration(seconds)}.` : '');

function LearnerNote({ r }: { r: DebriefReattempt }) {
  const note = r.learner_note;
  if (!note) return null;
  return (
    <div className="debrief-your-note">
      <p className="debrief-secondary">What you noted yourself</p>
      <ul>
        {note.reason ? <li>Reason: {reasonWord(note.reason)}</li> : null}
        {note.pattern ? <li>Pattern: {note.pattern}</li> : null}
        {note.fix ? <li>Your fix: {note.fix}</li> : null}
        {note.note ? <li>Note: {note.note}</li> : null}
      </ul>
    </div>
  );
}

function Question({ r, text }: { r: DebriefReattempt; text: string | null }) {
  return (
    <figure className="debrief-question">
      <div className="debrief-question__paper">
        <PyqQuestionContent html={r.question_html} />
      </div>
      {text ? (
        <details className="debrief-question__text">
          <summary>Read the question as text</summary>
          <Prose>{text}</Prose>
        </details>
      ) : null}
    </figure>
  );
}

function Step({ step }: { step: string | WalkthroughStep }) {
  if (typeof step === 'string') return <Prose>{step}</Prose>;
  return (
    <>
      <h3 className="debrief-step__title">{step.title}</h3>
      <Prose>{step.work}</Prose>
      {step.why ? (
        <div className="debrief-step__why">
          <p className="debrief-step__why-label">Why this step</p>
          <Prose>{step.why}</Prose>
        </div>
      ) : null}
    </>
  );
}

function WalkthroughBody({
  w,
  r,
  onTry
}: {
  w: Walkthrough;
  r: DebriefReattempt;
  onTry: () => void;
}) {
  return (
    <article className="debrief-walkthrough">
      <Question r={r} text={w.question_text} />

      {w.intuition ? (
        <section aria-labelledby="debrief-intuition" className="debrief-intuition">
          <h2 id="debrief-intuition" className="debrief-subhead">
            <Telescope size={18} strokeWidth={1.7} aria-hidden /> The picture first
          </h2>
          <Prose>{w.intuition}</Prose>
        </section>
      ) : null}

      <section aria-labelledby="debrief-basics">
        <h2 id="debrief-basics" className="debrief-heading">
          Start from the basics
        </h2>
        <ol className="debrief-basics">
          {w.basics.map((basic) => (
            <li key={basic.name}>
              <h3 className="debrief-subhead">{basic.name}</h3>
              <Prose>{basic.body}</Prose>
            </li>
          ))}
        </ol>
      </section>

      {w.notation && w.notation.length > 0 ? (
        <section aria-labelledby="debrief-notation">
          <h2 id="debrief-notation" className="debrief-heading">
            What the symbols mean
          </h2>
          <dl className="debrief-card debrief-notation">
            {w.notation.map((item) => (
              <div key={item.symbol} className="debrief-notation__row">
                <dt>
                  <Prose inline>{item.symbol}</Prose>
                </dt>
                <dd>
                  <Prose inline>{item.meaning}</Prose>
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      <section aria-labelledby="debrief-build-up">
        <h2 id="debrief-build-up" className="debrief-heading">
          How they meet in this question
        </h2>
        <Prose>{w.build_up}</Prose>
      </section>

      <section aria-labelledby="debrief-steps">
        <h2 id="debrief-steps" className="debrief-heading">
          Solve it step by step
        </h2>
        <ol className="debrief-steps">
          {w.steps.map((step, index) => (
            <li key={index}>
              <Step step={step} />
            </li>
          ))}
        </ol>
        <div className="debrief-answer">
          <Mark shape="right" size={20} />
          <Prose>{w.answer}</Prose>
        </div>
      </section>

      {w.cross_check ? (
        <section aria-labelledby="debrief-cross-check">
          <h2 id="debrief-cross-check" className="debrief-heading">
            Check it another way
          </h2>
          <Prose>{w.cross_check}</Prose>
        </section>
      ) : null}

      {w.nuances && w.nuances.length > 0 ? (
        <section aria-labelledby="debrief-nuances">
          <h2 id="debrief-nuances" className="debrief-heading">
            Subtle points
          </h2>
          <ul className="debrief-nuances">
            {w.nuances.map((line) => (
              <li key={line}>
                <Prose>{line}</Prose>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {w.gate_tricks && w.gate_tricks.length > 0 ? (
        <section aria-labelledby="debrief-tricks" className="debrief-tricks">
          <h2 id="debrief-tricks" className="debrief-heading">
            <Zap size={18} strokeWidth={1.7} aria-hidden /> GATE tricks and tips
          </h2>
          <ul className="debrief-nuances">
            {w.gate_tricks.map((line) => (
              <li key={line}>
                <Prose>{line}</Prose>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {w.likely_slip || r.learner_note ? (
        <section aria-labelledby="debrief-slip" className="debrief-slip">
          <h2 id="debrief-slip" className="debrief-heading">
            {r.outcome === 'skipped'
              ? 'Where to start next time'
              : r.outcome === 'right'
                ? 'Making it certain'
                : 'Where it likely went wrong'}
          </h2>
          {w.likely_slip ? (
            <>
              <p className="debrief-secondary">
                A guess from your answer, not a diagnosis. You know what you were thinking.
              </p>
              <Prose>{w.likely_slip.your_answer}</Prose>
              <Prose>{w.likely_slip.hypothesis}</Prose>
            </>
          ) : null}
          <LearnerNote r={r} />
        </section>
      ) : null}

      <section aria-labelledby="debrief-remember" className="debrief-remember">
        <h2 id="debrief-remember" className="debrief-subhead">
          <Lightbulb size={16} strokeWidth={1.7} aria-hidden /> Remember
        </h2>
        <ul>
          {w.remember.map((line) => (
            <li key={line}>
              <Prose inline>{line}</Prose>
            </li>
          ))}
        </ul>
      </section>

      <div className="debrief-walkthrough__end">
        <Button variant="primary" className="debrief-primary" onClick={onTry}>
          Try a similar question
        </Button>
        <p className="debrief-meta">{w.provenance}</p>
      </div>
    </article>
  );
}

function Answers({ view }: { view: DebriefQuestion }) {
  const first = view.reattempt.first_attempt;
  return (
    <div className="debrief-answers">
      <ul className="debrief-card debrief-rows">
        {view.history.map((r) => (
          <li key={r.attempt_id} className="debrief-answers__row">
            <CategoryMark category={r.category} size={20} />
            <span>
              <span className="debrief-answers__when">
                {view.test ? 'In the test' : 'Re-attempt'}, {dateOf(r.attempted_at)} at{' '}
                {clockTime(r.attempted_at)}
              </span>
              <span className="debrief-secondary">
                {CATEGORY_LABEL[r.category]}. {attemptLine(r)}
                {took(r.time_spent_sec)}
              </span>
            </span>
          </li>
        ))}
        {first ? (
          <li className="debrief-answers__row">
            <Mark
              shape={first.correct ? 'right' : first.correct === false ? 'wrong' : 'unknown'}
              size={20}
            />
            <span>
              <span className="debrief-answers__when">First try, {dateOf(first.attempted_at)}</span>
              <span className="debrief-secondary">
                Your answer {answerText(first.selected)}.{confidenceSentence(first.confidence)}
                {took(first.time_spent_sec)}
              </span>
            </span>
          </li>
        ) : null}
      </ul>
      <LearnerNote r={view.reattempt} />
    </div>
  );
}

function Waiting({ view }: { view: DebriefQuestion }) {
  if (view.test && view.walkthrough_state === 'waiting') {
    return (
      <p className="debrief-note" role="status">
        <Info size={16} strokeWidth={1.7} aria-hidden />
        This question has no walkthrough yet. The question is below.
      </p>
    );
  }
  if (view.walkthrough_state === 'not-needed') {
    return (
      <p className="debrief-note">
        <Info size={16} strokeWidth={1.7} aria-hidden />
        You got this right with high confidence, so it has no walkthrough.
      </p>
    );
  }
  return (
    <p className="debrief-note" role="status">
      <Info size={16} strokeWidth={1.7} aria-hidden />
      The walkthrough is written at the{' '}
      {view.next_check_at ? `${clockTime(view.next_check_at)} check` : 'next check'}. Until then,
      the question is below.
    </p>
  );
}

export default function DebriefQuestionView({
  day,
  testId,
  questionUid
}: {
  day?: string;
  /** Set when the question is opened from a finished test rather than a day's re-attempts. */
  testId?: string;
  questionUid: string;
}) {
  const [search, setSearch] = useSearchParams();
  const query = useDebriefQuestion(questionUid, day, testId);
  const loading = useDelayed(query.isPending);
  const tabRefs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});
  const requested = search.get('tab') as Tab | null;
  const tab: Tab = requested && TABS.includes(requested) ? requested : 'walkthrough';
  const setTab = (next: Tab, focus = false) => {
    setSearch(next === 'walkthrough' ? {} : { tab: next }, { replace: true });
    if (focus) tabRefs.current[next]?.focus();
  };
  const onTabKey = (event: KeyboardEvent) => {
    const index = TABS.indexOf(tab);
    if (event.key === 'ArrowRight') setTab(TABS[(index + 1) % TABS.length], true);
    else if (event.key === 'ArrowLeft') setTab(TABS[(index + TABS.length - 1) % TABS.length], true);
    else if (event.key === 'Home') setTab(TABS[0], true);
    else if (event.key === 'End') setTab(TABS[TABS.length - 1], true);
    else return;
    event.preventDefault();
  };

  const view = query.data;
  const backDay = view?.day ?? day;
  const crumbs = (
    <nav aria-label="Breadcrumb" className="debrief-crumbs">
      <Link to="/reattempts">Mistakes</Link>
      <ChevronRight size={14} strokeWidth={1.7} aria-hidden />
      {testId ? (
        <>
          <Link to={debriefPath()}>Debrief</Link>
          <ChevronRight size={14} strokeWidth={1.7} aria-hidden />
          <Link to={debriefTestPath(testId)}>{view?.test ? testName(view.test) : 'Test'}</Link>
        </>
      ) : (
        <Link to={debriefPath(backDay)}>
          {backDay ? `Debrief, ${longDay(backDay)}` : 'Debrief'}
        </Link>
      )}
      <ChevronRight size={14} strokeWidth={1.7} aria-hidden />
      <span aria-current="page">{view ? paperRef(view.reattempt) : questionUid}</span>
    </nav>
  );

  if (query.error) {
    return (
      <div className="debrief debrief-page">
        {crumbs}
        <p className="debrief-note debrief-note--error" role="alert">
          {query.error.message} Go back to the {testId ? 'test' : 'debrief'} and open the question
          again.
        </p>
      </div>
    );
  }
  if (!view) {
    return (
      <div className="debrief debrief-page" aria-busy="true">
        {crumbs}
        {loading ? (
          <>
            <div className="debrief-skeleton" style={{ height: 44, width: '60%' }} />
            <div className="debrief-skeleton" style={{ height: 22, width: '80%' }} />
            <div className="debrief-skeleton" style={{ height: 240 }} />
          </>
        ) : null}
      </div>
    );
  }

  const r = view.reattempt;
  const w = view.walkthrough;
  const answered = w?.similar.filter((question) => question.result).length ?? 0;
  // [tab, label, label on a narrow screen, count]
  const tabs: [Tab, string, string, string | null][] = [
    ['walkthrough', 'Walkthrough', 'Walkthrough', null],
    ['similar', 'Similar questions', 'Similar', w ? `${answered} of ${w.similar.length}` : null],
    ['answers', 'Your answers', 'Answers', String(view.history.length + (r.first_attempt ? 1 : 0))]
  ];

  return (
    <div className="debrief debrief-page">
      {crumbs}
      <header className="debrief-record">
        <div className="debrief-record__text">
          <h1 className="debrief-title">{w?.title ?? paperRef(r)}</h1>
          <p className="debrief-record__status">
            <CategoryMark category={r.category} size={20} />
            <span>
              <strong>{CATEGORY_LABEL[r.category]}.</strong> {attemptLine(r)}
              {took(r.time_spent_sec)}
            </span>
          </p>
          <p className="debrief-secondary">
            {w ? `${paperRef(r)}. ` : ''}
            {topicLine(r)}
          </p>
        </div>
        {w && tab !== 'similar' ? (
          <Button variant="primary" className="debrief-primary" onClick={() => setTab('similar')}>
            Try a similar question
          </Button>
        ) : null}
      </header>

      {view.hold ? (
        <p className="debrief-note" role="status">
          <Info size={16} strokeWidth={1.7} aria-hidden />
          {view.hold}
        </p>
      ) : null}

      <div
        className="debrief-tabs"
        role="tablist"
        aria-label="Question sections"
        onKeyDown={onTabKey}
      >
        {tabs.map(([value, label, short, count]) => (
          <button
            key={value}
            ref={(element) => {
              tabRefs.current[value] = element;
            }}
            id={`debrief-tab-${value}`}
            type="button"
            role="tab"
            className="debrief-tab"
            aria-selected={tab === value}
            aria-controls={`debrief-panel-${value}`}
            tabIndex={tab === value ? 0 : -1}
            onClick={() => setTab(value)}
          >
            <span className="debrief-tab__label">{label}</span>
            <span className="debrief-tab__short">{short}</span>
            {count ? <span className="debrief-tab__count">{count}</span> : null}
          </button>
        ))}
      </div>

      <div
        id={`debrief-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`debrief-tab-${tab}`}
        className="debrief-panel"
      >
        {tab === 'walkthrough' ? (
          w ? (
            <WalkthroughBody w={w} r={r} onTry={() => setTab('similar')} />
          ) : (
            <div className="debrief-walkthrough">
              <Waiting view={view} />
              <Question r={r} text={null} />
            </div>
          )
        ) : null}
        {tab === 'similar' ? (
          w && w.similar.length > 0 ? (
            <SimilarPractice
              key={w.updated_at}
              questionUid={w.question_uid}
              similar={w.similar}
              feeling={w.feeling}
              hold={view.hold}
            />
          ) : (
            <Waiting view={view} />
          )
        ) : null}
        {tab === 'answers' ? <Answers view={view} /> : null}
      </div>
    </div>
  );
}
