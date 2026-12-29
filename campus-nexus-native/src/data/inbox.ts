/** The in-app notification list, built from what the account can already read. */
import type { Profile } from '../auth/account';
import { supabase } from '../lib/supabase';
import { fetchAnnouncements, fetchAssignments, fetchExams, fetchFinance, fetchMarks, fetchMessages, fetchTimetable } from './api';
import { InboxItem, newestFirst } from './inboxRules';
import { clock, money, relativeDay, Row } from './rules';

async function recent(table: string, columns: string, column: string, userId: string): Promise<Row[]> {
  const { data, error } = await supabase.from(table).select(columns).eq(column, userId).order('created_at', { ascending: false }).limit(20);
  if (error) throw error;
  return data ?? [];
}

export async function fetchInbox(profile: Profile): Promise<InboxItem[]> {
  const item = (kind: InboxItem['kind'], id: string, title: string, body: string, at: unknown, screen: string, params?: object): InboxItem =>
    ({ id: `${kind}-${id}`, kind, title, body, at: Date.parse(String(at ?? '')) || 0, screen, params });
  const messages = async () => (await fetchMessages(profile)).map(m => item('message', m.id, m.title, m.body, m.at, 'Messages'));
  const sources = profile.role !== 'student' ? [messages] : [
    messages,
    async () => (await fetchAnnouncements(profile)).map(n => item('announcement', n.id, n.title, n.body, n.at, 'Announcements')),
    async () => (await fetchMarks(profile)).map(m => item('result', m.id, 'New result published', m.unit, m.publishedAt, 'Main', { screen: 'Results' })),
    async () => (await fetchFinance(profile)).payments.map(p => item('payment', p.id + p.status,
      p.status === 'paid' ? 'Payment received' : p.status === 'failed' ? 'Payment failed' : 'Payment waiting for confirmation',
      `${money(p.amount)}${p.method ? ` by ${p.method}` : ''}`, p.date, 'Payment', { id: p.id })),
    async () => (await fetchAssignments()).map(a => a.state === 'released'
      ? item('assignment', `${a.id}-marked`, 'Assignment marked', a.title, a.markedAt, 'Assignment', { id: a.id })
      : item('assignment', a.id, a.state === 'submitted' ? 'Assignment sent' : 'New assignment', a.title, a.submittedAt ?? a.createdAt, 'Assignment', { id: a.id })),
    async () => (await fetchExams(profile)).filter(e => e.state === 'upcoming' || e.state === 'live').map(e => item('exam', e.id, 'Upcoming exam',
      [e.title, e.date && relativeDay(e.date, Date.now()), e.start && clock(e.start)].filter(Boolean).join(' · '), e.addedAt, 'Exam', { id: e.id })),
    async () => (await fetchTimetable(profile)).filter(x => x.end > Date.now() && x.addedAt).map(x => item('class', x.id, 'Class scheduled',
      `${x.title} · ${relativeDay(x.date, Date.now())} at ${clock(x.start)}`, x.addedAt, 'Main', { screen: 'Timetable' })),
    async () => (await recent('student_unit_registrations', 'id,unit_name,status,created_at,updated_at', 'student_id', profile.user_id))
      .map(u => item('unit', `${u.id}-${u.status}`, `Unit registration ${String(u.status)}`, u.unit_name, u.updated_at ?? u.created_at, 'Main', { screen: 'Learn', params: { tab: 'units' } })),
  ];
  // A source that fails is left out; the list only fails when nothing at all could be read.
  const results = await Promise.allSettled(sources.map(load => load()));
  if (results.every(r => r.status === 'rejected')) throw (results[0] as PromiseRejectedResult).reason;
  return newestFirst(results.flatMap(r => r.status === 'fulfilled' ? r.value : []), Date.now());
}
