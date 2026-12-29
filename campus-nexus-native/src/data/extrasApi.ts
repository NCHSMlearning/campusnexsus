/** The sections of the student website that need their own records: enrollment, graduation, reviews, newsletters and the blog. */
import { supabase } from '../lib/supabase';
import { describeError, UserError } from '../lib/errors';
import type { Profile } from '../auth/account';

type Row = Record<string, any>;
async function rows(query: PromiseLike<{ data: any; error: any }>): Promise<Row[]> {
  const { data, error } = await query;
  if (error) throw new UserError(describeError(error, 'That could not be loaded. Please try again.'));
  return data ?? [];
}
function check(error: any) {
  if (!error) return;
  if (error.code === 'P0001') throw new UserError(error.message);
  throw new UserError(error.code === '42501' ? 'Your account is not allowed to do this.' : describeError(error, 'That was not sent. Please try again.'));
}

export async function fetchEnrollment(profile: Profile) {
  const [me] = await rows(supabase.from('consolidated_user_profiles_table')
    .select('student_id,full_name,program,program_type,year_of_study,current_semester,semester,current_term,current_block,block')
    .eq('user_id', profile.user_id).limit(1));
  const studentId = String(me?.student_id || profile.user_id);
  const [reports, requests, units] = await Promise.all([
    rows(supabase.from('session_reports').select('id,academic_year,session,approval_status,submitted_at').eq('student_id', studentId).order('submitted_at', { ascending: false }).limit(20)),
    rows(supabase.from('student_requests').select('id,request_type,requested_program,status,created_at').eq('student_id', profile.user_id).order('created_at', { ascending: false }).limit(20)),
    rows(supabase.from('units_catalog').select('term,block').eq('program', profile.program).eq('institution_id', profile.institution_id).limit(500)),
  ]);
  const sessions = [...new Set(units.map(u => String(u.term || u.block || '')).filter(Boolean))].sort();
  return {
    studentId, name: String(me?.full_name || profile.full_name), program: String(me?.program || profile.program), programType: String(me?.program_type || 'Configured'),
    year: Number(String(me?.year_of_study ?? '').match(/\d+/)?.[0]) || null,
    position: String(me?.current_semester || me?.semester || me?.current_term || me?.current_block || me?.block || ''),
    sessions: sessions.length ? sessions : ['Semester 1', 'Semester 2', 'Semester 3'], reports, requests,
  };
}
export type Enrollment = Awaited<ReturnType<typeof fetchEnrollment>>;

export async function reportSession(profile: Profile, e: Enrollment, academicYear: string, session: string, targetYear: number, remarks: string) {
  const now = new Date().toISOString();
  check((await supabase.from('session_reports').insert({
    institution_id: profile.institution_id, student_id: e.studentId, student_name: e.name, program: e.program, program_type: e.programType,
    academic_year: academicYear.trim(), session, previous_year_of_study: e.year, previous_session: e.position || null, target_year_of_study: targetYear,
    status: 'Continuing', remarks: remarks.trim(), approval_status: 'pending', submitted_at: now, created_at: now, updated_at: now,
  })).error);
}
export async function sendRequest(profile: Profile, e: Enrollment, type: 'change-program' | 'readmission', programme: string, reason: string) {
  check((await supabase.from('student_requests').insert({
    institution_id: profile.institution_id, student_id: profile.user_id, student_name: e.name, request_type: type,
    current_program: type === 'change-program' ? e.program : null, previous_program: type === 'readmission' ? e.program : null,
    requested_program: programme.trim(), reason: reason.trim(), status: 'pending', documents: [],
  })).error);
}

export async function fetchGraduation() {
  const { data, error } = await supabase.rpc('get_my_graduation_documents_status');
  check(error);
  return { clearance: (data?.clearance ?? null) as Row | null, documents: (data?.documents ?? []) as Row[] };
}

export async function fetchNews(profile: Profile) {
  const [letters, reviews] = await Promise.all([
    rows(supabase.from('newsletters').select('id,subject,title,content,published_at,sent_at,institution_id,status').order('created_at', { ascending: false }).limit(20)),
    rows(supabase.from('student_reviews').select('id,student_id,rating,review,review_title,status,created_at').order('created_at', { ascending: false }).limit(30)),
  ]);
  return {
    letters: letters.filter(l => l.status !== 'draft' && (!l.institution_id || l.institution_id === profile.institution_id)),
    reviews,
  };
}
export async function sendReview(profile: Profile, rating: number, title: string, review: string) {
  check((await supabase.from('student_reviews').insert({
    institution_id: profile.institution_id, student_id: profile.user_id, component_type: 'site', rating,
    review_title: title.trim() || null, review: review.trim(), status: 'pending',
  })).error);
}

export const BLOG_TOPICS = ['Nursing Life', 'Clinical Experience', 'Study Tips', 'Student Experience', 'Achievements', 'Community', 'Opinion', 'Other'];
export async function fetchBlog(profile: Profile) {
  return rows(supabase.from('student_blog_posts').select('id,author_id,author_name,title,category,content,status,created_at')
    .or(`status.eq.approved,author_id.eq.${profile.user_id}`).order('created_at', { ascending: false }).limit(40));
}
export async function sendPost(profile: Profile, title: string, category: string, content: string) {
  const slug = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60)}-${Date.now().toString(36)}`;
  check((await supabase.from('student_blog_posts').insert({
    institution_id: profile.institution_id, author_id: profile.user_id, author_name: profile.full_name, title: title.trim(), slug, category,
    content: content.trim(), status: 'pending', is_featured: false, views: 0,
  })).error);
}
