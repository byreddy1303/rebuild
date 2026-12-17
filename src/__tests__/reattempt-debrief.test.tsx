import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import Debrief from '@/pages/Debrief';
import Prose from '@/components/debrief/Prose';
import {
  daySentence,
  type DebriefCounts,
  type DebriefDay,
  type DebriefQuestion,
  type DebriefReattempt,
  type DebriefTest,
  type DebriefTestListing,
  type SimilarQuestion
} from '@/lib/reattempt-debrief';

const apiRequest = vi.hoisted(() => vi.fn());
vi.mock('@/lib/fastapi-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/fastapi-client')>()),
  apiRequest
}));

const COUNTS: DebriefCounts = {
  questions: 3,
  answered: 2,
  wrong: 2,
  wrong_sure: 1,
  right: 0,
  right_unsure: 0,
  skipped: 1,
  medium: 1,
  low: 0
};

function reattempt(over: Partial<DebriefReattempt> = {}): DebriefReattempt {
  return {
    attempt_id: 'a1',
    day: '2026-12-14',
    attempted_at: '2026-12-14T14:10:00Z',
    question_uid: 'go:100001',
    reattempt_id: 're-1',
    round: 1,
    paper_label: 'GATE CSE 2024 Set 1',
    question_number: '17',
    year: 2024,
    subject: 'Operating Systems',
    topic: 'Memory management',
    type: 'NAT',
    marks: 2,
    question_html: '<p>Find the physical address of 2500.</p>',
    image_path: null,
    selected: 6400,
    key: 6596,
    tolerance: 0,
    outcome: 'wrong',
    confidence: 'high',
    time_spent_sec: 300,
    category: 'wrong-sure',
    first_attempt: null,
    learner_note: null,
    ...over
  };
}

const NAT: SimilarQuestion = {
  id: 's1',
  position: 0,
  type: 'NAT',
  kind: 'application',
  difficulty: 'moderate',
  prompt: 'Pages are 4 KB and page 2 sits in frame 7. Find the physical address of 9000.',
  choices: null,
  unit: null,
  added_at: '2026-12-14T16:00:00Z',
  result: null
};
const MCQ: SimilarQuestion = {
  ...NAT,
  id: 's2',
  position: 1,
  type: 'MCQ',
  kind: 'boundary',
  difficulty: 'hard',
  prompt: 'Where does 3071 go?',
  choices: ['10239', '1023', '5119', '3071']
};

function question(similar: SimilarQuestion[] = [NAT, MCQ]): DebriefQuestion {
  return {
    day: '2026-12-14',
    reattempt: reattempt({
      learner_note: { reason: 'formula', fix: null, pattern: null, flag: null, note: null }
    }),
    history: [reattempt()],
    walkthrough: {
      question_uid: 'go:100001',
      title: 'Virtual to physical address with a page table',
      question_text: null,
      intuition: 'An address is a street and a house number; only the street is renamed.',
      basics: [{ name: 'Pages and frames', body: 'Equal blocks of $2^{11}$ bytes.' }],
      notation: [{ symbol: '$P$', meaning: 'The page size, in bytes.' }],
      build_up: 'Split the address, swap the page for its frame.',
      steps: [
        {
          title: 'Split the address',
          work: '$2500 = 1 \\times 2048 + 452$',
          why: 'Pages are 2048 bytes.'
        },
        '$3 \\times 2048 + 452 = 6596$'
      ],
      answer: '**6596**',
      cross_check: 'The offset 452 is below 2048, so it stays inside the frame.',
      nuances: ['The frame number is not the page number.'],
      gate_tricks: ['Read the offset off the low bits when the page size is a power of two.'],
      likely_slip: {
        your_answer: 'You gave 6400.',
        hypothesis: 'Possibly an offset of 256 was dropped.'
      },
      remember: ['Offset bits pass through unchanged.'],
      provenance: 'Assistant-written walkthrough.',
      created_at: '2026-12-14T16:00:00Z',
      updated_at: '2026-12-14T16:00:00Z',
      similar,
      feeling: null
    },
    walkthrough_state: 'ready',
    next_check_at: '2026-12-14T17:30:00Z',
    hold: null
  };
}

