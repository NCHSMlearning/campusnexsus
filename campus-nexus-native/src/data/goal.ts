/** A daily target of new questions, with a count of days in a row it was met. */
export const DAILY_GOAL = 20;
export type Goal = { day: string; base: number; seen: number; streak: number; met: string };
const before = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

export function track(old: Goal | null, today: string, answered: number) {
  const base = Math.min(old ? (old.day === today ? old.base : old.seen) : answered, answered);
  const now = answered - base;
  let streak = old && (old.met === today || old.met === before(today)) ? old.streak : 0;
  let met = old?.met ?? '';
  if (now >= DAILY_GOAL && met !== today) { streak += 1; met = today; }
  return { goal: { day: today, base, seen: answered, streak, met } satisfies Goal, today: now, streak };
}
