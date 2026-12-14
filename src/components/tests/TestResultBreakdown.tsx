import {
  breakdownInsights,
  buildQuestionBreakdown,
  formatDuration,
  formatMarks,
  type BreakdownQuestion
} from '@/lib/test-breakdown';
import './previous-tests.css';

interface ScoreSheet {
  total_marks?: number;
  max_marks?: number;
}

function percent(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : '—';
}

/**
 * The debrief numbers for a test imported from screenshots: results, score, time, each subject
 * and a few observations. Counts come only from saved questions; nothing is estimated.
 */
export default function TestResultBreakdown({
  questions,
  scoreSheet,
  questionCount
}: {
  questions: readonly BreakdownQuestion[];
  scoreSheet?: ScoreSheet | null;
  /** Questions in the paper, when more than were saved. */
  questionCount?: number;
}) {
  const breakdown = buildQuestionBreakdown(questions);
  const total = Math.max(questionCount ?? 0, breakdown.questions);
  const unsaved = total - breakdown.questions;
  const notRecorded = breakdown.notRecorded + unsaved;
  const answered = breakdown.correct + breakdown.wrong;
  const recorded = answered + breakdown.skipped;
  const hasScore =
    typeof scoreSheet?.total_marks === 'number' && typeof scoreSheet?.max_marks === 'number';
  const insights = breakdownInsights(breakdown);

  if (total === 0) return null;

  const segments = [
    { key: 'correct', label: 'Right', count: breakdown.correct },
    { key: 'wrong', label: 'Wrong', count: breakdown.wrong },
    { key: 'skipped', label: 'Skipped', count: breakdown.skipped },
    { key: 'not-recorded', label: 'Not recorded', count: notRecorded }
  ] as const;

  return (
    <section className="ptests ptests-breakdown" aria-labelledby="test-breakdown-heading">
      <h2 id="test-breakdown-heading" className="ptests-breakdown__heading">
        Score and breakdown
      </h2>

      {recorded === 0 ? (
        <p className="ptests-breakdown__lede">
          {total} questions were saved from this test, but your answers were not recorded, so there
          is no score or accuracy to show.
        </p>
      ) : (
        <p className="ptests-breakdown__lede">
          {hasScore
            ? `You scored ${formatMarks(scoreSheet!.total_marks!)} out of ${formatMarks(scoreSheet!.max_marks!)}. `
            : ''}
          You answered {answered} of {total} questions and got {breakdown.correct} right, an
          accuracy of {percent(breakdown.correct, answered)}.
        </p>
      )}

      <div>
        <div
          className="ptests-bar"
          role="img"
          aria-label={segments
            .filter((segment) => segment.count > 0)
            .map((segment) => `${segment.label} ${segment.count}`)
            .join(', ')}
        >
          {segments
            .filter((segment) => segment.count > 0)
            .map((segment) => (
              <span
                key={segment.key}
                className={`ptests-swatch--${segment.key}`}
                style={{ width: `${(segment.count / total) * 100}%` }}
              />
            ))}
        </div>
        <ul className="ptests-legend" aria-hidden>
          {segments
            .filter((segment) => segment.count > 0)
            .map((segment) => (
              <li key={segment.key}>
                <span className={`ptests-swatch ptests-swatch--${segment.key}`} />
                {segment.label} {segment.count}
              </li>
            ))}
        </ul>
      </div>

      <dl className="ptests-facts">
        {hasScore ? (
          <div>
            <dt>Score</dt>
            <dd>
              {formatMarks(scoreSheet!.total_marks!)} / {formatMarks(scoreSheet!.max_marks!)}
            </dd>
          </div>
        ) : null}
        <div>
          <dt>Questions</dt>
          <dd>{total}</dd>
        </div>
        <div>
          <dt>Answered</dt>
          <dd>{answered}</dd>
        </div>
        <div>
          <dt>Right</dt>
          <dd>{breakdown.correct}</dd>
        </div>
        <div>
          <dt>Wrong</dt>
          <dd>{breakdown.wrong}</dd>
        </div>
        <div>
          <dt>Skipped</dt>
          <dd>{breakdown.skipped}</dd>
        </div>
        {notRecorded > 0 ? (
          <div>
            <dt>Not recorded</dt>
            <dd>{notRecorded}</dd>
          </div>
        ) : null}
        <div>
          <dt>Accuracy</dt>
          <dd>{answered > 0 ? percent(breakdown.correct, answered) : '—'}</dd>
        </div>
        {breakdown.timeSec !== null ? (
          <>
            <div>
              <dt>Time recorded</dt>
              <dd>{formatDuration(breakdown.timeSec)}</dd>
            </div>
            <div>
              <dt>Average per question</dt>
              <dd>{formatDuration(breakdown.timeSec / breakdown.timedCount)}</dd>
            </div>
          </>
        ) : null}
        {breakdown.wrong > 0 ? (
          <>
            <div>
              <dt>Logged as concept gap</dt>
              <dd>{breakdown.wrongByReason.concept}</dd>
            </div>
            <div>
              <dt>Logged as execution slip</dt>
              <dd>{breakdown.wrongByReason.execution}</dd>
            </div>
            <div>
              <dt>Logged as misreading</dt>
              <dd>{breakdown.wrongByReason.reading}</dd>
            </div>
          </>
        ) : null}
        {breakdown.rightButSlow > 0 ? (
          <div>
            <dt>Right but slow</dt>
            <dd>{breakdown.rightButSlow}</dd>
          </div>
        ) : null}
        {breakdown.rightByGuess > 0 ? (
          <div>
            <dt>Right by guess</dt>
            <dd>{breakdown.rightByGuess}</dd>
          </div>
        ) : null}
      </dl>

      {breakdown.subjects.length > 1 || recorded > 0 ? (
        <div>
          <h3 className="ptests-breakdown__subhead">By subject</h3>
          <div
            className="ptests-subjects-wrap"
            // Narrow screens scroll the table sideways; the keyboard needs to reach it too.
            tabIndex={0}
            role="region"
            aria-label="Results by subject"
          >
            <table className="ptests-subjects">
              <thead>
                <tr>
                  <th scope="col">Subject</th>
                  <th scope="col">Questions</th>
                  <th scope="col">Right</th>
                  <th scope="col">Wrong</th>
                  <th scope="col">Skipped</th>
                  <th scope="col">Accuracy</th>
                  <th scope="col">Time</th>
                </tr>
              </thead>
              <tbody>
                {[...breakdown.subjects]
                  .sort((a, b) => b.questions - a.questions || a.subject.localeCompare(b.subject))
                  .map((subject) => (
                    <tr key={subject.subject}>
                      <th scope="row">{subject.subject}</th>
                      <td>{subject.questions}</td>
                      <td>{subject.correct}</td>
                      <td>{subject.wrong}</td>
                      <td>{subject.skipped}</td>
                      <td>{percent(subject.correct, subject.correct + subject.wrong)}</td>
                      <td>{subject.timeSec === null ? '—' : formatDuration(subject.timeSec)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {insights.length > 0 ? (
        <div>
          <h3 className="ptests-breakdown__subhead">What stands out</h3>
          <ul className="ptests-insights">
            {insights.map((insight) => (
              <li key={insight}>{insight}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
