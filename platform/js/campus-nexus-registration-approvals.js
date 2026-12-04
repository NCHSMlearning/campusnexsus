/* Campus Nexus — institution-scoped registration approvals for Super Admin. */
(() => {
  'use strict';
  if (window.__cnRegistrationApprovalsReady) return;
  window.__cnRegistrationApprovalsReady = true;

  const $ = id => document.getElementById(id);
  const state = { rows: [], loading: false, busyUserId: null };
  const pendingStates = ['pending', 'pending_application', 'submitted', 'awaiting_approval'];
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  })[ch]);

  function db() {
    return [window.sb, window.supabaseClient, window.supabase, window.NCHSMLogin?.supabase]
      .find(client => client && typeof client.from === 'function' && client.auth);
  }
  function notify(message, type='info') {
    if (typeof window.showNotification === 'function') window.showNotification(message, type);
    else if (typeof window.showFeedback === 'function') window.showFeedback(message, type);
    else console[type === 'error' ? 'error' : 'log']('[Registration approvals]', message);
  }
  function setMessage(message, isError=false) {
    const node = $('cnRegistrationApprovalMessage');
    if (node) { node.textContent = message || ''; node.classList.toggle('is-error', !!isError); }
  }
  function getSearch() {
    return String($('cnRegistrationApprovalSearch')?.value || '').trim().toLowerCase();
  }
  function getRole() { return $('cnRegistrationApprovalRole')?.value || 'all'; }
  function filteredRows() {
    const q = getSearch(), role = getRole();
    return state.rows.filter(row => {
      const matchesRole = role === 'all' || String(row.role || '').toLowerCase() === role;
      const haystack = [row.full_name,row.email,row.program,row.department,row.student_id,row.admission_number,row.staff_id]
        .join(' ').toLowerCase();
      return matchesRole && (!q || haystack.includes(q));
    });
  }
  function render() {
    const rows = filteredRows();
    const students = state.rows.filter(r => String(r.role).toLowerCase() === 'student').length;
    const lecturers = state.rows.filter(r => String(r.role).toLowerCase() === 'lecturer').length;
    if ($('cnRegistrationPendingCount')) $('cnRegistrationPendingCount').textContent = state.rows.length.toLocaleString();
    if ($('cnRegistrationStudentCount')) $('cnRegistrationStudentCount').textContent = students.toLocaleString();
    if ($('cnRegistrationLecturerCount')) $('cnRegistrationLecturerCount').textContent = lecturers.toLocaleString();
    const body = $('cnRegistrationApprovalRows');
    if (!body) return;
    if (!rows.length) {
      body.innerHTML = '<tr><td colspan="5" style="padding:30px;text-align:center;color:#64748b;">' +
        (state.rows.length ? 'No applications match your filters.' : 'There are no pending registration applications.') +
        '</td></tr>';
      return;
    }
    body.innerHTML = rows.map(row => {
      const id = escapeHtml(row.user_id);
      const role = String(row.role || '').toLowerCase();
      const programme = row.program || row.department || '—';
      const identifier = role === 'student' ? (row.admission_number || row.student_id) : row.staff_id;
      const submitted = row.created_at ? new Date(row.created_at).toLocaleString('en-KE') : '—';
      const disabled = state.busyUserId === row.user_id ? 'disabled' : '';
      return '<tr>' +
        '<td><strong>' + escapeHtml(row.full_name || 'Unnamed applicant') + '</strong><br><small style="color:#64748b">' +
        escapeHtml(row.email || '') + (identifier ? ' · ' + escapeHtml(identifier) : '') + '</small></td>' +
        '<td><span class="cn-ra-role">' + escapeHtml(role) + '</span></td>' +
        '<td>' + escapeHtml(programme) + '</td><td>' + escapeHtml(submitted) + '</td>' +
        '<td><div class="cn-ra-actions"><button type="button" class="cn-ra-approve" data-ra-decision="approve" data-user-id="' + id + '" ' + disabled + '>Approve</button>' +
        '<button type="button" class="cn-ra-reject" data-ra-decision="reject" data-user-id="' + id + '" ' + disabled + '>Reject</button></div></td></tr>';
    }).join('');
  }
  async function load() {
    if (state.loading) return;
    const client = db();
    if (!client) {
      setMessage('Secure database session is still initializing. Use Refresh queue in a moment.');
      return;
    }
    state.loading = true;
    const body = $('cnRegistrationApprovalRows');
    if (body) body.innerHTML = '<tr><td colspan="5" style="padding:28px;text-align:center;color:#64748b;">Loading pending applications…</td></tr>';
    setMessage('Loading institution registration queue…');
    try {
      const result = await client.from('consolidated_user_profiles_table')
        .select('user_id,full_name,email,phone,role,program,department,student_id,admission_number,staff_id,institution_id,status,created_at,intake_year,intake_month')
        .in('role', ['student','lecturer'])
        .in('status', pendingStates)
        .order('created_at', { ascending: true });
      if (result.error) throw result.error;
      state.rows = Array.isArray(result.data) ? result.data : [];
      render();
      setMessage('Showing ' + state.rows.length.toLocaleString() + ' pending application(s). Approval and rejection are enforced by the institution-scoped database function.');
    } catch (error) {
      console.error('[Registration approvals] Queue load failed:', error);
      state.rows = [];
      render();
      setMessage(error.message || 'Could not load registration applications. Check your access and database policies.', true);
    } finally {
      state.loading = false;
    }
  }
  async function decide(userId, decision) {
    const row = state.rows.find(item => String(item.user_id) === String(userId));
    if (!row || state.busyUserId) return;
    const label = row.full_name || row.email || 'this applicant';
    if (!window.confirm((decision === 'approve' ? 'Approve ' : 'Reject ') + label + '?')) return;
    const reason = decision === 'reject' ? (window.prompt('Reason for rejection (optional):') || '') : '';
    const client = db();
    if (!client) { notify('Database session is not ready. Refresh and try again.', 'error'); return; }
    state.busyUserId = userId;
    render();
    try {
      const { data, error } = await client.rpc('review_institution_registration', {
        p_user_id: userId, p_decision: decision, p_reason: reason
      });
      if (error) throw error;
      if (!data || data.success !== true) throw new Error('The approval service did not confirm the decision.');
      notify(label + (decision === 'approve' ? ' approved successfully.' : ' rejected.'), 'success');
      await load();
    } catch (error) {
      console.error('[Registration approvals] Decision failed:', error);
      notify(error.message || 'The application could not be reviewed.', 'error');
      setMessage(error.message || 'The approval action failed.', true);
    } finally {
      state.busyUserId = null;
      render();
    }
  }

  window.loadRegistrationApprovals = load;
  window.initRegistrationApprovals = load;
  document.addEventListener('click', event => {
    const refresh = event.target.closest('#cnRegistrationApprovalRefresh');
    if (refresh) { event.preventDefault(); load(); return; }
    const action = event.target.closest('[data-ra-decision][data-user-id]');
    if (action) { event.preventDefault(); decide(action.dataset.userId, action.dataset.raDecision); return; }
    const nav = event.target.closest('#mainNav a[data-tab="registration-approvals"]');
    if (nav) setTimeout(load, 0);
  });
  ['cnRegistrationApprovalSearch','cnRegistrationApprovalRole'].forEach(id => {
    $(id)?.addEventListener('input', render);
    $(id)?.addEventListener('change', render);
  });
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      if ($('registration-approvals')?.classList.contains('active')) load();
    }, { once: true });
  } else if ($('registration-approvals')?.classList.contains('active')) load();
  console.info('[Campus Nexus] Registration Approvals module loaded.');
})();