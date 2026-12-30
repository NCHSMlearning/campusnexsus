import { supabase } from '../lib/supabase';
import { describeError, UserError } from '../lib/errors';
import { Course, Draft, Stored, Subscription } from './nurseiq';
import type { Row } from './rules';

/** The tables are missing until the database change is applied. */
const missing = (error: any) => ['42P01', 'PGRST205', 'PGRST202'].includes(error?.code);
function check(error: any) {
  if (!error) return;
  if (missing(error)) throw new UserError('NurseIQ is not switched on yet.');
  if (error.code === 'P0001' || error.code === '22023') throw new UserError(error.message);
  throw error;
}
async function rows(query: PromiseLike<{ data: any; error: any }>): Promise<Row[]> {
  const { data, error } = await query;
  check(error);
  return data ?? [];
}
const toCourse = (r: Row): Course => ({
  id: r.id, name: r.name, description: r.description ?? '', open: !!r.is_open, trialDays: r.trial_days,
  price: r.price_kes ?? null, accessDays: r.access_days, payment: r.payment_instructions ?? '',
});
const ORDER = ['nclex', 'fqe', 'nck'];
export async function fetchCourses(): Promise<Course[]> {
  return (await rows(supabase.from('nurseiq_courses').select('*'))).map(toCourse).sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id));
}
export async function fetchSubscriptions(userId: string): Promise<Subscription[]> {
  return (await rows(supabase.from('nurseiq_subscriptions').select('course_id,trial_ends_at,paid_until').eq('user_id', userId))).map(r => ({
    courseId: r.course_id, trialEnds: r.trial_ends_at ? Date.parse(r.trial_ends_at) : null, paidUntil: r.paid_until ? Date.parse(r.paid_until) : null,
  }));
}
export async function startTrial(course: string) {
  check((await supabase.rpc('nurseiq_start_trial', { p_course: course })).error);
}
const toStored = (r: Row): Stored => ({
  id: r.id, courseId: r.course_id, topic: r.topic, text: r.question_text, options: r.options, answer: r.answer,
  explanation: r.explanation ?? '', published: !!r.published,
});
export async function fetchQuestions(course: string): Promise<Stored[]> {
  const all: Stored[] = [];
  for (let from = 0; ; from += 1000) {
    const page = await rows(supabase.from('nurseiq_questions').select('*').eq('course_id', course)
      .order('created_at', { ascending: false }).order('id').range(from, from + 999));
    all.push(...page.map(toStored));
    if (page.length < 1000) return all;
  }
}

// ---------------------------------------------------------------- superadmin
export async function saveCourse(c: Course) {
  const changed = await rows(supabase.from('nurseiq_courses').update({
    is_open: c.open, trial_days: c.trialDays, price_kes: c.price, access_days: c.accessDays, payment_instructions: c.payment, updated_at: new Date().toISOString(),
  }).eq('id', c.id).select('id'));
  if (!changed.length) throw new UserError('Only the platform superadmin can change courses.');
}
export async function addQuestions(course: string, drafts: Draft[], published: boolean) {
  check((await supabase.from('nurseiq_questions').insert(drafts.map(d => {
    const options = d.options.map(o => o.trim());
    const kept = options.filter(Boolean);
    return { course_id: course, topic: d.topic.trim() || 'General', question_text: d.text.trim(), options: kept, answer: kept.indexOf(options[d.answer]), explanation: d.explanation.trim(), published };
  }))).error);
}
export async function setPublished(ids: string[], published: boolean) {
  check((await supabase.from('nurseiq_questions').update({ published, updated_at: new Date().toISOString() }).in('id', ids)).error);
}
export async function deleteQuestion(id: string) {
  check((await supabase.from('nurseiq_questions').delete().eq('id', id)).error);
}
export async function grantAccess(email: string, course: string, days: number): Promise<number> {
  const { data, error } = await supabase.rpc('nurseiq_grant_access', { p_email: email, p_course: course, p_days: days });
  check(error);
  return Date.parse(data);
}
export type Learner = { id: string; email: string; courseId: string; trialEnds: number | null; paidUntil: number | null };
export async function fetchLearners(): Promise<Learner[]> {
  return (await rows(supabase.from('nurseiq_subscriptions').select('*').order('updated_at', { ascending: false }).limit(200))).map(r => ({
    id: r.id, email: r.email, courseId: r.course_id, trialEnds: r.trial_ends_at ? Date.parse(r.trial_ends_at) : null, paidUntil: r.paid_until ? Date.parse(r.paid_until) : null,
  }));
}

