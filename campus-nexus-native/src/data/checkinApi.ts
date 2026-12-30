/** Student class and clinical check-in: the record the website's check-in writes. */
import { Platform } from 'react-native';
import * as Application from 'expo-application';
import { supabase } from '../lib/supabase';
import { describeError, UserError } from '../lib/errors';
import type { Profile } from '../auth/account';
import { forStudent, judge, Position, Target, targetOf } from './checkin';
import { dateKey } from './rules';

type Row = Record<string, any>;
function check(error: any) {
  if (!error) return;
  if (error.code === 'P0001') throw new UserError(error.message);
  throw new UserError(describeError(error, 'Check-in did not work. Please try again.'));
}
async function rows(query: PromiseLike<{ data: any; error: any }>): Promise<Row[]> {
  const { data, error } = await query;
  check(error);
  return data ?? [];
}
export type Choice = { key: string; session: string | null; name: string; detail: string; type: string; target: Target | null; done: boolean };
export async function fetchChoices(profile: Profile): Promise<{ me: Row; choices: Choice[] }> {
  const [me] = await rows(supabase.from('consolidated_user_profiles_table').select('*').eq('user_id', profile.user_id).eq('institution_id', profile.institution_id));
  if (!me) throw new UserError('Your student record could not be found.');
  const place = { program: String(me.program ?? '').trim(), block: String(me.current_block || me.block || '').trim(), intake: String(me.intake_year ?? '').trim(), year: me.year_of_study };
  if (!place.program || !place.block || !place.intake) throw new UserError('Your student academic profile is incomplete. Please contact the institution administrator before checking in.');
  const sessions = (await rows(supabase.from('scheduled_sessions').select('*').eq('institution_id', profile.institution_id).eq('is_active', true)
    .gte('session_date', dateKey(Date.now())).order('session_date').order('session_time'))).filter(s => forStudent(s, place));
  const mine = sessions.length ? await rows(supabase.from('geo_attendance_logs').select('session_id,attendance_status,verification_source,is_verified')
    .eq('user_id', profile.user_id).in('session_id', sessions.map(s => s.id))) : [];
  const finalised = (l: Row) => /automatic session finalization/i.test(l.verification_source ?? '') && /absent/i.test(l.attendance_status ?? '') && l.is_verified !== true;
  const choices: Choice[] = sessions.map(s => ({
    key: String(s.id), session: String(s.id), name: s.session_title || s.title || s.unit_name || 'Class', type: targetOf(s)?.type ?? 'class', target: targetOf(s),
    detail: [s.unit_name, String(s.session_time ?? '').slice(0, 5), s.location_name].filter(Boolean).join(' · '), done: mine.some(l => l.session_id === s.id && !finalised(l)),
  }));
  const year = Number(String(me.year_of_study ?? '').match(/[0-9]+/)?.[0]) || null;
  if (year) {
    const places = await rows(supabase.from('clinical_names').select('id,clinical_area_name,latitude,longitude,radius_meters').eq('institution_id', profile.institution_id)
      .ilike('program', place.program).eq('intake_year', place.intake).eq('year_of_study', year).or(`block_term.is.null,block_term.eq.${place.block}`).order('clinical_area_name'));
    for (const x of places) {
      const target = targetOf({ target_latitude: x.latitude, target_longitude: x.longitude, target_radius: Number(x.radius_meters) || 300, session_type: 'clinical', unit_name: x.clinical_area_name });
      if (target) choices.push({ key: `clinical_${x.id}`, session: null, name: x.clinical_area_name, detail: 'Clinical area', type: 'clinical', target, done: false });
    }
  }
  return { me, choices };
}

