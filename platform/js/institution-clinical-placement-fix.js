/* Campus Nexus — reliable clinical placement allocation and rotation linkage.
 * Uses the institution-scoped student and objective records. No browser prompt/alert/confirm dialogs.
 */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let objectives = [];
  let students = [];
  let ready = false;

  function context() {
    const admin = window.CampusInstitutionAdmin;
    if (!admin?.db || !admin?.institutionId) throw new Error('Institution administrator context is not ready.');
    return admin;
  }
  function status(message, error = false) {
    const el = $('iaClinicalPlacementStatusText');
    if (el) {
      el.textContent = message;
      el.style.color = error ? '#b42318' : '#166534';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
    }
  }
  function selectedStudentIds() {
    const bulk = [...($('iaClinicalBulkStudents')?.selectedOptions || [])].map(o => String(o.value)).filter(Boolean);
    if (bulk.length) return [...new Set(bulk)];
    const cohortKey = $('iaClinicalBulkCohort')?.value || '';
    if (cohortKey) {
      const selected = students.filter(s => [
        String(s.course || 'Unspecified programme'),
        String(s.intake_year || 'Unspecified intake'),
        String(s.current_block || s.current_semester || 'Unspecified block')
      ].join('||') === cohortKey);
      return [...new Set(selected.map(s => String(s.id)))];
    }
    const one = $('iaClinicalPlacementStudent')?.value;
    return one ? [String(one)] : [];
  }
  function relevantObjectives(studentIds) {
    const selected = students.filter(s => studentIds.includes(String(s.id)));
    if (!selected.length || selected.length !== studentIds.length) return [];
    const norm = value => String(value || '').trim().toLowerCase().replace(/\\s+/g, ' ');
    const same = values => new Set(values).size === 1;
    const programs = selected.map(s => norm(s.course));
    const intakes = selected.map(s => String(s.intake_year || '').trim());
    const blocks = selected.map(s => norm(s.current_block || s.current_semester));
    if (!same(programs) || !same(intakes) || !same(blocks) || !programs[0] || !intakes[0] || !blocks[0]) return [];
    const program = programs[0], intake = intakes[0], block = blocks[0];
    const periodMatches = stored => {
      const objectiveBlock = norm(stored);
      return !objectiveBlock || !block || block.includes(objectiveBlock) || objectiveBlock.includes(block);
    };
    return objectives.filter(o =>
      norm(o.program) === program &&
      (!o.intake_year || (intake && String(o.intake_year).trim() === intake)) &&
      periodMatches(o.block)
    );
  }
  function renderRotationOptions(studentIds, selectedValue) {
    const select = $('iaClinicalPlacementRotation');
    if (!select) return;
    const rows = relevantObjectives(studentIds);
    const names = [...new Set(rows.map(o => String(o.rotation_name || '').trim()).filter(Boolean))].sort((a,b) => a.localeCompare(b));
    select.replaceChildren();
    const first = document.createElement('option');
    first.value = '';
    first.textContent = !studentIds.length ? 'Select student or cohort first' : names.length ? 'Select published clinical rotation' : 'No objectives for this programme / intake / period';
    select.append(first);
    names.forEach(name => {
      const option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      select.append(option);
    });
    select.disabled = !names.length;
    if (selectedValue && names.includes(selectedValue)) select.value = selectedValue;
    else if (names.length === 1) select.value = names[0];
  }
  async function initialise() {
    if (ready || !$('iaClinicalPlacementForm')) return;
    const admin = context();
    const [studentResult, objectiveResult] = await Promise.all([
      admin.db.from('students')
        .select('id,full_name,admission_number,course,intake_year,current_block,current_semester,current_year,academic_year,status')
        .eq('institution_id', admin.institutionId)
        .order('full_name').limit(3000),
      admin.db.from('clinical_rotation_objectives')
        .select('program,intake_year,block,rotation_name,is_active')
        .eq('institution_id', admin.institutionId)
        .eq('is_active', true)
        .order('rotation_name').limit(1000)
    ]);
    if (studentResult.error) throw studentResult.error;
    if (objectiveResult.error) throw objectiveResult.error;
    students = (studentResult.data || []).filter(s => !['withdrawn','deleted','rejected','inactive','suspended'].includes(String(s.status || '').toLowerCase()));
    objectives = objectiveResult.data || [];
    renderRotationOptions([]);
    $('iaClinicalPlacementStudent')?.addEventListener('change', () => {
      if ($('iaClinicalPlacementStudent').value && $('iaClinicalBulkStudents')) $('iaClinicalBulkStudents').selectedIndex = -1;
      if ($('iaClinicalPlacementStudent').value && $('iaClinicalBulkCohort')) $('iaClinicalBulkCohort').value = '';
      renderRotationOptions(selectedStudentIds());
    });
    $('iaClinicalBulkStudents')?.addEventListener('change', () => {
      if ([...$('iaClinicalBulkStudents').selectedOptions].length && $('iaClinicalPlacementStudent')) $('iaClinicalPlacementStudent').value = '';
      renderRotationOptions(selectedStudentIds());
    });
    $('iaClinicalBulkCohort')?.addEventListener('change', () => {
      if ($('iaClinicalPlacementStudent')) $('iaClinicalPlacementStudent').value = '';
      if ($('iaClinicalBulkStudents')) $('iaClinicalBulkStudents').selectedIndex = -1;
      setTimeout(() => renderRotationOptions(selectedStudentIds()), 0);
    });
    const form = $('iaClinicalPlacementForm');
    form?.addEventListener('submit', handleSubmit, true);
    $('iaPlacements')?.addEventListener('click', event => {
      const button = event.target.closest('[data-clinical-placement-edit]');
      if (!button) return;
      const id = button.dataset.clinicalPlacementEdit;
      setTimeout(async () => {
        try {
          const { data, error } = await context().db.from('institution_clinical_placements')
            .select('rotation_name,student_id').eq('id', id).eq('institution_id', context().institutionId).maybeSingle();
          if (error) throw error;
          renderRotationOptions(data?.student_id ? [String(data.student_id)] : [], data?.rotation_name || '');
        } catch (error) { status('Could not load the saved rotation: ' + error.message, true); }
      }, 0);
    });
    ready = true;
  }
  async function handleSubmit(event) {
    if (event.target?.id !== 'iaClinicalPlacementForm') return;
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    const button = $('iaClinicalPlacementSave');
    if (button?.disabled) return;
    try {
      const admin = context();
      const ids = selectedStudentIds();
      const rotation = String($('iaClinicalPlacementRotation')?.value || '').trim();
      const facility = String($('iaClinicalPlacementFacility')?.value || '').trim();
      const departmentValue = String($('iaClinicalPlacementDepartment')?.value || '');
      const department = departmentValue === '__other__'
        ? String($('iaClinicalPlacementOtherDepartment')?.value || '').trim()
        : departmentValue.trim();
      const supervisor = String($('iaClinicalPlacementSupervisor')?.value || '').trim();
      const start = $('iaClinicalPlacementStart')?.value || '';
      const end = $('iaClinicalPlacementEnd')?.value || '';
      const hours = Number($('iaClinicalPlacementHours')?.value);
      const statusValue = $('iaClinicalPlacementStatus')?.value || 'allocated';
      const notes = String($('iaClinicalPlacementNotes')?.value || '').trim();
      const editId = $('iaClinicalPlacementId')?.value || '';
      if (!ids.length) throw new Error('Select one student or select students from a programme/intake cohort.');
      if (!rotation || !facility || !department || !supervisor || !start || !end || end < start || !Number.isFinite(hours) || hours <= 0) {
        throw new Error('Complete the facility, clinical rotation, ward, supervisor, valid dates and required hours.');
      }
      if (editId && ids.length !== 1) throw new Error('Edit one placement at a time. Clear the edit before bulk assignment.');
      const selectedRows = students.filter(s => ids.includes(String(s.id)));
      if (selectedRows.length !== ids.length) throw new Error('Some selected students are no longer in this institution directory. Refresh and select them again.');
      if (new Set(selectedRows.map(s => String(s.course || '').trim().toLowerCase())).size > 1) {
        throw new Error('Bulk assignments must use students from the same programme.');
      }
      if (new Set(selectedRows.map(s => String(s.intake_year || '').trim())).size > 1) {
        throw new Error('Bulk assignments must use students from the same intake year.');
      }
      if (new Set(selectedRows.map(s => String(s.current_block || s.current_semester || '').trim().toLowerCase())).size > 1) {
        throw new Error('Bulk assignments must use students in the same academic period.');
      }
      if (!relevantObjectives(ids).some(o => String(o.rotation_name || '').trim().toLowerCase() === rotation.toLowerCase())) {
        throw new Error('The selected rotation is not published for this programme, intake and academic period. Publish the correct objectives first.');
      }
      button.disabled = true;
      button.textContent = editId ? 'Updating placement…' : 'Checking allocations…';
      status('Checking existing clinical allocations…');
      const overlapResult = await admin.db.from('institution_clinical_placements')
        .select('id,student_id,student_name,rotation_name,start_date,end_date,status')
        .eq('institution_id', admin.institutionId)
        .in('student_id', ids)
        .neq('status', 'cancelled')
        .lte('start_date', end)
        .gte('end_date', start)
        .limit(500);
      if (overlapResult.error) throw overlapResult.error;
      const conflicts = (overlapResult.data || []).filter(row => row.id !== editId && !['cancelled','rejected'].includes(String(row.status || '').toLowerCase()));
      if (conflicts.length) {
        const names = [...new Set(conflicts.map(row => row.student_name || 'A selected student'))].slice(0, 5);
        throw new Error('Overlapping placement already exists for ' + names.join(', ') + '. Change the dates or review the existing allocation first.');
      }
      const now = new Date().toISOString();
      const payloads = selectedRows.map(student => ({
        institution_id: admin.institutionId,
        student_id: student.id,
        student_name: student.full_name || 'Student',
        admission_number: student.admission_number || null,
        programme: student.course || null,
        intake_year: student.intake_year || null,
        academic_year: student.academic_year || null,
        academic_period: student.current_block || student.current_semester || null,
        year_of_study: Number.parseInt(student.current_year, 10) || null,
        rotation_name: rotation,
        facility_name: facility,
        department,
        supervisor_name: supervisor,
        start_date: start,
        end_date: end,
        required_hours: hours,
        status: statusValue,
        notes: notes || null,
        updated_at: now
      }));
      status(editId ? 'Updating placement…' : 'Saving ' + payloads.length + ' clinical allocation(s)…');
      const result = editId
        ? await admin.db.from('institution_clinical_placements').update(payloads[0])
            .eq('id', editId).eq('institution_id', admin.institutionId).select('id')
        : await admin.db.from('institution_clinical_placements').insert(payloads).select('id');
      if (result.error) throw result.error;
      if (!result.data?.length) throw new Error('The database did not confirm the placement save. Check institution permissions and try again.');
      status('Successfully ' + (editId ? 'updated the placement.' : 'assigned ' + result.data.length + ' student(s) to ' + rotation + '.'));
      $('iaClinicalPlacementId').value = '';
      $('iaClinicalPlacementForm').reset();
      if ($('iaClinicalPlacementHours')) $('iaClinicalPlacementHours').value = '160';
      if ($('iaClinicalBulkStudents')) $('iaClinicalBulkStudents').selectedIndex = -1;
      renderRotationOptions([]);
      $('iaClinicalPlacementSave').textContent = 'Save placement';
      $('iaClinicalPlacementRefresh')?.click();
      admin.refresh?.().catch(() => {});
    } catch (error) {
      console.error('[Clinical placement workflow]', error);
      status('Placement was not saved: ' + (error.message || 'Database error'), true);
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = $('iaClinicalPlacementId')?.value ? 'Update placement' : 'Save placement';
      }
    }
  }
  function boot() {
    try { initialise().catch(error => { console.error('[Clinical placement workflow]', error); status('Clinical rotation options could not load: ' + error.message, true); }); }
    catch (error) { status(error.message, true); }
  }
  window.addEventListener('campus:institution-context-ready', boot);
  if (window.CampusInstitutionAdmin?.db) boot();
})();