export async function updateQuestion(id: string, d: Draft) {
  const options = d.options.map(o => o.trim());
  const kept = options.filter(Boolean);
  const changed = await rows(supabase.from('nurseiq_questions').update({
    topic: d.topic.trim() || 'General', question_text: d.text.trim(), options: kept, answer: kept.indexOf(options[d.answer]),
    explanation: d.explanation.trim(), updated_at: new Date().toISOString(),
  }).eq('id', id).select('id'));
  if (!changed.length) throw new UserError('The question was not changed.');
}

// ---------------------------------------------------------------- M-Pesa
/** Sends the M-Pesa prompt to the phone, then waits for the payment service to confirm it. */
export async function payCourse(courseId: string, phone: string, onSent?: () => void, wait = 3000): Promise<'paid' | 'waiting'> {
  const { data, error } = await supabase.functions.invoke('nurseiq-pay', { body: { course_id: courseId, phone } });
  if (error) throw new UserError(describeError(error, 'M-Pesa could not be reached. Please try again.'));
  if (!data?.success) throw new UserError(data?.message ?? 'The payment could not be started.');
  onSent?.();
  for (let i = 0; i < 30; i += 1) {
    await new Promise(r => setTimeout(r, wait));
    const [p] = await rows(supabase.from('nurseiq_payments').select('status').eq('id', data.payment_id));
    if (p?.status === 'completed') return 'paid';
    if (p?.status === 'failed') throw new UserError('The payment was not completed.');
  }
  return 'waiting';
}

// ---------------------------------------------------------------- sign-up approval
export type SignUpState = 'pending' | 'approved' | 'declined';
/** Null until the approval step is switched on in the database. */
export async function registerLearner(): Promise<SignUpState | null> {
  const { data, error } = await supabase.rpc('nurseiq_register');
  if (error && missing(error)) return null;
  check(error);
  return data as SignUpState;
}
export type SignUp = { id: string; email: string; name: string; status: SignUpState; at: number };
export async function fetchSignUps(): Promise<SignUp[] | null> {
  const { data, error } = await supabase.from('nurseiq_learners').select('*').order('created_at', { ascending: false }).limit(500);
  if (error && missing(error)) return null;
  check(error);
  return (data ?? []).map((r: Row) => ({ id: r.user_id, email: r.email ?? '', name: r.full_name ?? '', status: r.status, at: Date.parse(r.created_at) }));
}
export async function decideSignUp(userId: string, status: SignUpState) {
  check((await supabase.rpc('nurseiq_decide', { p_user: userId, p_status: status })).error);
}

// ---------------------------------------------------------------- platform
export async function fetchPlatformStats(): Promise<Row> {
  const { data, error } = await supabase.rpc('platform_global_user_stats', { p_institution_id: null });
  if (error) throw error;
  return data ?? {};
}
export type Person = { id: string; name: string; email: string; role: string; state: string; institution: string; institutionId: string; total: number };
export async function fetchPeople(search: string): Promise<Person[]> {
  const list = await rows(supabase.rpc('platform_global_user_directory', {
    p_search: search.trim() || null, p_institution_id: null, p_role: null, p_status: null, p_limit: 50, p_offset: 0,
  }));
  return list.map(r => ({
    id: String(r.user_id ?? r.profile_id), name: r.full_name || r.email || 'Unnamed', email: r.email ?? '', role: r.role ?? '',
    state: String(r.account_state ?? '').toLowerCase(), institution: r.institution_name ?? '', institutionId: String(r.institution_id ?? ''), total: Number(r.total_count) || 0,
  }));
}

// ---------------------------------------------------------------- learner profile
export async function updateLearnerName(name: string) {
  const { error } = await supabase.rpc('nurseiq_update_name', { p_name: name });
  // Without the database function the name is still kept on the sign-in account.
  if (error && !missing(error)) check(error);
  const { error: failed } = await supabase.auth.updateUser({ data: { full_name: name } });
  if (failed) throw new UserError(failed.message);
}
