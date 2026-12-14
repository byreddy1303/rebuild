import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TestQuestionList from '@/components/tests/TestQuestionList';
import type { TestArtifact, TestQuestion } from '@/lib/test-analysis';

// Synthetic questions only: no imported coaching content belongs in tests.
function question(ref: string, overrides: Partial<TestQuestion> = {}): TestQuestion {
  return {
    ref,
    subject: 'Operating Systems',
    topic: 'Paging',
    question_text: `${ref}. Sample question ${ref}\n\nA. one\nB. two`,
    answer_text: `Key for ${ref}`,
    learner_answer: 'A',
    outcome: 'R',
    outcome_provenance: 'screenshot',
    time_spent_sec: 90,
    duration_source: 'reported',
    capture_note: null,
    root_cause: null,
    pattern_name: null,
    trigger_sentence: null,
    analysis_provenance: 'learner_reported',
    ...overrides
  };
}

function record(id: string, overrides: Partial<TestArtifact & { outcome: string }> = {}) {
  return { id, version: 1, has_image: false, mark_decision: 'MARK' as const, ...overrides };
}

describe('imported test questions', () => {
  const questions = [
    question('Q10', { outcome: 'W-E', learner_answer: 'C' }),
    question('Q2', { outcome: null, learner_answer: null }),
    question('Q1')
  ];
  const records = new Map([
    ['Q10', record('r10', { outcome: 'W-E' })],
    ['Q2', record('r2', { outcome: 'U', mark_decision: 'SKIP' })],
    ['Q1', record('r1', { outcome: 'R' })]
  ]);

  it('lists every question in paper order with its result in words', () => {
    render(<TestQuestionList questions={questions} recordsByRef={records} analysisId="a-1" />);
    const list = screen.getByRole('list', { name: 'Questions in paper order' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows.map((row) => row.querySelector('.ptests-q__ref')?.textContent)).toEqual([
      'Q1',
      'Q2',
      'Q10'
    ]);
    expect(within(rows[0]).getByText('Right')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Skipped')).toBeInTheDocument();
    expect(within(rows[2]).getByText('Wrong')).toBeInTheDocument();
  });

  it('filters by result and keeps the key hidden until asked for', async () => {
    const user = userEvent.setup();
    render(<TestQuestionList questions={questions} recordsByRef={records} analysisId="a-1" />);
    await user.click(screen.getByRole('button', { name: /Wrong\s*1/ }));
    const list = screen.getByRole('list', { name: 'Questions in paper order' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);

    await user.click(screen.getByText('Q10').closest('summary')!);
    expect(screen.getByText('Wrong, logged as an execution slip')).toBeInTheDocument();
    expect(screen.getByText('C')).toBeInTheDocument();
    expect(screen.queryByText('Key for Q10')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show answer' }));
    expect(screen.getByText('Key for Q10')).toBeInTheDocument();
  });

  it('opens and closes every shown question at once', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <TestQuestionList questions={questions} recordsByRef={records} analysisId="a-1" />
    );
    await user.click(screen.getByRole('button', { name: 'Open all' }));
    expect(container.querySelectorAll('details[open]')).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: 'Close all' }));
    expect(container.querySelectorAll('details[open]')).toHaveLength(0);
  });
});
