import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent
} from 'react';
import { Check, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  KIND_WORD,
  LEVEL,
  SURE_WORD,
  answerText,
  useAnswerSimilar,
  useDebriefFeeling,
  type DebriefAnswer,
  type DebriefConfidence,
  type DebriefFeeling,
  type SimilarQuestion,
  type SimilarResult
} from '@/lib/reattempt-debrief';
import '@/components/pyq/practice-focus.css';
import Prose from './Prose';
import { Mark } from './StatusMark';

/**
 * Try a similar question: one at a time, "How sure are you?" before the check, then the key
 * and why. The controls and keys are the practice view's: 1–6 choose, Q W E say how sure,
 * Return checks or goes on.
 */

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const SURE: { value: DebriefConfidence; key: string }[] = [
  { value: 'high', key: 'Q' },
  { value: 'medium', key: 'W' },
  { value: 'low', key: 'E' }
];
const lettersOf = (value: DebriefAnswer | undefined): string[] =>
  Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];

/** Three bars, as many filled as the level: the level reads by shape and by word. */
function LevelBars({ level }: { level: number }) {
  return (
    <svg className="debrief-level__bars" width="14" height="12" viewBox="0 0 14 12" aria-hidden>
      {[0, 1, 2].map((bar) => (
        <rect
          key={bar}
          x={bar * 5}
          y={8 - bar * 4}
          width="4"
          height={4 + bar * 4}
          rx="1"
          data-on={bar < level || undefined}
        />
      ))}
    </svg>
  );
}

