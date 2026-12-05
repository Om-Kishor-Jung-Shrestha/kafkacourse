/** The password policy shown to the user. Mirrors the backend's RegisterDto (≥8 chars, upper, lower, digit). */
export const PASSWORD_RULES: { label: string; test: (pw: string) => boolean }[] = [
  { label: 'At least 8 characters', test: (pw) => pw.length >= 8 },
  { label: 'One uppercase letter', test: (pw) => /[A-Z]/.test(pw) },
  { label: 'One lowercase letter', test: (pw) => /[a-z]/.test(pw) },
  { label: 'One number', test: (pw) => /\d/.test(pw) },
];

export const evaluatePassword = (pw: string): [string, boolean][] => PASSWORD_RULES.map((r) => [r.label, r.test(pw)]);
export const isStrongPassword = (pw: string): boolean => PASSWORD_RULES.every((r) => r.test(pw));
