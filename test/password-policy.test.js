import { describe, it, expect } from 'vitest';
import { validatePassword, passwordStrength } from '@src/js/utils/password-policy.js';

describe('validatePassword', () => {
  it('returns invalid for empty string', () => {
    const result = validatePassword('');
    expect(result.valid).toBe(false);
    expect(result.checks.every((c) => !c.passed)).toBe(true);
  });

  it('returns invalid for null/undefined', () => {
    expect(validatePassword(null).valid).toBe(false);
    expect(validatePassword(undefined).valid).toBe(false);
  });

  it('returns invalid for short password', () => {
    const result = validatePassword('Aa1!');
    expect(result.valid).toBe(false);
    expect(result.checks[0].passed).toBe(false); // 12 chars
  });

  it('returns invalid without uppercase', () => {
    const result = validatePassword('abcdefghij1!');
    expect(result.valid).toBe(false);
    expect(result.checks[1].passed).toBe(false); // uppercase
  });

  it('returns invalid without lowercase', () => {
    const result = validatePassword('ABCDEFGHIJ1!');
    expect(result.valid).toBe(false);
    expect(result.checks[2].passed).toBe(false); // lowercase
  });

  it('returns invalid without number', () => {
    const result = validatePassword('Abcdefghijk!');
    expect(result.valid).toBe(false);
    expect(result.checks[3].passed).toBe(false); // number
  });

  it('returns invalid without special character', () => {
    const result = validatePassword('Abcdefghij12');
    expect(result.valid).toBe(false);
    expect(result.checks[4].passed).toBe(false); // special
  });

  it('returns valid for a strong password', () => {
    const result = validatePassword('SecurePass1!');
    expect(result.valid).toBe(true);
    expect(result.checks.every((c) => c.passed)).toBe(true);
  });

  it('returns valid for a long complex password', () => {
    const result = validatePassword('MyStr0ng!Pass#2024');
    expect(result.valid).toBe(true);
  });

  it('returns 5 checks', () => {
    const result = validatePassword('anything');
    expect(result.checks).toHaveLength(5);
  });

  it('each check has label and passed', () => {
    const result = validatePassword('test');
    result.checks.forEach((c) => {
      expect(c).toHaveProperty('label');
      expect(c).toHaveProperty('passed');
    });
  });
});

describe('passwordStrength', () => {
  it('returns 0 for empty string', () => {
    expect(passwordStrength('')).toBe(0);
  });

  it('returns 0 for null', () => {
    expect(passwordStrength(null)).toBe(0);
  });

  it('returns 5 for a perfect password', () => {
    expect(passwordStrength('SecurePass1!')).toBe(5);
  });

  it('returns partial score for partially valid', () => {
    // 'abc' has lowercase only = 1 rule
    expect(passwordStrength('abc')).toBe(1);
  });

  it('increases with more rules satisfied', () => {
    expect(passwordStrength('a')).toBeLessThan(passwordStrength('aA'));
    expect(passwordStrength('aA')).toBeLessThan(passwordStrength('aA1'));
    expect(passwordStrength('aA1')).toBeLessThan(passwordStrength('aA1!'));
  });
});
