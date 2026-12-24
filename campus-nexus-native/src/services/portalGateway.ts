import { SupabaseClient, Session } from '@supabase/supabase-js';
export type PortalProfile = { user_id: string; institution_id: string; role: string; status?: string | null; login_enabled?: boolean | null; full_name?: string | null; email?: string | null; };
export function createPortalGateway(client: SupabaseClient) {
 return {
  async profile(userId: string) {
   const {data,error}=await client.from('consolidated_user_profiles_table').select('*').eq('user_id',userId).single();
   if(error) throw error; return data as PortalProfile;
  },
  async studentDashboard(userId: string) {
   const {data,error}=await client.rpc('get_student_dashboard',{p_user_id:userId});
   if(error) throw error; return data || {};
  },
  async verifyInstitution(code: string) {
   const {data,error}=await client.rpc('resolve_institution_registration_context',{p_code:code,p_host:null});
   if(error) throw error; const institution=Array.isArray(data)?data[0]:data;
   if(!institution?.institution_id || String(institution.school_code)!==code) throw new Error('Institution code was not recognised or the institution is inactive.');
   return institution;
  },
  async signOut() { const {error}=await client.auth.signOut(); if(error) throw error; }
 };
}
export type { Session };
