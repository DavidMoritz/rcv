/**
 * Move a candidate within an array by one position.
 * @param {Array} candidates - The candidates array (mutated in place).
 * @param {number} idx - Current index of the candidate.
 * @param {number} direction - -1 for up, +1 for down.
 * @returns {{ name: string, newIdx: number } | null} Info for screen reader announcement, or null if no-op.
 */
export function moveCandidate(candidates, idx, direction) {
  var newIdx = idx + direction;
  if (newIdx < 0 || newIdx >= candidates.length) return null;
  var item = candidates.splice(idx, 1)[0];
  candidates.splice(newIdx, 0, item);
  return { name: item.name, newIdx: newIdx };
}