function day(): DebriefDay {
  return {
    day: '2026-12-14',
    today: '2026-12-14',
    check: { day: '2026-12-14', checked_at: '2026-12-14T16:05:00Z', status: 'ok', message: null },
    counts: COUNTS,
    items: [
      {
        reattempt: reattempt(),
        receipts: 1,
        walkthrough: 'ready',
        title: 'Virtual to physical address with a page table',
        practice: { total: 2, answered: 0, right: 0 },
        feeling: null,
        done: false
      },
      {
        reattempt: reattempt({
          question_uid: 'go:100002',
          outcome: 'skipped',
          category: 'skipped',
          selected: null,
          question_number: '7'
        }),
        receipts: 1,
        walkthrough: 'waiting',
        title: null,
        practice: { total: 0, answered: 0, right: 0 },
        feeling: null,
        done: false
      }
    ],
    next_check_at: '2026-12-14T17:30:00Z',
    hold: null
  };
}

const TEST_SUMMARY = {
  test_id: 't1',
  subject: 'Theory of Computation',
  topics: ['finite automata'],
  mode: 'practice' as const,
  day: '2026-12-13',
  started_at: '2026-12-13T03:20:00Z',
  completed_at: '2026-12-13T05:50:00Z'
};

function testListing(): DebriefTestListing {
  return { ...TEST_SUMMARY, counts: COUNTS, needing: 2, ready: 1, done: 0 };
}

function testPage(): DebriefTest {
  const items = day().items.map((item) => ({
    ...item,
    reattempt: { ...item.reattempt, reattempt_id: null, subject: 'Theory of Computation' }
  }));
  return { ...TEST_SUMMARY, counts: COUNTS, items, hold: null };
}

function show(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/reattempts/debrief" element={<Debrief />} />
          <Route path="/reattempts/debrief/:day" element={<Debrief />} />
          <Route path="/reattempts/debrief/:day/:questionUid" element={<Debrief />} />
          <Route path="/reattempts/debrief/tests/:testId" element={<Debrief />} />
          <Route path="/reattempts/debrief/tests/:testId/:questionUid" element={<Debrief />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  apiRequest.mockReset();
});

