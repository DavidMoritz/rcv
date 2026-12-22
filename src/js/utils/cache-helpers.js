/**
 * Pure helpers for results caching decisions.
 *
 * Extracted from main.js so they can be unit-tested without booting AngularJS.
 * Keep these dependency-free — no moment, no scope, no DOM.
 */

/**
 * Determine whether computed results should be cached.
 *
 * @param {object} opts
 * @param {number} opts.voteCount       - Number of votes
 * @param {boolean} opts.votingClosed   - Whether voteCutoff has passed
 * @param {number} opts.quietMinutes    - Minutes since last ballot activity (updatedAt)
 * @param {number} [opts.minVotes=25]   - Minimum votes to bother caching
 * @param {number} [opts.minQuiet=5]    - Minutes of quiet before caching is allowed
 * @returns {boolean}
 */
export function shouldCacheResults({ voteCount, votingClosed, quietMinutes, minVotes = 25, minQuiet = 5 }) {
  if (voteCount < minVotes) return false;
  if (votingClosed) return true;
  return quietMinutes >= minQuiet;
}
