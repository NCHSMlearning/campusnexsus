/* Shared institution-controlled finance clearance. Loaded before student academic cards. */
(function(){
 'use strict';
 const OPTIONS=[20,30,40,45,50,55];
 const settled=new Set(['completed','paid','success','successful']);
 async function get(profile){
  const sb=window.db?.supabase||window.supabase;
  if(!sb||!profile) throw new Error('Student finance service is not available.');
  const institutionId=profile.institution_id||window.CURRENT_INSTITUTION_ID;
  const userId=profile.user_id||profile.id||profile.student_uuid;
  if(!institutionId||!userId) throw new Error('Student institution or account could not be verified.');
  const [setting,account]=await Promise.all([
   sb.from('institution_finance_clearance_settings').select('minimum_payment_percentage').eq('institution_id',institutionId).maybeSingle(),
   sb.from('finance_student_accounts').select('student_id,total_fees_due,total_due,total_paid,balance,outstanding').eq('institution_id',institutionId).in('student_id',[userId,profile.id].filter(Boolean)).order('updated_at',{ascending:false}).limit(1)
  ]);
  if(setting.error) throw setting.error;
  if(account.error) throw account.error;
  const threshold=OPTIONS.includes(Number(setting.data?.minimum_payment_percentage))?Number(setting.data.minimum_payment_percentage):20;
  const row=account.data?.[0]||null;
  if(!row) return {institutionId,threshold,percentage:0,paid:0,due:0,cleared:false,hasAccount:false};
  const due=Number(row.total_fees_due??row.total_due)||0, paid=Number(row.total_paid)||0;
  const percentage=due>0?Math.min(100,Math.max(0,paid/due*100)):0;
  return {institutionId,threshold,percentage,paid,due,cleared:due>0&&percentage>=threshold,hasAccount:true};
 }
 window.CampusFinanceClearance={options:OPTIONS,get,format:s=>s?Math.round(s.percentage)+'% paid · '+s.threshold+'% required':'Finance clearance unavailable'};
})();
