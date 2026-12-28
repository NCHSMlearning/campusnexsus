import { supabase } from '../lib/supabase';
import { UserError } from '../lib/errors';
import type { Profile } from '../auth/account';
import {
  addDays, announcementMatches, dateKey, isPublishedMark, legacyEntry, norm, resourceMatches, Row,
  sessionMatchesStudent, sortSessions, toAssignments, toAttendance, toExam, toFinance, toMark, toSession,
} from './rules';

type Result = { data: any; error: { message: string } | null };
async function rows(query: PromiseLike<Result>): Promise<Row[]> {
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

const PROFILE_COLUMNS = 'id,user_id,full_name,email,phone,role,student_id,admission_number,staff_id,program,program_type,'
  + 'department,intake_year,intake_month,admission_year,block,current_block,year_of_study,semester,current_semester,'
  + 'term,current_term,academic_year,current_academic_year,institution_id,profile_photo_url,passport_url,username';

export async function fetchStudent(profile: Profile): Promise<Row> {
  const [student] = await rows(supabase.from('consolidated_user_profiles_table')
    .select(PROFILE_COLUMNS).eq('user_id', profile.user_id).limit(1));
  if (!student?.institution_id) {
    throw new UserError('Your student record is incomplete. Contact your institution administrator.');
  }
  return student;
}

export async function fetchDashboard(profile: Profile): Promise<Row> {
  const { data, error } = await supabase.rpc('get_student_dashboard', { p_user_id: profile.user_id });
  if (error) throw error;
  // The function reports its own failures inside a zero-filled payload; never show those zeros as real.
  if (!data || data.error) throw new Error(data?.error ?? 'Empty dashboard');
  return data;
}

async function programsFor(entries: Row[]) {
  const ids = [...new Set(entries.map(e => String(e.programme ?? '')).filter(v => /^[0-9a-f-]{36}$/i.test(v)))];
  return ids.length ? rows(supabase.from('programs').select('id,program_code,program_name').in('id', ids)) : [];
}

const timetableWindow = () => {
  const today = dateKey(Date.now());
  return { from: addDays(today, -7), to: addDays(today, 60) };
};
const entriesBetween = (institutionId: string) => {
  const { from, to } = timetableWindow();
  return supabase.from('institution_timetable_entries').select('*')
    .eq('institution_id', institutionId).eq('publication_status', 'published')
    .gte('session_date', from).lte('session_date', to)
    .order('session_date').order('start_time').limit(1000);
};

export async function fetchTimetable(profile: Profile) {
  const [student, entries] = await Promise.all([fetchStudent(profile), rows(entriesBetween(profile.institution_id))]);
  const programs = await programsFor(entries) as any[];
  const sessions = sortSessions(entries.filter(e => sessionMatchesStudent(e, student, programs)).map(toSession));
  if (sessions.length) return sessions;
  const { from, to } = timetableWindow();
  const legacy = await rows(supabase.from('timetables').select('*').eq('institution_id', profile.institution_id)
    .gte('class_date', from).lte('class_date', to).order('class_date').order('start_time').limit(1000));
  return sortSessions(legacy.map(legacyEntry).filter(e => sessionMatchesStudent(e, student)).map(toSession));
}

export async function fetchTeachingTimetable(profile: Profile) {
  const me = norm(profile.full_name);
  if (!me) return [];
  const entries = await rows(entriesBetween(profile.institution_id));
  return sortSessions(entries.filter(e => norm(e.lecturer_name) === me).map(toSession));
}

export type TeachingUnit = { id: string; name: string; code: string; program: string; block: string; year: string };
export async function fetchTeachingUnits(profile: Profile): Promise<TeachingUnit[]> {
  const { data: identity, error } = await supabase.rpc('current_lecturer_staff_assignment_identity');
  if (error) throw error;
  if (!identity?.id) return [];
  const units = await rows(supabase.from('lecturer_subject_assignments').select('*')
    .eq('institution_id', profile.institution_id).eq('lecturer_id', String(identity.id)).order('subject_name'));
  return units.map(u => ({
    id: String(u.id), name: u.subject_name || 'Unit', code: u.subject_code || '', program: u.program || '',
    block: u.block || '', year: u.academic_year || '',
  }));
}

export type Announcement = { id: string; title: string; body: string; priority: string; at: string; read: boolean };
export async function fetchAnnouncements(profile: Profile): Promise<Announcement[]> {
  const [student, items, reads] = await Promise.all([
    fetchStudent(profile),
    rows(supabase.from('announcements').select('*').eq('institution_id', profile.institution_id)
      .eq('is_active', true).in('status', ['published', 'scheduled']).order('created_at', { ascending: false }).limit(100)),
    rows(supabase.from('announcement_reads').select('announcement_id').eq('user_id', profile.user_id)),
  ]);
  const seen = new Set(reads.map(r => r.announcement_id));
  return items.filter(i => announcementMatches(i, student, Date.now())).map(i => ({
    id: String(i.id), title: i.title || 'Announcement', body: i.message || i.content || '',
    priority: norm(i.priority), at: i.published_at || i.publish_at || i.created_at, read: seen.has(i.id),
  }));
}

/** Same read receipt the web dashboard writes. */
export async function markAnnouncementsRead(profile: Profile, ids: string[]) {
  if (!ids.length) return;
  await supabase.from('announcement_reads').upsert(
    ids.map(id => ({ announcement_id: id, institution_id: profile.institution_id, user_id: profile.user_id })),
    { onConflict: 'announcement_id,user_id', ignoreDuplicates: true },
  );
}

export type Unit = { code: string; name: string; block: string; type: string; status: string };
export async function fetchUnits(): Promise<Unit[]> {
  const units = await rows(supabase.rpc('get_student_registered_units'));
  return units.map(u => ({
    code: u.code ?? '', name: u.name ?? 'Unit', block: u.block || 'General', type: u.reg_type ?? '', status: norm(u.status),
  }));
}

export async function fetchAssignments() {
  const { data, error } = await supabase.rpc('get_student_online_learning');
  if (error) {
    if (/not enabled/i.test(error.message)) throw new UserError('Online learning is not enabled at your institution.');
    throw error;
  }
  return toAssignments(data ?? {}, Date.now());
}

export type LearningResource = { id: string; title: string; unit: string; kind: string; path: string; at: string };
export async function fetchResources(profile: Profile): Promise<LearningResource[]> {
  const [student, items] = await Promise.all([
    fetchStudent(profile),
    rows(supabase.from('resources').select('*').eq('institution_id', profile.institution_id)
      .in('approval_status', ['approved', 'published']).order('created_at', { ascending: false }).limit(1000)),
  ]);
  return items.filter(r => resourceMatches(r, student)).map(r => ({
    id: String(r.id), title: r.title || r.file_name || 'Resource', unit: r.unit_name || r.course_name || '',
    kind: r.resource_type === 'pastpaper' ? 'Past paper' : r.podcast_url || r.podcast_path ? 'Audio' : 'Notes',
    path: r.file_url || r.file_path || r.podcast_url || r.podcast_path || '', at: r.created_at,
  }));
}

export async function fetchMarks(profile: Profile) {
  const student = await fetchStudent(profile);
  const base = () => supabase.from('student_marks').select('*').eq('institution_id', profile.institution_id)
    .eq('published', true).eq('approval_status', 'approved').order('published_at', { ascending: false });
  const admission = String(student.admission_number || student.student_id || '').trim();
  let marks = admission ? await rows(base().eq('admission_number', admission)) : [];
  if (!marks.length) marks = await rows(base().eq('student_id', profile.user_id));
  return marks.filter(isPublishedMark).map(toMark);
}

export async function fetchExams(profile: Profile) {
  const { data, error } = await supabase.rpc('get_student_exams', { p_user_id: profile.user_id });
  if (error) throw error;
  const released = (data?.released ?? []).map(String);
  const now = Date.now();
  return (data?.exams ?? []).map((e: Row) => toExam(e, data?.grades ?? [], released, now)) as ReturnType<typeof toExam>[];
}

export async function fetchFinance(profile: Profile) {
  const student = await fetchStudent(profile);
  const identities = [...new Set([student.id, profile.user_id].filter(Boolean).map(String))];
  const [account] = await rows(supabase.from('finance_student_accounts').select('*')
    .eq('institution_id', profile.institution_id).in('student_id', identities)
    .order('updated_at', { ascending: false }).limit(1));
  const payments = await rows(supabase.from('finance_payments')
    .select('id,amount,payment_method,reference_number,receipt_number,payment_date,period,status,created_at')
    .eq('institution_id', profile.institution_id).in('student_id', account ? [String(account.student_id)] : identities)
    .order('payment_date', { ascending: false }).limit(500));
  return toFinance(account ?? null, payments);
}

export async function fetchAttendance(profile: Profile) {
  const logs = await rows(supabase.from('geo_attendance_logs')
    .select('id,check_in_time,session_type,target_name,unit_name,location_name,location_friendly_name,is_verified,attendance_status,status')
    .eq('institution_id', profile.institution_id).eq('user_id', profile.user_id)
    .order('check_in_time', { ascending: false }).limit(300));
  return logs.map(toAttendance);
}

export type Ticket = { id: string; number: string; subject: string; description: string; status: string; at: string; resolution: string };
export async function fetchTickets(profile: Profile): Promise<Ticket[]> {
  const tickets = await rows(supabase.from('support_tickets')
    .select('id,ticket_number,subject,description,status,created_at,resolution_notes')
    .eq('student_id', profile.user_id).order('created_at', { ascending: false }).limit(100));
  return tickets.map(t => ({
    id: String(t.id), number: t.ticket_number ?? '', subject: t.subject ?? '', description: t.description ?? '',
    status: norm(t.status) || 'open', at: t.created_at, resolution: t.resolution_notes ?? '',
  }));
}

export async function submitTicket(subject: string, description: string, category: string): Promise<string> {
  const { data, error } = await supabase.rpc('submit_student_exam_support_ticket', {
    p_subject: subject, p_description: description, p_category: category,
  });
  if (error) throw error;
  return data?.[0]?.ticket_number ?? '';
}
