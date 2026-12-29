/** Lecturer exams and CATs: the same records, fields and statuses as the website. */
import { supabase } from '../lib/supabase';
import { describeError, UserError } from '../lib/errors';
import type { Profile } from '../auth/account';
import { ExamForm, examRow, Question } from './exams';

type Row = Record<string, any>;
function check(error: any) {
  if (!error) return;
  if (error.code === 'P0001') throw new UserError(error.message);
  if (error.code === '42501') throw new UserError('Your account is not allowed to do this.');
  throw new UserError(describeError(error, 'That did not work. Please try again.'));
}
async function rows(query: PromiseLike<{ data: any; error: any }>): Promise<Row[]> {
  const { data, error } = await query;
  check(error);
  return data ?? [];
}

export type Exam = { id: number; title: string; mine: boolean; status: string; approval: string; session: string; open: boolean; raw: Row };
export async function fetchExams(profile: Profile): Promise<Exam[]> {
  let query = supabase.from('exams').select('*').eq('institution_id', profile.institution_id).order('exam_date', { ascending: false }).limit(200);
  if (profile.program) query = query.eq('target_program', profile.program);
  const list = await rows(query);
  const sessions = list.map(x => x.attendance_session_id).filter(Boolean);
  const live = sessions.length ? await rows(supabase.from('scheduled_sessions').select('id,is_active,status').in('id', sessions)) : [];
  return list.map(x => {
    const s = live.find(v => v.id === x.attendance_session_id);
    return { id: x.id, title: x.title || x.exam_name || 'Assessment', mine: String(x.created_by ?? '') === profile.user_id, status: String(x.status ?? 'draft').toLowerCase(),
      approval: String(x.approval_status ?? 'pending').toLowerCase(), session: x.attendance_session_id ?? '', open: !!(s?.is_active && s.status === 'active'), raw: x };
  });
}
export type Course = { id: string; code: string; name: string; program: string };
export async function fetchCatalogue(profile: Profile): Promise<Course[]> {
  return (await rows(supabase.from('units_catalog').select('*').eq('institution_id', profile.institution_id).eq('status', 'active').order('unit_name')))
    .map(u => ({ id: String(u.id), code: u.unit_code ?? '', name: u.unit_name ?? '', program: u.program ?? u.program_code ?? '' }));
}
export async function saveExam(profile: Profile, form: ExamForm, course: Course | undefined, id?: number) {
  const row: Row = { ...examRow(form, course), updated_at: new Date().toISOString() };
  if (id) {
    // Keep the course already on the exam unless another was picked.
    if (!course) for (const key of ['course_id', 'course_code', 'course_name']) delete row[key];
    const changed = await rows(supabase.from('exams').update(row).eq('id', id).eq('created_by', profile.user_id).select('id'));
    if (!changed.length) throw new UserError('The assessment was not changed. You can only edit your own.');
    return;
  }
  check((await supabase.from('exams').insert({ ...row, assigned_classes: [], created_by: profile.user_id, institution_id: profile.institution_id,
    approval_status: 'pending', is_active: true, is_published: false, created_at: row.updated_at })).error);
}
export const canDelete = (x: Exam) => x.mine && x.status !== 'published' && x.approval !== 'approved';
export async function deleteExam(profile: Profile, id: number) {
  const gone = await rows(supabase.from('exams').delete().eq('id', id).eq('created_by', profile.user_id).select('id'));
  if (!gone.length) throw new UserError('Only your own assessments that are not published or approved can be deleted.');
}
export async function setAttendance(profile: Profile, session: string, open: boolean) {
  const now = new Date().toISOString();
  const changed = await rows(supabase.from('scheduled_sessions')
    .update(open ? { status: 'active', is_active: true, opened_at: now, closed_at: null, opened_by: profile.user_id } : { status: 'closed', is_active: false, closed_at: now })
    .eq('id', session).eq('created_by', profile.user_id).select('id'));
  if (!changed.length) throw new UserError('Exam attendance was not changed.');
}

