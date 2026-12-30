/* Campus Nexus — Global Examination Action Audit v2
 * Visible to global Admin/Super Admin accounts only. Database RLS is authoritative.
 */
(() => {
  'use strict';
  const KEY = 'cn-exam-action-audit-v1';
  const state = { page: 0, size: 100, action: 'ALL', search: '', rows: [], count: 0, loading: false };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const client = () => {
    const existing = window.sb || window.supabaseClient || window.db?.supabase;
    if (existing && typeof existing.from === 'function' && existing.auth) return existing;
    if (window.supabase?.createClient) {
      window[KEY] ||= window.supabase.createClient(
        'https://irahplkvocaakjxuisto.supabase.co',
        'sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX',
        { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } }
      );
      return window[KEY];
    }
    return null;
  };
  const time = value => {
    if (!value) return '—';
    try { return new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Africa/Nairobi' }).format(new Date(value)); }
    catch (_) { return String(value); }
  };
  const actionName = value => String(value || '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  async function isGlobalAdmin(db) {
    const { data: sessionData, error: sessionError } = await db.auth.getSession();
    if (sessionError || !sessionData?.session?.user?.id) return false;
    const uid = sessionData.session.user.id;
    try {
      const { data, error } = await db.from('consolidated_user_profiles_table')
        .select('role,status,login_enabled').eq('user_id', uid).maybeSingle();
      if (!error && data) {
        const role = String(data.role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
        return ['admin', 'superadmin', 'super_admin'].includes(role) &&
          ['active', 'approved'].includes(String(data.status || '').toLowerCase()) &&
          data.login_enabled !== false;
      }
    } catch (_) {}
    try {
      const { data, error } = await db.rpc('is_admin_or_superadmin');
      return !error && data === true;
    } catch (_) { return false; }
  }
  // Sit beside Audit Logs in the sidebar so nothing floats over the dashboard.
  function mountInSidebar(button) {
    const sibling = document.querySelector('#sidebar a[data-tab="audit"]');
    const item = sibling?.closest('li');
    if (!item) return false;
    for (const name of ['style', 'onmouseover', 'onmouseout']) {
      if (sibling.hasAttribute(name)) button.setAttribute(name, sibling.getAttribute(name));
    }
    button.href = '#';
    button.innerHTML = '<i class="fas fa-clipboard-list" style="width: 18px; text-align: center; font-size: 12px;"></i><span>Exam Action Audit</span>';
    button.addEventListener('click', event => {
      event.preventDefault();
      // Close the phone drawer so it does not cover the audit panel.
      document.getElementById('sidebar')?.classList.remove('active');
      document.getElementById('overlay')?.classList.remove('active');
      document.body.classList.remove('sidebar-open');
      open();
    });
    const row = document.createElement('li');
    row.appendChild(button);
    item.after(row);
    return true;
  }
  function mount() {
    if (document.getElementById('cnExamActionAuditButton') || document.getElementById('cnExamActionAuditLink')) return;
    const link = document.createElement('a');
    link.id = 'cnExamActionAuditLink';
    const inSidebar = mountInSidebar(link);
    const button = document.createElement('button');
    button.id = 'cnExamActionAuditButton';
    button.type = 'button';
    button.innerHTML = '<i class="fas fa-clipboard-list"></i> Exam Action Audit';
    button.style.cssText = 'all:initial;box-sizing:border-box!important;position:fixed!important;right:20px!important;top:82px!important;bottom:auto!important;left:auto!important;z-index:10020!important;display:inline-flex!important;flex:0 0 auto!important;align-items:center!important;justify-content:center!important;gap:9px!important;width:auto!important;min-width:0!important;max-width:calc(100vw - 32px)!important;height:auto!important;min-height:0!important;max-height:none!important;margin:0!important;padding:12px 16px!important;overflow:visible!important;white-space:nowrap!important;border:0!important;border-radius:10px!important;background:#082f49!important;color:#fff!important;font:700 13px/1.25 Inter,system-ui,sans-serif!important;box-shadow:0 8px 24px #082f4933!important;cursor:pointer!important;transform:none!important;';
    button.addEventListener('click', open);
    if (!inSidebar) document.body.appendChild(button);
    const style = document.createElement('style');
    style.textContent = '.cn-audit-overlay{position:fixed;inset:0;z-index:10030;background:rgba(2,18,32,.68);display:none;align-items:center;justify-content:center;padding:16px}.cn-audit-panel{width:min(1500px,100%);max-height:92vh;overflow:auto;background:#f8fafc;border-radius:16px;box-shadow:0 24px 80px #0005;color:#102a43;font-family:Inter,system-ui,sans-serif}.cn-audit-head{position:sticky;top:0;background:#082f49;color:#fff;padding:18px 22px;display:flex;align-items:center;justify-content:space-between;gap:12px;z-index:2}.cn-audit-controls{display:flex;gap:9px;flex-wrap:wrap;padding:16px 20px;background:#fff;border-bottom:1px solid #e2e8f0}.cn-audit-controls input,.cn-audit-controls select{padding:10px 12px;border:1px solid #cbd5e1;border-radius:8px;font:inherit;min-width:180px}.cn-audit-panel button{cursor:pointer;border:1px solid #cbd5e1;border-radius:8px;padding:9px 12px;background:#fff;color:#102a43;font-weight:700}.cn-audit-panel .cn-primary{background:#0f766e;color:#fff;border-color:#0f766e}.cn-audit-table-wrap{overflow:auto;padding:0 20px 14px}.cn-audit-panel table{width:100%;border-collapse:collapse;background:#fff;font-size:12px;min-width:1100px}.cn-audit-panel th{position:sticky;top:0;background:#eaf1f6;text-align:left;padding:11px;white-space:nowrap}.cn-audit-panel td{border-top:1px solid #e2e8f0;padding:11px;vertical-align:top}.cn-audit-meta{max-width:280px;white-space:pre-wrap;overflow-wrap:anywhere;color:#64748b}.cn-audit-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px 20px 18px}.cn-audit-muted{color:#64748b;font-size:12px}@media(max-width:700px){#cnExamActionAuditButton{top:auto;bottom:18px;right:12px;padding:11px 13px}.cn-audit-overlay{padding:6px}.cn-audit-panel{max-height:96vh;border-radius:12px}.cn-audit-head{padding:14px}.cn-audit-controls{padding:12px}.cn-audit-controls input,.cn-audit-controls select{width:100%;min-width:0}}';
    document.head.appendChild(style);
    const buttonFix = document.createElement('style');
    buttonFix.id = 'cnExamActionAuditButtonFix';
    buttonFix.textContent = '#cnExamActionAuditButton{all:initial!important;box-sizing:border-box!important;position:fixed!important;z-index:10020!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;gap:9px!important;width:max-content!important;min-width:0!important;max-width:calc(100vw - 24px)!important;height:auto!important;min-height:0!important;max-height:none!important;padding:12px 16px!important;margin:0!important;overflow:visible!important;white-space:nowrap!important;border:0!important;border-radius:10px!important;background:#082f49!important;color:#fff!important;font:700 13px/1.25 Inter,system-ui,sans-serif!important;box-shadow:0 8px 24px #082f4933!important;cursor:pointer!important;transform:none!important}#cnExamActionAuditButton i{display:inline-block!important;width:auto!important;height:auto!important;line-height:1!important}@media(max-width:700px){#cnExamActionAuditButton{top:auto!important;right:12px!important;bottom:calc(18px + env(safe-area-inset-bottom,0px))!important;left:auto!important;padding:11px 13px!important}}';
    document.head.appendChild(buttonFix);
    const overlay = document.createElement('div');
    overlay.id = 'cnExamAuditOverlay';
    overlay.className = 'cn-audit-overlay';
    overlay.innerHTML = '<section class="cn-audit-panel" role="dialog" aria-modal="true" aria-labelledby="cnExamAuditTitle"><header class="cn-audit-head"><div><div id="cnExamAuditTitle" style="font-size:20px;font-weight:900">Examination Action Audit</div><div style="font-size:12px;opacity:.8;margin-top:4px">Global record of Retake, Reset and automatic submission events</div></div><button id="cnExamAuditClose" aria-label="Close audit" style="background:transparent;color:#fff;border-color:#64748b;font-size:20px">×</button></header><div class="cn-audit-controls"><select id="cnExamAuditAction"><option value="ALL">All actions</option><option value="RETAKE">Retakes</option><option value="RESET">Resets</option><option value="AUTO_SUBMIT">Automatic submissions</option></select><input id="cnExamAuditSearch" type="search" placeholder="Filter this page: exam, student, actor…"><button id="cnExamAuditRefresh" class="cn-primary">↻ Refresh</button><button id="cnExamAuditCsv">Export all matching CSV</button></div><div id="cnExamAuditNotice" class="cn-audit-muted" style="padding:12px 20px">Loading examination audit history…</div><div class="cn-audit-table-wrap"><table><thead><tr><th>Date &amp; time (EAT)</th><th>Action</th><th>Examination</th><th>Institution ID</th><th>Student</th><th>Actor</th><th>Role</th><th>Attempt</th><th>State change</th><th>Deleted answer rows</th><th>Details</th></tr></thead><tbody id="cnExamAuditRows"><tr><td colspan="11">Loading…</td></tr></tbody></table></div><footer class="cn-audit-foot"><span id="cnExamAuditPageInfo" class="cn-audit-muted"></span><div style="display:flex;gap:8px"><button id="cnExamAuditPrev">Previous</button><button id="cnExamAuditNext">Next</button></div></footer></section>';
    overlay.addEventListener('click', event => { if (event.target === overlay) close(); });
    document.body.appendChild(overlay);
    document.getElementById('cnExamAuditClose').addEventListener('click', close);
    document.getElementById('cnExamAuditRefresh').addEventListener('click', () => { state.page = 0; load(); });
    document.getElementById('cnExamAuditPrev').addEventListener('click', () => { if (state.page > 0) { state.page--; load(); } });
    document.getElementById('cnExamAuditNext').addEventListener('click', () => { if ((state.page + 1) * state.size < state.count) { state.page++; load(); } });
    document.getElementById('cnExamAuditAction').addEventListener('change', event => { state.action = event.target.value; state.page = 0; load(); });
    document.getElementById('cnExamAuditSearch').addEventListener('input', event => { state.search = event.target.value.trim().toLowerCase(); render(); });
    document.getElementById('cnExamAuditCsv').addEventListener('click', exportCsv);
  }
  function open() {
    const overlay = document.getElementById('cnExamAuditOverlay');
    if (!overlay) return;
    overlay.style.display = 'flex';
    state.page = 0;
    load();
  }
  function close() { const overlay = document.getElementById('cnExamAuditOverlay'); if (overlay) overlay.style.display = 'none'; }
  async function load() {
    if (state.loading) return;
    state.loading = true;
    const db = client();
    const notice = document.getElementById('cnExamAuditNotice');
    const rows = document.getElementById('cnExamAuditRows');
    if (!db) { notice.textContent = 'Secure database connection is unavailable. Refresh the dashboard and try again.'; state.loading = false; return; }
    notice.textContent = 'Loading audit history…';
    rows.innerHTML = '<tr><td colspan="11">Loading…</td></tr>';
    try {
      let query = db.from('exam_action_audit_logs').select('id,created_at,action_type,exam_id,exam_name,institution_id,student_id,student_name,actor_id,actor_name,actor_email,actor_role,attempt_id,attempt_number,previous_status,new_status,deleted_answer_rows,deleted_grade_rows,metadata', { count: 'exact' }).order('created_at', { ascending: false });
      if (state.action !== 'ALL') query = query.eq('action_type', state.action);
      const from = state.page * state.size;
      const { data, error, count } = await query.range(from, from + state.size - 1);
      if (error) throw error;
      state.rows = data || [];
      state.count = Number(count || 0);
      notice.textContent = state.count + ' audit event(s) recorded. Times are displayed in East Africa Time (EAT).';
      render();
    } catch (error) {
      console.error('[Exam Action Audit] Load failed:', error);
      notice.textContent = 'Could not load the audit history: ' + (error.message || error);
      rows.innerHTML = '<tr><td colspan="11">Audit access is restricted to Global Admin / Super Admin accounts. No records have been changed.</td></tr>';
      state.rows = []; state.count = 0;
    } finally { state.loading = false; }
  }
  function visibleRows() {
    if (!state.search) return state.rows;
    return state.rows.filter(row => [row.exam_name,row.exam_id,row.student_name,row.student_id,row.actor_name,row.actor_email,row.actor_role,row.action_type].join(' ').toLowerCase().includes(state.search));
  }
  function render() {
    const rows = visibleRows();
    const body = document.getElementById('cnExamAuditRows');
    if (!body) return;
    if (!rows.length) body.innerHTML = '<tr><td colspan="11">No matching examination actions on this page.</td></tr>';
    else body.innerHTML = rows.map(row => {
      const meta = JSON.stringify(row.metadata || {}, null, 2);
      const stateChange = (row.previous_status || '—') + ' → ' + (row.new_status || '—');
      return '<tr><td style="white-space:nowrap">' + esc(time(row.created_at)) +
        '</td><td><strong>' + esc(actionName(row.action_type)) + '</strong>' +
        '</td><td>' + esc(row.exam_name || 'Exam') + '<div class="cn-audit-muted">ID ' + esc(row.exam_id) + '</div>' +
        '</td><td title="' + esc(row.institution_id || '') + '">' + esc(row.institution_id ? String(row.institution_id).slice(0,8) : '—') + '</td><td>' + esc(row.student_name || 'Student') + '<div class="cn-audit-muted">' + esc(row.student_id) + '</div>' +
        '</td><td>' + esc(row.actor_name || 'Automated system') + '<div class="cn-audit-muted">' + esc(row.actor_email || '—') + '</div>' +
        '</td><td>' + esc(row.actor_role || 'System') +
        '</td><td>' + esc(row.attempt_number ?? '—') +
        '</td><td>' + esc(stateChange) +
        '</td><td>' + esc(row.deleted_answer_rows || 0) + ' answers / ' + esc(row.deleted_grade_rows || 0) + ' grade rows' +
        '</td><td><details><summary style="cursor:pointer;color:#0f766e">View details</summary><pre class="cn-audit-meta">' + esc(meta) + '</pre></details></td></tr>';
    }).join('');
    const info = document.getElementById('cnExamAuditPageInfo');
    if (info) info.textContent = 'Page ' + (state.page + 1) + ' of ' + Math.max(1, Math.ceil(state.count / state.size)) + ' · ' + state.count + ' total events';
    const prev = document.getElementById('cnExamAuditPrev'), next = document.getElementById('cnExamAuditNext');
    if (prev) prev.disabled = state.page <= 0;
    if (next) next.disabled = (state.page + 1) * state.size >= state.count;
  }
  async function exportCsv() {
    const button = document.getElementById('cnExamAuditCsv');
    const notice = document.getElementById('cnExamAuditNotice');
    if (button) { button.disabled = true; button.textContent = 'Preparing full export…'; }
    try {
      const db = client();
      if (!db) throw new Error('Secure database connection is unavailable.');
      const all = [];
      for (let from = 0; from < state.count; from += 500) {
        let query = db.from('exam_action_audit_logs')
          .select('id,created_at,action_type,exam_id,exam_name,institution_id,student_id,student_name,actor_id,actor_name,actor_email,actor_role,attempt_id,attempt_number,previous_status,new_status,deleted_answer_rows,deleted_grade_rows,metadata')
          .order('created_at', { ascending: false });
        if (state.action !== 'ALL') query = query.eq('action_type', state.action);
        const { data, error } = await query.range(from, from + 499);
        if (error) throw error;
        all.push(...(data || []));
        if (!data || data.length < 500) break;
      }
      const records = state.search ? all.filter(row =>
        [row.exam_name,row.exam_id,row.institution_id,row.student_name,row.student_id,row.actor_name,row.actor_email,row.actor_role,row.action_type]
          .join(' ').toLowerCase().includes(state.search)
      ) : all;
      const cols = ['created_at','action_type','exam_name','exam_id','institution_id','student_name','student_id','actor_name','actor_email','actor_role','attempt_number','previous_status','new_status','deleted_answer_rows','deleted_grade_rows','metadata'];
      const lines = [cols.join(','), ...records.map(row => cols.map(col => {
        const value = col === 'metadata' ? JSON.stringify(row.metadata || {}) : (row[col] ?? '');
        return '"' + String(value).replace(/"/g,'""') + '"';
      }).join(','))];
      const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'campus-nexus-exam-action-audit-all-' + state.action.toLowerCase() + '.csv'; a.click();
      URL.revokeObjectURL(url);
      if (notice) notice.textContent = 'Exported ' + records.length + ' matching audit record(s).';
    } catch (error) {
      if (notice) notice.textContent = 'CSV export failed: ' + (error.message || error);
    } finally {
      if (button) { button.disabled = false; button.textContent = 'Export all matching CSV'; }
    }
  }
  async function init() {
    const db = client();
    if (!db) return;
    if (!(await isGlobalAdmin(db))) return;
    mount();
    console.info('[Exam Action Audit] Global admin audit controls mounted.');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