describe('re-attempt debrief', () => {
  it('says the day in one sentence built from the counts', () => {
    expect(daySentence(COUNTS, true)).toBe(
      '3 re-attempts: 2 wrong, 1 skipped, none right. 1 of the wrong ones had high confidence. 1 answer had medium confidence.'
    );
    expect(daySentence({ ...COUNTS, questions: 0 }, true)).toBe('No re-attempts yet today.');
  });

  it('renders bold and math without reading HTML', () => {
    const { container } = render(<Prose>{'**Key:** $x^2$ <b>not bold</b>'}</Prose>);
    expect(container.querySelector('strong')?.textContent).toBe('Key:');
    expect(container.querySelector('.katex')).not.toBeNull();
    expect(container.querySelector('b')).toBeNull();
  });

  it('lists the day most urgent first with what each question needs', async () => {
    apiRequest.mockImplementation(async (path: string) => {
      return path.endsWith('/days') ? [] : path.includes('/days/2026-12-14') ? day() : null;
    });
    show('/reattempts/debrief/2026-12-14');
    expect(await screen.findByText(/2 wrong, 1 skipped, none right/)).toBeInTheDocument();
    const rows = screen.getAllByRole('listitem');
    expect(
      within(rows[0]).getByText('Virtual to physical address with a page table')
    ).toBeInTheDocument();
    expect(within(rows[0]).getByText('Walkthrough ready')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Skipped')).toBeInTheDocument();
    expect(within(rows[1]).getByText(/Walkthrough at the .* check/)).toBeInTheDocument();
    expect(within(rows[0]).getByRole('link')).toHaveAttribute(
      'href',
      '/reattempts/debrief/2026-12-14/go%3A100001'
    );
  });

  it('lists finished tests and opens a test in paper order', async () => {
    apiRequest.mockImplementation(async (path: string) => {
      if (path.endsWith('/days')) return [];
      if (path.endsWith('/tests')) return [testListing()];
      if (path.endsWith('/tests/t1')) return testPage();
      return path.includes('/days/2026-12-14') ? day() : null;
    });
    const dayPage = show('/reattempts/debrief/2026-12-14');
    const tests = await screen.findByRole('link', {
      name: /Theory of Computation practice set, Sunday 13 December/
    });
    expect(tests).toHaveAttribute('href', '/reattempts/debrief/tests/t1');
    expect(within(tests).getByText('1 of 1 to do, 1 still being written')).toBeInTheDocument();
    dayPage.unmount();

    show('/reattempts/debrief/tests/t1');
    expect(
      await screen.findByRole('heading', { name: 'Theory of Computation practice set' })
    ).toBeInTheDocument();
    expect(screen.getByText(/^3 questions: 2 wrong, 1 skipped/)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Virtual to physical address with a page table/ })
    ).toHaveAttribute('href', '/reattempts/debrief/tests/t1/go%3A100001');
    expect(screen.getByText('No walkthrough yet')).toBeInTheDocument();
  });

  it('asks how sure before checking, then shows the key and why', async () => {
    const answered: SimilarQuestion = {
      ...NAT,
      result: {
        answer: 29680,
        confidence: 'medium',
        correct: false,
        answered_at: '2026-12-14T16:10:00Z',
        time_spent_sec: 40,
        key: 29480,
        tolerance: 0,
        idea: 'The offset passes through unchanged.',
        explanation: '9000 = 2 × 4096 + 808.',
        choice_notes: null,
        trap: 'Adding the page number instead of the frame number.',
        intuition: 'The house number rides along; only the street is renamed.',
        gate_trick: 'With 4 KB pages the offset is the low 12 bits.',
        remember: ['Only the page number is swapped.'],
        checked_by: 'Computed in Python'
      }
    };
    apiRequest.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path.endsWith('/similar/s1/answer')) {
        expect(JSON.parse(String(init?.body))).toMatchObject({
          answer: 29680,
          confidence: 'medium'
        });
        return answered;
      }
      return question();
    });
    show('/reattempts/debrief/2026-12-14/go%3A100001?tab=similar');
    const box = await screen.findByRole('textbox', { name: 'Your answer' });
    expect(screen.getByText('Level 1, GATE moderate')).toBeInTheDocument();
    fireEvent.change(box, { target: { value: '29680' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check answer' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Say how sure you are first');
    fireEvent.keyDown(window, { key: 'w' });
    expect(screen.getByRole('button', { name: /Unsure/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Check answer' }));
    expect(await screen.findByText('Not this time')).toBeInTheDocument();
    expect(screen.getByText(/the key is 29480/)).toBeInTheDocument();
    expect(screen.getByText('9000 = 2 × 4096 + 808.')).toBeInTheDocument();
    expect(screen.getByText('The offset passes through unchanged.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'The trap' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'GATE trick' })).toBeInTheDocument();
    expect(screen.getByText('With 4 KB pages the offset is the low 12 bits.')).toBeInTheDocument();
    expect(screen.getByText('Only the page number is swapped.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Go to question 2' }));
    await waitFor(() => expect(screen.getByText('Where does 3071 go?')).toBeInTheDocument());
    expect(screen.getByText('Level 2, GATE hard')).toBeInTheDocument();
  });

  it('shows the walkthrough with the learner note kept apart from the guess', async () => {
    apiRequest.mockResolvedValue(question());
    show('/reattempts/debrief/2026-12-14/go%3A100001');
    expect(
      await screen.findByRole('heading', { name: 'Start from the basics' })
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'The picture first' })).toBeInTheDocument();
    expect(screen.getByText('The page size, in bytes.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Split the address' })).toBeInTheDocument();
    expect(screen.getByText('Why this step')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Check it another way' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Subtle points' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'GATE tricks and tips' })).toBeInTheDocument();
    expect(screen.getByText(/A guess from your answer, not a diagnosis/)).toBeInTheDocument();
    expect(screen.getByText('What you noted yourself')).toBeInTheDocument();
    expect(screen.getByText('Reason: Forgot a formula or fact')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Similar questions/ })).toHaveTextContent('0 of 2');
  });
});
