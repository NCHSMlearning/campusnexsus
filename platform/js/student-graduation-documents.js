/* Student-facing graduation and academic document status.
 * Read-only: all clearance decisions and certificate issuance remain institutional actions.
 * Does not participate in the portal's authentication or initialization flow.
 */
(function () {
  'use strict';

  const byId = id => document.getElementById(id);
  const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
  const client = () => window.db?.supabase || window.supabaseClient || window.supabase || null;
  const profile = () => window.currentUserProfile || window.db?.currentUserProfile || {};
  const label = value => {
    const v = String(value || 'pending').toLowerCase();
    return v === 'cleared' ? 'Cleared' : v === 'waived' ? 'Waived' :
      v === 'approved' ? 'Approved' : v === 'rejected' ? 'Not approved' : 'Pending';
  };

  function setText(id, value) {
    const el = byId(id);
    if (el) el.textContent = value;
  }

  function renderClearance(row) {
    const items = [
      ['Finance', row?.finance_status],
      ['Library', row?.library_status],
      ['Clinical', row?.clinical_status],
      ['Administration', row?.administration_status]
    ];
    const host = byId('studentDocsClearanceList');
    if (!host) return;
    if (!row) {
      host.innerHTML = '<div class="student-docs-loading">Your institution has not started a graduation clearance record for your account yet.</div>';
      return;
    }
    host.innerHTML = items.map(([name, status]) => {
      const state = String(status || 'pending').toLowerCase();
      const cls = ['cleared', 'waived'].includes(state) ? state : '';
      return '<div class="student-docs-clearance-row"><div><strong>' + escapeHtml(name) +
        '</strong><small>Updated by your institution</small></div><span class="student-docs-state ' +
        cls + '">' + escapeHtml(label(state)) + '</span></div>';
    }).join('');
  }

  function renderDocuments(rows) {
    const host = byId('studentDocsIssuedList');
    if (!host) return;
    setText('studentDocsCount', rows.length + (rows.length === 1 ? ' document' : ' documents'));
    if (!rows.length) {
      host.innerHTML = '<div class="student-docs-loading">No academic documents have been issued to your account yet.</div>';
      return;
    }
    host.innerHTML = rows.map(doc => {
      const issued = doc.issued_at ? new Date(doc.issued_at).toLocaleDateString() : 'Date not recorded';
      const type = String(doc.document_type || 'Academic document').replace(/[_-]+/g, ' ');
      return '<div class="student-docs-doc"><div><strong>' + escapeHtml(type.replace(/\b\w/g, c => c.toUpperCase())) +
        '</strong><small>Document No. ' + escapeHtml(doc.document_number || 'Not assigned') +
        ' · Issued ' + escapeHtml(issued) + '</small></div><span class="student-docs-state cleared">Issued</span></div>';
    }).join('');
  }

  async function load() {
    const button = byId('studentDocsRefresh');
    const host = byId('studentDocsIssuedList');
    if (button) { button.disabled = true; button.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Refreshing…'; }
    if (host) host.innerHTML = '<div class="student-docs-loading">Loading your academic documents…</div>';

    try {
      const sb = client();
      const p = profile();
      const institutionId = String(p.institution_id || window.CURRENT_INSTITUTION_ID || '').trim();
      const studentId = String(p.student_id || '').trim();
      const userId = String(window.currentUserId || window.db?.currentUserId || '').trim();

      if (!sb || !userId || !institutionId) {
        throw new Error('Your authenticated student profile is not ready. Please refresh the portal.');
      }

      let clearance = null;
      if (studentId) {
        const result = await sb.from('institution_graduation_clearances')
          .select('academic_completion,finance_status,library_status,clinical_status,administration_status,final_status,final_approved_at,certificate_document_id')
          .eq('institution_id', institutionId)
          .eq('student_id', studentId)
          .maybeSingle();
        if (result.error) throw result.error;
        clearance = result.data || null;
      }

      const docsResult = await sb.from('institution_academic_documents')
        .select('id,document_type,document_number,status,issued_at,created_at')
        .eq('institution_id', institutionId)
        .eq('student_user_id', userId)
        .eq('status', 'issued')
        .order('issued_at', { ascending: false })
        .limit(50);
      if (docsResult.error) throw docsResult.error;

      const completed = clearance?.academic_completion === true;
      const statuses = clearance ? [
        clearance.finance_status, clearance.library_status,
        clearance.clinical_status, clearance.administration_status
      ] : [];
      const done = statuses.filter(v => ['cleared', 'waived'].includes(String(v || '').toLowerCase())).length;
      const finalStatus = String(clearance?.final_status || 'pending').toLowerCase();

      setText('studentDocsAcademicStatus', clearance ? (completed ? 'Completed' : 'In review') : 'Not assessed');
      setText('studentDocsAcademicNote', clearance
        ? (completed ? 'Academic requirements have been marked complete.' : 'Your academic completion has not yet been confirmed.')
        : 'The institution has not created your clearance record yet.');
      setText('studentDocsClearanceProgress', clearance ? done + ' of 4 cleared' : 'Not started');
      setText('studentDocsClearanceNote', clearance ? 'Finance · Library · Clinical · Administration' : 'Awaiting institution review');
      setText('studentDocsFinalStatus', label(finalStatus));
      setText('studentDocsFinalNote', finalStatus === 'approved'
        ? 'Your institution has approved your graduation.'
        : 'Only an authorised institutional officer can approve graduation.');
      setText('studentDocsOverallBadge', !clearance ? 'Awaiting review' : (completed && done === 4 ? 'Ready for final review' : 'Clearance in progress'));

      renderClearance(clearance);
      renderDocuments(docsResult.data || []);
    } catch (error) {
      console.error('[Student Graduation Documents] Load failed:', error);
      setText('studentDocsAcademicStatus', 'Unavailable');
      setText('studentDocsClearanceProgress', 'Unavailable');
      setText('studentDocsFinalStatus', 'Unavailable');
      if (byId('studentDocsClearanceList')) byId('studentDocsClearanceList').innerHTML =
        '<div class="student-docs-loading">We could not load your clearance status. Please refresh or contact your institution.</div>';
      if (host) host.innerHTML = '<div class="student-docs-loading">' + escapeHtml(error?.message || 'Unable to load documents.') + '</div>';
    } finally {
      if (button) { button.disabled = false; button.innerHTML = '<i class="fas fa-rotate"></i> Refresh status'; }
    }
  }

  function bind() {
    const button = byId('studentDocsRefresh');
    if (button && button.dataset.bound !== 'true') {
      button.dataset.bound = 'true';
      button.addEventListener('click', load);
    }
    const nav = document.querySelector('[data-tab="graduation-documents"]');
    if (nav && nav.dataset.docsBound !== 'true') {
      nav.dataset.docsBound = 'true';
      nav.addEventListener('click', () => {
        if (!window.__studentGraduationDocsLoaded) {
          window.__studentGraduationDocsLoaded = true;
          load();
        }
      });
    }
    if (window.location.hash === '#graduation-documents') load();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind, { once: true });
  else bind();
  document.addEventListener('appReady', bind);
  document.addEventListener('studentInstitutionReady', bind);
  window.addEventListener('hashchange', () => {
    if (window.location.hash === '#graduation-documents') load();
  });
})();