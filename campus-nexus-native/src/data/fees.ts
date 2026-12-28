/** Pure fee rules shared by the fee, payment and receipt screens. Unit tested. */
import { studentPeriod } from './actions.ts';
import { type Finance, money, norm, type Payment, type Row } from './rules.ts';

const key = (value: unknown) => norm(value).replace(/[^a-z0-9]/g, '');
const amountOf = (value: unknown) => Math.max(Number(value) || 0, 0);

/** The only period names the payments table accepts. */
const LIMITS: Record<string, number> = { Term: 3, Semester: 6, Block: 6 };
/** "Year 2 - Semester 1", "Y1T1" or "Term1" as an accepted period name, or null when there is none. */
export function periodCode(value: unknown): string | null {
  const text = String(value ?? '');
  const long = text.match(/\b(semester|term|block)\s*(\d+)/i);
  const short = text.match(/^\s*Y\d+\s*([ST])\s*(\d+)\s*$/i);
  const name = long ? long[1][0].toUpperCase() + long[1].slice(1).toLowerCase() : short ? (short[1].toUpperCase() === 'S' ? 'Semester' : 'Term') : '';
  const number = Number((long ?? short)?.[2]);
  return name && number >= 1 && number <= LIMITS[name] ? `${name} ${number}` : null;
}
const yearIn = (value: unknown) => Number(String(value ?? '').match(/\b(?:Year\s*|Y)(\d+)/i)?.[1]) || null;

// ---------------------------------------------------------------- fee structure
export type FeePeriod = {
  id: string; year: number | null; period: string; label: string; total: number; hostel: number;
  items: { label: string; amount: number }[]; current: boolean;
};
/** Schedules made before programme codes existed carry a name instead. Same names as the portal. */
const NAMES: Record<string, string> = {
  cch: 'caregiving', cpc: 'communityhealth', cict: 'ict', cag: 'agriculture', csw: 'socialwork', csl: 'socialwork',
  ccjs: 'criminology', chrit: 'healthrecordsit', hrit: 'healthrecordsit', kchn: 'krchn',
};
export function feeSchedule(rows: Row[], student: Row, account: Row | null): FeePeriod[] {
  const program = key(student.program);
  if (!program) return [];
  const programs = [program, NAMES[program]].filter(Boolean);
  const intake = key(student.intake_year);
  const accountYear = key(account?.academic_year);
  const seen = new Set<string>();
  const now = [studentPeriod(student), account?.current_period, account?.current_block];
  const period = now.map(periodCode).find(Boolean) ?? null;
  const year = now.map(yearIn).find(Boolean) ?? (Number(String(student.year_of_study ?? '').match(/\d+/)?.[0]) || null);
  const list = rows.filter(r => {
    if (r.is_active === false || !['', 'published', 'approved', 'active'].includes(norm(r.approval_status))) return false;
    if (![key(r.program), key(r.program_code)].some(p => p && programs.includes(p))) return false;
    if (intake && key(r.intake_year) && key(r.intake_year) !== intake) return false;
    return !(accountYear && key(r.academic_year) && key(r.academic_year) !== accountYear);
  }).map((r): FeePeriod => {
    const items = (Array.isArray(r.components) ? r.components : [])
      .map((i: Row) => ({ label: String(i?.label || i?.name || 'Fee'), amount: amountOf(i?.amount) })).filter((i: { amount: number }) => i.amount > 0);
    const rowYear = yearIn(r.block_term) ?? yearIn(r.period_name) ?? (Number(r.year_number) || null);
    const name = periodCode(r.block_term) ?? periodCode(r.period_name) ?? String(r.block_term || r.period_name || 'Fees');
    return {
      id: String(r.id), year: rowYear, period: name, label: rowYear ? `Year ${rowYear}, ${name}` : name,
      total: amountOf(r.total ?? r.amount) || items.reduce((sum: number, i: { amount: number }) => sum + i.amount, 0),
      hostel: amountOf(r.hostel), items, current: false,
    };
  }).filter(p => !seen.has(p.label) && !!seen.add(p.label)) // newest version first, so older ones are dropped
    .sort((a, b) => (a.year ?? 0) - (b.year ?? 0) || a.period.localeCompare(b.period, 'en', { numeric: true }));
  // Marked only when there is one clear answer: a wrong "current" fee is worse than none.
  const matches = period ? list.filter(p => p.period === period && (!year || !p.year || p.year === year)) : [];
  if (matches.length === 1) matches[0].current = true;
  return list;
}

