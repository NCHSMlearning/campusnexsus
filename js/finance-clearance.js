/* Shared institution-controlled finance clearance. Loaded before student academic cards. */
(function(){
 'use strict';
 const OPTIONS=Array.from({length:21},(_,i)=>i*5);
 const EXAM_OPTIONS=Array.from({length:21},(_,i)=>i*5);
 const settled=new Set(['completed','paid','success','successful']);
 async function get(profile){
  const sb=window.db?.supabase||window.supabase;
  if(!sb||!profile) throw new Error('Student finance service is not available.');
  const institutionId=profile.institution_id||window.CURRENT_INSTITUTION_ID;
  const userId=profile.user_id||profile.id||profile.student_uuid;
  if(!institutionId||!userId) throw new Error('Student institution or account could not be verified.');
  const [setting,account]=await Promise.all([
   sb.from('institution_finance_clearance_settings').select('minimum_payment_percentage,exam_card_payment_required,exam_card_minimum_payment_percentage').eq('institution_id',institutionId).maybeSingle(),
   sb.from('finance_student_accounts').select('student_id,total_fees_due,total_due,total_paid,balance,outstanding').eq('institution_id',institutionId).in('student_id',[userId,profile.id,profile.student_uuid].filter(Boolean)).order('updated_at',{ascending:false}).limit(10)
  ]);
  if(setting.error) throw setting.error;
  if(account.error) throw account.error;
  const threshold=OPTIONS.includes(Number(setting.data?.minimum_payment_percentage))?Number(setting.data.minimum_payment_percentage):20;
  const examRequired=setting.data?.exam_card_payment_required!==false;
  const examThreshold=EXAM_OPTIONS.includes(Number(setting.data?.exam_card_minimum_payment_percentage))?Number(setting.data.exam_card_minimum_payment_percentage):100;
  const candidates=account.data||[];
  const row=candidates.find(x=>String(x.student_id)===String(userId))||candidates.find(x=>String(x.student_id)===String(profile.id))||candidates.find(x=>String(x.student_id)===String(profile.student_uuid))||candidates[0]||null;
  if(!row) return {institutionId,threshold,percentage:0,paid:0,due:0,cleared:threshold<=0,hasAccount:false,examRequired,examThreshold,examCleared:!examRequired,reason:threshold<=0?'No minimum fee payment is configured.':'Student finance account is not available.'};
  const dueValues=[row.total_fees_due,row.total_due].map(Number).filter(Number.isFinite);
  const due=Math.max(0,dueValues.find(v=>v>0)??dueValues[0]??0),paid=Math.max(0,Number(row.total_paid)||0);
  const percentage=due>0?Math.min(100,Math.max(0,paid/due*100)):0;
  const noFeesDue=due<=0;
  return {institutionId,threshold,percentage,paid,due,cleared:noFeesDue||percentage>=threshold,hasAccount:true,examRequired,examThreshold,examCleared:!examRequired||noFeesDue||percentage>=examThreshold};
 }
 window.CampusFinanceClearance={options:OPTIONS,examOptions:EXAM_OPTIONS,get,format:s=>s?Math.round(s.percentage)+'% paid · '+s.threshold+'% required':'Finance clearance unavailable'};
})();
