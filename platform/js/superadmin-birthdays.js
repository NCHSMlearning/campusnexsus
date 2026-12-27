/* Campus Nexus Super Admin — Birthday Message Centre */
(() => {
  'use strict';
  const db = () => window.sb || window.supabaseClient || window.supabase || null;
  const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const parts = value => {
    const m=String(value||'').slice(0,10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m?{year:+m[1],month:+m[2],day:+m[3]}:null;
  };
  const notify = (message,type='info') => {
    if(typeof window.showFeedback==='function') window.showFeedback(message,type);
    else if(typeof window.showNotification==='function') window.showNotification(message,type);
    else window.alert(message);
  };
  let records=[];
  async function send(userIds,message) {
    const client=db();
    if(!client?.functions?.invoke) throw new Error('Supabase email service is unavailable. Reload the page and sign in again.');
    const {data,error}=await client.functions.invoke('send-birthday-wishes',{
      body:{user_ids:[...new Set(userIds)],custom_message:message,birthday_date:today()}
    });
    if(error) throw new Error(error.message||'Could not reach the birthday email service.');
    if(!data?.success) throw new Error(data?.error||'The email provider did not confirm acceptance.');
    return data;
  }
  window.loadStudentBirthdays=async function(){
    const root=document.getElementById('birthdayStudentsList');
    const card=document.getElementById('birthdayStudentCard');
    const client=db();
    if(!client){if(root)root.innerHTML='<p style="color:#b91c1c">Sign-in session unavailable.</p>';return;}
    if(root)root.innerHTML='<p style="color:#64748b"><i class="fas fa-spinner fa-spin"></i> Loading today’s birthdays…</p>';
    try{
      let q=client.from('consolidated_user_profiles_table')
        .select('user_id,full_name,email,program,student_id,admission_number,date_of_birth,institution_id')
        .eq('role','student').in('status',['approved','active']).not('date_of_birth','is',null);
      const selected=document.getElementById('cnGlobalInstitutionFilter')?.value||'all';
      if(selected!=='all')q=q.eq('institution_id',selected);
      const {data,error}=await q;
      if(error)throw error;
      const now=parts(today());
      records=(data||[]).filter(p=>{
        const dob=parts(p.date_of_birth);
        return Boolean(p.user_id&&dob&&now&&dob.month===now.month&&dob.day===now.day);
      }).sort((a,b)=>String(a.full_name||'').localeCompare(String(b.full_name||'')));
      window.__campusNexusBirthdaysToday=records;
      const count=document.getElementById('birthdayCount');
      if(count)count.textContent=String(records.length);
      ['sendAllBtn','sendAllBirthdayBtn'].forEach(id=>{
        const button=document.getElementById(id);
        if(button)button.style.display=records.length?'inline-flex':'none';
      });
      if(!records.length){
        if(root)root.innerHTML='<p style="color:#64748b;font-size:13px">🎉 No approved student birthdays today ('+esc(today())+').</p>';
        if(card)card.style.display='none';
        return;
      }
      if(root)root.innerHTML=records.map(p=>{
        const id=esc(p.user_id),name=esc(p.full_name||'Student');
        const email=p.email?'<span style="color:#059669">Email on file</span>':'<span style="color:#b45309">Email missing</span>';
        return '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 4px;border-bottom:1px solid #e5e7eb;flex-wrap:wrap"><div style="min-width:0;flex:1"><strong style="display:block;color:#0A3D62;font-size:13px">'+name+'</strong><span style="font-size:11px;color:#64748b">'+esc(p.program||'Programme not recorded')+' · '+email+'</span></div><button type="button" onclick="handleBirthdaySendById(\''+id+'\')" style="border:0;border-radius:8px;padding:7px 12px;background:#0A3D62;color:#fff;font-size:11px;font-weight:700;cursor:pointer"><i class="fas fa-paper-plane"></i> Send wishes</button></div>';
      }).join('');
      if(card){
        card.style.display='block';
        const first=records[0],dob=parts(first.date_of_birth),age=dob?now.year-dob.year:null;
        const set=(id,value)=>{const el=document.getElementById(id);if(el)el.textContent=value;};
        set('birthdayName',first.full_name||'Student');
        set('birthdayDetails',(first.program||'Programme not recorded')+' • '+(first.admission_number||first.student_id||'No admission number'));
        set('birthdayEmail',first.email||'');
        set('birthdayStudentId',first.user_id||'');
        set('birthdayAge',age!==null?'🎂 Turning '+age+' years old today!':'🎂 Celebrating today');
      }
      console.log('[Campus Nexus birthdays] Loaded',records.length,'today');
    }catch(error){
      console.error('[Campus Nexus birthdays] Load failed:',error);
      if(root)root.innerHTML='<p style="color:#b91c1c;font-size:13px">Could not load birthday records: '+esc(error.message)+'</p>';
      if(card)card.style.display='none';
      const count=document.getElementById('birthdayCount');if(count)count.textContent='!';
    }
  };
  window.sendBirthdayEmail=async function(userId,name,email,program,customMessage){
    try{return await send([userId],customMessage||('Happy Birthday '+(name||'')+'! Wishing you a joyful day and a successful year ahead.'));}
    catch(error){console.error('[Campus Nexus birthdays] Send failed:',error);return {success:false,error:error.message};}
  };
  window.sendAllBirthdayEmails=async function(){
    const button=document.getElementById('sendAllBirthdayBtn')||document.getElementById('sendAllBtn');
    if(!records.length)await window.loadStudentBirthdays();
    const ids=records.map(p=>p.user_id).filter(Boolean);
    if(!ids.length){notify('There are no eligible student birthdays today.');return;}
    if(!(await window.CNDialogs?.confirm({title:'Send birthday wishes?',message:'Send personalized birthday wishes to '+ids.length+' student(s) today?',confirmLabel:'Send '+ids.length+' emails'})))return;
    const original=button?.innerHTML;
    if(button){button.disabled=true;button.innerHTML='<i class="fas fa-spinner fa-spin"></i> Sending…';}
    try{
      const result=await send(ids,'Happy Birthday! Your institution and the Campus Nexus community wish you a wonderful day and a successful year ahead.');
      notify('Brevo accepted '+(result.sent||0)+' birthday email(s). Failed: '+(result.failed||0)+'. Skipped/already sent: '+(result.skipped||0)+'.',result.failed?'warning':(result.sent?'success':'info'));
      if(result.results)console.table(result.results);
      await window.loadStudentBirthdays();
    }catch(error){console.error('[Campus Nexus birthdays] Bulk send failed:',error);notify('Birthday emails were not confirmed: '+error.message,'error');}
    finally{if(button){button.disabled=false;if(original)button.innerHTML=original;}}
  };
  window.handleBirthdaySendById=async function(userId){
    const student=records.find(p=>p.user_id===userId);
    if(!student){notify('Student record is no longer available. Refresh the dashboard.','error');return;}
    const draft='Happy Birthday '+(student.full_name||'')+'! Wishing you a wonderful day and a successful year ahead.';
    const form=await window.CNDialogs?.form({title:'Personalize birthday message',description:'Review the message before sending it to '+(student.full_name||'the student')+'.',fields:[{name:'message',label:'Birthday message',type:'textarea',value:draft,required:true}],submitLabel:'Send birthday wish'});
    if(!form||!form.message.trim())return;
    const message=form.message.trim();
    const result=await window.sendBirthdayEmail(student.user_id,student.full_name,student.email,student.program,message);
    if(result?.sent>0)notify('Birthday email accepted by Brevo for '+(student.full_name||'the student')+'.','success');
    else if(result?.skipped>0)notify('A birthday email was already accepted for this student today.','info');
    else if(result?.success===false)notify('Birthday email failed: '+result.error,'error');
    else notify('Birthday email was not accepted. Check the delivery result.','warning');
  };
  window.handleBirthdaySend=async function(){
    const id=document.getElementById('birthdayStudentId')?.textContent||records[0]?.user_id;
    if(!id){notify('No birthday student is selected.','warning');return;}
    await window.handleBirthdaySendById(id);
  };
  window.openBirthdayMessages=function(){
    document.querySelector('#mainNav [data-tab="dashboard"]')?.click();
    window.setTimeout(()=>document.getElementById('birthdayMessagesCard')?.scrollIntoView({behavior:'smooth',block:'center'}),250);
  };
  window.CampusNexusBirthdayMessages={refresh:()=>window.loadStudentBirthdays()};
  console.log('[Campus Nexus] Birthday Message Centre connected to authenticated Brevo delivery.');
})();