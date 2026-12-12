/* Campus Nexus Platform Usage Analytics — isolated from academic analytics. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const state = { days: 30, profiles: [], sessions: [], institutions: [], modules: [], charts: {} };
  const client = () => window.sb || window.supabaseClient || window.db?.supabase || null;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const date = v => v ? new Date(v) : null;
  const validDate = v => date(v) && !Number.isNaN(date(v).getTime());
  const fmt = n => Number(n || 0).toLocaleString('en-KE');
  const since = days => Date.now() - days * 86400000;
  const activeAt = (p, days) => validDate(p.last_activity) && date(p.last_activity).getTime() >= since(days);
  const setText = (id, value) => { if ($(id)) $(id).textContent = value; };
  function chart(id, type, labels, datasets, options = {}) {
    if (!window.Chart || !$(id)) return;
    if (state.charts[id]) state.charts[id].destroy();
    state.charts[id] = new Chart($(id), {
      type, data: { labels, datasets },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: datasets.length > 1 } },
        scales: type === 'doughnut' ? {} : { y: { beginAtZero: true, ticks: { precision: 0 } } }, ...options }
    });
  }
  function render() {
    const p = state.profiles, s = state.sessions, inst = state.institutions;
    const days = state.days;
    const students = p.filter(x => String(x.role).toLowerCase() === 'student');
    const lecturers = p.filter(x => String(x.role).toLowerCase() === 'lecturer');
    const active = p.filter(x => activeAt(x, days));
    const dau = p.filter(x => activeAt(x, 1)).length;
    const wau = p.filter(x => activeAt(x, 7)).length;
    const mau = p.filter(x => activeAt(x, 30)).length;
    const newUsers = p.filter(x => validDate(x.created_at) && date(x.created_at).getTime() >= since(days)).length;
    const returning = p.filter(x => Number(x.login_count || 0) > 1).length;
    setText('cnpa-total-users', fmt(p.length));
    setText('cnpa-active-users', fmt(active.length));
    setText('cnpa-dau', fmt(dau)); setText('cnpa-wau', fmt(wau)); setText('cnpa-mau', fmt(mau));
    setText('cnpa-students', fmt(students.length)); setText('cnpa-lecturers', fmt(lecturers.length));
    setText('cnpa-new-users', fmt(newUsers)); setText('cnpa-returning-users', fmt(returning));
    setText('cnpa-sessions', fmt(s.filter(x => validDate(x.login_time) && date(x.login_time).getTime() >= since(days)).length));
    setText('cnpa-period-label', 'Last ' + days + ' days');
    const trendLabels = [], trendValues = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0,10);
      trendLabels.push(d.toLocaleDateString('en-KE',{day:'numeric',month:'short'}));
      trendValues.push(s.filter(x => validDate(x.login_time) && date(x.login_time).toISOString().slice(0,10) === key).length);
    }
    chart('cnpa-login-trend','line',trendLabels,[{label:'Logins',data:trendValues,tension:.32,fill:true,borderWidth:2}]);
    chart('cnpa-role-chart','doughnut',['Students','Lecturers','Other'],[
      {label:'Users',data:[students.length,lecturers.length,Math.max(0,p.length-students.length-lecturers.length)]}
    ]);
    const usage = new Map();
    p.forEach(x => { const id=x.institution_id || 'unassigned'; usage.set(id,(usage.get(id)||0)+1); });
    const names = new Map(inst.map(x => [x.id, x.name || x.short_code || 'Institution']));
    const rows = [...usage.entries()].sort((a,b)=>b[1]-a[1]);
    $('cnpa-institution-rows').innerHTML = rows.length ? rows.map(([id,count]) =>
      '<tr><td>'+esc(names.get(id) || (id==='unassigned'?'Unassigned institution':'Institution'))+'</td><td>'+fmt(count)+'</td><td>'+fmt(p.filter(x=>x.institution_id===id && activeAt(x,days)).length)+'</td><td>'+fmt(s.filter(x=>x.institution_id===id && validDate(x.login_time) && date(x.login_time).getTime()>=since(days)).length)+'</td></tr>'
    ).join('') : '<tr><td colspan="4">No institution usage data available.</td></tr>';
    const moduleCounts = new Map();
    state.modules.filter(x=>x.enabled).forEach(x=>moduleCounts.set(x.module_key,(moduleCounts.get(x.module_key)||0)+1));
    const moduleRows=[...moduleCounts.entries()].sort((a,b)=>b[1]-a[1]);
    $('cnpa-module-rows').innerHTML=moduleRows.length?moduleRows.map(([key,count])=>'<tr><td>'+esc(key.replace(/[_-]/g,' '))+'</td><td>'+fmt(count)+'</td></tr>').join(''):'<tr><td colspan="2">No enabled-module records found.</td></tr>';
    setText('cnpa-source-note','Live Supabase records · refreshed '+new Date().toLocaleString('en-KE',{timeZone:'Africa/Nairobi'}));
  }
  async function load() {
    const db=client(), status=$('cnpa-status');
    if(!db){status.textContent='Database client unavailable. Refresh Superadmin and try again.';return;}
    status.textContent='Verifying platform administrator access…';
    const {data:allowed,error:authError}=await db.rpc('is_current_user_superadmin');
    if(authError || allowed!==true){status.textContent='Access denied or verification unavailable. This dashboard is restricted to authenticated platform superadmins.';return;}
    status.textContent='Loading tenant-wide usage data…';
    const results=await Promise.all([
      db.from('consolidated_user_profiles_table').select('user_id,role,status,created_at,last_login,last_activity,login_count,institution_id').limit(5000),
      db.from('user_sessions').select('user_id,institution_id,login_time,last_activity,is_active').order('login_time',{ascending:false}).limit(10000),
      db.from('institutions').select('id,name,short_code,status').limit(2000),
      db.from('institution_modules').select('institution_id,module_key,enabled').limit(10000)
    ]);
    const failed=results.find(r=>r.error);
    if(failed){console.error('[Platform Analytics] query failed',failed.error);status.textContent='Unable to load one or more analytics sources. Check Superadmin SELECT policies for profiles, sessions, institutions and institution modules.';return;}
    state.profiles=results[0].data||[]; state.sessions=results[1].data||[];
    state.institutions=results[2].data||[]; state.modules=results[3].data||[];
    render(); status.textContent='Analytics loaded successfully.'; 
  }
  function mount(){
    if(!$('cnpa-refresh'))return;
    $('cnpa-refresh').addEventListener('click',load);
    $('cnpa-range').addEventListener('change',e=>{state.days=Number(e.target.value)||30;if(state.profiles.length)render();});
    load();
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
  window.CampusNexusPlatformAnalytics={refresh:load};
})();