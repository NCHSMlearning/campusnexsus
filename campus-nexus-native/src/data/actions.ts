/** Pure rules for the things students do in the app and for deciding what is worth a notification. Unit tested. */
import { norm, type Row } from './rules.ts';

const digits = (value: unknown) => Number(String(value ?? '').match(/\d+/)?.[0]) || null;

// ---------------------------------------------------------------- payments
/** Kenyan mobile numbers in the +254 form the payment service expects, or null. */
export function mpesaPhone(value: string): string | null {
  const phone = value.replace(/\D/g, '');
  const local = phone.match(/^(?:254|0)?([71]\d{8})$/);
  return local ? `+254${local[1]}` : null;
}
export function paymentProblem(amount: string, phone: string, outstanding: number): string | null {
  const value = Number(amount);
  if (!/^\d+$/.test(amount.trim()) || value < 1) return 'Enter the amount in whole shillings.';
  if (value > outstanding) return 'The amount is more than your balance.';
  if (!mpesaPhone(phone)) return 'Enter a Safaricom number such as 0712345678.';
  return null;
}

// ---------------------------------------------------------------- unit registration
export type OpenUnit = { id: string; code: string; name: string; year: number | null; credits: number; block: string; program: string; term: string };
export const studentPeriod = (s: Row) => String(
  s.current_block || s.block || s.current_semester || s.semester || s.current_term || s.term || '').trim();

/** Same selection as the portal: the student's period and study year, without units already on record. */
export function openUnits(catalog: Row[], registered: string[], student: Row): OpenUnit[] {
  const period = norm(studentPeriod(student));
  if (!period) return [];
  const taken = new Set(registered);
  const year = digits(student.year_of_study);
  const seen = new Set<string>();
  return catalog.filter(u => {
    if (taken.has(u.unit_code) || seen.has(u.unit_code) || norm(u.term) !== period) return false;
    if (year && Number(u.year) !== year) return false;
    seen.add(u.unit_code);
    return true;
  }).map(u => ({
    id: String(u.id), code: u.unit_code, name: u.unit_name, year: Number(u.year) || null, credits: Number(u.credits) || 3,
    block: u.block || u.term, program: u.program, term: String(u.term).trim(),
  }));
}
/** The academic year that `now` falls in, given the month the institution's year starts. */
export function academicYear(now: Date, startMonth: number): number {
  return now.getMonth() + 1 >= (startMonth || 1) ? now.getFullYear() : now.getFullYear() - 1;
}

// ---------------------------------------------------------------- notifications
export type Alert = { id: string; title: string; body: string };

/** Alert text shows on the lock screen, so it names the unit or document and never a mark. */
export const retakeAlerts = (rows: Row[]): Alert[] =>
  rows.map(r => ({ id: String(r.id), title: 'Retake result recorded', body: String(r.subject_name || 'A unit result') }));

export const documentAlerts = (documents: Row[]): Alert[] =>
  documents.filter(d => String(d.status || 'issued').toLowerCase() !== 'revoked').map(d => ({
    id: String(d.id || d.document_number),
    title: 'Document issued',
    body: String(d.document_type || 'academic document').replace(/[_-]+/g, ' ').replace(/^./, c => c.toUpperCase()),
  }));
/**
 * Alerts not seen before. `seen` is undefined the first time a source is checked: everything already
 * there is old news, so nothing is announced.
 */
export const freshAlerts = (seen: string[] | undefined, current: Alert[]) =>
  seen ? current.filter(a => !seen.includes(a.id)) : [];

/** At most `max` separate notifications from one source; beyond that, a single summary. */
export function condense(alerts: Alert[], plural: string, max = 3): Alert[] {
  if (alerts.length <= max) return alerts;
  return [{ id: alerts.map(a => a.id).join('|').slice(0, 80), title: `${alerts.length} new ${plural}`, body: 'Open Campus Nexus to see them.' }];
}

// ---------------------------------------------------------------- app updates
export type Update = { versionCode: number; version: string; notes: string[] };
export function newerUpdate(manifest: Row | null, installed: number): Update | null {
  const code = Number(manifest?.versionCode);
  if (!Number.isInteger(code) || !Number.isFinite(installed) || installed <= 0 || code <= installed) return null;
  return {
    versionCode: code, version: String(manifest?.version ?? ''),
    notes: Array.isArray(manifest?.notes) ? manifest.notes.map(String).slice(0, 6) : [],
  };
}
