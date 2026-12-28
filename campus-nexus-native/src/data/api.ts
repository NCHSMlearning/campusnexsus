import { supabase } from '../lib/supabase';
import { UserError } from '../lib/errors';
import type { Profile } from '../auth/account';
import { academicYear, mpesaPhone, OpenUnit, openUnits, studentPeriod } from './actions';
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

/** Refusals raised by the database's own rules (fees, deadlines, session reports) are written for students. */
function explain(error: { code?: string; message: string }): Error {
  return error.code === 'P0001' ? new UserError(error.message) : Object.assign(new Error(error.message), error);
}

// ---------------------------------------------------------------- messages
export type Message = { id: string; title: string; body: string; at: string };
export async function fetchMessages(profile: Profile): Promise<Message[]> {
  const items = await rows(supabase.from('notifications').select('id,title,subject,message,message_content,created_at')
    .or(`user_id.eq.${profile.user_id},recipient_id.eq.${profile.user_id}`)
    .order('created_at', { ascending: false }).limit(50));
  return items.map(n => ({ id: String(n.id), title: n.title || n.subject || 'Message', body: n.message || n.message_content || '', at: n.created_at }));
}

// ---------------------------------------------------------------- assignments
export type PickedFile = { uri: string; name: string; size: number; type: string };
export async function submitAssignment(profile: Profile, assignmentId: string, answers: Record<string, string>, questionIds: string[], file: PickedFile | null) {
  let path: string | null = null;
  const store = supabase.storage.from('assignment-submissions');
  if (file) {
    path = `${profile.user_id}/${assignmentId}/${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    const bytes = await (await fetch(file.uri)).arrayBuffer();
    if (!bytes.byteLength) throw new UserError('That file is empty or could not be read. Choose it again.');
    const { error } = await store.upload(path, bytes, { upsert: false, contentType: file.type });
    if (error) throw error;
  }
  // The database sets the attempt number, status and marks itself.
  const { error } = await supabase.from('online_submissions').insert({
    assignment_id: assignmentId, student_id: profile.user_id, institution_id: profile.institution_id,
    status: 'submitted', submitted_at: new Date().toISOString(),
    answers: questionIds.map(id => ({ question_id: id, answer_text: answers[id] ?? '' })),
    file_path: path, file_name: file?.name ?? null, file_type: file?.type ?? null, file_size: file?.size ?? null,
  });
  if (error) {
    // Without a code the reply was lost and the work may have been saved, so its file must stay.
    if (path && error.code) await store.remove([path]).catch(() => undefined);
    throw explain(error);
  }
}

// ---------------------------------------------------------------- unit registration
export type Registration = { open: boolean; message: string; closesAt: string | null; period: string; units: OpenUnit[]; startMonth: number };
async function findProgram(institutionId: string, code: string) {
  const programs = await rows(supabase.from('programs').select('program_code,program_type,status').eq('institution_id', institutionId));
  const named = (wanted: string) => programs.find(p => norm(p.program_code) === norm(wanted));
  const active = programs.filter(p => p.status === 'active');
  // KCHN is an older name for KRCHN on some student records.
  return named(code) ?? (norm(code) === 'kchn' ? named('KRCHN') : undefined) ?? (active.length === 1 ? active[0] : null);
}
export async function fetchRegistration(profile: Profile): Promise<Registration> {
  const student = await fetchStudent(profile);
  const { data: control, error } = await supabase.rpc('get_my_unit_registration_control');
  if (error) throw error;
  const [program, configs] = await Promise.all([
    findProgram(profile.institution_id, String(student.program ?? '')),
    rows(supabase.from('program_config').select('program_type,academic_year_start_month,is_active').eq('institution_id', profile.institution_id)),
  ]);
  if (!program) throw new UserError('Your programme is not set up for registration yet. Contact your institution administrator.');
  const [catalog, mine] = await Promise.all([
    rows(supabase.from('units_catalog').select('id,unit_code,unit_name,year,credits,block,program,term')
      .eq('institution_id', profile.institution_id).eq('program', String(program.program_code).trim().toUpperCase())
      .eq('status', 'active').order('unit_code').limit(1000)),
    rows(supabase.from('student_unit_registrations').select('unit_code').eq('student_id', profile.user_id).eq('institution_id', profile.institution_id)),
  ]);
  const active = configs.filter(c => c.is_active !== false);
  const config = active.find(c => norm(c.program_type) === norm(program.program_type)) ?? (active.length === 1 ? active[0] : null);
  return {
    open: control?.is_open === true, message: control?.closed_message ?? '', closesAt: control?.closes_at ?? null,
    period: studentPeriod(student), units: openUnits(catalog, mine.map(r => r.unit_code), student),
    startMonth: Number(config?.academic_year_start_month) || 1,
  };
}
export async function registerUnits(profile: Profile, units: OpenUnit[], startMonth: number): Promise<number> {
  const student = await fetchStudent(profile);
  const now = new Date();
  const { data, error } = await supabase.from('student_unit_registrations').insert(units.map(u => ({
    student_id: profile.user_id, institution_id: profile.institution_id, unit_code: u.code, unit_name: u.name,
    program: u.program, block: u.block, reg_type: 'Normal', status: 'pending', submitted_date: now.toISOString(),
    credits: u.credits, intake_year: student.intake_year ?? null, academic_year: academicYear(now, startMonth), term: u.term,
  }))).select('id');
  if (error?.code === '23505') throw new UserError('One of these units is already registered. Pull down to refresh, then try again.');
  if (error) throw explain(error);
  return data?.length ?? 0;
}

// ---------------------------------------------------------------- M-Pesa
export type PaymentStart = { id: string; sent: boolean };
/** Creates the payment record and asks the payment service to send the M-Pesa prompt, as the portal does. */
export async function startPayment(profile: Profile, amount: number, phone: string): Promise<PaymentStart> {
  const student = await fetchStudent(profile);
  const [account] = await rows(supabase.from('finance_student_accounts').select('*').eq('institution_id', profile.institution_id)
    .in('student_id', [...new Set([student.id, profile.user_id].map(String))]).order('updated_at', { ascending: false }).limit(1));
  if (!account) throw new UserError('Your finance office has not opened a fee account for you yet.');
  const number = mpesaPhone(phone);
  if (!number) throw new UserError('Enter a Safaricom number such as 0712345678.');
  const reference = `STU-${Date.now()}`;
  const period = account.current_period || studentPeriod(student) || 'General';
  const { data: saved, error } = await supabase.from('finance_payments').insert({
    student_id: account.student_id, institution_id: profile.institution_id, student_name: profile.full_name || 'Student',
    student_email: profile.email, program: profile.program, amount, payment_method: 'M-Pesa', reference_number: reference,
    payment_date: dateKey(Date.now()), period, status: 'pending', phone_number: number,
    notes: `${period} Tuition Fees - M-Pesa Payment`, metadata: { source: 'payhero', original_period: period, channel: 'native-app' },
  }).select('id').single();
  if (error) throw explain(error);
  const id = String(saved.id);
  const { data, error: failed } = await supabase.functions.invoke('payhero', { body: {
    action: 'stk_push', phone: number, amount, order_id: reference, payment_id: id, customer_name: profile.full_name || 'Student',
  } });
  if (data?.success) return { id, sent: true };
  const reply = data ?? await (failed as any)?.context?.json?.().catch(() => null);
  // No clear answer means the prompt may still arrive: the payment stays pending instead of inviting a second one.
  if (!reply || reply.status === 'pending') return { id, sent: false };
  throw new UserError(reply.message || reply.error || 'M-Pesa did not accept the request. No money was taken.');
}
export async function paymentStatus(id: string): Promise<'paid' | 'pending' | 'failed'> {
  const { data, error } = await supabase.from('finance_payments').select('id,status,amount').eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? toFinance(null, [data]).payments[0].status : 'pending';
}