async function device(): Promise<string> {
  const id = Platform.OS === 'android' ? Application.getAndroidId() : Platform.OS === 'ios' ? await Application.getIosIdForVendorAsync() : 'web';
  return `app-${id ?? 'unknown'}`;
}
/** Refuses before the camera opens if this check-in cannot be accepted. */
export async function precheck(profile: Profile, choice: Choice) {
  if (!choice.target) throw new UserError('This session has no configured GPS venue. Ask your institution administrator to set the venue coordinates.');
  const print = await device();
  let used = supabase.from('geo_attendance_logs').select('user_id').eq('institution_id', profile.institution_id).eq('device_fingerprint', print).neq('user_id', profile.user_id);
  const today = new Date().toISOString().slice(0, 10);
  used = choice.session ? used.eq('session_id', choice.session) : used.eq('target_name', choice.name).gte('check_in_time', `${today}T00:00:00.000Z`);
  if ((await rows(used.limit(1))).length) throw new UserError('This phone has already been used by another student for this class.');
  if (choice.session) {
    const [s] = await rows(supabase.from('scheduled_sessions').select('status,is_active').eq('id', choice.session));
    if (!s || !(s.is_active === true || s.status === 'active')) throw new UserError('This session is not currently open for check-in.');
  }
}
export async function checkIn(profile: Profile, me: Row, choice: Choice, p: Position, photo: string | null): Promise<string> {
  const target = choice.target!;
  const result = judge(target, p);
  const admission = me.admission_number || me.student_id || null;
  const now = new Date().toISOString();
  const record: Row = {
    user_id: profile.user_id, student_id: admission, registration_number: admission, student_name: me.full_name || profile.full_name, block: me.current_block || me.block,
    intake_year: me.intake_year, program: me.program, check_in_time: now, session_type: choice.type, target_id: choice.session ?? choice.key, session_id: choice.session,
    target_name: result.name, location_name: result.name, latitude: p.lat, longitude: p.lon, accuracy_m: p.accuracy, distance_meters: result.distance,
    is_verified: result.status === 'Present', attendance_status: result.status, target_latitude: result.lat, target_longitude: result.lon, target_radius: result.radius,
    location_address: '', role: 'student', gps_confidence: p.confidence, gps_readings: p.readings, gps_std_dev: p.stdDev, verification_checks: '[]',
    location_type: result.type, attendance_mode: target.flexible ? 'flexible' : 'static',
    location_verification: result.remote ? 'remote_location_recorded_not_geofence_verified' : 'approved_venue_geofence',
    clinical_radius: result.type === 'clinical' ? result.radius : null, device_fingerprint: await device(), created_at: now, institution_id: profile.institution_id,
  };
  if (photo && choice.session) {
    const path = `${profile.user_id}/${choice.session}-${Date.now()}.jpg`;
    const bytes = await (await fetch(photo)).arrayBuffer();
    const sent = await supabase.storage.from('attendance-faces').upload(path, bytes, { contentType: 'image/jpeg' });
    if (!sent.error) record.face_photo_path = path;
  }
  const [old] = choice.session ? await rows(supabase.from('geo_attendance_logs').select('id,verification_source,attendance_status,is_verified')
    .eq('user_id', profile.user_id).eq('session_id', choice.session).limit(1)) : [];
  if (old && !(/automatic session finalization/i.test(old.verification_source ?? '') && old.is_verified !== true)) return 'You have already checked in for this class.';
  const { error } = old
    ? await supabase.from('geo_attendance_logs').update({ ...record, verification_source: 'Student GPS Check-in (Reopened Session)', finalized_at: null, finalized_by: null, finalization_reason: null }).eq('id', old.id).eq('user_id', profile.user_id)
    : await supabase.from('geo_attendance_logs').insert(record);
  if (error?.code === '23505') return 'You already have attendance recorded for this session.';
  check(error);
  // The website's attendance points: 10, and 5 more within 20 metres.
  const points = 10 + (result.distance !== null && result.distance < 20 ? 5 : 0);
  const { data: score } = await supabase.from('consolidated_user_profiles_table').select('gamification_points,attendance_points,nurseiq_points,login_count').eq('user_id', profile.user_id).maybeSingle();
  if (score) {
    const game = (score.gamification_points || 0) + points;
    await supabase.from('consolidated_user_profiles_table').update({ gamification_points: game, attendance_points: (score.attendance_points || 0) + points,
      total_points: game + (Number(score.nurseiq_points) || 0) + (score.login_count || 0) * 10, updated_at: now }).eq('user_id', profile.user_id);
  }
  const away = result.distance === null ? '' : ` ${Math.round(result.distance)} m from ${result.name}.`;
  return `Checked in as ${result.status}.${away}`;
}
