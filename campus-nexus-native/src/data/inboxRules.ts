export type InboxItem = {
  id: string; kind: 'message' | 'announcement' | 'result' | 'payment' | 'assignment' | 'exam' | 'class' | 'unit';
  title: string; body: string; at: number; screen: string; params?: object;
};
export const newestFirst = (items: InboxItem[], now: number) =>
  items.map(i => ({ ...i, at: Math.min(i.at, now) })).sort((a, b) => b.at - a.at).slice(0, 80);
/** Items the person has not opened the list since. */
export const unreadCount = (items: InboxItem[], seen: number) => items.filter(i => i.at > seen).length;
/** Items that appeared since the last look, to announce while the app is open. */
export const arrivals = (items: InboxItem[], known: Set<string> | null) => known ? items.filter(i => !known.has(i.id)) : [];
