/* Campus Nexus — Institutional Announcements
 * Tenant-scoped publishing, academic cohort targeting and student dashboard feed.
 */
(() => {
  'use strict';
  if (window.__CN_INSTITUTION_ANNOUNCEMENTS__) return;
  window.__CN_INSTITUTION_ANNOUNCEMENTS__ = true;

  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = value => String(value ?? '').trim().toLowerCase().replace(/\s+/g,' ');
  const client = () => window.sb || window.supabaseClient || window.supabase || null;
  let sb, user, institutionId, students = [], announcements = [], programs = [];

  function notice(message, type='info') {
    const host = $('cnAnnouncementNotice');
    if (!host) return;
    host.textContent = message;
    host.dataset.type = type;
    host.hidden = false;
  }
  function setBusy(busy) {
    const button = $('cnAnnouncementPublish');
    if (button) { button.disabled = busy; button.textContent = busy ? 'Saving…' : 'Publish announcement'; }
    const draft = $('cnAnnouncementDraft');
    if (draft) draft.disabled = busy;
  }
  function selectedAudience() {
    return $('cnAnnouncementAudience')?.value || 'cohort';
  }
  function syncTargetFields() {
    const scope = selectedAudience();
    const cohort = scope === 'cohort';
    const programme = scope !== 'all_students';
    ['cnAnnouncementProgramWrap','cnAnnouncementIntakeWrap'].forEach(id => { if ($(id)) $(id).hidden = !programme; });
    ['cnAnnouncementYearWrap','cnAnnouncementSemesterWrap','cnAnnouncementPeriodWrap'].forEach(id => { if ($(id)) $(id).hidden = !cohort; });
    const note = $('cnAnnouncementAudienceHelp');
    if (note) note.textContent = scope === 'all_students'
      ? 'Every active student in this institution will receive this announcement.'
      : scope === 'programme'
        ? 'All active students enrolled in the selected programme will receive this announcement.'
        : 'Only students matching the selected programme, intake and academic period will receive this announcement.';
    updateRecipientPreview();
  }
  function unique(values) {
    return [...new Set(values.map(v => String(v ?? '').trim()).filter(Boolean))].sort((a,b) => a.localeCompare(b,undefined,{numeric:true}));
  }
  function fillSelect(id, values, placeholder) {
    const el = $(id); if (!el) return;
    const old = el.value;
    el.innerHTML = '<option value="">'+esc(placeholder)+'</option>' + values.map(v => '<option value="'+esc(v)+'">'+esc(v)+'</option>').join('');
    if (values.includes(old)) el.value = old;
  }
  function targetMatch(student, scope, target) {
    if (scope === 'all_students') return true;
    if (norm(student.program || student.department) !== norm(target.program)) return false;
    if (target.intake && norm(student.intake_year) !== norm(target.intake)) return false;
    if (scope === 'programme') return true;
    const year = student.academic_year || student.current_academic_year || student.year_of_study;
    const period = student.current_semester || student.semester || student.current_block || student.block || student.current_term || student.term;
    if (target.year && norm(year) !== norm(target.year)) return false;
    if (target.semester && norm(student.current_semester || student.semester) !== norm(target.semester)) return false;
    if (target.period && norm(period) !== norm(target.period)) return false;
    return true;
  }
  function updateRecipientPreview() {
    const scope = selectedAudience();
    const target = {
      program:$('cnAnnouncementProgram')?.value,
      intake:$('cnAnnouncementIntake')?.value,
      year:$('cnAnnouncementYear')?.value,
      semester:$('cnAnnouncementSemester')?.value,
      period:$('cnAnnouncementPeriod')?.value
    };
    const count = students.filter(s => targetMatch(s,scope,target)).length;
    if ($('cnAnnouncementRecipientCount')) $('cnAnnouncementRecipientCount').textContent = count.toLocaleString();
    if ($('cnAnnouncementRecipientHint')) $('cnAnnouncementRecipientHint').textContent = count === 1 ? 'active student matches this audience' : 'active students match this audience';
  }
  async function resolveContext() {
    sb = client();
    if (!sb?.auth?.getUser || !sb?.from) throw new Error('Secure database session is unavailable. Please sign in again.');
    const auth = await sb.auth.getUser();
    if (auth.error || !auth.data?.user) throw new Error('Your session could not be verified. Please sign in again.');
    user = auth.data.user;
    institutionId = window.CURRENT_INSTITUTION_ID || window.currentInstitutionId || window.currentUserProfile?.institution_id;
    if (!institutionId) {
      const profile = await sb.from('consolidated_user_profiles_table').select('institution_id,role').eq('user_id',user.id).maybeSingle();
      if (profile.error) throw profile.error;
      institutionId = profile.data?.institution_id;
      if (!institutionId) throw new Error('Your account is not linked to an institution.');
    }
    const profile = await sb.from('consolidated_user_profiles_table').select('role').eq('user_id',user.id).eq('institution_id',institutionId).maybeSingle();
    if (profile.error) throw profile.error;
    if (!['institution_admin','admin','administrator','hod','head_of_department','superadmin','super_admin'].includes(norm(profile.data?.role).replace(/ /g,'_'))) {
      throw new Error('Announcement publishing is restricted to authorised institutional administrators.');
    }
  }
  async function loadAcademicAudience() {
    const [profileResult, programResult] = await Promise.all([
      sb.from('consolidated_user_profiles_table')
        .select('user_id,program,department,intake_year,academic_year,current_academic_year,year_of_study,semester,current_semester,block,current_block,current_term,term,status,role')
        .eq('institution_id',institutionId).eq('role','student'),
      sb.from('programs').select('program_code,program_name,status').eq('institution_id',institutionId)
    ]);
    if (profileResult.error) throw profileResult.error;
    if (programResult.error) throw programResult.error;
    students = (profileResult.data || []).filter(s => ['active','approved','enrolled'].includes(norm(s.status)));
    programs = unique([
      ...(programResult.data || []).filter(p => !p.status || ['active','approved'].includes(norm(p.status))).flatMap(p => [p.program_code,p.program_name]),
      ...students.flatMap(s => [s.program,s.department])
    ]);
    fillSelect('cnAnnouncementProgram',programs,'Select programme');
    fillSelect('cnAnnouncementIntake',unique(students.map(s=>s.intake_year)),'Select intake');
    fillSelect('cnAnnouncementYear',unique(students.flatMap(s=>[s.academic_year,s.current_academic_year,s.year_of_study])),'Select academic year');
    fillSelect('cnAnnouncementSemester',unique(students.flatMap(s=>[s.current_semester,s.semester])),'Select semester');
    fillSelect('cnAnnouncementPeriod',unique(students.flatMap(s=>[s.current_block,s.block,s.current_term,s.term])),'Select academic period');
    updateRecipientPreview();
  }
  function renderList() {
    const host = $('cnAnnouncementList');
    if (!host) return;
    if (!announcements.length) {
      host.innerHTML = '<div class="cn-ann-empty"><i class="fas fa-bullhorn"></i><strong>No announcements yet</strong><span>Published and draft announcements for this institution will appear here.</span></div>';
      return;
    }
    host.innerHTML = announcements.map(a => {
      const scope = a.audience_scope === 'all_students' ? 'All students' : a.audience_scope === 'programme' ? 'Programme: '+(a.program || '—') : [a.program,a.intake_year,a.academic_year,a.semester,a.academic_period || a.target_block].filter(Boolean).join(' · ');
      const status = a.status || (a.is_active ? 'published' : 'archived');
      return '<article class="cn-ann-row"><div class="cn-ann-row-main"><div class="cn-ann-row-top"><strong>'+esc(a.title || 'Announcement')+'</strong><span class="cn-ann-status '+esc(status)+'">'+esc(status)+'</span><span class="cn-ann-priority '+esc(a.priority || 'normal')+'">'+esc(a.priority || 'normal')+'</span></div><p>'+esc(a.message || a.content || '')+'</p><small>'+esc(scope)+' · '+esc(a.published_at ? new Date(a.published_at).toLocaleString() : a.created_at ? new Date(a.created_at).toLocaleString() : 'Not published')+'</small></div><div class="cn-ann-actions"><button type="button" data-ann-edit="'+esc(a.id)+'">Edit</button><button type="button" data-ann-archive="'+esc(a.id)+'">Archive</button></div></article>';
    }).join('');
  }
  async function loadAnnouncements() {
    const result = await sb.from('announcements').select('id,title,message,content,program,target_block,intake_year,audience_scope,academic_year,semester,academic_period,priority,status,is_active,publish_at,published_at,created_at')
      .eq('institution_id',institutionId).order('created_at',{ascending:false}).limit(100);
    if (result.error) throw result.error;
    announcements = result.data || [];
    renderList();
    if ($('cnAnnouncementTotal')) $('cnAnnouncementTotal').textContent = announcements.length.toLocaleString();
    if ($('cnAnnouncementPublished')) $('cnAnnouncementPublished').textContent = announcements.filter(a=>a.status==='published' && a.is_active!==false).length.toLocaleString();
  }
  function formPayload(status) {
    const scope = selectedAudience();
    const title = $('cnAnnouncementTitle')?.value.trim();
    const message = $('cnAnnouncementMessage')?.value.trim();
    if (!title || !message) throw new Error('Enter both an announcement title and message.');
    const program = $('cnAnnouncementProgram')?.value || null;
    const intake = $('cnAnnouncementIntake')?.value || null;
    if (scope !== 'all_students' && !program) throw new Error('Select a programme for this audience.');
    if (scope === 'cohort' && !intake) throw new Error('Select an intake for cohort targeting.');
    const scheduled = $('cnAnnouncementPublishAt')?.value;
    const publishAt = scheduled ? new Date(scheduled).toISOString() : null;
    const effectiveStatus = status === 'published' && publishAt && new Date(publishAt) > new Date() ? 'scheduled' : status;
    return {
      institution_id:institutionId,title,message,content:message,program:scope==='all_students'?'All':program,
      intake_year:scope==='all_students'?null:(intake ? Number(intake) : null),
      target_block:scope==='cohort' ? ($('cnAnnouncementPeriod')?.value || $('cnAnnouncementSemester')?.value || 'All') : 'All',
      audience_scope:scope,academic_year:scope==='cohort'?($('cnAnnouncementYear')?.value || null):null,
      semester:scope==='cohort'?($('cnAnnouncementSemester')?.value || null):null,
      academic_period:scope==='cohort'?($('cnAnnouncementPeriod')?.value || null):null,
      priority:$('cnAnnouncementPriority')?.value || 'normal',status:effectiveStatus,
      publish_at:publishAt,is_active:['published','scheduled'].includes(effectiveStatus),created_by:user.id,updated_by:user.id,
      published_at:effectiveStatus==='published'?new Date().toISOString():null
    };
  }
  async function save(status) {
    setBusy(true);
    try {
      const payload = formPayload(status);
      const editingId = $('cnAnnouncementForm')?.dataset.editingId;
      let result;
      if (editingId) {
        const update = {...payload}; delete update.created_by;
        result = await sb.from('announcements').update(update).eq('id',editingId).eq('institution_id',institutionId).select('id').single();
      } else {
        result = await sb.from('announcements').insert(payload).select('id').single();
      }
      if (result.error) throw result.error;
      $('cnAnnouncementForm')?.reset();
      if ($('cnAnnouncementForm')) delete $('cnAnnouncementForm').dataset.editingId;
      if ($('cnAnnouncementFormHeading')) $('cnAnnouncementFormHeading').textContent = 'Create announcement';
      syncTargetFields();
      notice(status==='draft'?'Draft saved successfully.':payload.status==='scheduled'?'Announcement scheduled.':'Announcement published to the selected student audience.','success');
      await loadAnnouncements();
    } catch (error) {
      console.error('[Institutional Announcements]',error);
      notice(error.message || 'Unable to save announcement.','error');
    } finally { setBusy(false); }
  }
  async function edit(id) {
    const a = announcements.find(row=>row.id===id); if (!a) return;
    $('cnAnnouncementForm').dataset.editingId = id;
    $('cnAnnouncementFormHeading').textContent = 'Edit announcement';
    $('cnAnnouncementTitle').value = a.title || '';
    $('cnAnnouncementMessage').value = a.message || a.content || '';
    $('cnAnnouncementAudience').value = a.audience_scope || 'cohort';
    $('cnAnnouncementProgram').value = a.program === 'All' ? '' : (a.program || '');
    $('cnAnnouncementIntake').value = a.intake_year || '';
    $('cnAnnouncementYear').value = a.academic_year || '';
    $('cnAnnouncementSemester').value = a.semester || '';
    $('cnAnnouncementPeriod').value = a.academic_period || '';
    $('cnAnnouncementPriority').value = a.priority || 'normal';
    $('cnAnnouncementPublishAt').value = a.publish_at ? new Date(a.publish_at).toISOString().slice(0,16) : '';
    syncTargetFields();
    $('cnAnnouncementForm').scrollIntoView({behavior:'smooth',block:'start'});
  }
  async function archive(id) {
    const result = await sb.from('announcements').update({status:'archived',is_active:false,updated_by:user.id}).eq('id',id).eq('institution_id',institutionId);
    if (result.error) { notice(result.error.message || 'Unable to archive announcement.','error'); return; }
    notice('Announcement archived.','success');
    await loadAnnouncements();
  }
  async function open() {
    try {
      if (!sb || !institutionId) await resolveContext();
      await Promise.all([loadAcademicAudience(),loadAnnouncements()]);
    } catch (error) { notice(error.message || 'Unable to load announcements.','error'); }
  }
  function bind() {
    $('cnAnnouncementAudience')?.addEventListener('change',syncTargetFields);
    ['cnAnnouncementProgram','cnAnnouncementIntake','cnAnnouncementYear','cnAnnouncementSemester','cnAnnouncementPeriod'].forEach(id => $(id)?.addEventListener('change',updateRecipientPreview));
    $('cnAnnouncementPublish')?.addEventListener('click',()=>save('published'));
    $('cnAnnouncementDraft')?.addEventListener('click',()=>save('draft'));
    $('cnAnnouncementRefresh')?.addEventListener('click',()=>open());
    $('cnAnnouncementList')?.addEventListener('click',event=>{
      const editButton=event.target.closest('[data-ann-edit]');
      const archiveButton=event.target.closest('[data-ann-archive]');
      if(editButton) edit(editButton.dataset.annEdit);
      if(archiveButton) archive(archiveButton.dataset.annArchive);
    });
    document.querySelectorAll('#mainNav [data-tab="announcements"]').forEach(link=>link.addEventListener('click',()=>window.setTimeout(open,0)));
    syncTargetFields();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',bind,{once:true}); else bind();
  window.CampusNexusAnnouncements = {open,refresh:open};
})();