/** Periods a payment can be filed under, and the one to preselect. */
export function payPeriods(student: Row, account: Row | null, schedule: FeePeriod[]): { options: string[]; initial: string } {
  const now = [studentPeriod(student), account?.current_period, account?.current_block].map(periodCode).find(Boolean) ?? '';
  const known = [...new Set([now, ...schedule.map(p => periodCode(p.period) ?? '')].filter(Boolean))];
  const options = known.length ? known.sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    : ['Semester 1', 'Semester 2', 'Semester 3', 'Term 1', 'Term 2', 'Term 3'];
  return { options, initial: now || (options.length === 1 ? options[0] : '') };
}
export const paidFor = (payments: Payment[], period: string) =>
  payments.filter(p => p.status === 'paid' && periodCode(p.period) === period).reduce((sum, p) => sum + p.amount, 0);

// ---------------------------------------------------------------- clearance
export type Clearance = { name: string; needed: number; cleared: boolean; missing: number };
const percent = (value: unknown, fallback: number) =>
  value === null || value === undefined || !Number.isFinite(Number(value)) ? fallback : Math.min(Math.max(Number(value), 0), 100);
export function clearances(f: Finance, settings: Row | null): Clearance[] {
  const check = (name: string, needed: number): Clearance => {
    const missing = f.due > 0 ? Math.max(Math.ceil(f.due * needed / 100 - f.paid - 0.001), 0) : 0;
    return { name, needed, missing, cleared: needed === 0 || (f.hasAccount && missing === 0) };
  };
  return [
    check('Unit registration', percent(settings?.minimum_payment_percentage, 20)),
    check('Exam card', settings?.exam_card_payment_required === false ? 0 : percent(settings?.exam_card_minimum_payment_percentage, 100)),
  ];
}

export function transferProblem(amount: string, reference: string, payments: Payment[]): string | null {
  if (!/^\d+$/.test(amount.trim()) || Number(amount) < 1) return 'Enter the amount in whole shillings.';
  if (reference.trim().length < 4) return 'Enter the reference on your bank slip.';
  if (payments.some(p => p.status !== 'failed' && norm(p.reference) === norm(reference))) return 'You already reported a payment with this reference.';
  return null;
}

