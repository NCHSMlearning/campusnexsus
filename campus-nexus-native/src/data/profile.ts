/** Checks edited profile details before they are sent. Pure, unit tested. */
export function profileProblem(f: Record<string, string>): string {
  if (!f.full_name?.trim()) return 'Enter your full name.';
  if (f.full_name.trim().length > 100) return 'Your name is too long.';
  for (const key of ['phone', 'alt_phone', 'guardian_phone']) {
    const v = f[key]?.trim();
    if (v && !/^\+?[\d\s-]{9,15}$/.test(v)) return 'Phone numbers should have 9 to 15 digits.';
  }
  const born = f.date_of_birth?.trim();
  if (born && (!/^\d{4}-\d{2}-\d{2}$/.test(born) || Number.isNaN(Date.parse(born)) || new Date(born).toISOString().slice(0, 10) !== born || Date.parse(born) > Date.now())) {
    return 'Write your date of birth as year-month-day, for example 2004-05-31.';
  }
  return '';
}
