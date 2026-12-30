/** Lecturer sections and superadmin oversight, writing the same records the web portals write. */
import { supabase } from '../lib/supabase';
import { describeError, UserError } from '../lib/errors';
import type { Profile } from '../auth/account';
import { dateKey } from './rules';
import { Band, DEFAULT_BANDS, gradeOf, Kind, scheme, Scores, total } from './marks';

type Row = Record<string, any>;
function check(error: any) {
  if (!error) return;
  if (['42501', 'P0001'].includes(error.code) && !/row-level|permission denied/i.test(error.message)) throw new UserError(error.message);
  if (error.code === '42501') throw new UserError('Your account is not allowed to do this.');
  throw new UserError(describeError(error, 'That did not work. Please try again.'));
}
async function rows(query: PromiseLike<{ data: any; error: any }>): Promise<Row[]> {
  const { data, error } = await query;
  check(error);
  return data ?? [];
}

export type Unit = { name: string; code: string; program: string; block: string; year: string };
export async function fetchUnits(profile: Profile): Promise<Unit[]> {
  const list = await rows(supabase.from('lecturer_subject_assignments').select('subject_name,subject_code,program,block,academic_year').eq('lecturer_id', profile.user_id));
  return list.map(a => ({ name: a.subject_name ?? 'Unit', code: a.subject_code ?? '', program: a.program ?? '', block: a.block ?? '', year: a.academic_year ?? '' }));
}

const same = (a: unknown, b: unknown) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
export type Learner = { id: string; name: string; admission: string; email: string; phone: string; program: string; block: string; intake: string };
/** Students in the programmes and blocks of the lecturer's assigned units. */
export async function fetchMyStudents(profile: Profile): Promise<Learner[]> {
  const units = await fetchUnits(profile);
  if (!units.length) return [];
  const list = await rows(supabase.from('consolidated_user_profiles_table')
    .select('user_id,full_name,admission_number,student_id,email,phone,program,block,current_block,intake_year')
    .eq('institution_id', profile.institution_id).eq('role', 'student').in('status', ['approved', 'active'])
    .in('program', [...new Set(units.map(u => u.program))]).order('full_name').limit(1000));
  return list.filter(p => units.some(u => same(u.program, p.program) && (same(u.block, p.current_block) || same(u.block, p.block))))
    .map(p => ({ id: String(p.user_id), name: p.full_name || p.email, admission: p.admission_number || p.student_id || '', email: p.email ?? '', phone: p.phone ?? '', program: p.program ?? '', block: p.current_block || p.block || '', intake: String(p.intake_year ?? '') }));
}

export type Session = { id: string; title: string; unit: string; date: string; time: string; venue: string; program: string; block: string };
export type Venue = { id: string; name: string; lat: number | null; lng: number | null; radius: number };
export async function fetchSessions(profile: Profile) {
  const [sessions, venues] = await Promise.all([
    rows(supabase.from('scheduled_sessions').select('id,session_title,title,unit_name,session_date,session_time,location_name,target_program,target_block,block_term')
      .eq('created_by', profile.user_id).order('session_date', { ascending: false }).limit(60)),
    rows(supabase.from('institution_venues').select('id,venue_name,latitude,longitude,geofence_radius').eq('institution_id', profile.institution_id).eq('is_active', true).order('venue_name')),
  ]);
  return {
    sessions: sessions.map((x): Session => ({ id: String(x.id), title: x.session_title || x.title || 'Class', unit: x.unit_name ?? '', date: String(x.session_date ?? '').slice(0, 10),
      time: String(x.session_time ?? '').slice(0, 5), venue: x.location_name ?? '', program: x.target_program ?? '', block: x.target_block || x.block_term || '' })),
    venues: venues.map((v): Venue => ({ id: String(v.id), name: v.venue_name ?? 'Venue', lat: v.latitude ?? null, lng: v.longitude ?? null, radius: Number(v.geofence_radius) || 100 })),
  };
}
export async function createSession(profile: Profile, x: { title: string; unit: Unit; date: string; time: string; type: string; venue: string; place?: Venue }) {
  check((await supabase.from('scheduled_sessions').insert({
    session_title: x.title.trim(), title: x.title.trim(), session_date: x.date, session_time: `${x.time}:00`, target_program: x.unit.program, program_type: x.unit.program,
    block_term: x.unit.block, target_block: x.unit.block, block_display: x.unit.block, session_type: x.type, location_name: x.venue.trim() || 'Lecture Hall',
    target_latitude: x.place?.lat ?? null, target_longitude: x.place?.lng ?? null, target_radius: x.place?.radius ?? 100,
    created_by: profile.user_id, lecturer_id: profile.user_id, institution_id: profile.institution_id, approval_status: 'approved', status: 'scheduled', is_active: false,
    capacity: 0, intake_year: x.unit.year.match(/\d{4}/)?.[0] ?? null, unit_name: x.unit.name, unit_code: x.unit.code || null, lecturer_name: profile.full_name,
  })).error);
}
export async function deleteSession(id: string) {
  const gone = await rows(supabase.from('scheduled_sessions').delete().eq('id', id).select('id'));
  if (!gone.length) throw new UserError('The class was not removed. Your college administrator may need to do it.');
}

