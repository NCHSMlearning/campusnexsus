/** Class check-in rules copied from the website (js/attendance.js). Pure, unit tested. */
export type Venue = { venue_name?: string; latitude: number; longitude: number; radius_meters?: number };
export type Target = { name: string; type: string; lat: number; lon: number; radius: number; venues: Venue[]; flexible: boolean };
export type Fix = { lat: number; lon: number; accuracy: number };
export type Position = Fix & { readings: number; stdDev: number; confidence: number };

export function metres(lat1: number, lon1: number, lat2: number, lon2: number) {
  const rad = Math.PI / 180, a = Math.sin(((lat2 - lat1) * rad) / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
/** Weighted average of the readings; null until three usable ones agree well enough. */
export function average(fixes: Fix[]): Position | null {
  const valid = fixes.filter(f => f.accuracy <= 200).slice(-5);
  if (valid.length < 3) return null;
  let lat = 0, lon = 0, weight = 0, accuracy = 0;
  for (const f of valid) { const w = 1 / Math.max(1, f.accuracy); lat += f.lat * w; lon += f.lon * w; weight += w; accuracy += f.accuracy; }
  lat /= weight; lon /= weight;
  const stdDev = Math.sqrt(valid.reduce((sum, f) => sum + metres(lat, lon, f.lat, f.lon) ** 2, 0) / valid.length);
  return { lat, lon, accuracy: accuracy / valid.length, readings: valid.length, stdDev, confidence: Math.max(0, 100 - stdDev * 2) };
}
export const acceptable = (p: Position, type: string) => p.accuracy <= (type === 'clinical' ? 200 : 50) && p.stdDev <= 20 && p.confidence >= 50;

const real = (lat: unknown, lon: unknown) => lat !== null && lat !== '' && lon !== null && lon !== '' && Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))
  && Math.abs(Number(lat)) <= 90 && Math.abs(Number(lon)) <= 180 && !(Number(lat) === 0 && Number(lon) === 0);
export const typeOf = (sessionType: unknown) => (['clinical', 'lab', 'tutorial'].includes(String(sessionType ?? '').toLowerCase()) ? String(sessionType).toLowerCase() : 'class');
export function targetOf(s: Record<string, any>): Target | null {
  const venues: Venue[] = Array.isArray(s.allowed_venues) ? s.allowed_venues.filter((v: any) => v && real(v.latitude, v.longitude)) : [];
  const type = typeOf(s.session_type);
  const fallback = Number(s.target_radius) || (type === 'clinical' ? 300 : 100);
  if (!real(s.target_latitude, s.target_longitude)) return null;
  const first = venues[0];
  return { name: first?.venue_name || s.unit_name || s.session_title || s.title || 'Session', type, lat: Number(first ? first.latitude : s.target_latitude),
    lon: Number(first ? first.longitude : s.target_longitude), radius: Number(first?.radius_meters) || fallback, venues, flexible: String(s.attendance_mode ?? '').toLowerCase() === 'flexible' };
}
export function judge(target: Target, p: Position) {
  let { name, type, lat, lon, radius } = target;
  let distance = metres(p.lat, p.lon, lat, lon);
  const nearest = target.venues.map(v => ({ v, d: metres(p.lat, p.lon, Number(v.latitude), Number(v.longitude)) })).sort((a, b) => a.d - b.d)[0];
  if (nearest) { distance = nearest.d; name = nearest.v.venue_name || name; lat = Number(nearest.v.latitude); lon = Number(nearest.v.longitude); radius = Number(nearest.v.radius_meters) || radius; }
  const remote = target.flexible && !(nearest && distance <= (Number(nearest.v.radius_meters) || radius));
  let status: 'Present' | 'Pending' | 'Absent' = p.accuracy > 50 ? 'Pending' : remote || distance <= radius ? 'Present' : distance <= radius * 2 ? 'Pending' : 'Absent';
  if (p.confidence < 50 || p.readings < 3) status = 'Pending';
  return remote
    ? { status, remote, name: 'Remote / Flexible location', type: 'remote', lat: null, lon: null, radius: 0, distance: null }
    : { status, remote, name, type, lat, lon, radius, distance };
}

const clean = (v: unknown) => String(v ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
const digits = (v: unknown) => Number(String(v ?? '').match(/[0-9]+/)?.[0]) || null;
const ALIASES: Record<string, string[]> = {
  krchn: ['kenyaregisteredcommunityhealthnursing', 'registeredcommunityhealthnursing'], dchn: ['diplomaincommunityhealthnursing', 'diplomacommunityhealthnursing'],
};
export type StudentPlace = { program: string; block: string; intake: string; year?: unknown };
/** Whether an open session is meant for this student. */
export function forStudent(s: Record<string, any>, me: StudentPlace) {
  const status = String(s.status ?? '').toLowerCase();
  if (status && !['active', 'open', 'scheduled', 'in_progress', 'in progress'].includes(status)) return false;
  const intake = String(s.intake_year || s.target_intake || '').trim();
  if (me.intake && intake && intake !== me.intake) return false;
  const sessionYear = digits(s.year_of_study), year = digits(me.year);
  if (sessionYear && year && sessionYear !== year) return false;
  const period = s.block_term || s.target_block || s.block || s.academic_period || s.current_semester || s.semester_in_year;
  if (clean(period) && clean(me.block) && clean(period) !== clean(me.block) && !(digits(period) && digits(period) === digits(me.block))) return false;
  const key = clean(me.program);
  const values = [s.program_type, s.target_program, s.program].map(clean).filter(Boolean);
  return !values.length || values.some(v => v === key || (ALIASES[key] ?? []).includes(v) || (key === 'krchn' && v.includes('registeredcommunityhealthnursing')));
}
