import { describe, expect, it } from 'vitest';
import {
  canonicalAccessibleKey,
  canonicalAccessiblePath,
  canonicalAccessibleUrl,
  canonicalBallotKey,
  canonicalBallotPath,
  canonicalBallotUrl,
  canonicalResultsKey,
  canonicalResultsPath,
  canonicalResultsUrl,
  isLegacyBallotPath
} from '@src/js/utils/ballot-links.js';

describe('canonical ballot links', () => {
  it('builds the canonical path and URL', () => {
    expect(canonicalBallotPath(' pizza ')).toBe('/ballot/pizza');
    expect(canonicalBallotUrl('https://rankedchoices.com/', 'pizza')).toBe(
      'https://rankedchoices.com/ballot/pizza'
    );
  });

  it('extracts a shortcode only from a canonical ballot path', () => {
    expect(canonicalBallotKey('/ballot/pizza')).toBe('pizza');
    expect(canonicalBallotKey('/ballot/pizza/')).toBe('pizza');
    expect(canonicalBallotKey('/results')).toBeNull();
    expect(canonicalBallotKey('/ballot/too/many')).toBeNull();
  });

  it('builds the canonical results path and URL', () => {
    expect(canonicalResultsPath(' pizza ')).toBe('/results/pizza');
    expect(canonicalResultsUrl('https://rankedchoices.com/', 'pizza')).toBe(
      'https://rankedchoices.com/results/pizza'
    );
  });

  it('extracts a shortcode only from a canonical results path', () => {
    expect(canonicalResultsKey('/results/pizza')).toBe('pizza');
    expect(canonicalResultsKey('/results/pizza/')).toBe('pizza');
    expect(canonicalResultsKey('/results')).toBeNull();
    expect(canonicalResultsKey('/ballot/pizza')).toBeNull();
    expect(canonicalResultsKey('/results/too/many')).toBeNull();
  });

  it('builds the canonical accessible path and URL', () => {
    expect(canonicalAccessiblePath(' pizza ')).toBe('/ballot/accessible/pizza');
    expect(canonicalAccessibleUrl('https://rankedchoices.com/', 'pizza')).toBe(
      'https://rankedchoices.com/ballot/accessible/pizza'
    );
  });

  it('extracts a shortcode only from a canonical accessible path', () => {
    expect(canonicalAccessibleKey('/ballot/accessible/pizza')).toBe('pizza');
    expect(canonicalAccessibleKey('/ballot/accessible/pizza/')).toBe('pizza');
    expect(canonicalAccessibleKey('/ballot/pizza')).toBeNull();
    expect(canonicalAccessibleKey('/accessible/pizza')).toBeNull();
    expect(canonicalAccessibleKey('/ballot/accessible/too/many')).toBeNull();
  });

  it('recognizes the legacy root-shortcode path', () => {
    expect(isLegacyBallotPath('/pizza', 'pizza')).toBe(true);
    expect(isLegacyBallotPath('/ballot/pizza', 'pizza')).toBe(false);
  });
});
