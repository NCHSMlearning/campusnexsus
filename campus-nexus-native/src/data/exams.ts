/** Exam rules copied from the website's exam pages. Pure, unit tested. */
export const EXAM_TYPES: [string, string][] = [['EXAM', 'Main / Final'], ['END_TERM', 'End of term'], ['CAT_1', 'CAT 1'], ['CAT_2', 'CAT 2'], ['CAT', 'Other CAT'],
  ['SUPPLEMENTARY', 'Supplementary'], ['OSCE', 'OSCE'], ['PRACTICAL', 'Practical'], ['ASSIGNMENT', 'Assignment'], ['QUIZ', 'Quiz']];
export const STATUSES = ['Draft', 'Upcoming', 'InProgress', 'Completed', 'published'];
export const dbStatus = (s: string) => ({ Upcoming: 'upcoming', InProgress: 'inprogress', Completed: 'completed', published: 'published', Draft: 'draft' } as Record<string, string>)[s] ?? s.toLowerCase();
export const BASES = ['ordinary', 'consolidated', 'supplementary', 'special'];
export const isMain = (type: string) => ['EXAM', 'END_TERM'].includes(type.toUpperCase());

export type ExamForm = {
  title: string; type: string; status: string; basis: string; outOf: string; passPercent: string; minFee: string; duration: string;
  date: string; time: string; deadline: string; link: string; venue: string; program: string; intake: string; month: string; block: string;
};
export const EMPTY_EXAM: ExamForm = { title: '', type: '', status: 'Upcoming', basis: 'ordinary', outOf: '100', passPercent: '50', minFee: '0', duration: '120',
  date: '', time: '', deadline: '', link: '', venue: '', program: '', intake: '', month: '', block: '' };
const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(`${v}T12:00:00Z`));
export function examProblem(f: ExamForm): string | null {
  const missing = [!f.title.trim() && 'title', !f.type && 'type', !f.program && 'programme', !f.intake && 'intake year', !f.block && 'block or term',
    !isDate(f.date) && 'date (YYYY-MM-DD)', !/^([01]\d|2[0-3]):[0-5]\d$/.test(f.time) && 'start time (HH:MM)'].filter(Boolean);
  if (missing.length) return `Still needed: ${missing.join(', ')}.`;
  if (!(Number(f.duration) > 0)) return 'Duration must be greater than 0.';
  if (!(Number(f.outOf) > 0)) return 'Marks out of must be greater than 0.';
  const pass = Number(f.passPercent);
  if (!(pass >= 0 && pass <= 100)) return 'Pass mark (%) must be between 0 and 100.';
  if (f.deadline && !isDate(f.deadline)) return 'Write the marks deadline as YYYY-MM-DD, or leave it empty.';
  if (f.link.trim() && !/^https?:\/\/\S+$/i.test(f.link.trim())) return 'The exam link must begin with https://';
  return null;
}
/** The columns both creating and editing write, as the website does. */
export function examRow(f: ExamForm, course: { id: string; code: string; name: string } | undefined) {
  const start = new Date(`${f.date}T${f.time}:00+03:00`);
  const outOf = Number(f.outOf), duration = parseInt(f.duration, 10), link = f.link.trim() || null, venue = f.venue.trim();
  return {
    title: f.title.trim(), exam_name: f.title.trim(), exam_type: f.type, is_main_exam: isMain(f.type), exam_basis: f.basis,
    exam_date: f.date, exam_start_time: f.time, start_time: start.toISOString(), end_time: new Date(start.getTime() + duration * 60000).toISOString(),
    marks_entry_deadline: f.deadline || null, duration_minutes: duration, target_program: f.program, program_type: f.program, block: f.block, block_term: f.block,
    intake_year: parseInt(f.intake, 10) || null, intake_month: f.month || null,
    course_id: course && /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(course.id) ? course.id : null, course_code: course?.code || null, course_name: course?.name || null,
    marks_out_of: outOf, total_marks: outOf, MARKS: String(outOf), pass_mark: Math.round(outOf * Number(f.passPercent)) / 100,
    min_fee_balance: Number(f.minFee) || 0, online_link: link, exam_link: link, description: venue ? `Venue: ${venue}` : null, status: dbStatus(f.status),
  };
}

