/**
 * Reliability score: the share of settled rounds in which a wallet paid on
 * time, across every circle it belongs to.
 *
 * A round is "settled" once it has been paid out. In a settled round every
 * member either contributed (on time or late) or was covered from collateral
 * (missed). Rounds still collecting contributions do not count yet, so a
 * member is never penalised before the deadline.
 */

export type ContributionOutcome = 'on_time' | 'late' | 'missed';

export interface ReliabilityCounts {
  settledRounds: number;
  onTime: number;
  late: number;
  missed: number;
}

export type ReliabilityGrade = 'new' | 'excellent' | 'good' | 'fair' | 'poor';

export function emptyCounts(): ReliabilityCounts {
  return { settledRounds: 0, onTime: 0, late: 0, missed: 0 };
}

export function tally(outcomes: ContributionOutcome[]): ReliabilityCounts {
  const counts = emptyCounts();
  for (const outcome of outcomes) {
    counts.settledRounds += 1;
    if (outcome === 'on_time') counts.onTime += 1;
    else if (outcome === 'late') counts.late += 1;
    else counts.missed += 1;
  }
  return counts;
}

export function addCounts(a: ReliabilityCounts, b: ReliabilityCounts): ReliabilityCounts {
  return {
    settledRounds: a.settledRounds + b.settledRounds,
    onTime: a.onTime + b.onTime,
    late: a.late + b.late,
    missed: a.missed + b.missed,
  };
}

/** 0-100, or null when the wallet has no settled rounds yet. */
export function reliabilityScore(counts: ReliabilityCounts): number | null {
  if (counts.settledRounds === 0) return null;
  return Math.round((counts.onTime / counts.settledRounds) * 100);
}

export function reliabilityGrade(score: number | null): ReliabilityGrade {
  if (score === null) return 'new';
  if (score >= 95) return 'excellent';
  if (score >= 80) return 'good';
  if (score >= 60) return 'fair';
  return 'poor';
}

/** Outcome of one settled round for one member. */
export function outcomeFor(contribution: { onTime: boolean } | undefined): ContributionOutcome {
  if (!contribution) return 'missed';
  return contribution.onTime ? 'on_time' : 'late';
}
