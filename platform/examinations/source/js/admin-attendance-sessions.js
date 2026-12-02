/* Campus Nexus Admin Exams — attendance session manager */
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const db = () => window.sb || window.examSupabase || window.supabaseClient;
  let busy = false, institutionId = null;

  function ensureModal() {
    if ($('cnAdminSessionModal')) return;
    const modal = document.createElement('div');
    modal.id = 'cnAdminSessionModal';
    modal.style.cssText = 'display:none;position:fixed;inset:0;z-index:10020;background:rgba(15,23,42,.62);padding:24px;overflow:auto;backdrop-filter:blur(4px)';
    modal.innerHTML = `
      <div style="max-width:1120px;margin:4vh auto;background:#fff;border-radius:18px;box-shadow:0 24px 80px #0004;overflow:hidden">
        <header style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:20px 24px;background:linear-gradient(120deg,#0b4167,#0f766e);color:white">
          <div><h2 style="margin:0;font-size:21px"><i class="fas fa-clipboard-check"></i> Attendance Sessions</h2><p style="margin:5px 0 0;opacity:.85">Open and close attendance just like the lecturer session manager.</p></div>
          <button id="cnAdminSessionClose" style="border:0;background:#ffffff22;color:white;border-radius:9px;padding:9px 13px;cursor:pointer"><i class="fas fa-times"></i> Close</button>
        </header>
        <div style="padding:20px 24px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px">
            <div id="cnAdminSessionSummary" style="color:#64748b;font-size:13px">Loading sessions…</div>
            <button id="cnAdminSessionRefresh" style="border:1px solid #cbd5e1;background:#f8fafc;border-radius:9px;padding:9px 13px;cursor:pointer"><i class="fas fa-rotate"></i> Refresh</button>
          </div>
          <div style="overflow:auto;border:1px solid #e2e8f0;border-radius:12px">
            <table style="width:100%;min-width:780px;border-collapse:collapse;font-size:13px">
              <thead style="background:#f1f5f9;color:#475569"><tr><th style="padding:12px;text-align:left">Session</th><th style="padding:12px;text-align:left">Date / Time</th><th style="padding:12px;text-align:left">Programme / Block</th><th style="padding:12px;text-align:left">Status</th><th style="padding:12px;text-align:center">Actions</th></tr></thead>
              <tbody id="cnAdminSessionRows"><tr><td colspan="5" style="padding:28px;text-align:center;color:#64748b">Loading…</td></tr></tbody>
            </table>
          </div>
          <p style="font-size:12px;color:#64748b;margin:13px 0 0">Opening a session allows eligible students to sign in. Closing it stops further attendance sign-ins. Existing attendance records are retained.</p>
        </div>
      </div>`;
    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    document.body.appendChild(modal);
    $('cnAdminSessionClose').onclick = close;
    $('cnAdminSessionRefresh').onclick = load;
  }
  function close(){ const m=$('cnAdminSessionModal'); if(m)m.style.display='none'; }
  function notify(message, type='info') {
    if (typeof window.showToast === 'function') window.showToast(message, type);
    else if (typeof window.showNotification === 'function') window.showNotification(message, type);
    else alert(message);
  }
  async function resolveInstitution() {
    const client=db(); const {data:{user},error:authError}=await client.auth.getUser();
    if(authError) throw authError; if(!user) throw new Error('Please sign in again.');
    const {data,error}=await client.from('consolidated_user_profiles_table').select('institution_id,role').eq('user_id',user.id).maybeSingle();
    if(error) throw error;
    institutionId=data?.institution_id || window.adminSessionData?.institution_id || null;
    const role=String(data?.role||window.adminSessionData?.role||'').toLowerCase();
    if(!institutionId && !['super_admin','superadmin'].includes(role)) throw new Error('Your institutional administrator profile could not be resolved.');
    return {user,role};
  }
  async function load() {
    const rows=$('cnAdminSessionRows'), summary=$('cnAdminSessionSummary');
    rows.innerHTML='<tr><td colspan="5" style="padding:28px;text-align:center"><i class="fas fa-spinner fa-spin"></i> Loading attendance sessions…</td></tr>';
    try {
      const client=db(); if(!client) throw new Error('Database connection is unavailable.');
      await resolveInstitution();
      let query=client.from('scheduled_sessions').select('id,session_title,title,session_date,session_time,target_program,program_type,target_block,block_term,status,is_active,approval_status,created_by,institution_id,opened_at,closed_at').order('session_date',{ascending:false}).limit(250);
      if(institutionId) query=query.eq('institution_id',institutionId);
      const {data,error}=await query; if(error) throw error;
      const sessions=data||[];
      const active=sessions.filter(s=>s.status==='active'||s.is_active===true).length;
      summary.textContent=sessions.length+' sessions · '+active+' currently open · '+(sessions.length-active)+' not open';
      if(!sessions.length){rows.innerHTML='<tr><td colspan="5" style="padding:28px;text-align:center;color:#64748b">No attendance sessions found. Create an examination first; its linked attendance session will appear here.</td></tr>';return;}
      rows.innerHTML=sessions.map(s=>{
        const open=s.status==='active'||s.is_active===true;
        const status=open?'<span style="background:#dcfce7;color:#166534;padding:5px 9px;border-radius:20px;font-weight:700">● Open</span>':(s.status==='closed'?'<span style="background:#e2e8f0;color:#475569;padding:5px 9px;border-radius:20px;font-weight:700">Closed</span>':'<span style="background:#dbeafe;color:#1d4ed8;padding:5px 9px;border-radius:20px;font-weight:700">Scheduled</span>');
        const date=s.session_date?new Date(s.session_date).toLocaleString('en-KE',{dateStyle:'medium',timeStyle:'short'}):'—';
        const title=s.session_title||s.title||'Attendance session';
        const action=open
          ? '<button data-action="close" data-id="'+esc(s.id)+'" style="background:#dc2626;color:white;border:0;border-radius:8px;padding:8px 13px;font-weight:700;cursor:pointer"><i class="fas fa-stop"></i> Close</button>'
          : '<button data-action="open" data-id="'+esc(s.id)+'" style="background:#059669;color:white;border:0;border-radius:8px;padding:8px 13px;font-weight:700;cursor:pointer"><i class="fas fa-play"></i> Open</button>';
        return '<tr style="border-top:1px solid #e2e8f0"><td style="padding:13px;font-weight:700;color:#0f172a">'+esc(title)+'</td><td style="padding:13px">'+esc(date)+'</td><td style="padding:13px">'+esc(s.target_program||s.program_type||'—')+'<div style="color:#64748b;font-size:11px">'+esc(s.target_block||s.block_term||'')+'</div></td><td style="padding:13px">'+status+'</td><td style="padding:13px;text-align:center">'+action+'</td></tr>';
      }).join('');
      rows.querySelectorAll('button[data-action]').forEach(btn=>btn.addEventListener('click',()=>setStatus(btn.dataset.id,btn.dataset.action)));
    } catch(error) {
      console.error('[Admin Attendance Sessions]',error);
      rows.innerHTML='<tr><td colspan="5" style="padding:24px;color:#b91c1c">Could not load sessions: '+esc(error.message)+'</td></tr>';
      summary.textContent='Session loading failed';
    }
  }
  async function setStatus(id, action) {
    if(busy)return;
    const opening=action==='open';
    if(!confirm((opening?'Open':'Close')+' this attendance session? '+(opening?'Students will be able to sign in.':'Students will no longer be able to sign in.')))return;
    busy=true;
    try {
      const client=db(); const {user}=await resolveInstitution();
      const update=opening
        ? {status:'active',is_active:true,opened_at:new Date().toISOString(),closed_at:null,opened_by:user.id}
        : {status:'closed',is_active:false,closed_at:new Date().toISOString()};
      let q=client.from('scheduled_sessions').update(update).eq('id',id);
      if(institutionId) q=q.eq('institution_id',institutionId);
      const {data,error}=await q.select('id');
      if(error)throw error;
      if(!data?.length)throw new Error('No session was updated. Check institutional administrator permissions.');
      notify(opening?'Attendance session opened. Students can now sign in.':'Attendance session closed. New sign-ins are stopped.','success');
      await load();
    } catch(error) { console.error(error); notify('Unable to '+action+' session: '+error.message,'error'); }
    finally {busy=false;}
  }
  window.AdminAttendanceSessions={open(){ensureModal();$('cnAdminSessionModal').style.display='block';load();},close};
})();