export type CheckIn = { id: string; name: string; admission: string; session: string; at: string; state: string; verified: boolean };
export async function fetchCheckIns(sessionId: string): Promise<CheckIn[]> {
  const list = await rows(supabase.from('geo_attendance_logs').select('id,student_name,registration_number,session_id,check_in_time,attendance_status,is_verified')
    .eq('session_id', sessionId).order('student_name').limit(500));
  return list.map(l => ({ id: String(l.id), name: l.student_name || 'Student', admission: l.registration_number ?? '', session: String(l.session_id),
    at: l.check_in_time ?? '', state: l.attendance_status || 'Pending', verified: l.is_verified === true }));
}
export async function markCheckIns(profile: Profile, ids: string[], present: boolean) {
  const changed = await rows(supabase.from('geo_attendance_logs').update({
    is_verified: present, attendance_status: present ? 'Verified' : 'Absent', verified_by: profile.user_id, verified_by_name: profile.full_name,
    verified_at: new Date().toISOString(), verification_source: 'Lecturer (mobile app)',
  }).in('id', ids).select('id'));
  if (changed.length !== ids.length) throw new UserError(`Only ${changed.length} of ${ids.length} records were changed.`);
}

export type Work = { id: string; assignmentId: string; keyId: string | null; title: string; max: number; student: string; at: string; answers: string[]; file: string; path: string; status: string };
export async function fetchWork(profile: Profile): Promise<Work[]> {
  const assignments = await rows(supabase.from('online_assignments').select('id,title,max_marks,marking_key_id').eq('created_by', profile.user_id).limit(200));
  if (!assignments.length) return [];
  const list = await rows(supabase.from('online_submissions').select('id,assignment_id,student_id,status,submitted_at,answers,file_name,file_path')
    .in('assignment_id', assignments.map(a => a.id)).in('status', ['submitted', 'graded']).eq('result_released', false).order('submitted_at', { ascending: false }).limit(100));
  const names = list.length ? await rows(supabase.from('consolidated_user_profiles_table').select('user_id,full_name,admission_number').in('user_id', [...new Set(list.map(l => l.student_id))])) : [];
  return list.map(l => {
    const a = assignments.find(x => x.id === l.assignment_id)!;
    const who = names.find(n => n.user_id === l.student_id);
    const answers = l.answers && typeof l.answers === 'object' ? Object.values(l.answers).map(v => typeof v === 'string' ? v : JSON.stringify(v)) : [];
    return { id: String(l.id), assignmentId: String(a.id), keyId: a.marking_key_id ?? null, title: a.title, max: Number(a.max_marks) || 0,
      student: who ? [who.full_name, who.admission_number].filter(Boolean).join(' · ') : 'Student', at: l.submitted_at ?? '', answers, file: l.file_name ?? '', path: l.file_path ?? '', status: l.status };
  });
}
export async function grade(w: Work, marks: number, comment: string, release: boolean) {
  check((await supabase.rpc('save_online_submission_grade', {
    p_submission_id: w.id, p_assignment_id: w.assignmentId, p_marking_key_id: w.keyId, p_marks_awarded: marks, p_max_marks: w.max,
    p_percentage: w.max ? Number((marks / w.max * 100).toFixed(2)) : 0, p_confidence: null,
    p_report: { final: marks, max: w.max, rubric_grades: comment.trim() ? [{ comment: comment.trim() }] : [] },
    p_model: null, p_grader_version: 'MANUAL_MOBILE', p_release: release,
  })).error);
  // The student reads the comment from the submission itself, not from the grading report.
  if (comment.trim()) check((await supabase.from('online_submissions').update({ feedback: comment.trim() }).eq('id', w.id)).error);
}

/** A short-lived link to the document a student attached; null when this account may not read it. */
export async function workFileUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from('assignment-submissions').createSignedUrl(path, 600);
  return error ? null : data.signedUrl;
}

