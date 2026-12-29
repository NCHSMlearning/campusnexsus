/**
 * Academic rules shared with the web portal (js/dashboard.js, js/exams.js, js/resources.js,
 * js/student-finance.js, js/academic-reports.js). Pure functions only: everything here is unit tested.
 */
export type Row = Record<string, any>;

// ---------------------------------------------------------------- text
export const norm = (value: unknown) =>
  String(value ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
const firstNumber = (value: unknown) => {
  const match = String(value ?? '').match(/\d+/);
  return match ? Number(match[0]) : null;
};
const text = (value: unknown) => String(value ?? '').trim();
export const numberOrNull = (value: unknown) =>
  value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);

// ---------------------------------------------------------------- Nairobi time (UTC+3, no daylight saving)
const NAIROBI_MS = 3 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const shifted = (ms: number) => new Date(ms + NAIROBI_MS);

export const dateKey = (ms: number) => shifted(ms).toISOString().slice(0, 10);
export const addDays = (key: string, days: number) =>
  new Date(Date.parse(`${key}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
export const clock = (ms: number) => shifted(ms).toISOString().slice(11, 16);
export const hourOf = (ms: number) => shifted(ms).getUTCHours();
export const toMs = (date: string, time?: string | null) =>
  Date.parse(`${String(date).slice(0, 10)}T${text(time || '00:00').slice(0, 5)}:00+03:00`);

export function dayParts(key: string) {
  const date = new Date(`${key}T00:00:00Z`);
  return {
    weekday: DAYS[date.getUTCDay()], day: date.getUTCDate(),
    month: MONTHS[date.getUTCMonth()], year: date.getUTCFullYear(),
  };
}
export function shortDate(key: string | null | undefined): string {
  if (!key || !/^\d{4}-\d{2}-\d{2}/.test(key)) return 'Date to be confirmed';
  const p = dayParts(key.slice(0, 10));
  return `${p.weekday.slice(0, 3)} ${p.day} ${p.month.slice(0, 3)} ${p.year}`;
}
export function relativeDay(key: string, now: number): string {
  const today = dateKey(now);
  if (key === today) return 'Today';
  if (key === addDays(today, 1)) return 'Tomorrow';
  if (key === addDays(today, -1)) return 'Yesterday';
  const p = dayParts(key);
  return `${p.weekday.slice(0, 3)} ${p.day} ${p.month.slice(0, 3)}`;
}
export function duration(ms: number): string {
  const minutes = Math.max(0, Math.ceil(ms / 60000));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return minutes % 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : `${minutes / 60} h`;
  const days = Math.floor(minutes / 1440);
  return days === 1 ? '1 day' : `${days} days`;
}
export const money = (value: number) =>
  `KSh ${Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;

// ---------------------------------------------------------------- roles
const TEACHING = ['lecturer', 'staff', 'hod', 'head_of_department', 'nursing_hod', 'tvet_hod'];
export const normalizeRole = (value: unknown) => text(value).toLowerCase().replace(/[\s-]+/g, '_');
export const isTeaching = (role: string) => TEACHING.includes(role);
/** Roles the database lets read their institution's fee accounts. */
export const seesFinance = (role: string) => ['finance_officer', 'institution_admin', 'admin', 'director'].includes(role);
export const isSuperadmin = (role: string) => role === 'superadmin' || role === 'super_admin';
export function roleLabel(role: string): string {
  const known: Record<string, string> = {
    hod: 'Head of Department', nursing_hod: 'Head of Department', tvet_hod: 'Head of Department',
    institution_admin: 'Institution Administrator', superadmin: 'Super Administrator', super_admin: 'Super Administrator',
  };
  return known[role] ?? role.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

// ---------------------------------------------------------------- timetable
export type ClassSession = {
  id: string; title: string; type: string; venue: string; lecturer: string; group: string;
  date: string; start: number; end: number; addedAt?: string | null;
};
export type Program = { id: string; program_code?: string | null; program_name?: string | null };

export function sessionMatchesStudent(row: Row, student: Row, programs: Program[] = []): boolean {
  const intake = text(student.intake_year || student.admission_year);
  if (intake && row.intake_year && text(row.intake_year) !== intake) return false;
  const block = student.current_block || student.block || student.current_semester || student.semester;
  if (block && row.block && norm(row.block) !== norm(block)) return false;
  const year = firstNumber(student.year_of_study);
  const rowYear = firstNumber(row.year_of_study);
  if (year && rowYear && year !== rowYear) return false;
  const mine = norm(student.program || student.program_type || student.department);
  if (!mine || !row.programme) return true;
  const program = programs.find(p => p.id === row.programme);
  const labels = program ? [program.program_code, program.program_name] : [row.programme];
  return labels.map(norm).some(label => !!label && (label === mine || (!!program && label.includes(mine))));
}

export function toSession(row: Row): ClassSession | null {
  if (!row.session_date) return null;
  const start = toMs(row.session_date, row.start_time);
  const end = toMs(row.session_date, row.end_time || row.start_time);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  return {
    id: String(row.id), date: String(row.session_date).slice(0, 10), start, end,
    title: text(row.session_title) || text(row.course_name) || 'Scheduled class',
    type: text(row.session_type) || 'Lecture',
    venue: text(row.venue) || 'Venue to be confirmed',
    lecturer: text(row.lecturer_name) || 'Lecturer to be confirmed',
    group: [row.block, row.intake_year && `${row.intake_year} intake`].map(text).filter(Boolean).join(' · '),
    addedAt: row.created_at ? String(row.created_at) : null,
  };
}
export const sortSessions = (rows: (ClassSession | null)[]) =>
  rows.filter((r): r is ClassSession => !!r).sort((a, b) => a.start - b.start);

/** Older institutions publish in `timetables`; reshape those rows to the current entry format. */
export const legacyEntry = (row: Row): Row => ({
  ...row, session_date: row.class_date, programme: row.program, session_title: row.session_name,
  block: row.block || row.semester,
});

export function nextSession(sessions: ClassSession[], now: number) {
  const live = sessions.find(s => s.start <= now && s.end > now);
  const session = live ?? sessions.find(s => s.start > now) ?? null;
  return { session, live: !!live };
}

// ---------------------------------------------------------------- announcements
export function announcementMatches(item: Row, student: Row, now: number): boolean {
  if (item.publish_at && Date.parse(item.publish_at) > now) return false;
  const scope = norm(item.audience_scope || 'cohort');
  if (scope === 'all students') return true;
  const program = student.program || student.department;
  if (!program || norm(item.program) !== norm(program)) return false;
  if (scope === 'programme') return true;
  if (item.intake_year != null && student.intake_year && norm(item.intake_year) !== norm(student.intake_year)) return false;
  const year = student.academic_year || student.current_academic_year || student.year_of_study;
  if (item.academic_year && norm(item.academic_year) !== norm(year)) return false;
  const semester = student.current_semester || student.semester;
  if (item.semester && norm(item.semester) !== norm(semester)) return false;
  const period = norm(item.academic_period || item.target_block);
  const mine = student.current_block || student.block || student.current_term || student.term;
  return !period || ['all', 'general', norm(mine), norm(semester)].filter(Boolean).includes(period);
}

// ---------------------------------------------------------------- resources
export function resourceMatches(row: Row, student: Row): boolean {
  if (!['approved', 'published'].includes(norm(row.approval_status))) return false;
  const program = text(student.program || student.program_type).toUpperCase();
  const targets = [row.program_type, row.target_program].map(v => text(v).toUpperCase()).filter(Boolean);
  if (targets.length && !targets.includes(program)) return false;
  const intake = text(row.intake_year ?? row.intake);
  if (intake && student.intake_year && intake !== text(student.intake_year)) return false;
  if (row.intake_month && student.intake_month && norm(row.intake_month) !== norm(student.intake_month)) return false;
  const year = firstNumber(row.year_of_study);
  const mine = firstNumber(student.year_of_study);
  return !(year && mine && year !== mine);
}

// ---------------------------------------------------------------- marks
export type Mark = {
  id: string; unit: string; period: string; year: string;
  cat1: number | null; cat2: number | null; exam: number | null; total: number | null;
  grade: string; retaken: boolean; publishedAt?: string | null;
};
export const isPublishedMark = (row: Row) => row.published === true && norm(row.approval_status) === 'approved';
export function toMark(row: Row): Mark {
  const retaken = /^(pass|passed|competent)$/i.test(text(row.retake_status)) && !!text(row.retake_grade);
  return {
    id: String(row.id), unit: text(row.subject_name) || 'Unit', period: text(row.block) || 'General',
    year: text(row.academic_year),
    cat1: numberOrNull(row.cat1_score), cat2: numberOrNull(row.cat2_score), exam: numberOrNull(row.exam_score),
    total: retaken ? numberOrNull(row.retake_score) ?? numberOrNull(row.final_score) : numberOrNull(row.final_score),
    grade: text(retaken ? row.retake_grade : row.final_grade || row.grade).toUpperCase(), retaken,
    publishedAt: row.published_at ? String(row.published_at) : null,
  };
}

// ---------------------------------------------------------------- exams
export type Exam = {
  id: string; title: string; unit: string; type: string; date: string | null; start: number | null; end: number | null;
  minutes: number | null; state: 'live' | 'upcoming' | 'past' | 'unscheduled';
  result: 'none' | 'pending' | 'retake' | 'released'; percentage: number | null;
  addedAt?: string | null; outOf?: number; venue?: string; instructions?: string;
};
const RELEASED = ['PASS', 'FAIL', 'RELEASED', 'RESULT_RELEASED', 'COMPLETED'];

export function examResult(exam: Row, grade: Row | undefined, released: string[]): Exam['result'] {
  if (!grade) return 'none';
  const status = text(grade.result_status).toUpperCase().replace(/[\s-]+/g, '_');
  const scored = numberOrNull(grade.marks) !== null || numberOrNull(grade.total_score) !== null;
  if (released.includes(String(grade.id))) return 'released';
  if (status === 'RESET_FOR_RETAKE' && grade.retake_unlocked === true) return 'retake';
  if (grade.released === true || grade.released_at || RELEASED.includes(status)) return 'released';
  if (scored && ['RELEASED', 'COMPLETED'].includes(text(exam.status).toUpperCase())) return 'released';
  return 'pending';
}

export function toExam(row: Row, grades: Row[], released: string[], now: number): Exam {
  const start = row.exam_date ? toMs(row.exam_date, row.exam_start_time) : null;
  // Without a start time the exam is only known to the day, so it stays current until that day ends.
  const end = start === null ? null
    : row.exam_start_time ? start + (Number(row.duration_minutes) || 40) * 60000 : start + DAY_MS;
  const grade = grades.find(g => String(g.exam_id) === String(row.id));
  const result = examResult(row, grade, released);
  const outOf = numberOrNull(row.total_marks) ?? numberOrNull(row.marks_out_of) ?? 100;
  const score = numberOrNull(grade?.total_score) ?? numberOrNull(grade?.marks);
  const percentage = numberOrNull(grade?.percentage) ?? (score !== null && outOf > 0 ? (score / outOf) * 100 : null);
  return {
    id: String(row.id), title: text(row.exam_name) || text(row.title) || 'Examination',
    unit: text(row.course_name) || text(row.course_code), type: text(row.exam_type) || 'Exam',
    date: row.exam_date ? String(row.exam_date).slice(0, 10) : null,
    start: row.exam_start_time ? start : null, end, minutes: numberOrNull(row.duration_minutes),
    state: start === null || end === null ? 'unscheduled'
      : end <= now ? 'past' : row.exam_start_time && start <= now ? 'live' : 'upcoming',
    result, addedAt: row.created_at ? String(row.created_at) : null,
    outOf, venue: text(row.venue), instructions: text(row.instructions) || text(row.description),
    // A score never leaves this function before the institution has released it.
    percentage: result === 'released' && percentage !== null ? Math.round(percentage) : null,
  };
}

// ---------------------------------------------------------------- finance
export type Payment = { id: string; amount: number; date: string | null; method: string; reference: string; receipt: string; period: string; status: 'paid' | 'pending' | 'failed' };
export type Finance = { hasAccount: boolean; due: number; paid: number; outstanding: number; progress: number; payments: Payment[] };

export function toFinance(account: Row | null, rows: Row[]): Finance {
  const payments = rows.map((p): Payment => {
    const status = norm(p.status);
    return {
      id: String(p.id), amount: Number(p.amount) || 0, date: text(p.payment_date || p.created_at).slice(0, 10) || null,
      method: text(p.payment_method) || 'Payment', reference: text(p.reference_number),
      receipt: text(p.receipt_number), period: text(p.period),
      status: ['completed', 'paid', 'success', 'successful'].includes(status) ? 'paid'
        : ['failed', 'cancelled', 'canceled', 'rejected', 'reversed'].includes(status) ? 'failed' : 'pending',
    };
  });
  const settled = payments.filter(p => p.status === 'paid').reduce((sum, p) => sum + p.amount, 0);
  const due = Number(account?.total_fees_due ?? account?.total_due) || 0;
  const paid = account ? Number(account.total_paid) || 0 : settled;
  const balance = numberOrNull(account?.balance ?? account?.outstanding);
  return {
    hasAccount: !!account, due, paid, outstanding: Math.max(balance ?? due - paid, 0),
    progress: due > 0 ? Math.min(paid / due, 1) : 0, payments,
  };
}

// ---------------------------------------------------------------- assignments
export type Assignment = {
  id: string; title: string; unit: string; instructions: string; type: string; due: number | null;
  questions: Question[]; maxMarks: number | null; allowUpload: boolean;
  /** The server accepts work now: before the deadline, and with an attempt left if some was already sent. */
  canSubmit: boolean;
  state: 'open' | 'overdue' | 'submitted' | 'released'; score: number | null; feedback: string;
  createdAt?: string | null; submittedAt?: string | null; markedAt?: string | null; fileName?: string; submissionId?: string | null; canReplace?: boolean;
};
export type Question = { id: string; text: string; marks: number | null; choices: string[] };
export function toQuestion(q: Row): Question {
  const listed = (Array.isArray(q.options) ? q.options : []).map((o: any) => text(typeof o === 'object' && o ? o.value : o)).filter(Boolean);
  return {
    id: String(q.id), text: text(q.question_text) || 'Question', marks: numberOrNull(q.marks),
    choices: q.question_type === 'true_false' ? ['True', 'False'] : q.question_type === 'mcq' ? listed : [],
  };
}
export function toAssignments(feed: Row, now: number): Assignment[] {
  const submissions: Row[] = feed?.submissions ?? [];
  return (feed?.assignments ?? []).map((a: Row): Assignment => {
    const mine = submissions.filter(s => s.assignment_id === a.id)
      .sort((x, y) => (Number(y.attempt_number) || 0) - (Number(x.attempt_number) || 0));
    const result = mine.find(s => s.result_released === true);
    const due = a.due_at ? Date.parse(a.due_at) : null;
    return {
      id: String(a.id), title: text(a.title) || 'Assignment', unit: text(a.unit_name) || text(a.unit_code),
      instructions: text(a.instructions), type: text(a.assignment_type).replace(/_/g, ' '), due,
      questions: (a.questions ?? []).map(toQuestion), allowUpload: a.allow_document_upload === true,
      canSubmit: !result && !(due !== null && due < now)
        && (!mine.length || (a.allow_resubmission === true && mine.length < (Number(a.max_attempts) || 1))),
      maxMarks: numberOrNull(result?.max_marks) ?? numberOrNull(a.max_marks),
      state: result ? 'released' : mine.length ? 'submitted' : due !== null && due < now ? 'overdue' : 'open',
      score: result ? numberOrNull(result.marks_obtained) : null, feedback: result ? text(result.feedback) : '',
      createdAt: a.created_at ? String(a.created_at) : null, submittedAt: mine[0]?.submitted_at ? String(mine[0].submitted_at) : null,
      markedAt: result?.released_at ? String(result.released_at) : null, fileName: text(mine[0]?.file_name), submissionId: mine[0]?.id ? String(mine[0].id) : null,
      // Work already sent can be replaced until the deadline, as long as the lecturer has not marked it.
      canReplace: !!mine.length && !result && !['graded', 'released'].includes(norm(mine[0]?.status)) && !(due !== null && due < now),
    };
  });
}

// ---------------------------------------------------------------- attendance
export type Attendance = { id: string; title: string; place: string; at: number; status: 'present' | 'pending' | 'absent' };
export function toAttendance(row: Row): Attendance {
  const status = norm(row.attendance_status || row.status);
  return {
    id: String(row.id), title: text(row.unit_name) || text(row.target_name) || text(row.session_type) || 'Class',
    place: text(row.location_friendly_name) || text(row.target_name) || text(row.location_name),
    at: Date.parse(row.check_in_time),
    status: status === 'absent' ? 'absent' : row.is_verified === true || status === 'present' || status === 'verified' ? 'present' : 'pending',
  };
}
