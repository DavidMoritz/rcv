import { describe, it, expect } from 'vitest';
import { shouldCacheResults } from '@src/js/utils/cache-helpers.js';

describe('shouldCacheResults', () => {
  it('returns false when vote count is below threshold', () => {
    expect(shouldCacheResults({ voteCount: 10, votingClosed: true, quietMinutes: 60 })).toBe(false);
  });

  it('returns false when vote count is exactly at threshold minus one', () => {
    expect(shouldCacheResults({ voteCount: 24, votingClosed: true, quietMinutes: 60 })).toBe(false);
  });

  it('returns true when voting is closed and enough votes', () => {
    expect(shouldCacheResults({ voteCount: 25, votingClosed: true, quietMinutes: 0 })).toBe(true);
  });

  it('returns true when quiet for 5+ minutes and enough votes', () => {
    expect(shouldCacheResults({ voteCount: 100, votingClosed: false, quietMinutes: 5 })).toBe(true);
  });

  it('returns true when quiet for more than 5 minutes', () => {
    expect(shouldCacheResults({ voteCount: 50, votingClosed: false, quietMinutes: 30 })).toBe(true);
  });

  it('returns false when voting is active (less than 5 minutes quiet)', () => {
    expect(shouldCacheResults({ voteCount: 100, votingClosed: false, quietMinutes: 4 })).toBe(false);
  });

  it('returns false when voting is active and just 1 minute quiet', () => {
    expect(shouldCacheResults({ voteCount: 500, votingClosed: false, quietMinutes: 1 })).toBe(false);
  });

  it('returns false when quiet minutes is 0 and voting not closed', () => {
    expect(shouldCacheResults({ voteCount: 25, votingClosed: false, quietMinutes: 0 })).toBe(false);
  });

  it('respects custom minVotes threshold', () => {
    expect(shouldCacheResults({ voteCount: 10, votingClosed: true, quietMinutes: 60, minVotes: 10 })).toBe(true);
    expect(shouldCacheResults({ voteCount: 9, votingClosed: true, quietMinutes: 60, minVotes: 10 })).toBe(false);
  });

  it('respects custom minQuiet threshold', () => {
    expect(shouldCacheResults({ voteCount: 50, votingClosed: false, quietMinutes: 2, minQuiet: 2 })).toBe(true);
    expect(shouldCacheResults({ voteCount: 50, votingClosed: false, quietMinutes: 1, minQuiet: 2 })).toBe(false);
  });

  // IS61 scenario: no cutoff, votes coming in every minute
  it('does not cache during active voting with no cutoff', () => {
    expect(shouldCacheResults({ voteCount: 100, votingClosed: false, quietMinutes: 0 })).toBe(false);
    expect(shouldCacheResults({ voteCount: 100, votingClosed: false, quietMinutes: 2 })).toBe(false);
    expect(shouldCacheResults({ voteCount: 100, votingClosed: false, quietMinutes: 4 })).toBe(false);
  });

  // IS61 scenario: voting stops, organizer checks 5 min later
  it('caches once voting has been quiet for 5 minutes', () => {
    expect(shouldCacheResults({ voteCount: 100, votingClosed: false, quietMinutes: 5 })).toBe(true);
  });

  // Large election with cutoff passed
  it('always caches when cutoff has passed regardless of quiet time', () => {
    expect(shouldCacheResults({ voteCount: 30000, votingClosed: true, quietMinutes: 0 })).toBe(true);
  });
});
