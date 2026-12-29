/** Pure rules for the student calendar, cards, report, clinical scores and revision. Unit tested. */
import { letterhead, type Holder, type Letterhead } from './fees.ts';
import { norm, numberOrNull, type Mark, type Row } from './rules.ts';

export { letterhead };
const key = (v: unknown) => norm(v).replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');

// ---------------------------------------------------------------- calendar
export type Event = { id: string; date: string; time: string; title: string; detail: string; kind: 'class' | 'exam' | 'due' | 'event' };
/** Upcoming dates only, oldest first. */
export function calendar(events: Event[], today: string): Event[] {
  return events.filter(e => e.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
}
export const mine = (row: Row, program: string, period: string) => {
  const p = key(row.target_program), b = key(row.target_block);
  return (!p || p === 'general' || p === 'all' || p === key(program)) && (!b || b === key(period));
};

// ---------------------------------------------------------------- exam and lecture cards
export type CardUnit = { code: string; name: string; type: string; status: 'approved' | 'pending'; passed: boolean };
const PASS = ['PASS', 'PASSED', 'CREDIT', 'DISTINCTION', 'COMPETENT', 'SATISFACTORY', 'PROFICIENT', 'MASTERY'];
export function passedMark(mark: Mark | undefined, tvet: boolean): boolean {
  if (!mark) return false;
  if (PASS.includes(mark.grade)) return true;
  if (['FAIL', 'FAILED', 'NOT YET COMPETENT', 'NYC'].includes(mark.grade)) return false;
  return mark.total !== null && mark.total >= (tvet ? 50 : 60);
}
/** Registrations for the current period, with units already passed marked so they are left off the exam card. */
export function cardUnits(registrations: Row[], marks: Mark[], period: string, tvet: boolean): CardUnit[] {
  const now = key(period);
  return registrations.filter(u => {
    const p = key(u.block || u.semester || u.term || u.academic_period);
    return ['approved', 'pending'].includes(norm(u.status)) && (!now || !p || p === now);
  }).map(u => {
    const name = String(u.unit_name || u.subject_name || 'Unit');
    const code = String(u.unit_code || u.course_code || '');
    return {
      code, name, type: String(u.reg_type || 'Normal'), status: norm(u.status) as CardUnit['status'],
      passed: passedMark(marks.find(m => key(m.unit) === key(name)), tvet),
    };
  });
}

/** Approved units of earlier periods, newest first, so that old cards can still be printed. */
export function pastPeriods(registrations: Row[], period: string): { period: string; units: CardUnit[] }[] {
  const now = key(period);
  const groups = new Map<string, CardUnit[]>();
  for (const u of registrations) {
    const name = String(u.block || u.semester || u.term || u.academic_period || '').trim();
    if (!name || !now || key(name) === now || norm(u.status) !== 'approved') continue;
    groups.set(name, [...(groups.get(name) ?? []), {
      code: String(u.unit_code || u.course_code || ''), name: String(u.unit_name || u.subject_name || 'Unit'),
      type: String(u.reg_type || 'Normal'), status: 'approved', passed: false,
    }]);
  }
  return [...groups.entries()].map(([p, units]) => ({ period: p, units })).sort((a, b) => b.period.localeCompare(a.period, undefined, { numeric: true }));
}

// ---------------------------------------------------------------- clinical scores (NCK)
export type NckSheet = { id: string; title: string; block: string; final: number | null; grade: string; scores: [string, number][] };
export function nckSheet(r: Row): NckSheet {
  let raw: unknown = r.scores;
  if (typeof raw === 'string') { try { raw = JSON.parse(raw); } catch { raw = null; } }
  const all = raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.entries(raw as Row) : [];
  // Zeros are placeholders unless the sheet says the score was really entered.
  const present = Array.isArray(r.score_presence) ? new Set(r.score_presence) : null;
  const scores = all.filter(([k, v]) => present ? present.has(k) : v !== null && v !== '' && Number(v) !== 0)
    .map(([k, v]) => [k, Number(v)] as [string, number]).filter(([, v]) => Number.isFinite(v));
  return {
    id: String(r.id), title: String(r.assessment_type || '').toUpperCase() === 'XY_FORMS' ? 'XY forms' : 'Clinical assessment',
    block: [r.block, r.academic_year && `Intake ${r.academic_year}`].filter(Boolean).join(' · '),
    final: numberOrNull(r.final_score), grade: String(r.grade || r.status || ''), scores,
  };
}

// ---------------------------------------------------------------- revision practice
export type Question = { id: string; unitId: string; unit: string; text: string; options: string[]; answer: number; explanation: string };
const LETTERS = ['a', 'b', 'c', 'd', 'e'];
/** A question is usable only when its stored answer points at exactly one of its options. */
export function toQuestion(r: Row): Question | null {
  const raw = LETTERS.map(l => String(r[`option_${l}`] ?? ''));
  const answer = String(r.correct_answer ?? '');
  const options = raw.filter(o => o.trim());
  let index = options.findIndex(o => o === answer);
  if (index < 0) index = options.findIndex(o => norm(o) === norm(answer));
  if (index < 0 && /^[a-e]$/i.test(answer.trim())) index = options.indexOf(raw[LETTERS.indexOf(answer.trim().toLowerCase())]);
  if (index < 0 || options.length < 2 || !String(r.question_text ?? '').trim()) return null;
  return {
    id: String(r.id), unitId: String(r.unit_catalog_id ?? 'general'), unit: String(r.unit_name || r.unit?.unit_name || 'Other questions'),
    text: String(r.question_text), options, answer: index, explanation: String(r.explanation ?? ''),
  };
}
/** The portal's rule: completed years in full, the current year up to the current period, never ahead. */
export function eligibleQuestion(r: Row, studentYear: unknown, period: string): boolean {
  const year = Number(String(studentYear ?? '').match(/\d+/)?.[0]) || null;
  const unitYear = numberOrNull(r.unit?.year);
  const unitPeriod = String(r.unit?.block || r.unit?.term || '').trim();
  const ordinal = (v: string) => Number(v.match(/\d+/)?.[0]) || null;
  const current = ordinal(period), unit = ordinal(unitPeriod);
  if (year && unitYear !== null) {
    if (unitYear !== year) return unitYear < year;
    if (current !== null && unit !== null) return unit <= current;
    return !unitPeriod || key(unitPeriod) === key(period);
  }
  if (current !== null && unit !== null) return unit <= current;
  return !unitPeriod || !period || key(unitPeriod) === key(period);
}
export function shuffle<T>(list: T[], random = Math.random): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

// ---------------------------------------------------------------- documents
export const byPeriod = (marks: Mark[]) => {
  const groups = new Map<string, Mark[]>();
  for (const m of marks) { const k = [m.year, m.period].filter(Boolean).join(' · '); groups.set(k, [...(groups.get(k) ?? []), m]); }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
    .map(([title, list]) => {
      const scored = list.filter(m => m.total !== null);
      return { title, list, mean: scored.length ? scored.reduce((s, m) => s + m.total!, 0) / scored.length : null };
    });
};
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);
function page(title: string, head: Letterhead, holder: Holder, body: string) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{margin:14mm}body{font-family:Helvetica,Arial,sans-serif;color:#1b2738;font-size:12.5px;line-height:1.45}
header{display:flex;gap:14px;align-items:center;border-bottom:3px solid ${head.color};padding-bottom:10px}header img{width:60px;height:60px;object-fit:contain}
h1{font-size:19px;margin:0;color:${head.color}}h2{font-size:15px;margin:18px 0 8px}h3{font-size:13px;margin:16px 0 4px}small{color:#5a6a7e}
table{width:100%;border-collapse:collapse}td,th{padding:6px;border-bottom:1px solid #dfe5ec;text-align:left}footer{margin-top:28px}</style></head><body>
<header>${head.logo ? `<img src="${esc(head.logo)}">` : ''}<div><h1>${esc(head.name)}</h1><small>${esc(head.address)}<br>${esc(head.contact)}</small></div></header>
<h2>${esc(title)}</h2><p><b>${esc(holder.name)}</b><br>Admission number: ${esc(holder.admission || '-')}<br>Programme: ${esc(holder.program || '-')}<br>Current period: ${esc(holder.period || '-')}</p>${body}</body></html>`;
}
export function cardHtml(kind: 'Exam card' | 'Lecture card', units: CardUnit[], head: Letterhead, holder: Holder, today: string, pastPeriod = '') {
  return page(pastPeriod ? `${kind}, ${pastPeriod}` : kind, head, holder, `<table><tr><th>Code</th><th>Unit</th><th>Registration</th>${kind === 'Exam card' ? '<th>Invigilator signature</th>' : ''}</tr>${
    units.map(u => `<tr><td>${esc(u.code)}</td><td>${esc(u.name)}</td><td>${esc(u.type)}</td>${kind === 'Exam card' ? '<td></td>' : ''}</tr>`).join('')
  }</table><footer><small>Approved registrations only. Printed from Campus Nexus on ${esc(today)}. ${pastPeriod ? 'A record of an earlier period, not valid for entry.' : 'Valid for the current period.'}</small></footer>`);
}
export function reportHtml(marks: Mark[], head: Letterhead, holder: Holder, today: string) {
  const score = (v: number | null) => v === null ? '-' : String(v);
  return page(`Academic report, ${today}`, head, holder, byPeriod(marks).map(g => `<h3>${esc(g.title)}${g.mean === null ? '' : ` (mean ${g.mean.toFixed(1)}%)`}</h3><table><tr><th>Unit</th><th>CAT 1</th><th>CAT 2</th><th>Exam</th><th>Total</th><th>Grade</th></tr>${
    g.list.map(m => `<tr><td>${esc(m.unit)}${m.retaken ? ' (retake)' : ''}</td><td>${score(m.cat1)}</td><td>${score(m.cat2)}</td><td>${score(m.exam)}</td><td>${score(m.total)}</td><td>${esc(m.grade || '-')}</td></tr>`).join('')}</table>`).join('')
    + '<footer><small>Published results only. This is not an official transcript; ask your institution for one.</small></footer>');
}