// ---------------------------------------------------------------- documents
export type Letterhead = { name: string; logo: string; color: string; address: string; contact: string };
export type Holder = { name: string; admission: string; program: string; period: string };
export function letterhead(row: Row | null, fallback: string): Letterhead {
  const join = (...parts: unknown[]) => parts.filter(Boolean).join(', ');
  const color = String(row?.primary_color ?? '');
  const logo = String(row?.logo_url ?? '');
  return {
    name: row?.name || fallback, logo: /^https:\/\//i.test(logo) ? logo : '', color: /^#[0-9a-f]{6}$/i.test(color) ? color : '#0A3D8F',
    address: join(row?.physical_address, row?.postal_address, row?.county), contact: join(row?.contact_phone, row?.contact_email, row?.website_url),
  };
}
const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, ch => `&#${ch.charCodeAt(0)};`);
const page = (title: string, head: Letterhead, holder: Holder, body: string) => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
@page{margin:16mm}body{font-family:Helvetica,Arial,sans-serif;color:#1b2738;font-size:13px;line-height:1.5}
header{display:flex;gap:14px;align-items:center;border-bottom:3px solid ${head.color};padding-bottom:12px}header img{width:64px;height:64px;object-fit:contain}
h1{font-size:20px;margin:0;color:${head.color}}h2{font-size:16px;margin:20px 0 10px}small{color:#5a6a7e}table{width:100%;border-collapse:collapse}
td,th{padding:8px 6px;border-bottom:1px solid #dfe5ec;text-align:left}td.n,th.n{text-align:right}.big{font-size:26px;font-weight:bold;color:${head.color}}footer{margin-top:24px}</style></head><body>
<header>${head.logo ? `<img src="${esc(head.logo)}">` : ''}<div><h1>${esc(head.name)}</h1><small>${esc(head.address)}<br>${esc(head.contact)}</small></div></header>
<h2>${esc(title)}</h2><p><b>${esc(holder.name)}</b><br>Admission number: ${esc(holder.admission || '-')}<br>Programme: ${esc(holder.program || '-')}</p>${body}</body></html>`;
const line = (label: string, value: string) => `<tr><td>${esc(label)}</td><td class="n"><b>${esc(value)}</b></td></tr>`;

export function receiptHtml(p: Payment, head: Letterhead, holder: Holder): string {
  return page('Payment receipt', head, holder, `<p class="big">${money(p.amount)}</p><table>${line('Receipt number', p.receipt || p.reference || '-')}${line('Date', p.date ?? '-')}
${line('Paid for', p.period || 'Fees')}${line('Method', p.method)}${line('Status', 'Paid')}</table><footer><small>Printed from Campus Nexus. The finance office record is the final record.</small></footer>`);
}
export function statementHtml(f: Finance, head: Letterhead, holder: Holder, today: string): string {
  const label = { paid: 'Paid', pending: 'Pending', failed: 'Failed' };
  return page(`Fee statement, ${today}`, head, holder, `<table>${line('Total billed', money(f.due))}${line('Total paid', money(f.paid))}${line('Balance', money(f.outstanding))}</table>
<h2>Payments</h2><table><tr><th>Date</th><th>Paid for</th><th>Method</th><th>Reference</th><th>Status</th><th class="n">Amount</th></tr>${
  f.payments.filter(p => p.status !== 'failed').map(p => `<tr><td>${esc(p.date ?? '-')}</td><td>${esc(p.period)}</td><td>${esc(p.method)}</td><td>${esc(p.receipt || p.reference)}</td><td>${label[p.status]}</td><td class="n">${money(p.amount)}</td></tr>`).join('')
  || '<tr><td colspan="6">No payments recorded.</td></tr>'}</table><footer><small>Older payments may be included in the total without appearing in this list. Pending payments are not included in the total.</small></footer>`);
}

// ---------------------------------------------------------------- finance office
export type Account = { id: string; name: string; admission: string; program: string; due: number; paid: number; balance: number };
export function toAccount(r: Row): Account {
  const due = amountOf(r.total_fees_due) || amountOf(r.total_due);
  const paid = amountOf(r.total_paid);
  const raw = r.balance ?? r.outstanding;
  return {
    id: String(r.id), name: r.student_name || 'Student', admission: r.display_id || '', program: r.program || 'Not set',
    due, paid, balance: raw === null || raw === undefined ? Math.max(due - paid, 0) : amountOf(raw),
  };
}
export function financeTotals(accounts: Account[]) {
  const programs = new Map<string, { name: string; balance: number; count: number }>();
  const total = { due: 0, paid: 0, balance: 0, owing: 0 };
  for (const a of accounts) {
    total.due += a.due; total.paid += a.paid; total.balance += a.balance;
    if (a.balance > 0) total.owing += 1;
    const p = programs.get(a.program) ?? { name: a.program, balance: 0, count: 0 };
    p.balance += a.balance; p.count += 1;
    programs.set(a.program, p);
  }
  return { ...total, rate: total.due > 0 ? Math.min(total.paid / total.due, 1) : 0, programs: [...programs.values()].sort((a, b) => b.balance - a.balance) };
}
