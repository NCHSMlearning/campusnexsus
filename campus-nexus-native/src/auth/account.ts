import { supabase } from '../lib/supabase';
import { describeError, isNetworkError, UserError } from '../lib/errors';
import { isSuperadmin, normalizeRole } from '../data/rules';

export type Institution = {
  institution_id: string; institution_name: string; school_code: string; logo_url: string | null;
  primary?: string | null; accent?: string | null;
};
export type Profile = {
  user_id: string; email: string; full_name: string; role: string; program: string; department: string;
  staff_id: string; institution_id: string; twoFactor: boolean;
};
export type Verified = { profile: Profile; twoFactorSecret: string | null };

export async function findInstitution(code: string): Promise<Institution> {
  const { data, error } = await supabase.rpc('resolve_institution_registration_context', { p_code: code, p_host: null });
  if (error) throw new UserError(describeError(error, 'We could not check that code right now. Please try again.'));
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.institution_id || String(row.school_code) !== code) {
    throw new UserError('No active institution uses that code. Check it with your institution.');
  }
  return {
    institution_id: row.institution_id, institution_name: row.institution_name || 'Your institution',
    school_code: String(row.school_code), logo_url: row.logo_url ?? null,
    primary: row.primary_color ?? row.brand_colors?.[0] ?? null,
    accent: (Array.isArray(row.brand_colors) && row.brand_colors[1]) || row.secondary_color || null,
  };
}

export async function passwordSignIn(identifier: string, password: string): Promise<void> {
  if (identifier.includes('@')) {
    const { error } = await supabase.auth.signInWithPassword({ email: identifier.toLowerCase(), password });
    if (!error) return;
    if (isNetworkError(error)) throw new UserError(describeError(error, ''));
    if (error.status === 429) throw new UserError('Too many attempts. Wait a few minutes, then try again.');
    throw new UserError(/confirm/i.test(error.message)
      ? 'Confirm your email address first, using the link we sent you.' : 'That email or password is not correct.');
  }
  const { data, error } = await supabase.functions.invoke('username-login', { body: { username: identifier, password } });
  if (error || !data?.access_token || !data?.refresh_token) {
    if (isNetworkError(error)) throw new UserError(describeError(error, ''));
    const status = (error as any)?.context?.status;
    throw new UserError(status >= 500 ? 'Username sign-in is unavailable right now. Try your email address.'
      : 'That username or password is not correct.');
  }
  const { error: sessionError } = await supabase.auth.setSession({
    access_token: data.access_token, refresh_token: data.refresh_token,
  });
  if (sessionError) throw new UserError(describeError(sessionError, 'Sign-in could not be completed. Please try again.'));
}

/**
 * Confirms the signed-in account against the server: identity, approval, and institution.
 * Throws UserError when access must be refused, and other errors when the check could not be made.
 */
export async function verifyAccount(userId: string, institution: Institution | null): Promise<Verified> {
  const { data, error } = await supabase.rpc('get_my_login_profile');
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.user_id || row.user_id !== userId) throw new UserError('This account has no Campus Nexus profile.');

  let role = normalizeRole(row.role);
  let institutionId = String(row.institution_id ?? '');
  const [superadmin, memberships] = await Promise.all([
    supabase.rpc('is_current_user_superadmin'),
    supabase.from('institution_users').select('institution_id')
      .eq('user_id', userId).eq('role', 'institution_admin').eq('status', 'active'),
  ]);
  if (superadmin.data === true) role = 'superadmin';
  else if (memberships.data?.length) {
    const match = memberships.data.find(m => m.institution_id === institution?.institution_id) ?? memberships.data[0];
    role = 'institution_admin';
    institutionId = String(match.institution_id);
  }

  if (!['approved', 'active'].includes(String(row.status ?? '').trim().toLowerCase())) {
    throw new UserError('Your account is waiting for approval by your institution.');
  }
  if (row.login_enabled === false) {
    throw new UserError('Sign-in is turned off for this account. Contact your institution administrator.');
  }
  if (institution && !isSuperadmin(role) && institutionId !== institution.institution_id) {
    throw new UserError(`This account does not belong to ${institution.institution_name}.`);
  }
  return {
    profile: {
      user_id: row.user_id, email: row.email ?? '', full_name: row.full_name ?? '', role,
      program: row.program ?? '', department: row.department ?? '', staff_id: row.staff_id ?? '',
      institution_id: institutionId, twoFactor: row.two_factor_enabled === true,
    },
    twoFactorSecret: row.two_factor_secret ?? null,
  };
}
