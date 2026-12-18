import { describe, it, expect } from 'vitest';
import { moveCandidate } from '@src/js/utils/move-candidate.js';

function makeCandidates() {
  return [
    { id: 1, name: 'Alice' },
    { id: 2, name: 'Bob' },
    { id: 3, name: 'Carol' }
  ];
}

describe('moveCandidate', () => {
  it('moves a candidate up (swaps with previous)', () => {
    var c = makeCandidates();
    var result = moveCandidate(c, 1, -1);
    expect(c.map(x => x.name)).toEqual(['Bob', 'Alice', 'Carol']);
    expect(result).toEqual({ name: 'Bob', newIdx: 0 });
  });

  it('moves a candidate down (swaps with next)', () => {
    var c = makeCandidates();
    var result = moveCandidate(c, 0, 1);
    expect(c.map(x => x.name)).toEqual(['Bob', 'Alice', 'Carol']);
    expect(result).toEqual({ name: 'Alice', newIdx: 1 });
  });

  it('returns null when moving the first item up (no-op)', () => {
    var c = makeCandidates();
    var result = moveCandidate(c, 0, -1);
    expect(c.map(x => x.name)).toEqual(['Alice', 'Bob', 'Carol']);
    expect(result).toBeNull();
  });

  it('returns null when moving the last item down (no-op)', () => {
    var c = makeCandidates();
    var result = moveCandidate(c, 2, 1);
    expect(c.map(x => x.name)).toEqual(['Alice', 'Bob', 'Carol']);
    expect(result).toBeNull();
  });

  it('provides correct info for screen reader announcement', () => {
    var c = makeCandidates();
    var result = moveCandidate(c, 2, -1);
    // Carol moved from index 2 to index 1
    expect(result.name).toBe('Carol');
    expect(result.newIdx).toBe(1);
    // Rank is newIdx + 1 = 2, total = 3
  });
});
