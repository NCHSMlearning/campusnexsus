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
    if ($('cnAnnouncementProgramWrap')) $('cnAnnouncementProgramWrap').hidden = !programme;
    if ($('cnAnnouncementIntakeWrap')) $('cnAnnouncementIntakeWrap').hidden = !cohort;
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
  const academicStructures = new Map();
  const progressionByStudent = new Map();
  let audienceLoading = false;
  function selectedProgramRecord() {
    const value = norm($('cnAnnouncementProgram')?.value);
    return (programs || []).find(p => norm(p.program_code) === value || norm(p.program_name) === value) || null;
  }
  function profileProgram(student) {
    const value = norm(student.program || student.department);
    return (programs || []).find(p => norm(p.program_code) === value || norm(p.program_name) === value) || null;
  }
  async function calculateProgression(student, structure) {
    if (!window.CampusAcademicStructure?.resolveCohortProgression) return null;
    const key=[structure.program?.program_code,student.intake_year,student.intake_month].map(norm).join('|');
    if (!progressionByStudent.has(key)) {
      const task=window.CampusAcademicStructure.resolveCohortProgression(sb,{...student,institution_id:institutionId},structure,new Date())
        .catch(error=>{progressionByStudent.delete(key);console.warn('[Announcements] Cohort progression unavailable for recipient preview',error);return null;});
      progressionByStudent.set(key,task);
    }
    return progressionByStudent.get(key);
  }
  async function updateRecipientPreview() {
    if (audienceLoading) return;
    audienceLoading = true;
    const scope = selectedAudience();
    const program = selectedProgramRecord();
    const intake = $('cnAnnouncementIntake')?.value || '';
    const year = $('cnAnnouncementYear')?.value || '';
    const semester = $('cnAnnouncementSemester')?.value || '';
    const period = $('cnAnnouncementPeriod')?.value || '';
    let matches = [];
    try {
      if (scope === 'all_students') matches = students;
      else if (program) {
        const selectedStructure = academicStructures.get(program.program_code);
        for (const student of students) {
          const studentProgram = profileProgram(student);
          if (!studentProgram || norm(studentProgram.program_code) !== norm(program.program_code)) continue;
          if (scope === 'programme') { matches.push(student); continue; }
          if (intake && norm(student.intake_year) !== norm(intake)) continue;
          if (!selectedStructure) continue;
          const progression = await calculateProgression(student,selectedStructure);
          if (!progression || progression.status !== 'in_progress') continue;
          const academicYear = 'Year ' + progression.academicYear;
          if (year && norm(academicYear) !== norm(year)) continue;
          if (semester && norm(progression.periodName) !== norm(semester)) continue;
          if (period && norm(progression.periodName) !== norm(period)) continue;
          matches.push(student);
        }
      }
    } finally { audienceLoading = false; }
    if ($('cnAnnouncementRecipientCount')) $('cnAnnouncementRecipientCount').textContent = matches.length.toLocaleString();
    if ($('cnAnnouncementRecipientHint')) $('cnAnnouncementRecipientHint').textContent = matches.length === 1 ? 'active student matches this audience' : 'active students match this audience';
  }
  async function resolveContext() {
    const context = window.CampusInstitutionAdmin;
    if (!context?.db || !context?.institutionId || !context?.user?.id) {
      throw new Error('Institution workspace is still verifying your access. Please wait a moment and try again.');
    }
    sb = context.db;
    user = context.user;
    institutionId = context.institutionId;
    const role = norm(context.profile?.role).replace(/ /g,'_');
    if (!['institution_admin','admin','hod','head_of_department','nursing_hod','tvet_hod'].includes(role)) {
      throw new Error('Announcement publishing is restricted to authorised institutional administrators.');
    }
  }
  async function loadAcademicAudience() {
    const [profileResult, programResult] = await Promise.all([
      sb.from('consolidated_user_profiles_table')
        .select('user_id,program,department,intake_year,intake_month,academic_year,current_academic_year,year_of_study,semester,current_semester,block,current_block,current_term,term,status,role,program_type,program_level')
        .eq('institution_id',institutionId).eq('role','student'),
      sb.from('programs').select('id,institution_id,program_code,program_name,program_type,program_level,structure_type,status').eq('institution_id',institutionId)
    ]);
    if (profileResult.error) throw profileResult.error;
    if (programResult.error) throw programResult.error;
    students = (profileResult.data || []).filter(s => ['active','approved','enrolled'].includes(norm(s.status)));
    programs = (programResult.data || []).filter(p => !p.status || ['active','approved'].includes(norm(p.status)));
    fillSelect('cnAnnouncementProgram',programs.map(p=>p.program_code || p.program_name),'Select programme');
    fillSelect('cnAnnouncementIntake',[],'Select intake');
    fillSelect('cnAnnouncementYear',[],'Select academic year');
    fillSelect('cnAnnouncementSemester',[],'Select semester');
    fillSelect('cnAnnouncementPeriod',[],'Select academic period');
    const programSelect=$('cnAnnouncementProgram');
    if(programSelect && !programSelect.dataset.structureBound){
      programSelect.dataset.structureBound='1';
      programSelect.addEventListener('change',loadSelectedProgrammeStructure);
    }
    await loadSelectedProgrammeStructure();
  }
  async function loadSelectedProgrammeStructure() {
    const program=selectedProgramRecord();
    academicStructures.clear();
    progressionByStudent.clear();
    if(!program){fillSelect('cnAnnouncementIntake',[],'Select intake');fillSelect('cnAnnouncementYear',[],'Select academic year');fillSelect('cnAnnouncementSemester',[],'Select academic period');fillSelect('cnAnnouncementPeriod',[],'Select academic period');await updateRecipientPreview();return;}
    if(!window.CampusAcademicStructure?.resolve) throw new Error('The institution academic-structure service is unavailable. Reload the page and try again.');
    const structure=await window.CampusAcademicStructure.resolve(sb,institutionId,program.program_code,{refresh:true});
    if(!structure?.program || !structure.periods?.length) throw new Error('No active academic periods are configured for '+program.program_name+'. Configure them under Academic Structure before targeting this cohort.');
    academicStructures.set(program.program_code,structure);
    const intakeResult=await sb.from('program_intakes').select('id,intake_name,intake_year,intake_month,start_date,status')
      .eq('institution_id',institutionId).eq('program_id',program.id).order('start_date',{ascending:true});
    if(intakeResult.error)throw intakeResult.error;
    const intakes=(intakeResult.data||[]).filter(x=>!['cancelled','inactive'].includes(norm(x.status)));
    const intakeValues=unique(intakes.map(x=>String(x.intake_year)));
    fillSelect('cnAnnouncementIntake',intakeValues,'Select intake');
    const config=structure.config||{};
    const totalYears=Number(config.total_years)||Math.ceil((Number(config.total_periods)||structure.periods.length)/(Number(config.periods_per_year)||1));
    fillSelect('cnAnnouncementYear',Array.from({length:Math.max(0,Math.min(12,totalYears))},(_,i)=>'Year '+(i+1)),'Select year of study');
    const periodNames=structure.periods.map(p=>p.name);
    fillSelect('cnAnnouncementSemester',periodNames,'Select '+structure.lower);
    fillSelect('cnAnnouncementPeriod',periodNames,'Select '+structure.lower);
    const label=$('cnAnnouncementSemesterWrap')?.querySelector('label');
    if(label)label.textContent=structure.singular;
    const periodLabel=$('cnAnnouncementPeriodWrap')?.querySelector('label');
    if(periodLabel)periodLabel.textContent=structure.singular+' (optional)';
    await updateRecipientPreview();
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
      intake_year:scope==='cohort'?(intake ? Number(intake) : null):null,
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
    document.querySelectorAll('#iaNav [data-view="announcements"]').forEach(link=>link.addEventListener('click',()=>window.setTimeout(open,0)));
    if (location.hash === '#announcements' && window.CampusInstitutionAdmin) window.setTimeout(open,0);
    syncTargetFields();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',bind,{once:true}); else bind();
  window.addEventListener('campus:institution-context-ready',()=>{if(location.hash==='#announcements')open();});
  window.CampusNexusAnnouncements = {open,refresh:open};
})();