export type Question = {
  question_text: string; question_type: string; marks: number; option_a: string; option_b: string; option_c: string; option_d: string;
  correct_answer: string; marking_key: string;
};
export const KINDS: [string, string][] = [['mcq', 'Multiple choice'], ['short_answer', 'Short answer'], ['essay', 'Essay'], ['fill_blank', 'Fill in the blank']];
export function questionProblem(q: Question): string | null {
  if (!q.question_text.trim()) return 'Enter a question.';
  if (!Number.isInteger(q.marks) || q.marks < 1) return 'Marks must be a whole number of at least 1.';
  if (q.question_type === 'mcq') {
    if (![q.option_a, q.option_b, q.option_c, q.option_d].every(o => o.trim())) return 'Multiple choice needs options A to D.';
    if (!['A', 'B', 'C', 'D'].includes(q.correct_answer.toUpperCase())) return 'The correct answer must be A, B, C or D.';
  } else if (!q.marking_key.trim()) return 'Add a marking key for written questions.';
  return null;
}
/** Numbered questions pasted from a document, read the way the website reads them. */
export function parsePaper(source: string): (Question & { problem: string | null })[] {
  const start = /^\s*(?:Q(?:uestion)?\s*)?\d{1,3}\s*[).:-]\s+/i;
  const parts: string[] = [];
  let current: string[] = [];
  for (const line of source.replace(/\r\n?/g, '\n').split('\n')) {
    if (start.test(line) && current.some(x => x.trim())) { parts.push(current.join('\n')); current = []; }
    current.push(line);
  }
  parts.push(current.join('\n'));
  const out: (Question & { problem: string | null })[] = [];
  for (const part of parts) {
    const stem: string[] = [], options: Record<string, string> = {}, key: string[] = [];
    let answer = '', marks = 1, inKey = false, declared = '';
    part.split('\n').map(x => x.trim()).filter(Boolean).forEach((line, index) => {
      const option = line.match(/^([A-D])\s*[).:-]\s*(.*)$/i);
      const ans = line.match(/^(?:correct\s*)?answer\s*[:=-]\s*(.*)$/i);
      const scheme = line.match(/^(?:marking\s*(?:key|scheme)|marking\s*guide|rubric|expected\s*answer|model\s*answer)\s*[:=-]?\s*(.*)$/i);
      const mark = line.match(/^\[?\s*(\d+)\s*(?:marks?|pts?)\s*\]?$/i);
      const inline = line.match(/\((\d+)\s*(?:marks?|pts?)\)/i);
      const type = line.match(/^(?:type|question\s*type)\s*[:=-]\s*(mcq|multiple\s*choice|short\s*answer|essay|long\s*answer|written)\s*$/i);
      if (scheme) { inKey = true; if (scheme[1]) key.push(scheme[1]); }
      else if (inKey) key.push(line);
      else if (option) options[option[1].toUpperCase()] = option[2].trim();
      else if (ans) answer = ans[1].trim();
      else if (mark) marks = Number(mark[1]);
      else if (type) declared = type[1].toLowerCase().replace(/\s+/g, '_');
      else {
        let clean = index === 0 ? line.replace(/^(?:Q(?:uestion)?\s*)?\d{1,3}\s*[).:-]\s*/i, '') : line;
        if (inline) { marks = Number(inline[1]); clean = clean.replace(inline[0], '').trim(); }
        if (clean) stem.push(clean);
      }
    });
    const text = stem.join(' ').trim();
    if (!text) continue;
    const mcq = !!(options.A || options.B || options.C || options.D) || /^[A-D]$/i.test(answer);
    const kind = ['essay', 'long_answer', 'written'].includes(declared) ? 'essay' : declared === 'short_answer' ? 'short_answer' : mcq ? 'mcq' : key.length ? 'essay' : 'short_answer';
    const q: Question = { question_text: text, question_type: kind, marks: Math.max(1, Math.round(marks || 1)), option_a: options.A ?? '', option_b: options.B ?? '',
      option_c: options.C ?? '', option_d: options.D ?? '', correct_answer: kind === 'mcq' ? answer.toUpperCase() : '', marking_key: key.join('\n').trim() };
    out.push({ ...q, problem: questionProblem(q) });
  }
  return out;
}