function Result({ question, result }: { question: SimilarQuestion; result: SimilarResult }) {
  const tolerance =
    question.type === 'NAT' && result.tolerance
      ? ` Answers within ${result.tolerance} of the key count.`
      : '';
  return (
    <section
      className="answer-receipt debrief-result"
      data-tone={result.correct ? 'success' : 'danger'}
      aria-live="polite"
    >
      <div className="answer-receipt__head">
        <p className="answer-receipt__title">
          <Mark shape={result.correct ? 'right' : 'wrong'} size={22} />
          {result.correct ? 'Right' : 'Not this time'}
        </p>
      </div>
      <p className="debrief-result__line">
        {result.correct
          ? `Your answer ${answerText(result.answer)}.`
          : `Your answer ${answerText(result.answer)}; the key is ${answerText(result.key)}.`}{' '}
        You said {SURE_WORD[result.confidence]}.{tolerance}
      </p>
      {result.idea ? (
        <>
          <h3 className="debrief-result__why">What this one tests</h3>
          <Prose>{result.idea}</Prose>
        </>
      ) : null}
      {result.intuition ? (
        <>
          <h3 className="debrief-result__why">The picture first</h3>
          <Prose>{result.intuition}</Prose>
        </>
      ) : null}
      <h3 className="debrief-result__why">The full solution</h3>
      <Prose>{result.explanation}</Prose>
      {result.choice_notes && question.choices ? (
        <>
          <h3 className="debrief-result__why">Option by option</h3>
          <ul className="debrief-choice-notes">
            {result.choice_notes.map((note, i) => {
              const isKey = lettersOf(result.key).includes(LETTERS[i]);
              return (
                <li key={LETTERS[i]}>
                  <span className="debrief-choice-notes__letter">
                    <Mark shape={isKey ? 'right' : 'wrong'} size={16} />
                    {LETTERS[i]}
                    <span className="sr-only">{isKey ? ', right' : ', wrong'}</span>
                  </span>
                  <Prose>{note}</Prose>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
      {result.trap ? (
        <div className="debrief-trap">
          <h3 className="debrief-result__why">The trap</h3>
          <Prose>{result.trap}</Prose>
        </div>
      ) : null}
      {result.gate_trick ? (
        <>
          <h3 className="debrief-result__why">GATE trick</h3>
          <Prose>{result.gate_trick}</Prose>
        </>
      ) : null}
      {result.remember && result.remember.length > 0 ? (
        <>
          <h3 className="debrief-result__why">Remember</h3>
          <ul className="debrief-result__remember">
            {result.remember.map((line) => (
              <li key={line}>
                <Prose inline>{line}</Prose>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <p className="debrief-meta">
        {KIND_WORD[question.kind] ?? 'Similar question'}. Key checked: {result.checked_by}.
      </p>
    </section>
  );
}

function Feeling({
  questionUid,
  feeling,
  similar
}: {
  questionUid: string;
  feeling: DebriefFeeling | null;
  similar: SimilarQuestion[];
}) {
  const save = useDebriefFeeling(questionUid);
  const right = similar.filter((question) => question.result?.correct).length;
  const chosen = save.variables ?? feeling;
  return (
    <section className="practice-focus__reason debrief-feeling" aria-labelledby="debrief-feeling">
      <p className="debrief-secondary">
        You answered all {similar.length}: {right} right.
      </p>
      <h3 id="debrief-feeling" className="practice-focus__ask">
        How does this idea feel now?
      </h3>
      <div className="practice-focus__chips">
        {(['clear', 'shaky'] as const).map((value) => (
          <button
            key={value}
            type="button"
            className="practice-focus__chip"
            aria-pressed={chosen === value}
            onClick={() => save.mutate(value)}
          >
            {value === 'clear' ? 'Clear now' : 'Still shaky'}
          </button>
        ))}
      </div>
      <p className="debrief-secondary" role="status">
        {chosen === 'shaky'
          ? 'Two more similar questions come with the next check.'
          : chosen === 'clear'
            ? 'Good. The question stays on its re-attempt ladder.'
            : 'Still shaky asks the next check to write two more similar questions.'}
      </p>
      {save.error ? (
        <p className="practice-focus__error" role="alert">
          {save.error.message} Your choice was not saved; try again.
        </p>
      ) : null}
    </section>
  );
}

export default function SimilarPractice({
  questionUid,
  similar,
  feeling,
  hold
}: {
  questionUid: string;
  similar: SimilarQuestion[];
  feeling: DebriefFeeling | null;
  hold: string | null;
}) {
  const firstOpen = similar.findIndex((question) => !question.result);
  const [index, setIndex] = useState(firstOpen === -1 ? 0 : firstOpen);
  const [letters, setLetters] = useState<string[]>([]);
  const [number, setNumber] = useState('');
  const [sure, setSure] = useState<DebriefConfidence | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, SimilarResult>>({});
  const started = useRef(Date.now());
  const answer = useAnswerSimilar();
  const id = useId();
  const question = similar[index];
  const result = question ? (question.result ?? results[question.id] ?? null) : null;
  const merged = similar.map((item) => ({
    ...item,
    result: item.result ?? results[item.id] ?? null
  }));
  const allAnswered = merged.every((item) => item.result);
  const hasNext = index < similar.length - 1;
  const busy = answer.isPending;

  useEffect(() => {
    setLetters([]);
    setNumber('');
    setSure(null);
    setProblem(null);
    started.current = Date.now();
  }, [question?.id]);

  function choose(letter: string) {
    if (!question || result || busy) return;
    setProblem(null);
    setLetters((current) =>
      question.type === 'MSQ'
        ? current.includes(letter)
          ? current.filter((item) => item !== letter)
          : [...current, letter].sort()
        : [letter]
    );
  }

  function check() {
    if (!question || busy) return;
    if (result) {
      if (hasNext) setIndex(index + 1);
      return;
    }
    if (hold) return setProblem(hold);
    let value: DebriefAnswer;
    if (question.type === 'NAT') {
      const text = number.trim();
      if (!text) return setProblem('Enter your answer first.');
      if (!Number.isFinite(Number(text))) return setProblem('Enter a number, like 6596 or 0.25.');
      value = Number(text);
    } else {
      if (letters.length === 0) {
        return setProblem(
          question.type === 'MSQ' ? 'Choose at least one option first.' : 'Choose an option first.'
        );
      }
      value = question.type === 'MSQ' ? letters : letters[0];
    }
    if (!sure) return setProblem('Say how sure you are first: Sure, Unsure or Guess.');
    setProblem(null);
    answer.mutate(
      {
        similarId: question.id,
        answer: value,
        confidence: sure,
        time_spent_sec: Math.round((Date.now() - started.current) / 1000)
      },
      {
        onSuccess: (saved) => {
          if (saved.result) setResults((current) => ({ ...current, [question.id]: saved.result! }));
        },
        onError: (error) => setProblem(`${error.message} Your answer was not saved; try again.`)
      }
    );
  }

  // Keys while this panel is on screen. Typing in the number box is left alone.
  const checkRef = useRef(check);
  checkRef.current = check;
  const chooseRef = useRef(choose);
  chooseRef.current = choose;
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('textarea, select, [contenteditable="true"], [role="tab"]')) return;
      const typing = !!target?.closest('input');
      if (event.key === 'Enter') {
        if (target?.closest('button, a, summary')) return;
        event.preventDefault();
        checkRef.current();
        return;
      }
      if (typing) return;
      const digit = Number(event.key);
      const choices = similar[index]?.choices;
      if (choices && Number.isInteger(digit) && digit >= 1 && digit <= choices.length) {
        chooseRef.current(LETTERS[digit - 1]);
        return;
      }
      const pick = SURE.find((option) => option.key.toLowerCase() === event.key.toLowerCase());
      if (pick && !result && !busy) {
        setSure(pick.value);
        setProblem(null);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [similar, index, result, busy]);

  if (!question) return null;
  const keyLetters = result ? lettersOf(result.key) : [];
  const picks = result ? lettersOf(result.answer) : letters;
  const returnChecks = (event: ReactKeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      check();
    }
  };

  return (
    <section className="debrief-practice" aria-labelledby={`${id}-heading`}>
      <div className="debrief-practice__bar">
        <div className="debrief-practice__title">
          <h2 id={`${id}-heading`} className="debrief-subhead">
            Similar question {index + 1} of {similar.length}
          </h2>
          {question.difficulty ? (
            <p className="debrief-level" data-level={LEVEL[question.difficulty].number}>
              <LevelBars level={LEVEL[question.difficulty].number} />
              {LEVEL[question.difficulty].label}
            </p>
          ) : null}
        </div>
        <ol className="practice-focus__dots" aria-label="Similar questions">
          {merged.map((item, i) => {
            const state = item.result ? (item.result.correct ? 'right' : 'wrong') : 'open';
            const word =
              (item.difficulty ? `level ${LEVEL[item.difficulty].number}, ` : '') +
              (item.result ? (item.result.correct ? 'right' : 'not right') : 'not answered yet');
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className="practice-focus__dot debrief-dot"
                  data-state={state}
                  data-current={i === index || undefined}
                  aria-current={i === index ? 'step' : undefined}
                  aria-label={`Open question ${i + 1}, ${word}`}
                  data-tip={`Open question ${i + 1}, ${word}`}
                  onClick={() => setIndex(i)}
                >
                  {state === 'right' ? (
                    <Check size={14} strokeWidth={3} aria-hidden />
                  ) : state === 'wrong' ? (
                    <X size={13} strokeWidth={3} aria-hidden />
                  ) : (
                    <span aria-hidden>{i + 1}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="debrief-practice__prompt">
        <Prose>{question.prompt}</Prose>
      </div>

      {question.choices ? (
        <div
          role="group"
          aria-label={question.type === 'MSQ' ? 'Choices, pick every right one' : 'Choices'}
          className="practice-focus__choices"
          data-layout="rows"
        >
          {question.choices.map((text, i) => {
            const letter = LETTERS[i];
            const chosen = picks.includes(letter);
            const isKey = keyLetters.includes(letter);
            const tone = result
              ? isKey
                ? 'key'
                : chosen
                  ? 'miss'
                  : 'idle'
              : chosen
                ? 'picked'
                : 'idle';
            const note = result
              ? isKey && chosen
                ? 'Your answer, the key'
                : isKey
                  ? 'Key'
                  : chosen
                    ? 'Your answer'
                    : ''
              : '';
            return (
              <button
                key={letter}
                type="button"
                aria-label={letter}
                aria-pressed={chosen}
                aria-describedby={`${id}-option-${i}${note ? ` ${id}-note-${i}` : ''}`}
                aria-keyshortcuts={String(i + 1)}
                disabled={busy || !!result}
                data-tone={tone}
                data-revealed={result ? true : undefined}
                onClick={() => choose(letter)}
                onKeyDown={returnChecks}
                className="practice-focus__choice"
              >
                <span className="practice-focus__letter">{letter}</span>
                <span id={`${id}-option-${i}`} className="practice-focus__option debrief-option">
                  <Prose inline>{text}</Prose>
                </span>
                {note ? (
                  <span id={`${id}-note-${i}`} className="practice-focus__mark">
                    {note}
                  </span>
                ) : null}
                {!result ? (
                  <kbd className="practice-focus__key" aria-hidden>
                    {i + 1}
                  </kbd>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : (
        <label className="practice-focus__field">
          <span>Your answer{question.unit ? `, in ${question.unit}` : ''}</span>
          <input
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={result ? answerText(result.answer) : number}
            disabled={busy || !!result}
            aria-invalid={problem?.startsWith('Enter a number') || undefined}
            aria-describedby={problem ? `${id}-problem` : undefined}
            onChange={(event) => {
              setNumber(event.target.value);
              setProblem(null);
            }}
            onBlur={() => {
              const text = number.trim();
              if (text && !Number.isFinite(Number(text)))
                setProblem('Enter a number, like 6596 or 0.25.');
            }}
            className="u-control practice-focus__numeric"
          />
        </label>
      )}

      {result ? (
        <div className="practice-focus__after">
          <Result question={question} result={result} />
          {hasNext ? (
            <div className="practice-focus__actions">
              <Button
                variant="primary"
                className="debrief-primary"
                onClick={() => setIndex(index + 1)}
                aria-keyshortcuts="Enter"
              >
                Go to question {index + 2}
              </Button>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <div className="practice-focus__ask-row">
            <span id={`${id}-sure`} className="practice-focus__ask">
              How sure are you?
            </span>
            <div role="group" aria-labelledby={`${id}-sure`} className="practice-focus__chips">
              {SURE.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={sure === option.value}
                  aria-keyshortcuts={option.key}
                  disabled={busy}
                  onClick={() => {
                    setSure(option.value);
                    setProblem(null);
                  }}
                  onKeyDown={returnChecks}
                  className="practice-focus__chip"
                >
                  {SURE_WORD[option.value]}
                  <kbd aria-hidden>{option.key}</kbd>
                </button>
              ))}
            </div>
          </div>
          <div className="practice-focus__actions">
            <Button
              variant="primary"
              className="debrief-primary"
              onClick={check}
              aria-keyshortcuts="Enter"
              aria-describedby={problem ? `${id}-problem` : undefined}
            >
              {busy ? 'Saving answer…' : 'Check answer'}
            </Button>
            <span className="practice-focus__hint">
              {question.choices
                ? `Keys: 1 to ${question.choices.length} choose, Q W E for how sure, Return checks.`
                : 'Keys: Q W E for how sure, Return checks.'}
            </span>
          </div>
        </>
      )}

      {problem ? (
        <p id={`${id}-problem`} className="practice-focus__error" role="alert">
          {problem}
        </p>
      ) : null}

      {allAnswered && !hasNext ? (
        <Feeling questionUid={questionUid} feeling={feeling} similar={merged} />
      ) : null}
    </section>
  );
}
