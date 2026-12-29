import { supabase } from '../lib/supabase';
import { describeError, UserError } from '../lib/errors';
import { Form, formFrom, savePayload, WAITING } from './admin';
import type { Profile } from '../auth/account';

type Row = Record<string, any>;
/** The database writes its refusals for people to read, so show them as they are. */
function check(error: any) {
  if (!error) return;
  if (['42501', '22023', '23505', '23514', 'P0001', 'P0002'].includes(error.code) && !/row-level|permission denied/i.test(error.message)) throw new UserError(error.message);
  if (error.code === '42501') throw new UserError('Your account is not allowed to do this.');
  throw new UserError(describeError(error, 'That did not work. Please try again.'));
}
async function rows(query: PromiseLike<{ data: any; error: any }>): Promise<Row[]> {
  const { data, error } = await query;
  check(error);
  return data ?? [];
}

export async function loadInstitution(id: string): Promise<Form> {
  const [[row], modules, [sub]] = await Promise.all([
    rows(supabase.from('institutions').select('*').eq('id', id).limit(1)),
    rows(supabase.from('institution_modules').select('module_key,enabled').eq('institution_id', id)),
    rows(supabase.from('institution_subscriptions').select('*').eq('institution_id', id).order('created_at', { ascending: false }).limit(1)),
  ]);
  if (!row) throw new UserError('That institution was not found.');
  return formFrom(row, modules.filter(m => m.enabled).map(m => String(m.module_key)), sub ?? null);
}

/** Returns a note when the administrator could not be assigned yet. */
export async function saveInstitution(f: Form): Promise<string> {
  const { data, error } = await supabase.rpc('platform_save_institution', savePayload(f));
  check(error);
  const id = data?.institution?.id ?? f.id;
  if (f.schoolCode.trim() && f.schoolCode.trim() !== String(f.saved.school_code ?? '')) {
    check((await supabase.rpc('platform_set_institution_school_code', { p_institution_id: id, p_school_code: f.schoolCode.trim() })).error);
  }
  const admin = data?.admin_assignment;
  if (admin && String(admin.assigned) !== 'true') return `Saved. ${admin.message ?? 'The administrator will be assigned once that person has an account.'}`;
  return 'Saved.';
}

export type Applicant = { id: string; name: string; email: string; phone: string; role: string; detail: string; institutionId: string; at: number };
/** Students and lecturers waiting to be let in. Database rules limit what each administrator sees. */
export async function fetchApplicants(profile: Profile, everywhere: boolean): Promise<Applicant[]> {
  let query = supabase.from('consolidated_user_profiles_table')
    .select('user_id,full_name,email,phone,role,program,department,admission_number,institution_id,created_at')
    .in('role', ['student', 'lecturer']).in('status', WAITING);
  if (!everywhere) query = query.eq('institution_id', profile.institution_id);
  const list = await rows(query.order('created_at', { ascending: false }).limit(200));
  return list.map(r => ({
    id: String(r.user_id), name: r.full_name || r.email, email: r.email ?? '', phone: r.phone ?? '', role: String(r.role),
    detail: [r.program || r.department, r.admission_number].filter(Boolean).join(' · '), institutionId: String(r.institution_id ?? ''), at: Date.parse(r.created_at),
  }));
}
export async function reviewApplicant(userId: string, decision: 'approve' | 'reject') {
  check((await supabase.rpc('review_institution_registration', { p_user_id: userId, p_decision: decision, p_reason: null })).error);
}
export async function manageUser(userId: string, institutionId: string, action: 'set_status' | 'set_role', value: string) {
  check((await supabase.rpc('platform_manage_institution_user', {
    p_user_id: userId, p_institution_id: institutionId, p_action: action, p_value: value, p_context: { source: 'mobile_app' },
  })).error);
}

export type Posted = { id: string; title: string; message: string; urgent: boolean; live: boolean; at: number };
export async function fetchPosted(profile: Profile): Promise<Posted[]> {
  const list = await rows(supabase.from('announcements').select('id,title,message,content,priority,status,is_active,created_at')
    .eq('institution_id', profile.institution_id).order('created_at', { ascending: false }).limit(30));
  return list.map(a => ({ id: String(a.id), title: a.title || 'Announcement', message: a.message || a.content || '', urgent: a.priority === 'urgent',
    live: a.status === 'published' && a.is_active !== false, at: Date.parse(a.created_at) }));
}
export async function postAnnouncement(profile: Profile, title: string, message: string, urgent: boolean) {
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  check((await supabase.from('announcements').insert({
    institution_id: profile.institution_id, title: title.trim(), message: message.trim(), content: message.trim(), program: 'All', target_block: 'All',
    audience_scope: 'all_students', priority: urgent ? 'urgent' : 'normal', status: 'published', is_active: true,
    published_at: new Date().toISOString(), created_by: uid, updated_by: uid,
  })).error);
}
export async function archiveAnnouncement(profile: Profile, id: string) {
  const changed = await rows(supabase.from('announcements').update({ status: 'archived', is_active: false })
    .eq('id', id).eq('institution_id', profile.institution_id).select('id'));
  if (!changed.length) throw new UserError('It was not removed.');
}
