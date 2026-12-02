'use strict';
/*
 * CN-SEB management workspace. Reuses the existing Admin Exams navigation
 * and server-authorised Supabase RPCs; never trusts client-supplied roles.
 */
(function () {
  const titles = {
    cnsebOverview: ['Secure Browser Overview', 'Examination security and device monitoring'],
    cnsebDevices: ['Devices & Installations', 'Registered computers, app versions and enrollment'],
    cnsebSessions: ['Live Exam Sessions', 'Active secure examination sessions'],
    cnsebAlerts: ['Security Events', 'Secure Browser and device security incidents'],
    cnsebAudit: ['Device Audit Trail', 'Enrollment, update, revocation and administrator history']
  };
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let client = null;
  let institutionId = null;
  let loading = false;

  function setWorkspaceTitle(tab) {
    const item = titles[tab];
    if (!item) return false;
    const title = document.getElementById('pageTitle');
    const subtitle = document.getElementById('pageSubtitle');
    if (title) title.textContent = item[0];
    if (subtitle) subtitle.textContent = item[1];
    return true;
  }
  function installNavigation() {
    if (typeof window.switchTab !== 'function' || window.switchTab.__cnsebWrapped) return false;
    const original = window.switchTab;
    const wrapped = function (tab) {
      original.call(this, tab);
      setWorkspaceTitle(tab);
      if (tab === 'cnsebOverview') loadOverview();
      if (tab === 'cnsebDevices') loadDevices();
      if (tab === 'cnsebSessions') loadSessions();
      if (tab === 'cnsebAlerts') loadAlerts();
      if (tab === 'cnsebAudit') loadAudit();
    };
    wrapped.__cnsebWrapped = true;
    window.switchTab = wrapped;
    return true;
  }
  if (!installNavigation()) {
    let attempts = 0;
    const retry = window.setInterval(() => {
      attempts += 1;
      if (installNavigation() || attempts >= 30) window.clearInterval(retry);
    }, 100);
  }

  async function initialise() {
    client = window.sb || window.supabaseClient;
    if (!client?.auth) return;
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return;
    const { data: profile } = await client.from('consolidated_user_profiles_table')
      .select('institution_id,role').eq('user_id', user.id).maybeSingle();
    institutionId = profile?.institution_id || null;
    await Promise.all([loadOverview(), loadDevices(), loadSessions(), loadAlerts(), loadAudit()]);
  }

  async function loadOverview() {
    if (!client) return;
    const status = document.getElementById('cnsebWorkspaceStatus');
    const readiness = document.getElementById('cnsebReadinessMessage');
    const values = {
      registered_devices: 'cnsebRegisteredDevices',
      active_sessions: 'cnsebActiveSessions',
      app_installations: 'cnsebInstallations',
      running_apps: 'cnsebRunningApps',
      open_security_events: 'cnsebOpenEvents'
    };
    Object.values(values).forEach(id => {
      const node = document.getElementById(id);
      if (node) node.textContent = '…';
    });
    if (status) status.innerHTML = '<i class="fas fa-circle-notch fa-spin"></i> Checking monitoring services';
    const { data, error } = await client.rpc('cnseb_admin_get_overview', {
      p_institution_id: institutionId
    });
    if (error) {
      Object.values(values).forEach(id => {
        const node = document.getElementById(id);
        if (node) node.textContent = '—';
      });
      if (status) status.innerHTML = '<i class="fas fa-triangle-exclamation"></i> Monitoring unavailable';
      if (readiness) readiness.textContent = 'The monitoring service could not return live metrics. Check the administrator session and the CN-SEB monitoring RPC permissions, then refresh.';
      console.error('CN-SEB overview metrics failed:', error);
      return;
    }
    Object.entries(values).forEach(([field, id]) => {
      const node = document.getElementById(id);
      if (node) node.textContent = Number(data?.[field] ?? 0).toLocaleString();
    });
    if (status) status.innerHTML = '<i class="fas fa-circle"></i> Live monitoring connected';
    if (readiness) {
      const generated = data?.generated_at ? new Date(data.generated_at) : new Date();
      readiness.textContent = 'Metrics are live and institution-scoped. Active sessions use a 90-second heartbeat window; app installations count registered CN-SEB clients, not installer downloads. Last updated ' + generated.toLocaleString('en-KE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Nairobi' }) + ' (Kenya time).';
    }
  }

  function deviceHost() { return document.getElementById('cnsebDeviceTableHost'); }
  async function loadDevices() {
    const host = deviceHost();
    if (!host || !client) return;
    host.innerHTML = '<div class="cnseb-empty"><i class="fas fa-spinner fa-spin"></i><strong>Loading registered devices…</strong></div>';
    const { data, error } = await client.rpc('cnseb_admin_list_devices', { p_institution_id: institutionId });
    if (error) {
      host.innerHTML = '<div class="cnseb-empty"><i class="fas fa-triangle-exclamation"></i><strong>Could not load device registrations</strong><span>' + esc(error.message) + '</span></div>';
      return;
    }
    const rows = data?.devices || [];
    if (!rows.length) {
      host.innerHTML = '<div class="cnseb-empty"><i class="fas fa-laptop"></i><strong>No registered computers yet</strong><span>When a student launches CN-SEB from the signed-in portal, the installation will appear here for approval.</span></div>';
      return;
    }
    host.innerHTML = '<div style="overflow:auto"><table style="width:100%;min-width:1250px;border-collapse:collapse"><thead><tr>' +
      ['Student','Computer','Platform','Version','Approval','App status','Last IP','Approx. location','Last check-in','Actions'].map(x=>'<th style="padding:11px;text-align:left;background:#f5f8fb;color:#476174;font-size:11px">'+x+'</th>').join('') +
      '</tr></thead><tbody>' + rows.map(d => {
        const status = String(d.approval_status || 'pending');
        const action = status === 'pending'
          ? '<button data-device-action="approved" data-device-id="'+esc(d.id)+'" class="cnseb-action">Approve</button> <button data-device-action="revoked" data-device-id="'+esc(d.id)+'" class="cnseb-action cnseb-danger">Reject</button>'
          : status === 'approved'
            ? '<button data-device-action="suspended" data-device-id="'+esc(d.id)+'" class="cnseb-action cnseb-warning">Suspend</button> <button data-device-action="revoked" data-device-id="'+esc(d.id)+'" class="cnseb-action cnseb-danger">Revoke</button>'
            : '<button data-device-action="approved" data-device-id="'+esc(d.id)+'" class="cnseb-action">Approve</button>';
        const location = [d.ip_city, d.ip_region, d.ip_country].filter(Boolean).join(', ') || 'Not available';
        const appState = d.app_running ? '<b style="color:#047857">Running now</b>' : '<b style="color:#64748b">Offline / stale</b>';
        return '<tr><td style="padding:11px;border-bottom:1px solid #e8eef4"><b>'+esc(d.student_name||'Student')+'</b><small style="display:block;color:#8191a2">'+esc(d.student_id)+'</small></td>' +
          '<td style="padding:11px;border-bottom:1px solid #e8eef4">'+esc(d.device_name||'Windows computer')+'<small style="display:block;color:#8191a2">'+esc(d.device_details?.architecture||'')+'</small></td>' +
          '<td style="padding:11px;border-bottom:1px solid #e8eef4">'+esc(d.platform||'—')+'</td><td style="padding:11px;border-bottom:1px solid #e8eef4">'+esc(d.app_version||'—')+'</td>' +
          '<td style="padding:11px;border-bottom:1px solid #e8eef4"><b>'+esc(status.replace('_',' '))+'</b></td>' +
          '<td style="padding:11px;border-bottom:1px solid #e8eef4">'+appState+'<small style="display:block;color:#8191a2">'+esc(d.app_heartbeat_at||'No app heartbeat')+'</small></td>' +
          '<td style="padding:11px;border-bottom:1px solid #e8eef4">'+esc(d.last_ip||'—')+'</td>' +
          '<td style="padding:11px;border-bottom:1px solid #e8eef4">'+esc(location)+'<small style="display:block;color:#8191a2">'+esc(d.ip_timezone||'')+'</small></td>' +
          '<td style="padding:11px;border-bottom:1px solid #e8eef4">'+esc(d.last_seen_at||d.first_registered||'—')+'</td>' +
          '<td style="padding:11px;border-bottom:1px solid #e8eef4;white-space:nowrap">'+action+'</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  async function loadSessions() {
    const host = document.getElementById('cnsebSessionTableHost');
    if (!host || !client) return;
    host.innerHTML = '<div class="cnseb-empty"><i class="fas fa-spinner fa-spin"></i><strong>Loading live sessions…</strong></div>';
    const rpc = institutionId ? 'get_cnseb_institution_monitor' : 'get_cnseb_superadmin_monitor';
    const args = institutionId ? { p_institution_id: institutionId } : { p_institution_id: null };
    const { data, error } = await client.rpc(rpc, args);
    if (error) {
      host.innerHTML = '<div class="cnseb-empty"><i class="fas fa-triangle-exclamation"></i><strong>Could not load live sessions</strong><span>'+esc(error.message)+'</span></div>';
      return;
    }
    const rows = data?.sessions || [];
    if (!rows.length) {
      host.innerHTML = '<div class="cnseb-empty"><i class="fas fa-desktop"></i><strong>No active or recent sessions</strong><span>Validated exam sessions will appear here while candidates are sitting examinations.</span></div>';
      return;
    }
    host.innerHTML = '<div style="overflow:auto"><table style="width:100%;min-width:900px;border-collapse:collapse"><thead><tr><th>Student</th><th>Exam</th><th>Started</th><th>Last heartbeat</th><th>IP address</th><th>Approx. location</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
      rows.map(s=>'<tr><td>'+esc(s.student_id)+'</td><td>'+esc(s.exam_title||s.exam_id)+'</td><td>'+esc(s.claimed_at||'—')+'</td><td>'+esc(s.last_heartbeat||'—')+'</td><td>'+esc(s.ip_address||'—')+'</td><td>'+esc([s.ip_city,s.ip_region,s.ip_country].filter(Boolean).join(', ')||'—')+'</td><td><b>'+(s.is_active?'Active':'Stale')+'</b></td><td><button class="cnseb-action cnseb-danger" data-release-session="1" data-student-id="'+esc(s.student_id)+'" data-exam-id="'+esc(s.exam_id)+'">Release</button></td></tr>').join('') +
      '</tbody></table></div>';
  }

  async function loadAlerts() {
    const host = document.getElementById('cnsebAlertsTableHost');
    if (!host || !client) return;
    host.innerHTML = '<div class="cnseb-empty"><i class="fas fa-spinner fa-spin"></i><strong>Loading security events…</strong></div>';
    let query = client.from('exam_proctoring_logs')
      .select('timestamp,student_name,student_reg_number,exam_name,event_type,severity,details,device_info,institution_id')
      .order('timestamp', { ascending: false }).limit(100);
    if (institutionId) query = query.eq('institution_id', institutionId);
    const { data, error } = await query;
    if (error) {
      host.innerHTML = '<div class="cnseb-empty"><i class="fas fa-triangle-exclamation"></i><strong>Could not load security events</strong><span>'+esc(error.message)+'</span></div>';
      return;
    }
    if (!data?.length) {
      host.innerHTML = '<div class="cnseb-empty"><i class="fas fa-shield-halved"></i><strong>No recent security events</strong><span>Proctoring and desktop-client security events will appear here.</span></div>';
      return;
    }
    host.innerHTML = '<div style="overflow:auto"><table style="width:100%;min-width:780px;border-collapse:collapse"><thead><tr><th>Time</th><th>Student</th><th>Exam</th><th>Event</th><th>Severity</th><th>Device</th></tr></thead><tbody>' +
      data.map(e=>'<tr><td>'+esc(e.timestamp||'—')+'</td><td>'+esc(e.student_name||e.student_reg_number||'Student')+'</td><td>'+esc(e.exam_name||'—')+'</td><td>'+esc(e.event_type||'—')+'</td><td><b>'+esc(e.severity||'info')+'</b></td><td>'+esc(e.device_info||'—')+'</td></tr>').join('') +
      '</tbody></table></div>';
  }

  async function loadAudit() {
    const host = document.getElementById('cnsebAuditTableHost');
    if (!host || !client) return;
    host.innerHTML = '<div class="cnseb-empty"><i class="fas fa-spinner fa-spin"></i><strong>Loading device audit trail…</strong></div>';
    const { data, error } = await client.rpc('cnseb_admin_list_audit', { p_institution_id: institutionId });
    if (error) {
      host.innerHTML = '<div class="cnseb-empty"><i class="fas fa-triangle-exclamation"></i><strong>Could not load device audit trail</strong><span>'+esc(error.message)+'</span></div>';
      return;
    }
    const rows = data?.events || [];
    if (!rows.length) {
      host.innerHTML = '<div class="cnseb-empty"><i class="fas fa-clipboard-list"></i><strong>No device audit events yet</strong><span>Enrollment, approval, revocation and secure-session actions will be recorded here.</span></div>';
      return;
    }
    host.innerHTML = '<div style="overflow:auto"><table style="width:100%;min-width:700px;border-collapse:collapse"><thead><tr><th>Time</th><th>Event</th><th>Actor</th><th>Device registration</th><th>Details</th></tr></thead><tbody>' +
      rows.map(a=>'<tr><td>'+esc(a.created_at||'—')+'</td><td><b>'+esc(a.event_type||'—')+'</b></td><td>'+esc(a.actor_id||'System')+'</td><td>'+esc(a.device_registration_id||'—')+'</td><td><code>'+esc(JSON.stringify(a.details||{}))+'</code></td></tr>').join('') +
      '</tbody></table></div>';
  }

  document.addEventListener('click', async event => {
    const release = event.target.closest('[data-release-session][data-student-id][data-exam-id]');
    if (release && client && !release.disabled) {
      if (!window.confirm('Release this examination session? The student will need to relaunch from the approved computer.')) return;
      release.disabled = true;
      const { error } = await client.rpc('cnseb_admin_release_exam_session', {
        p_student_id: release.dataset.studentId,
        p_exam_id: Number(release.dataset.examId)
      });
      if (error) {
        window.alert('Session release failed: ' + error.message);
        release.disabled = false;
      } else {
        await loadSessions();
      }
      return;
    }
    const button = event.target.closest('[data-device-action][data-device-id]');
    if (!button || !client || button.disabled) return;
    const nextStatus = button.dataset.deviceAction;
    const promptText = nextStatus === 'approved' ? 'Approve this computer for secure examinations?' :
      nextStatus === 'suspended' ? 'Suspend this computer registration?' : 'Revoke this computer registration?';
    if (!window.confirm(promptText)) return;
    button.disabled = true;
    const { error } = await client.rpc('cnseb_admin_set_device_status', {
      p_device_id: button.dataset.deviceId, p_status: nextStatus
    });
    if (error) {
      window.alert('Device update failed: ' + error.message);
      button.disabled = false;
      return;
    }
    await loadDevices();
  });

  document.addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    style.textContent = '.cnseb-action{border:0;border-radius:7px;padding:7px 10px;background:#087f64;color:#fff;font-size:11px;font-weight:700;cursor:pointer}.cnseb-warning{background:#b7791f}.cnseb-danger{background:#a92d2d}.cnseb-action:disabled{opacity:.5;cursor:wait}';
    document.head.appendChild(style);
    const refresh = document.getElementById('cnsebDevicesRefresh');
    refresh?.addEventListener('click', loadDevices);
    document.getElementById('cnsebOverviewRefresh')?.addEventListener('click', loadOverview);
    document.getElementById('cnsebSessionsRefresh')?.addEventListener('click', loadSessions);
    document.getElementById('cnsebAlertsRefresh')?.addEventListener('click', loadAlerts);
    document.getElementById('cnsebAuditRefresh')?.addEventListener('click', loadAudit);
    initialise();

    // Refresh operational signals while an administrator is viewing the
    // monitoring workspace. Avoid background polling when the tab is hidden.
    // RPCs remain institution-scoped and server-authorised.
    window.setInterval(() => {
      if (document.visibilityState !== 'visible' || !client) return;
      loadOverview();
      loadSessions();
      const activeTab = document.querySelector('[data-tab].active, .tab-button.active');
      const tabName = activeTab?.dataset?.tab || '';
      if (tabName === 'cnsebDevices') loadDevices();
      if (tabName === 'cnsebAlerts') loadAlerts();
      if (tabName === 'cnsebAudit') loadAudit();
    }, 15000);
  });

  window.CampusNexusSecureBrowserWorkspace = Object.freeze({
    tabs: Object.keys(titles),
    open: function (tab) {
      if (!titles[tab] || typeof window.switchTab !== 'function') return false;
      window.switchTab(tab);
      return true;
    },
    refreshOverview: loadOverview,
    refreshDevices: loadDevices,
    refreshSessions: loadSessions
  });
})();