// ---------------------------------------------------------------- superadmin
export type Mark = { id: string; institutionId: string; student: string; admission: string; unit: string; program: string; block: string; score: string; grade: string };
export async function fetchPendingMarks(): Promise<Mark[]> {
  const list = await rows(supabase.from('student_marks').select('id,institution_id,student_name,admission_number,subject_name,program,block,final_score,grade,approval_status,published')
    .in('approval_status', ['pending', 'Pending']).order('created_at', { ascending: false }).limit(500));
  return list.filter(m => !m.published).map(m => ({ id: String(m.id), institutionId: String(m.institution_id ?? ''), student: m.student_name ?? '', admission: m.admission_number ?? '',
    unit: m.subject_name ?? '', program: m.program ?? '', block: m.block ?? '', score: String(m.final_score ?? '–'), grade: m.grade ?? '' }));
}
/** Approval only; publishing to students stays a separate step on the web. */
export async function decideMarks(userId: string, list: Mark[], approve: boolean, reason: string) {
  const changed = await rows(supabase.from('student_marks').update({
    approval_status: approve ? 'approved' : 'rejected', approved_by: userId, approved_at: new Date().toISOString(), rejection_reason: approve ? null : reason.trim(),
  }).in('id', list.map(m => m.id)).eq('published', false).select('id'));
  await supabase.rpc('log_marks_security_event', {
    p_action: `superadmin_${approve ? 'approve' : 'reject'}_marks`, p_target_table: 'student_marks', p_target_id: list.length === 1 ? list[0].id : null,
    p_description: `${approve ? 'Approved' : 'Rejected'} ${changed.length} marks in the mobile app.`, p_status: 'success', p_details: { count: changed.length },
  });
  if (changed.length !== list.length) throw new UserError(`Only ${changed.length} of ${list.length} records were changed. Refresh and check the rest.`);
}

export type Event = { at: string; who: string; action: string; module: string; status: string };
export async function fetchAudit(search: string): Promise<Event[]> {
  const list = await rows(supabase.rpc('get_superadmin_audit_events', { p_limit: 60, p_offset: 0, p_action: null, p_search: search.trim() || null }));
  return list.map(e => ({ at: e.event_time, who: e.actor_name || e.actor_email || 'System', action: String(e.action ?? '').replace(/_/g, ' '), module: e.module ?? e.source ?? '', status: e.status ?? '' }));
}
export const today = () => dateKey(Date.now());

// ---------------------------------------------------------------- assignments and resources
export type Assignment = { id: string; title: string; program: string; block: string; due: string; max: number; published: boolean };
export async function fetchAssignments(profile: Profile): Promise<Assignment[]> {
  const list = await rows(supabase.from('online_assignments').select('id,title,program,block,due_at,max_marks,published').eq('created_by', profile.user_id).order('created_at', { ascending: false }).limit(60));
  return list.map(a => ({ id: String(a.id), title: a.title, program: a.program ?? '', block: a.block ?? '', due: a.due_at ?? '', max: Number(a.max_marks) || 0, published: !!a.published }));
}
/** One question per line; a number in square brackets at the end sets its marks. */
export function readQuestions(input: string) {
  return input.split('\n').map(line => line.trim()).filter(Boolean).map((line, i) => {
    const m = line.match(/^(.*?)\s*\[(\d{1,3})\]$/);
    return { question_order: i + 1, question_text: (m ? m[1] : line).replace(/^\d+[.)]\s*/, ''), marks: m ? Number(m[2]) || 1 : 1 };
  });
}
export async function createAssignment(profile: Profile, x: { title: string; unit: Unit; intake: string; type: string; instructions: string; due: Date; questions: string; publish: boolean }) {
  const questions = readQuestions(x.questions);
  const { data, error } = await supabase.from('online_assignments').insert({
    title: x.title.trim(), assignment_type: x.type, unit_code: x.unit.code, unit_name: x.unit.name, program: x.unit.program, intake: x.intake, block: x.unit.block,
    due_at: x.due.toISOString(), max_marks: questions.reduce((n, q) => n + q.marks, 0), max_attempts: 1, instructions: x.instructions.trim() || null,
    allow_document_upload: true, allow_resubmission: false, grading_mode: 'topic_keywords', marking_key_id: null, grading_keywords: [], expected_topics: [],
    grading_guidance: null, created_by: profile.user_id, institution_id: profile.institution_id, published: false,
  }).select('id').single();
  check(error);
  const added = await supabase.from('online_assignment_questions').insert(questions.map(q => ({
    ...q, question_type: 'short_answer', options: null, correct_answer: null, accepted_answers: [], keywords: [], keyword_marks: 0,
    assignment_id: data!.id, institution_id: profile.institution_id,
  })));
  if (added.error) throw new UserError('The assignment was saved as a draft, but its questions were not. Finish it on the web portal.');
  // Published only once its questions are in, so students never open an empty paper.
  if (x.publish) await setAssignmentPublished(String(data!.id), true);
}
export async function setAssignmentPublished(id: string, published: boolean) {
  const changed = await rows(supabase.from('online_assignments').update({ published }).eq('id', id).select('id'));
  if (!changed.length) throw new UserError('The assignment was not changed.');
}