export type Saved = Question & { id: string; number: number; status: string; rejected: string };
export async function fetchQuestions(profile: Profile, examId: number): Promise<Saved[]> {
  return (await rows(supabase.from('exam_questions').select('*').eq('exam_id', examId).eq('lecturer_id', profile.user_id).order('question_number'))).map(q => ({
    id: q.id, number: q.question_number, status: q.status ?? 'pending', rejected: q.rejection_reason ?? '', question_text: q.question_text ?? '', question_type: q.question_type ?? 'short_answer',
    marks: Number(q.marks) || 1, option_a: q.option_a ?? '', option_b: q.option_b ?? '', option_c: q.option_c ?? '', option_d: q.option_d ?? '',
    correct_answer: String(q.correct_answer ?? '').trim(), marking_key: q.marking_key ?? '',
  }));
}
const columns = (q: Question) => ({
  question_text: q.question_text.trim(), question_type: q.question_type, marks: q.marks, option_a: q.option_a, option_b: q.option_b, option_c: q.option_c, option_d: q.option_d,
  correct_answer: q.correct_answer.toUpperCase(), marking_key: q.marking_key.trim() || null,
});
/** New questions go to the institution for review, as on the website. */
export async function addQuestions(profile: Profile, examId: number, list: Question[]) {
  const last = await rows(supabase.from('exam_questions').select('question_number').eq('exam_id', examId).order('question_number', { ascending: false }).limit(1));
  const next = Number(last[0]?.question_number ?? 0) + 1;
  check((await supabase.from('exam_questions').insert(list.map((q, i) => ({ ...columns(q), exam_id: examId, question_number: next + i, status: 'pending', created_by: profile.user_id, lecturer_id: profile.user_id })))).error);
}
export async function updateQuestion(profile: Profile, examId: number, id: string, q: Question) {
  const changed = await rows(supabase.from('exam_questions').update({ ...columns(q), status: 'pending', rejection_reason: null, submitted_at: new Date().toISOString(),
    approved_at: null, approved_by: null, rejected_at: null, rejected_by: null }).eq('id', id).eq('exam_id', examId).eq('lecturer_id', profile.user_id).select('id'));
  if (!changed.length) throw new UserError('The question was not changed.');
}
export async function deleteQuestion(profile: Profile, examId: number, id: string) {
  const gone = await rows(supabase.from('exam_questions').delete().eq('id', id).eq('exam_id', examId).eq('lecturer_id', profile.user_id).select('id'));
  if (!gone.length) throw new UserError('The question was not deleted.');
}

// ---------------------------------------------------------------- marking
const SUMMARY = '00000000-0000-0000-0000-000000000000';
export type Sitting = { student: string; attempt: string; name: string; score: string; state: string };
export async function fetchSittings(examId: number): Promise<Sitting[]> {
  const list = await rows(supabase.from('exam_grades').select('student_id,attempt_id,question_id,total_score,result_status,updated_at')
    .eq('exam_id', examId).not('attempt_id', 'is', null).order('updated_at', { ascending: false }).limit(5000));
  // The newest attempt of each student.
  const latest = new Map<string, Row>();
  for (const g of list) {
    const found = latest.get(g.student_id);
    if (!found) latest.set(g.student_id, { ...g });
    else if (g.question_id === SUMMARY && g.attempt_id === found.attempt_id) Object.assign(found, { total_score: g.total_score, result_status: g.result_status });
  }
  const names = latest.size ? await rows(supabase.from('consolidated_user_profiles_table').select('user_id,full_name,admission_number').in('user_id', [...latest.keys()])) : [];
  return [...latest.values()].map(g => {
    const who = names.find(n => n.user_id === g.student_id);
    return { student: g.student_id, attempt: g.attempt_id, name: who ? [who.full_name, who.admission_number].filter(Boolean).join(' · ') : 'Student',
      score: g.total_score === null || g.total_score === undefined ? '' : String(g.total_score), state: String(g.result_status ?? '').replace(/_/g, ' ').toLowerCase() };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
export type Written = { id: string; number: number; text: string; max: number; key: string; response: string; mark: number; answered: boolean };
const WRITTEN = ['short_answer', 'essay', 'long_answer', 'written', 'text', 'fill_blank'];
export async function fetchScript(examId: number, s: Sitting): Promise<Written[]> {
  const [questions, answers] = await Promise.all([
    rows(supabase.from('exam_questions').select('id,question_number,question_text,question_type,marks,marking_key').eq('exam_id', examId).order('question_number')),
    rows(supabase.from('exam_grades').select('question_id,marks,selected_answer').eq('exam_id', examId).eq('student_id', s.student).eq('attempt_id', s.attempt).neq('question_id', SUMMARY)),
  ]);
  return questions.filter(q => WRITTEN.includes(String(q.question_type).toLowerCase())).map(q => {
    const a = answers.find(x => x.question_id === q.id);
    const response = String(a?.selected_answer ?? '');
    return { id: q.id, number: q.question_number, text: q.question_text, max: Number(q.marks) || 0, key: q.marking_key ?? '', response, mark: Number(a?.marks ?? 0), answered: !!a && !!response.trim() };
  });
}
export async function saveScript(profile: Profile, examId: number, s: Sitting, marks: Record<string, number>): Promise<string> {
  const { data, error } = await supabase.rpc('grade_subjective_exam_attempt', { p_student_id: s.student, p_exam_id: examId, p_attempt_id: s.attempt, p_marks: marks, p_feedback: {} });
  check(error);
  await supabase.from('exam_proctoring_logs').insert({ student_id: s.student, exam_id: examId, event_type: 'written_answer_marks_saved',
    details: JSON.stringify({ attempt_id: s.attempt, lecturer_id: profile.user_id, marks }), severity: 'info', timestamp: new Date().toISOString() });
  return `Saved: ${data?.totalScore ?? '?'}/${data?.totalMarks ?? '?'}. ${data?.pendingQuestions ?? 0} still to mark. Results stay unpublished.`;
}
