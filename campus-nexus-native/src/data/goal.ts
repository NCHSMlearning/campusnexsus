/** A daily target of questions, with a count of days in a row it was met. Worked out from the saved answers. */
export const DAILY_GOAL = 20;
const before = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

/** `days` holds the calendar day of each answered question. */
export function progressToday(days: string[], today: string) {
  const count = new Map<string, number>();
  for (const d of days) count.set(d, (count.get(d) ?? 0) + 1);
  const met = (d: string) => (count.get(d) ?? 0) >= DAILY_GOAL;
  let day = met(today) ? today : before(today);
  let streak = 0;
  while (met(day)) { streak += 1; day = before(day); }
  return { today: count.get(today) ?? 0, streak };
}

export const MILESTONES = [20, 100, 250, 500, 1000, 2000];