export async function uploadResource(profile: Profile, x: { title: string; description: string; unit: Unit; intake: string; file: { uri: string; name: string; type: string } }) {
  const program = /^nursing/i.test(x.unit.program) ? 'KRCHN' : x.unit.program;
  const safe = x.file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `resources/${program}/${x.intake}/${x.unit.block}/${Date.now()}-${safe}`;
  const bytes = await (await fetch(x.file.uri)).arrayBuffer();
  if (!bytes.byteLength) throw new UserError('That file is empty or could not be read. Choose it again.');
  const store = supabase.storage.from('resources');
  const sent = await store.upload(path, bytes, { upsert: false, contentType: x.file.type });
  if (sent.error) throw new UserError(describeError(sent.error, 'The file was not uploaded. Please try again.'));
  const { error } = await supabase.from('resources').insert({
    institution_id: profile.institution_id, title: x.title.trim(), description: x.description.trim(), category: 'Academic', resource_type: 'material',
    program_type: program, target_program: program, intake: x.intake, block: x.unit.block, block_term: x.unit.block, unit_name: x.unit.name, unit_code: x.unit.code || null,
    file_url: store.getPublicUrl(path).data.publicUrl, file_path: path, file_name: x.file.name, file_size: bytes.byteLength, file_type: x.file.type,
    uploaded_by: profile.user_id, uploaded_by_name: profile.full_name, approval_status: 'approved',
  });
  if (error) { await store.remove([path]); check(error); }
}

// ---------------------------------------------------------------- publishing marks
export async function fetchReadyMarks(): Promise<(Mark & { retake: boolean })[]> {
  const list = await rows(supabase.from('student_marks').select('id,institution_id,student_name,admission_number,subject_name,program,block,final_score,grade,published')
    .eq('approval_status', 'approved').or('published.is.null,published.eq.false').order('subject_name').limit(500));
  const retakes = list.length ? await rows(supabase.from('student_retakes').select('admission_number,subject_name').in('admission_number', [...new Set(list.map(m => m.admission_number))])) : [];
  return list.map(m => ({ id: String(m.id), institutionId: String(m.institution_id ?? ''), student: m.student_name ?? '', admission: m.admission_number ?? '',
    unit: m.subject_name ?? '', program: m.program ?? '', block: m.block ?? '', score: String(m.final_score ?? '–'), grade: m.grade ?? '',
    retake: retakes.some(r => r.admission_number === m.admission_number && r.subject_name === m.subject_name) }));
}
export async function publishMarks(userId: string, list: Mark[]) {
  const changed = await rows(supabase.from('student_marks').update({ published: true, published_at: new Date().toISOString(), published_by: userId })
    .in('id', list.map(m => m.id)).eq('approval_status', 'approved').select('id'));
  await supabase.rpc('log_marks_security_event', {
    p_action: 'superadmin_publish_marks', p_target_table: 'student_marks', p_target_id: list.length === 1 ? list[0].id : null,
    p_description: `Published ${changed.length} marks in the mobile app.`, p_status: 'success', p_details: { count: changed.length },
  });
  if (changed.length !== list.length) throw new UserError(`Only ${changed.length} of ${list.length} were published. Refresh and check the rest.`);
}

