import { supabase } from '../lib/supabase';
import { fileType } from './viewer';
import { UserError } from '../lib/errors';
import type { Profile } from '../auth/account';
import { academicYear, mpesaPhone, OpenUnit, openUnits, studentPeriod } from './actions';
import { Account, Clearance, clearances, feeSchedule, FeePeriod, Holder, Letterhead, letterhead, payPeriods, toAccount } from './fees';
import {
  addDays, announcementMatches, dateKey, isPublishedMark, legacyEntry, norm, resourceMatches, Row,
  Question, sessionMatchesStudent, sortSessions, toAssignments, toAttendance, toExam, toFinance, toMark, toQuestion, toSession,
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
  const photoPath = String(student.profile_photo_url || '').trim();
  const passportPath = String(student.passport_url || '').trim();
  const photoValue = photoPath || passportPath;
  let profilePhotoDisplayUrl: string | null = null;
  if (photoValue) {
    try {
      const lower = photoValue.toLowerCase();
      if ((lower.startsWith('https://') || lower.startsWith('http://')) && !lower.includes('/storage/v1/object/')) {
        profilePhotoDisplayUrl = photoValue;
      } else {
        let bucket = photoPath ? 'user-documents' : 'passports';
        let objectPath = photoValue;
        const marker = '/storage/v1/object/';
        const markerAt = objectPath.toLowerCase().indexOf(marker);
        if (markerAt >= 0) {
          const parts = objectPath.slice(markerAt + marker.length).split('/');
          if (parts.length >= 3) {
            bucket = decodeURIComponent(parts[1]);
            objectPath = decodeURIComponent(parts.slice(2).join('/').split('?')[0]);
          }
        } else if (objectPath.startsWith('user-documents/')) {
          objectPath = objectPath.slice('user-documents/'.length);
        } else if (objectPath.startsWith('passports/')) {
          bucket = 'passports';
          objectPath = objectPath.slice('passports/'.length);
        } else if (!(objectPath.startsWith('profiles/') || objectPath.startsWith('documents/')) && photoPath) {
          objectPath = 'profiles/' + profile.user_id + '/' + objectPath;
        }
        const { data, error } = await supabase.storage.from(bucket).createSignedUrl(objectPath, 3600);
        if (error) throw error;
        profilePhotoDisplayUrl = data?.signedUrl || null;
      }
    } catch (photoError) {
      console.warn('[Campus Nexus] Profile photo could not be resolved:', photoError);
    }
  }
  return { ...student, profile_photo_display_url: profilePhotoDisplayUrl };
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
/** Read from the table: the get_student_registered_units function fails with a type error for every student. */
export async function fetchUnits(profile: Profile): Promise<Unit[]> {
  const units = await rows(supabase.from('student_unit_registrations').select('unit_code,unit_name,block,reg_type,status')
    .eq('student_id', profile.user_id).order('submitted_date', { ascending: false }));
  return units.map(u => ({
    code: u.unit_code ?? '', name: u.unit_name ?? 'Unit', block: u.block || 'General', type: u.reg_type ?? '', status: norm(u.status),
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

export type LearningResource = { id: string; title: string; unit: string; kind: string; path: string; at: string; audio: string; about: string };
export async function fetchResources(profile: Profile): Promise<LearningResource[]> {
  const [student, items] = await Promise.all([
    fetchStudent(profile),
    rows(supabase.from('resources').select('*').eq('institution_id', profile.institution_id)
      .in('approval_status', ['approved', 'published']).order('created_at', { ascending: false }).limit(1000)),
  ]);
  return items.filter(r => resourceMatches(r, student)).map(r => ({
    id: String(r.id), title: r.title || r.file_name || 'Resource', unit: r.unit_name || r.course_name || '',
    kind: r.resource_type === 'pastpaper' ? 'Past paper' : fileType(r.file_url || r.file_path || '') === 'audio' ? 'Audio' : 'Notes',
    path: r.file_url || r.file_path || '', at: r.created_at,
    audio: r.podcast_url || r.podcast_path || '', about: r.description || '',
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

export async function fetchRetakes(profile: Profile) {
  const student = await fetchStudent(profile);
  const admission = String(student.admission_number || student.student_id || '').trim();
  if (!admission) return [];
  return rows(supabase.from('student_retakes').select('id,subject_name')
    .eq('admission_number', admission).order('created_at', { ascending: false }).limit(50));
}

export async function fetchExams(profile: Profile) {
  const { data, error } = await supabase.rpc('get_student_exams', { p_user_id: profile.user_id });
  if (error) throw error;
  const released = (data?.released ?? []).map(String);
  const now = Date.now();
  return (data?.exams ?? []).map((e: Row) => toExam(e, data?.grades ?? [], released, now)) as ReturnType<typeof toExam>[];
}

async function findAccount(profile: Profile) {
  const student = await fetchStudent(profile);
  const identities = [...new Set([student.id, profile.user_id].filter(Boolean).map(String))];
  const [account] = await rows(supabase.from('finance_student_accounts').select('*')
    .eq('institution_id', profile.institution_id).in('student_id', identities)
    .order('updated_at', { ascending: false }).limit(1));
  return { student, identities, account: (account ?? null) as Row | null };
}
export async function fetchFinance(profile: Profile) {
  const { account, identities } = await findAccount(profile);
  const payments = await rows(supabase.from('finance_payments')
    .select('id,amount,payment_method,reference_number,receipt_number,payment_date,period,status,created_at')
    .eq('institution_id', profile.institution_id).in('student_id', account ? [String(account.student_id)] : identities)
    .order('payment_date', { ascending: false }).limit(500));
  return toFinance(account, payments);
}

export type FeeDetails = {
  schedule: FeePeriod[]; periods: ReturnType<typeof payPeriods>; clearance: Clearance[];
  adjustments: { id: string; label: string; amount: number; reason: string; date: string }[]; head: Letterhead; holder: Holder;
};
/** Everything on the fee screens beyond the balance and the payments. */
export async function fetchFeeDetails(profile: Profile, institutionName: string): Promise<FeeDetails> {
  const [{ student, account, identities }, structures, settings, credits, institutions, finance] = await Promise.all([
    findAccount(profile),
    rows(supabase.from('finance_fee_structure').select('id,program,program_code,block_term,period_name,year_number,intake_year,academic_year,amount,total,hostel,components,approval_status,is_active')
      .eq('institution_id', profile.institution_id).eq('is_active', true).order('created_at', { ascending: false }).limit(1000)),
    rows(supabase.from('institution_finance_clearance_settings').select('minimum_payment_percentage,exam_card_payment_required,exam_card_minimum_payment_percentage')
      .eq('institution_id', profile.institution_id).limit(1)),
    rows(supabase.from('finance_account_adjustments').select('id,student_id,adjustment_type,signed_amount,reason,created_at')
      .eq('institution_id', profile.institution_id).order('created_at', { ascending: false }).limit(100)),
    // Only decorates receipts, so a refusal must not hide the fees.
    rows(supabase.from('institutions').select('name,logo_url,primary_color,physical_address,postal_address,county,contact_phone,contact_email,website_url')
      .eq('id', profile.institution_id).limit(1)).catch(() => [] as Row[]),
    fetchFinance(profile),
  ]);
  const schedule = feeSchedule(structures, student, account);
  return {
    schedule, periods: payPeriods(student, account, schedule), clearance: clearances(finance, settings[0] ?? null),
    adjustments: credits.filter(c => identities.includes(String(c.student_id))).map(c => ({
      id: String(c.id), label: String(c.adjustment_type ?? 'adjustment').replace(/^\w/, x => x.toUpperCase()),
      amount: Number(c.signed_amount) || 0, reason: c.reason ?? '', date: String(c.created_at).slice(0, 10),
    })),
    head: letterhead(institutions[0] ?? null, institutionName),
    holder: {
      name: student.full_name || profile.full_name, admission: String(student.admission_number || student.student_id || ''),
      program: student.program ?? '', period: studentPeriod(student),
    },
  };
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
export async function fetchAssignmentQuestions(assignmentId: string): Promise<Question[]> {
  const { data, error } = await supabase.rpc('get_online_assignment_questions', { p_assignment_id: assignmentId });
  if (error) throw error;
  return (data ?? []).map(toQuestion);
}

export async function submitAssignment(profile: Profile, assignmentId: string, answers: Record<string, string>, questionIds: string[], file: PickedFile | null, replacing: string | null = null) {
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
  const work = {
    status: 'submitted', submitted_at: new Date().toISOString(),
    answers: questionIds.map(id => ({ question_id: id, answer_text: answers[id] ?? '' })),
  };
  const document = { file_path: path, file_name: file?.name ?? null, file_type: file?.type ?? null, file_size: file?.size ?? null };
  const table = supabase.from('online_submissions');
  const { error } = replacing
    // Without a new file the one already sent is kept.
    ? await table.update({ ...work, ...(file ? document : {}) }).eq('id', replacing).eq('student_id', profile.user_id).select('id').single()
    : await table.insert({ assignment_id: assignmentId, student_id: profile.user_id, institution_id: profile.institution_id, ...work, ...document });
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
async function filePayment(profile: Profile, details: { amount: number; period: string; reference: string } & Row): Promise<string> {
  const { account } = await findAccount(profile);
  if (!account) throw new UserError('Your finance office has not opened a fee account for you yet.');
  const { data: saved, error } = await supabase.from('finance_payments').insert({
    student_id: account.student_id, institution_id: profile.institution_id, student_name: profile.full_name || 'Student',
    student_email: profile.email, program: profile.program, amount: details.amount, payment_method: details.method,
    reference_number: details.reference, payment_date: details.date, period: details.period, status: 'pending', phone_number: details.phone ?? null,
    notes: details.notes, metadata: { source: details.source, original_period: details.period, channel: 'native-app' },
  }).select('id').single();
  if (error) throw explain(error);
  return String(saved.id);
}
/** Tells the finance office about money already sent to the bank. It stays pending until they confirm it. */
export const reportTransfer = (profile: Profile, amount: number, period: string, reference: string) => filePayment(profile, {
  amount, period, reference, method: 'Bank Transfer', date: dateKey(Date.now()), source: 'student-bank-transfer',
  notes: `${period} Tuition Fees - Bank Transfer submitted for verification. Reference: ${reference}`,
});
/** Creates the payment record and asks the payment service to send the M-Pesa prompt, as the portal does. */
export async function startPayment(profile: Profile, amount: number, phone: string, period: string): Promise<PaymentStart> {
  const number = mpesaPhone(phone);
  if (!number) throw new UserError('Enter a Safaricom number such as 0712345678.');
  const reference = `STU-${Date.now()}`;
  const id = await filePayment(profile, {
    amount, period, reference, method: 'M-Pesa', date: dateKey(Date.now()), phone: number, source: 'payhero', notes: `${period} Tuition Fees - M-Pesa Payment`,
  });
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

// ---------------------------------------------------------------- staff dashboards
export async function fetchAccounts(profile: Profile): Promise<Account[]> {
  const all: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const page = await rows(supabase.from('finance_student_accounts')
      .select('id,student_name,display_id,program,total_fees_due,total_due,total_paid,balance,outstanding')
      .eq('institution_id', profile.institution_id).order('student_name').order('id').range(from, from + 999));
    all.push(...page);
    if (page.length < 1000) return all.map(toAccount);
  }
}
export type OfficePayment = { id: string; name: string; amount: number; method: string; date: string; status: 'paid' | 'pending' | 'failed' };
export async function fetchOfficePayments(profile: Profile): Promise<{ pending: number; latest: OfficePayment[] }> {
  const [{ count, error }, latest] = await Promise.all([
    supabase.from('finance_payments').select('id', { count: 'exact', head: true }).eq('institution_id', profile.institution_id).eq('status', 'pending'),
    rows(supabase.from('finance_payments').select('id,student_name,amount,payment_method,payment_date,created_at,status')
      .eq('institution_id', profile.institution_id).order('created_at', { ascending: false }).limit(15)),
  ]);
  if (error) throw error;
  const read = toFinance(null, latest).payments;
  return { pending: count ?? 0, latest: read.map((p, i) => ({
    id: p.id, name: latest[i].student_name || 'Student', amount: p.amount, method: p.method, date: p.date ?? '', status: p.status })) };
}

export type Count = { label: string; value: number | null };
/** Each figure stands alone: one that cannot be read shows a dash instead of a false zero. */
async function counted(label: string, query: PromiseLike<{ count: number | null; error: unknown }>): Promise<Count> {
  try { const { count, error } = await query; return { label, value: error ? null : count }; } catch { return { label, value: null }; }
}
export function fetchInstitutionCounts(profile: Profile): Promise<Count[]> {
  const head = (table: string) => supabase.from(table).select('id', { count: 'exact', head: true }).eq('institution_id', profile.institution_id);
  const people = 'consolidated_user_profiles_table';
  return Promise.all([
    counted('Active students', head(people).eq('role', 'student').in('status', ['approved', 'active'])),
    counted('Lecturers', head(people).eq('role', 'lecturer').in('status', ['approved', 'active'])),
    counted('Accounts to approve', head(people).in('role', ['student', 'lecturer']).in('status', ['pending', 'pending_application', 'submitted', 'awaiting_approval'])),
    counted('Marks to approve', head('student_marks').eq('published', false).in('approval_status', ['pending', 'submitted', 'awaiting_approval', 'Pending'])),
  ]);
}
export async function fetchTeachingCounts(profile: Profile): Promise<Count[]> {
  // The database limits this to assignments the lecturer created.
  return Promise.all([counted('Work to mark', supabase.from('online_submissions').select('id', { count: 'exact', head: true })
    .eq('institution_id', profile.institution_id).eq('status', 'submitted'))]);
}
const OPEN = ['', 'pending', 'submitted', 'under_review', 'reviewing', 'revision_required'];
export async function fetchDepartment(): Promise<Count[]> {
  const list = async (area: string, keys: string[], label: string, openOnly = true): Promise<Count> => {
    const { data, error } = await supabase.rpc('hod_list', { p_area: area });
    if (error) return { label, value: null };
    const items = keys.flatMap(k => (data?.[k] ?? []) as Row[]);
    return { label, value: openOnly ? items.filter(i => OPEN.includes(norm(i.status))).length : items.length };
  };
  return Promise.all([
    list('registration', ['rows'], 'Unit registrations'), list('sessions', ['rows'], 'Session reports'),
    list('research', ['topics', 'submissions'], 'Research reviews'), list('admissions', ['rows'], 'Applications'),
    list('allocation', ['lecturers'], 'Lecturers', false), list('allocation', ['rows'], 'Units allocated', false),
  ]);
}
export type School = { id: string; name: string; code: string; status: string };
export async function fetchInstitutions(): Promise<School[]> {
  const list = await rows(supabase.from('institutions').select('id,name,school_code,status').order('name').limit(500));
  return list.map(i => ({ id: String(i.id), name: i.name ?? 'Institution', code: String(i.school_code ?? ''), status: norm(i.status) }));
}

export type ClinicalPlacement = { id:string; rotation_name:string; facility_name:string; department:string; programme:string; intake_year:string; academic_period:string; start_date:string|null; end_date:string|null; status:string };
export type ClinicalObjective = { id:string; program:string; intake_year:string; block:string; rotation_name:string; objective_text:string; nck_form:string; nck_area:string };
export type ClinicalEntry = { id:string; rotation_name:string; entry_date:string; procedure_name:string; clinical_area:string; reflection:string; nck_form:string; nck_area:string; status:string; supervisor_comment:string };
export type ClinicalPortfolio = { placements:ClinicalPlacement[]; objectives:ClinicalObjective[]; entries:ClinicalEntry[] };
export async function fetchClinicalPortfolio(profile:Profile):Promise<ClinicalPortfolio>{
 const [student]=await rows(supabase.from('students').select('id,course,program,intake_year,block,current_block,semester,current_semester').eq('user_id',profile.user_id).eq('institution_id',profile.institution_id).limit(1));
 if(!student?.id)throw new UserError('Your student record could not be matched. Contact your clinical coordinator.');
 const [placements,objectives,entries]=await Promise.all([
  rows(supabase.from('institution_clinical_placements').select('id,rotation_name,facility_name,department,programme,intake_year,academic_period,start_date,end_date,status').eq('student_id',student.id).eq('institution_id',profile.institution_id).order('start_date',{ascending:false})),
  rows(supabase.from('clinical_rotation_objectives').select('id,program,intake_year,block,rotation_name,objective_text,nck_form,nck_area,display_order').eq('institution_id',profile.institution_id).eq('is_active',true).order('display_order')),
  rows(supabase.from('student_clinical_portfolio_entries').select('id,rotation_name,entry_date,procedure_name,clinical_area,reflection,nck_form,nck_area,status,supervisor_comment').eq('student_id',profile.user_id).eq('institution_id',profile.institution_id).order('entry_date',{ascending:false}).limit(250))
 ]);
 const n=(v:unknown)=>String(v??'').trim().toLowerCase().replace(/\\s+/g,' ');
 const program=n(student.course||student.program),intake=String(student.intake_year??''),block=n(student.current_block||student.current_semester||student.block||student.semester);
 return {
  placements:placements.filter(p=>!['cancelled','rejected'].includes(n(p.status))).map(p=>({id:String(p.id),rotation_name:p.rotation_name||p.department||'Clinical rotation',facility_name:p.facility_name||'Facility pending',department:p.department||'',programme:p.programme||'',intake_year:String(p.intake_year??''),academic_period:p.academic_period||'',start_date:p.start_date||null,end_date:p.end_date||null,status:p.status||'assigned'})),
  objectives:objectives.filter(o=>(!program||n(o.program)===program)&&(!o.intake_year||String(o.intake_year)===intake)&&(!n(o.block)||!block||block.includes(n(o.block))||n(o.block).includes(block))).map(o=>({id:String(o.id),program:o.program||'',intake_year:String(o.intake_year??''),block:o.block||'',rotation_name:o.rotation_name||'Clinical rotation',objective_text:o.objective_text||'',nck_form:o.nck_form||'XY_FORMS',nck_area:o.nck_area||''})),
  entries:entries.map(e=>({id:String(e.id),rotation_name:e.rotation_name||'Clinical rotation',entry_date:e.entry_date||'',procedure_name:e.procedure_name||'Clinical activity',clinical_area:e.clinical_area||'',reflection:e.reflection||'',nck_form:e.nck_form||'XY_FORMS',nck_area:e.nck_area||'',status:n(e.status)||'submitted',supervisor_comment:e.supervisor_comment||''}))
 };
}
export async function submitClinicalEntry(profile:Profile,input:{placementId:string;objectiveId?:string;entryDate:string;procedureName:string;clinicalArea?:string;reflection?:string;evidenceUrl?:string}){
 const portfolio=await fetchClinicalPortfolio(profile),placement=portfolio.placements.find(p=>p.id===input.placementId);
 if(!placement)throw new UserError('Select one of your assigned clinical rotations.');
 if((placement.start_date&&input.entryDate<placement.start_date)||(placement.end_date&&input.entryDate>placement.end_date))throw new UserError('Choose a clinical date within the assigned placement dates.');
 const n=(v:unknown)=>String(v??'').trim().toLowerCase().replace(/\\s+/g,' ');
 const rotation=n(placement.rotation_name),program=n(placement.programme||''),intake=placement.intake_year||'',period=n(placement.academic_period);
 const objective=input.objectiveId?portfolio.objectives.find(o=>o.id===input.objectiveId&&n(o.rotation_name)===rotation&&n(o.program)===program&&(!o.intake_year||o.intake_year===intake)&&(!n(o.block)||!period||period.includes(n(o.block))||n(o.block).includes(period))):undefined;
 if(input.objectiveId&&!objective)throw new UserError('Choose an objective published for this assigned rotation, programme, intake and academic period.');
 const procedure=input.procedureName.trim();if(procedure.length<3)throw new UserError('Enter the procedure or clinical activity.');
 if(input.evidenceUrl&&!input.evidenceUrl.trim().toLowerCase().startsWith('https://'))throw new UserError('Evidence links must use HTTPS.');
 const {error}=await supabase.from('student_clinical_portfolio_entries').insert({institution_id:profile.institution_id,student_id:profile.user_id,placement_id:null,institution_placement_id:placement.id,objective_id:objective?.id||null,rotation_name:placement.rotation_name,entry_date:input.entryDate,procedure_name:procedure,clinical_area:input.clinicalArea?.trim()||null,reflection:input.reflection?.trim()||null,evidence_url:input.evidenceUrl?.trim()||null,nck_form:objective?.nck_form||'XY_FORMS',nck_area:objective?.nck_area||null,status:'submitted'});
 if(error)throw explain(error);
}
