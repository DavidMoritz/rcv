/**
 * Client-side password policy validation for real-time feedback.
 * Mirrors the server-side checks in password-policy.php.
 */

const rules = [
  { test: (pw) => pw.length >= 12, label: 'At least 12 characters' },
  { test: (pw) => /[A-Z]/.test(pw), label: 'An uppercase letter' },
  { test: (pw) => /[a-z]/.test(pw), label: 'A lowercase letter' },
  { test: (pw) => /[0-9]/.test(pw), label: 'A number' },
  { test: (pw) => /[^A-Za-z0-9]/.test(pw), label: 'A special character' },
];

/**
 * Validate a password and return { valid, checks }.
 * checks is an array of { label, passed } for each rule.
 */
export function validatePassword(password) {
  if (!password) {
    return {
      valid: false,
      checks: rules.map((r) => ({ label: r.label, passed: false })),
    };
  }

  var checks = rules.map(function (r) {
    return { label: r.label, passed: r.test(password) };
  });

  return {
    valid: checks.every(function (c) {
      return c.passed;
    }),
    checks: checks,
  };
}

/**
 * Returns a strength score 0-4 based on how many rules pass.
 */
export function passwordStrength(password) {
  if (!password) return 0;
  var passed = rules.filter(function (r) {
    return r.test(password);
  }).length;
  return passed;
}