// ---------------------------------------------------------------- marks entry
export type SheetRow = { key: string; id: string; studentId: string; admission: string; name: string; scores: Scores; status: string; published: boolean; kind: string };
export async function fetchSheet(profile: Profile, unit: Unit, year: string): Promise<{ rows: SheetRow[]; bands: Band[] }> {
  const [marks, regs, grading] = await Promise.all([
    rows(supabase.from('student_marks').select('id,student_id,admission_number,student_name,cat1_score,cat2_score,exam_score,approval_status,published,assessment_type')
      .eq('institution_id', profile.institution_id).eq('block', unit.block).eq('subject_name', unit.name).eq('academic_year', year)),
    rows(supabase.from('student_unit_registrations').select('student_id,unit_code,unit_name')
      .eq('program', unit.program).eq('block', unit.block).eq('status', 'approved').eq('academic_year', Number(year))),
    rows(supabase.from('institution_grading_structures').select('scheme,bands').eq('institution_id', profile.institution_id)),
  ]);
  const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
  const list: SheetRow[] = marks.map(m => ({ key: String(m.id), id: String(m.id), studentId: m.student_id ?? '', admission: m.admission_number ?? '', name: m.student_name ?? '',
    scores: { cat1: num(m.cat1_score), cat2: num(m.cat2_score), exam: num(m.exam_score) }, status: String(m.approval_status || 'draft').toLowerCase(), published: !!m.published, kind: m.assessment_type ?? '' }));
  // Students with an approved registration but no marks record yet.
  const wanted = regs.filter(r => (unit.code && same(r.unit_code, unit.code)) || same(r.unit_name, unit.name)).map(r => String(r.student_id));
  const missing = [...new Set(wanted)].filter(id => !list.some(x => x.studentId === id));
  if (missing.length) {
    const people = await rows(supabase.from('consolidated_user_profiles_table').select('user_id,admission_number,student_id,full_name').in('user_id', missing));
    for (const p of people) {
      const admission = String(p.admission_number || p.student_id || '');
      if (!admission || /^[0-9a-f]{8}-/i.test(admission) || list.some(x => x.admission === admission)) continue;
      list.push({ key: String(p.user_id), id: '', studentId: String(p.user_id), admission, name: p.full_name ?? 'Unknown', scores: { cat1: null, cat2: null, exam: null }, status: 'draft', published: false, kind: '' });
    }
  }
  const stored = grading.find(g => g.scheme === scheme(unit.program))?.bands;
  return { rows: list.sort((a, b) => a.name.localeCompare(b.name)), bands: Array.isArray(stored) && stored.length ? stored : DEFAULT_BANDS[scheme(unit.program)] };
}

async function logMarks(entry: Row) {
  // The history must never undo a save that already happened.
  await supabase.from('mark_approval_logs').insert({ ...entry, created_at: new Date().toISOString() });
}
export async function saveSheet(profile: Profile, unit: Unit, year: string, kind: Kind, bands: Band[], changed: { row: SheetRow; scores: Scores }[]) {
  let failed = 0;
  const inserts: Row[] = [];
  const now = new Date().toISOString();
  for (const { row, scores } of changed) {
    const final = total(scores, kind);
    const values = { assessment_type: kind, cat1_score: scores.cat1, cat2_score: scores.cat2, exam_score: scores.exam, final_score: final,
      grade: final === null ? null : gradeOf(final, bands), updated_at: now };
    if (!row.id) {
      inserts.push({ ...values, admission_number: row.admission, student_name: row.name, student_id: row.studentId, institution_id: profile.institution_id,
        program: unit.program, block: unit.block, subject_name: unit.name, academic_year: year, approval_status: 'draft', created_at: now });
      continue;
    }
    // A changed mark has to be approved again.
    const reset = row.status === 'approved' || row.status === 'pending';
    const { data, error } = await supabase.from('student_marks').update({ ...values, approval_status: reset ? 'draft' : row.status }).eq('id', row.id).select('id');
    if (error || !data?.length) { failed += 1; continue; }
    if (reset) await logMarks({ block: unit.block, subject: unit.name, academic_year: year, action: 'status_changed', action_by: profile.user_id, action_by_name: profile.full_name,
      admission: row.admission, student_name: row.name, old_status: row.status, new_status: 'draft', reason: 'Marks edited; approval reset to draft' });
  }
  if (inserts.length) {
    const { data, error } = await supabase.from('student_marks').insert(inserts).select('id');
    if (error) failed += inserts.length;
    else failed += inserts.length - (data?.length ?? 0);
  }
  if (failed) throw new UserError(`${changed.length - failed} saved, ${failed} not saved. Refresh and check those students.`);
}
export async function submitSheet(profile: Profile, unit: Unit, year: string, ids: string[]) {
  const moved = await rows(supabase.from('student_marks').update({ approval_status: 'pending', submitted_at: new Date().toISOString(), submitted_by: profile.user_id })
    .in('id', ids).in('approval_status', ['draft', 'rejected']).select('id'));
  if (moved.length) await logMarks({ block: unit.block, subject: unit.name, academic_year: year, action: 'submitted', action_by: profile.user_id, action_by_name: profile.full_name,
    marks_count: moved.length, reason: `Submitted ${moved.length} marks for "${unit.name}" in ${unit.block}` });
  if (moved.length !== ids.length) throw new UserError(`Only ${moved.length} of ${ids.length} were sent. Refresh and check the rest.`);
}
