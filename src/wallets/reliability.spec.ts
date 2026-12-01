import { describe, expect, it } from 'vitest';

import {
  addCounts,
  emptyCounts,
  outcomeFor,
  reliabilityGrade,
  reliabilityScore,
  tally,
} from './reliability';

describe('reliability', () => {
  it('has no score without settled rounds', () => {
    expect(reliabilityScore(emptyCounts())).toBeNull();
    expect(reliabilityGrade(null)).toBe('new');
  });

  it('scores the on-time share of settled rounds', () => {
    const counts = tally(['on_time', 'on_time', 'late', 'missed']);
    expect(counts).toEqual({ settledRounds: 4, onTime: 2, late: 1, missed: 1 });
    expect(reliabilityScore(counts)).toBe(50);
  });

  it('rounds to the nearest whole percent', () => {
    expect(reliabilityScore(tally(['on_time', 'on_time', 'missed']))).toBe(67);
    expect(reliabilityScore(tally(['on_time', 'missed', 'missed']))).toBe(33);
  });

  it('adds counts across circles', () => {
    const total = addCounts(tally(['on_time']), tally(['late', 'missed']));
    expect(total).toEqual({ settledRounds: 3, onTime: 1, late: 1, missed: 1 });
  });

  it('maps a contribution to an outcome', () => {
    expect(outcomeFor({ onTime: true })).toBe('on_time');
    expect(outcomeFor({ onTime: false })).toBe('late');
    expect(outcomeFor(undefined)).toBe('missed');
  });

  it.each([
    [100, 'excellent'],
    [95, 'excellent'],
    [94, 'good'],
    [80, 'good'],
    [79, 'fair'],
    [60, 'fair'],
    [59, 'poor'],
    [0, 'poor'],
  ] as const)('grades %i as %s', (score, grade) => {
    expect(reliabilityGrade(score)).toBe(grade);
  });
});
