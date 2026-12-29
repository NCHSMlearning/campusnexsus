import type { Profile } from '../auth/account';
import { supabase } from '../lib/supabase';
import { UserError } from '../lib/errors';
import { studentPeriod } from './actions';
import { fetchAssignments, fetchExams, fetchFinance, fetchMarks, fetchStudent, fetchTimetable } from './api';
import { clearances, Holder } from './fees';
import { dateKey, norm, Row } from './rules';
import { calendar, cardUnits, pastPeriods, eligibleQuestion, Event, letterhead, mine, nckSheet, Question, toQuestion } from './student';

async function rows(query: PromiseLike<{ data: any; error: unknown }>): Promise<Row[]> {
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}
const holderOf = (profile: Profile, student: Row): Holder => ({
  name: student.full_name || profile.full_name, admission: String(student.admission_number || student.student_id || ''),
  program: student.program ?? '', period: studentPeriod(student),
});
async function branding(profile: Profile, name: string) {
  // Only decorates documents, so a refusal must not stop them.
  const [row] = await rows(supabase.from('institutions').select('name,logo_url,primary_color,physical_address,postal_address,county,contact_phone,contact_email,website_url')
    .eq('id', profile.institution_id).limit(1)).catch(() => [] as Row[]);
  return letterhead(row ?? null, name);
}
/** The older `students` table, which hostel and placement records point to. */
async function studentRecordIds(profile: Profile) {
  return (await rows(supabase.from('students').select('id').eq('user_id', profile.user_id).eq('institution_id', profile.institution_id))).map(r => r.id);
}

export async function fetchCalendar(profile: Profile): Promise<Event[]> {
  const student = await fetchStudent(profile);
  const today = dateKey(Date.now());
  // One source that fails must not empty the whole calendar.
  const safe = <T,>(p: Promise<T[]>) => p.catch(() => [] as T[]);
  const [classes, exams, work, events] = await Promise.all([
    fetchTimetable(profile),
    safe(fetchExams(profile)),
    safe(fetchAssignments()),
    safe(rows(supabase.from('calendar_events').select('*').eq('institution_id', profile.institution_id).gte('event_date', today).limit(300))),
  ]);
  const time = (ms: number | null) => ms === null ? '' : new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Nairobi' });
  return calendar([
    ...classes.map(x => ({ id: `c${x.id}`, date: x.date, time: time(x.start), title: x.title, detail: x.venue, kind: 'class' as const })),
    ...exams.filter(e => e.date).map(e => ({ id: `e${e.id}`, date: e.date!, time: time(e.start), title: e.title, detail: 'Examination', kind: 'exam' as const })),
    ...work.filter(a => a.due !== null && a.canSubmit).map(a => ({ id: `a${a.id}`, date: dateKey(a.due!), time: time(a.due), title: a.title, detail: 'Assignment due', kind: 'due' as const })),
    ...events.filter(v => mine(v, student.program ?? '', studentPeriod(student))).map(v => ({
      id: `v${v.id}`, date: String(v.event_date).slice(0, 10), time: String(v.start_time ?? '').slice(0, 5),
      title: v.title || v.event_name || 'Event', detail: v.venue || v.location || v.type || '', kind: 'event' as const,
    })),
  ], today);
}

export async function fetchCards(profile: Profile, institutionName: string) {
  const [student, finance, marks, settings, head] = await Promise.all([
    fetchStudent(profile), fetchFinance(profile), fetchMarks(profile),
    rows(supabase.from('institution_finance_clearance_settings').select('minimum_payment_percentage,exam_card_payment_required,exam_card_minimum_payment_percentage')
      .eq('institution_id', profile.institution_id).limit(1)),
    branding(profile, institutionName),
  ]);
  const registrations = await rows(supabase.from('student_unit_registrations').select('*')
    .eq('student_id', profile.user_id).eq('institution_id', profile.institution_id).order('created_at', { ascending: false }));
  const tvet = /tvet/i.test(String(student.program_type ?? student.program ?? ''));
  const [lecture, exam] = clearances(finance, settings[0] ?? null);
  return { units: cardUnits(registrations, marks, studentPeriod(student), tvet), past: pastPeriods(registrations, studentPeriod(student)), lecture, exam, head, holder: holderOf(profile, student) };
}

export async function fetchReport(profile: Profile, institutionName: string) {
  const [student, marks, head] = await Promise.all([fetchStudent(profile), fetchMarks(profile), branding(profile, institutionName)]);
  return { marks, head, holder: holderOf(profile, student) };
}

export async function fetchNck(profile: Profile) {
  // The database returns only this student's published and approved sheets.
  return (await rows(supabase.from('nck_marks').select('id,assessment_type,scores,score_presence,final_score,grade,status,block,academic_year')
    .eq('student_id', profile.user_id).eq('institution_id', profile.institution_id).eq('published', true).eq('approval_status', 'approved')
    .order('published_at', { ascending: false }))).map(nckSheet);
}

export type Stay = { id: string; hostel: string; room: string; from: string; to: string; active: boolean; fee: number | null };
export async function fetchHostel(profile: Profile): Promise<Stay[]> {
  const ids = await studentRecordIds(profile);
  if (!ids.length) return [];
  const list = await rows(supabase.from('cn_hostel_allocations').select('id,room_id,start_date,end_date,status').in('student_id', ids).order('created_at', { ascending: false }));
  const rooms = list.length ? await rows(supabase.from('cn_hostel_rooms').select('id,hostel_name,block,room_number,fee_per_period').in('id', list.map(a => a.room_id))) : [];
  return list.map(a => {
    const room = rooms.find(r => r.id === a.room_id);
    return {
      id: String(a.id), hostel: room?.hostel_name ?? 'Hostel', room: [room?.block, room?.room_number && `Room ${room.room_number}`].filter(Boolean).join(', '),
      from: a.start_date ?? '', to: a.end_date ?? '', active: norm(a.status) === 'active', fee: room?.fee_per_period == null ? null : Number(room.fee_per_period),
    };
  });
}

export async function fetchPractice(profile: Profile): Promise<Question[]> {
  const student = await fetchStudent(profile);
  const program = String(student.program ?? '').trim().toUpperCase();
  if (!program) throw new UserError('Your programme is missing from your student profile. Contact your institution.');
  const list = await rows(supabase.from('medical_assessments')
    .select('*, unit:units_catalog!medical_assessments_unit_catalog_id_fkey(unit_name,block,term,year)')
    .eq('institution_id', profile.institution_id).eq('curriculum', program === 'KCHN' ? 'KRCHN' : program)
    .eq('is_active', true).eq('is_published', true).eq('status', 'approved').limit(2000));
  const period = studentPeriod(student);
  return list.filter(q => eligibleQuestion(q, student.year_of_study, period)).map(toQuestion).filter((q): q is Question => !!q);
}
export async function savePractice(profile: Profile, unitId: string, unit: string, correct: number, total: number) {
  const { error } = await supabase.from('nurseiq_attempts').insert({
    student_id: profile.user_id, institution_id: profile.institution_id, score: correct, total_questions: total, answered_questions: total,
    accuracy: Math.round((correct / total) * 100), unit_catalog_id: unitId === 'general' ? null : unitId, course_name: unit, completed_at: new Date().toISOString(),
  });
  if (error) throw error;
}
