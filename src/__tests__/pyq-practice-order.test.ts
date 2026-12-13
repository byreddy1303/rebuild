import { describe, expect, it } from 'vitest';
import {
  arrangePyqPracticeQuestions,
  latestPyqAttemptTimes,
  pickPyqPracticeQuestions,
  pyqPracticeOrder
} from '@/lib/pyq-practice-order';

const q = (id: string, year: number, number: string, set: number | null = null) => ({
  id,
  year,
  number,
  set
});

const bank = [
  q('a-2012-7', 2012, '7'),
  q('b-2024-2', 2024, '2'),
  q('c-2016-3-s2', 2016, '3', 2),
  q('d-2016-10-s1', 2016, '10', 1),
  q('e-2024-11', 2024, '11'),
  q('f-2020-1', 2020, '1')
];
const ids = (rows: ReadonlyArray<{ id: string }>) => rows.map((row) => row.id);

describe('pyqPracticeOrder', () => {
  it('keeps Random and Oldest first, and reads everything else as Newest first', () => {
    expect(pyqPracticeOrder('random')).toBe('random');
    expect(pyqPracticeOrder('oldest')).toBe('oldest');
    expect(pyqPracticeOrder('newest')).toBe('newest');
    expect(pyqPracticeOrder('unseen')).toBe('newest');
    expect(pyqPracticeOrder(undefined)).toBe('newest');
  });
});

describe('arrangePyqPracticeQuestions', () => {
  it('lays sets out newest year first, then by set and question number', () => {
    expect(ids(arrangePyqPracticeQuestions(bank, 'newest', 'seed'))).toEqual([
      'b-2024-2',
      'e-2024-11',
      'f-2020-1',
      'd-2016-10-s1',
      'c-2016-3-s2',
      'a-2012-7'
    ]);
  });

  it('lays an old "unseen" set out newest first too', () => {
    expect(arrangePyqPracticeQuestions(bank, 'unseen', 'seed')).toEqual(
      arrangePyqPracticeQuestions(bank, 'newest', 'seed')
    );
  });

  it('goes oldest year first only when Oldest first is chosen', () => {
    expect(ids(arrangePyqPracticeQuestions(bank, 'oldest', 'seed'))).toEqual([
      'a-2012-7',
      'd-2016-10-s1',
      'c-2016-3-s2',
      'f-2020-1',
      'b-2024-2',
      'e-2024-11'
    ]);
  });

  it('shuffles only for Random, the same way for the same seed', () => {
    const first = ids(arrangePyqPracticeQuestions(bank, 'random', 'seed-1'));
    expect(first).toEqual(
      ids(arrangePyqPracticeQuestions([...bank].reverse(), 'random', 'seed-1'))
    );
    expect(new Set(first)).toEqual(new Set(ids(bank)));
    const orders = new Set(
      ['s1', 's2', 's3', 's4', 's5'].map((seed) =>
        ids(arrangePyqPracticeQuestions(bank, 'random', seed)).join()
      )
    );
    expect(orders.size).toBeGreaterThan(1);
  });

  it('does not change the rows it is given', () => {
    const copy = [...bank];
    arrangePyqPracticeQuestions(copy, 'newest', 'seed');
    expect(copy).toEqual(bank);
  });
});

describe('pickPyqPracticeQuestions', () => {
  const answered = latestPyqAttemptTimes([
    { question_uid: 'b-2024-2', attempted_at: '2026-12-10T10:00:00Z' },
    { question_uid: 'f-2020-1', attempted_at: '2026-12-01T10:00:00Z' },
    { question_uid: 'b-2024-2', attempted_at: '2026-11-01T10:00:00Z' },
    { question_uid: 'a-2012-7', attempted_at: 'not a date' }
  ]);

  it('keeps the latest answer time for each question', () => {
    expect(answered.get('b-2024-2')).toBe(Date.parse('2026-12-10T10:00:00Z'));
    expect(answered.has('a-2012-7')).toBe(false);
  });

  it('takes unseen questions first, newest year first among them', () => {
    expect(ids(pickPyqPracticeQuestions(bank, 3, 'newest', 'seed', answered))).toEqual([
      'e-2024-11',
      'd-2016-10-s1',
      'c-2016-3-s2'
    ]);
  });

  it('then takes the questions answered longest ago, so repeated sets move on', () => {
    expect(ids(pickPyqPracticeQuestions(bank, 6, 'oldest', 'seed', answered)).slice(4)).toEqual([
      'f-2020-1',
      'b-2024-2'
    ]);
  });

  it('draws a seeded sample for Random', () => {
    const sample = pickPyqPracticeQuestions(bank, 3, 'random', 'seed-1', answered);
    expect(sample).toHaveLength(3);
    expect(sample).toEqual(pickPyqPracticeQuestions(bank, 3, 'random', 'seed-1', answered));
  });

  it('keeps every question when the set takes all of them', () => {
    expect(pickPyqPracticeQuestions(bank, 'all', 'newest', 'seed', answered)).toHaveLength(6);
  });
});
