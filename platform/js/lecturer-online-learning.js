/* NCHSM Lecturer Online Learning — standalone module */
/* Research Papers is now a separate LecturerResearch module. */
// NCHSM Lecturer Dashboard — Online Learning module
// Externalized from the lecturer dashboard; uses the existing Supabase client and RLS policies.
// NCHSM Lecturer Dashboard — Online Learning module
// Externalized from the lecturer dashboard; uses the existing Supabase client and RLS policies.
window.LecturerOnlineLearning = (() => {
    const state = { assignments: [], submissions: [], initialized:false, client:null, userId:null, profile:null, publishAfterSave:false };
    // Submission storage bucket; portal can override with NCHSM_ASSIGNMENT_BUCKET.
    const STORAGE_BUCKET = window.NCHSM_ASSIGNMENT_BUCKET || 'assignment-submissions';
    const $ = id => document.getElementById(id);
    const esc = v => String(v ?? '').replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
    function client(){
        if(state.client) return state.client;
        const candidates=[window.sb,window.supabaseClient,window.supabase,window.db?.supabase,window.lecturerDB?.supabase,window.lecturerDB?.client];
        state.client=candidates.find(x=>x && typeof x.from==='function');
        return state.client;
    }
    async function resolveUser(){
        const readProfile=(key)=>{try{return JSON.parse(localStorage.getItem(key)||'null')||{};}catch(_){return {};}};
        const stored=readProfile('userProfile');
        const lecturer=readProfile('lecturerData');
        const session=readProfile('staffSession');
        let p={};
        // The shared lecturer profile resolver can stall while other portal modules
        // are still booting. Do not let it block Online Learning's first DB reads.
        try{
            const resolver=window.lecturerDB?.getCurrentUserProfile?.();
            if(resolver&&typeof resolver.then==='function'){
                p=await Promise.race([
                    resolver,
                    new Promise(resolve=>setTimeout(()=>resolve(null),2500))
                ])||{};
            }else p=resolver||{};
        }catch(err){console.warn('[Online Learning] profile resolver fallback:',err);}
        if(!p||typeof p!=='object'||Array.isArray(p))p={};
        state.profile={...lecturer,...stored,...p};
        state.userId=state.profile.user_id||state.profile.auth_user_id||session.user_id||null;

        // Resolve the tenant from the authenticated lecturer context before any
        // Online Learning query starts. The browser's cached profile can be stale
        // or incomplete immediately after portal startup.
        let institutionId=normalizeTarget(state.profile.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId);
        if(!institutionId){
            try{
                const resolver=window.lecturerDB?.ensureCurrentInstitutionContext?.();
                if(resolver&&typeof resolver.then==='function'){
                    institutionId=normalizeTarget(await resolver);
                }else institutionId=normalizeTarget(resolver);
            }catch(error){
                console.warn('[Online Learning] shared institution resolver fallback:',error);
            }
        }
        if(!institutionId){
            const db=client();
            if(db){
                const {data:authData,error:authError}=await db.auth.getUser();
                if(!authError&&authData?.user?.id){
                    state.userId=authData.user.id;
                    const {data:authProfile,error:profileError}=await db
                        .from('consolidated_user_profiles_table')
                        .select('user_id,role,institution_id,program,department,full_name')
                        .eq('user_id',authData.user.id)
                        .maybeSingle();
                    if(profileError)throw profileError;
                    const role=String(authProfile?.role||'').toLowerCase();
                    if(authProfile?.institution_id&&['lecturer','hod','instructor','teacher'].includes(role)){
                        institutionId=normalizeTarget(authProfile.institution_id);
                        state.profile={...state.profile,...authProfile};
                        if(window.lecturerDB)window.lecturerDB.currentUserProfile={...(window.lecturerDB.currentUserProfile||{}),...authProfile};
                    }
                }
            }
        }
        if(institutionId){
            state.profile.institution_id=institutionId;
            window.CURRENT_INSTITUTION_ID=String(institutionId);
            window.currentInstitutionId=String(institutionId);
        }
        return state.userId;
    }
    function notify(msg,type='info'){ if(window.showNotification) window.showNotification(msg,type); else alert(msg); }
    function fmtDate(v){ if(!v)return '—'; const d=new Date(v); return isNaN(d)?'—':d.toLocaleString([], {dateStyle:'medium',timeStyle:'short'}); }
    function formatPercentage(marks,maxMarks){const m=Number(marks),mx=Number(maxMarks);if(!Number.isFinite(m)||!Number.isFinite(mx)||mx<=0)return '—';return `${Math.round(Math.max(0,Math.min(100,(m/mx)*100))*100)/100}%`;}
    function clampMarks(marks,maxMarks){const m=Number(marks),mx=Number(maxMarks);return Number.isFinite(mx)&&mx>0?Math.max(0,Math.min(Number.isFinite(m)?m:0,mx)):Math.max(0,Number.isFinite(m)?m:0);}
    function statusBadge(a){return a.published?'<span class="ol-badge ol-published">PUBLISHED</span>':'<span class="ol-badge ol-draft">DRAFT</span>';}
    async function init(){
        if(state.loading)return state.initPromise||false;
        state.loading=true;
        state.initPromise=(async()=>{
            try{
                // Start the marking-key path immediately; profile resolution has its
                // own short timeout and must not leave the static loading option behind.
                wireAssignmentTargeting();
                // Establish authenticated institution scope once, then allow the
                // independent module reads to run in parallel with a stable tenant.
                await resolveUser();
                const results=await Promise.allSettled([loadMarkingKeys(),load()]);
                if(results[0].status==='rejected'){
                    console.error('[Online Learning] quick marking-key load failed:',results[0].reason);
                    setQuickMarkingKeyState('Key loading failed — tap Manage Keys to retry');
                }
                if(results[1].status==='rejected'){
                    console.error('[Online Learning] assignment load failed:',results[1].reason);
                    notify('Assignments could not be loaded. Use Refresh to retry.','error');
                }
                return results.every(r=>r.status==='fulfilled');
            }catch(err){
                console.error('[Online Learning] initialization failed:',err);
                setQuickMarkingKeyState('Online Learning failed to initialise — tap Refresh');
                notify('Online Learning could not initialise: '+(err?.message||err),'error');
                return false;
            }finally{state.loading=false;}
        })();
        return state.initPromise;
    }
    async function load(){
        const db=client(); if(!db){ notify('Supabase client is not available. Check lecturer-database.js/config.js.','error'); return; }
        await resolveUser();
        const institutionId=normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId);
        if(!institutionId){notify('Institution context is unavailable. Online Learning assignments were not loaded.','error');return;}
        const {data,error}=await db.from('online_assignments').select('*').eq('institution_id',institutionId).order('created_at',{ascending:false});
        if(error){ console.error(error); notify('Could not load Online Learning assignments: '+error.message,'error'); return; }
        state.assignments=data||[];
        await loadSubmissions(); renderAssignments(); updateStats(); populateAssignmentFilter();
    }
    function updateStats(){
        const total=state.assignments.length,pub=state.assignments.filter(a=>a.published).length;
        $('olTotal')&&($('olTotal').textContent=total); $('olPublished')&&($('olPublished').textContent=pub); $('olAssignmentBadge')&&($('olAssignmentBadge').textContent=pub);
        $('olSubmissions')&&($('olSubmissions').textContent=state.submissions.length); $('olToReview')&&($('olToReview').textContent=state.submissions.filter(s=>s.review_required || ['submitted','graded'].includes(s.status)&&!s.result_released).length);
    }
    function renderAssignments(){
        const body=$('olAssignmentsTable'); if(!body)return;
        const q=($('olSearch')?.value||'').toLowerCase(), f=$('olStatusFilter')?.value||'';
        const rows=state.assignments.filter(a=>(!f||(f==='published'?a.published:!a.published)) && (!q||`${a.title} ${a.unit_code} ${a.unit_name}`.toLowerCase().includes(q)));
        if(!rows.length){body.innerHTML='<tr><td colspan="8" class="ol-empty">No assignments found. Click <b>Create Assignment</b> to create the first one.</td></tr>';return;}
        body.innerHTML=rows.map(a=>`<tr><td><b>${esc(a.title)}</b><div style="font-size:13.5px;color:#94a3b8">${esc(a.assignment_type||'assignment')}</div></td><td>${esc(a.unit_code)}<div style="font-size:13.5px;color:#64748b">${esc(a.unit_name||'')}</div></td><td>${esc(a.program||'Any')}<div style="font-size:13.5px;color:#64748b">Intake ${esc(a.intake||a.intake_year||'Any')} · ${esc(a.block||'All academic periods')}</div></td><td>${fmtDate(a.due_at)}</td><td><span id="olqcount-${a.id}">—</span></td><td>${esc(a.grading_mode==='marking_key'?'Marking Key':'Manual')}</td><td>${statusBadge(a)}</td><td><div style="display:flex;gap:5px;flex-wrap:wrap"><button type="button" class="ol-btn ol-muted" data-ol-action="editAssignment" data-ol-id="${esc(a.id)}">Edit</button>${a.published?`<button type="button" class="ol-btn ol-warning" data-ol-action="togglePublish" data-ol-id="${esc(a.id)}" data-ol-publish="false">Unpublish</button>`:`<button type="button" class="ol-btn ol-success" data-ol-action="togglePublish" data-ol-id="${esc(a.id)}" data-ol-publish="true">Publish</button>`}<button type="button" class="ol-btn ol-danger" data-ol-action="deleteAssignment" data-ol-id="${esc(a.id)}">Delete</button></div></td></tr>`).join('');
        rows.forEach(a=>loadQuestionCount(a.id));
    }
    async function loadQuestionCount(id){
        const el=$(`olqcount-${id}`);
        try{
            const db=client();
            const institutionId=normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId);
            if(!db||!institutionId){if(el)el.textContent='—';return;}
            // Avoid HEAD + exact-count requests: PostgREST can time out on
            // this table's tenant RLS policy even when the underlying rows are healthy.
            const {data,error}=await db.from('online_assignment_questions')
                .select('id')
                .eq('institution_id',institutionId).eq('assignment_id',id)
                .limit(1000);
            if(error)throw error;
            if(el)el.textContent=String(Array.isArray(data)?data.length:0);
        }catch(error){
            console.warn('[Online Learning] Could not load question count for assignment '+id+':',error);
            if(el)el.textContent='—';
        }
    }
    function populateAssignmentFilter(){const s=$('olSubmissionAssignmentFilter');if(!s)return;const cur=s.value;s.innerHTML='<option value="">All assignments</option>'+state.assignments.map(a=>`<option value="${esc(a.id)}">${esc(a.title)}</option>`).join('');s.value=cur;}
    function resolveSubmissionMaxMarks(submission,assignment={}){
        const candidates=[
            submission?.max_marks,
            assignment?.max_marks,
            assignment?.marking_key?.max_marks,
            submission?.online_assignments?.max_marks,
            window._activeSubmissionMarkingKey?.max_marks
        ];
        for(const value of candidates){
            const n=Number(value);
            if(Number.isFinite(n)&&n>0) return n;
        }
        return 0;
    }

    async function syncSubmissionMaximumMarks(){
        const db=client();
        if(!db || !Array.isArray(state.submissions) || !state.submissions.length) return;
        const updates=[];
        for(const s of state.submissions){
            const assignment=state.assignments.find(a=>a.id===s.assignment_id)||{};
            const maxMarks=resolveSubmissionMaxMarks(s,assignment);
            if(maxMarks>0 && Number(s.max_marks)!==maxMarks){
                updates.push({id:s.id,max_marks:maxMarks});
            }
        }
        for(const item of updates){
            const r=await db.from('online_submissions').update({max_marks:item.max_marks}).eq('id',item.id);
            if(r.error) console.warn('Could not backfill submission max_marks:',r.error.message);
            else {
                const local=state.submissions.find(s=>s.id===item.id);
                if(local) local.max_marks=item.max_marks;
            }
        }
    }

    async function loadSubmissions(){
        const db=client();if(!db)return; const filter=$('olSubmissionAssignmentFilter')?.value;
        const institutionId=normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId); let q=db.from('online_submissions').select('*, online_assignments(title,unit_code)').eq('institution_id',institutionId).order('submitted_at',{ascending:false}); if(filter)q=q.eq('assignment_id',filter);
        const {data,error}=await q; if(error){console.warn('Submission load:',error.message);state.submissions=[];}else state.submissions=data||[];
        await syncSubmissionMaximumMarks();
        const body=$('olSubmissionsTable');if(!body)return; if(!state.submissions.length){body.innerHTML='<tr><td colspan="8" class="ol-empty">No student submissions yet.</td></tr>';updateStats();return;}
        // Resolve profile names through consolidated_user_profiles_table. RLS should permit lecturers/admins.
        const ids=[...new Set(state.submissions.map(s=>s.student_id).filter(Boolean))]; let profiles=[];
        if(ids.length){const r=await db.from('consolidated_user_profiles_table').select('user_id,full_name,student_id,admission_number,email').eq('institution_id',institutionId).in('user_id',ids);profiles=r.data||[];}
        const map=new Map(profiles.map(p=>[p.user_id,p]));
        body.innerHTML=state.submissions.map(s=>{
            const p=map.get(s.student_id)||{};
            const assignment=state.assignments.find(a=>a.id===s.assignment_id)||{};
            const maxMarks=resolveSubmissionMaxMarks(s,assignment);
            const report=(s.grading_report && typeof s.grading_report==='object') ? s.grading_report : {};
            const automaticMark=Number(
                report.total ??
                report.marks_obtained ??
                s.automatic_marks ??
                s.auto_mark ??
                s.marks_obtained
            );
            const finalMark=Number(
                report.final ??
                s.final_mark ??
                s.lecturer_final_mark ??
                s.marks_obtained ??
                automaticMark
            );
            const hasAutomatic=Number.isFinite(automaticMark);
            const hasFinal=Number.isFinite(finalMark);
            const automaticDisplay=hasAutomatic?`${automaticMark}/${maxMarks||'?'}`:'—';
            const automaticPct=hasAutomatic?formatPercentage(automaticMark,maxMarks):'—';
            const finalDisplay=hasFinal?`${finalMark}/${maxMarks||'?'}`:'—';
            const finalPct=hasFinal?formatPercentage(finalMark,maxMarks):'—';
            return `<tr><td><b>${esc(p.full_name||'Student')}</b><div style="font-size:13.5px;color:#64748b">${esc(p.admission_number||p.student_id||s.student_id||'')}</div></td><td>${esc(s.online_assignments?.title||assignment.title||s.assignment_id)}</td><td>${fmtDate(s.submitted_at)}</td><td>${esc(s.attempt_number||1)}</td><td><b>${automaticDisplay}</b><div style="font-size:13.5px;color:#64748b;margin-top:2px">${automaticPct}</div></td><td><b>${finalDisplay}</b><div style="font-size:13.5px;color:#64748b;margin-top:2px">${finalPct}</div></td><td><span class="ol-badge ${s.result_released?'ol-returned':s.review_required?'ol-review':'ol-draft'}">${s.result_released?'RELEASED':s.review_required?'REVIEW':'SUBMITTED'}</span></td><td><button type="button" class="ol-btn ol-primary" data-ol-action="reviewSubmission" data-ol-id="${esc(s.id)}">Review</button></td></tr>`;
        }).join('');updateStats();
    }
    function resetQuestionEditors(questions=[]){const c=$('olQuestions');if(!c)return;c.innerHTML='';(questions.length?questions:[{}]).forEach(q=>addQuestionEditor(q));}
    function addQuestionEditor(q={}){const c=$('olQuestions');if(!c)return;const n=c.children.length+1;const d=document.createElement('div');d.className='ol-q';d.dataset.index=n;d.innerHTML=`<div style="display:flex;justify-content:space-between;align-items:center"><b>Question ${n}</b><button type="button" class="ol-btn ol-danger" onclick="this.closest('.ol-q').remove();LecturerOnlineLearning.renumberQuestions()"><i class="fas fa-trash"></i></button></div><div class="ol-form" style="margin-top:10px"><div class="ol-full"><label>Question *</label><textarea class="ol-q-text" rows="3" required>${esc(q.question_text||'')}</textarea></div><div><label>Type *</label><select class="ol-q-type"><option value="mcq" ${q.question_type==='mcq'?'selected':''}>MCQ</option><option value="true_false" ${q.question_type==='true_false'?'selected':''}>True / False</option><option value="short_answer" ${q.question_type==='short_answer'?'selected':''}>Short Answer</option><option value="case_study" ${q.question_type==='case_study'?'selected':''}>Case Study</option></select></div><div><label>Marks *</label><input class="ol-q-marks" type="number" min="0.1" step="0.1" value="${esc(q.marks??1)}"></div><div class="ol-full"><label>Options (MCQ only, one per line)</label><textarea class="ol-q-options" rows="3" placeholder="A. ...\nB. ...\nC. ...\nD. ...">${esc(Array.isArray(q.options)?q.options.join('\n'):(q.options||''))}</textarea></div><div><label>Correct Answer / Expected Answer</label><input class="ol-q-correct" value="${esc(q.correct_answer||'')}"></div><div><label>Accepted Answers (comma separated)</label><input class="ol-q-accepted" value="${esc(Array.isArray(q.accepted_answers)?q.accepted_answers.join(', '):(q.accepted_answers||''))}"></div><div><label>Keywords (comma separated)</label><input class="ol-q-keywords" value="${esc(Array.isArray(q.keywords)?q.keywords.join(', '):(q.keywords||''))}"></div><div><label>Keyword Marks</label><input class="ol-q-keywordmarks" type="number" min="0" step="0.1" value="${esc(q.keyword_marks??0)}"></div></div>`;c.appendChild(d);}
    function renumberQuestions(){document.querySelectorAll('#olQuestions .ol-q').forEach((q,i)=>q.querySelector('b').textContent='Question '+(i+1));}
    function collectQuestions(){return [...document.querySelectorAll('#olQuestions .ol-q')].map((el,i)=>{const type=el.querySelector('.ol-q-type').value;const opts=el.querySelector('.ol-q-options').value.split('\n').map(x=>x.trim()).filter(Boolean);return {question_order:i+1,question_text:el.querySelector('.ol-q-text').value.trim(),question_type:type,marks:Number(el.querySelector('.ol-q-marks').value)||1,options:type==='mcq'?opts:null,correct_answer:el.querySelector('.ol-q-correct').value.trim()||null,accepted_answers:el.querySelector('.ol-q-accepted').value.split(',').map(x=>x.trim()).filter(Boolean),keywords:el.querySelector('.ol-q-keywords').value.split(',').map(x=>x.trim()).filter(Boolean),keyword_marks:Number(el.querySelector('.ol-q-keywordmarks').value)||0};}).filter(q=>q.question_text);}
    // ============================================================
    // ASSIGNMENT TARGETING — PROGRAM / INTAKE / BLOCK
    // Loads real active student targeting data from
    // consolidated_user_profiles_table instead of relying on the
    // lecturer profile. Program, intake and block are cascading.
    // ============================================================
    const targetingState = { programs: [], intakes: [], periods: [], units: [], structure: null, institutionId: null, loaded:false, loading:false };

    function normalizeTarget(v){ return String(v ?? '').trim(); }
    function uniqueSorted(values){
        return [...new Set(values.map(normalizeTarget).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'}));
    }
    function populateSelect(id, values, placeholder, selected=''){
        const el=$(id); if(!el) return;
        const current=normalizeTarget(selected);
        el.replaceChildren(new Option(placeholder,''));
        values.forEach(item=>{
            const value=typeof item==='object'?normalizeTarget(item.value):normalizeTarget(item);
            const label=typeof item==='object'?normalizeTarget(item.label||item.value):normalizeTarget(item);
            if(value)el.add(new Option(label,value));
        });
        if(current && [...el.options].some(o=>normalizeTarget(o.value)===current)) el.value=current;
    }
    async function loadInstitutionalAcademicUnits(programCode, preferredUnitCode=''){
        const db=client();
        const institutionId=normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId);
        const program=normalizeTarget(programCode);
        const select=$('olUnitSelect'),codeField=$('olUnitCode'),nameField=$('olUnitName'),hint=$('olUnitSelectHint');
        if(!select||!codeField||!nameField)return false;
        select.disabled=true;codeField.value='';nameField.value='';
        populateSelect('olUnitSelect',[] ,program?'Loading institutional units…':'Select a programme first');
        if(!db||!institutionId||!program){
            if(hint)hint.textContent='Select a programme first. Units are loaded from your institution’s academic unit catalogue.';
            return false;
        }
        const {data,error}=await db.from('units_catalog')
            .select('id,unit_code,unit_name,program,block,term,year,credits,block_order')
            .eq('institution_id',institutionId)
            .eq('program',program)
            .eq('status','active')
            .order('block_order',{ascending:true})
            .order('unit_code',{ascending:true});
        if(error)throw error;
        const units=(data||[]).filter(u=>u.unit_code&&u.unit_name);
        targetingState.units=units;
        const options=units.map(u=>({
            value:String(u.id),
            label:[u.unit_code,u.unit_name,u.block||u.term||null].filter(Boolean).join(' · ')
        }));
        populateSelect('olUnitSelect',options,units.length?'Select an academic unit':'No active units configured for this programme', '');
        const preferred=units.find(u=>String(u.unit_code)===normalizeTarget(preferredUnitCode));
        if(preferred){
            select.value=String(preferred.id);
            codeField.value=preferred.unit_code;
            nameField.value=preferred.unit_name;
        }
        select.disabled=!units.length;
        if(!select.dataset.unitBound){
            select.dataset.unitBound='1';
            select.addEventListener('change',()=>{
                const unit=targetingState.units.find(u=>String(u.id)===String(select.value));
                codeField.value=unit?.unit_code||'';
                nameField.value=unit?.unit_name||'';
            });
        }
        if(hint)hint.textContent=units.length
            ? units.length+' active institutional academic unit(s) loaded for '+program+'. Select the unit this assignment belongs to.'
            : 'No active academic units were found for '+program+'. Ask your institutional administrator to update the academic unit catalogue.';
        return units.length>0;
    }
    async function loadAssignmentTargeting(preferred={}){
        const db=client();
        const institutionId=normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId);
        const programEl=$('olProgram'), intakeEl=$('olIntake'), periodEl=$('olBlock');
        if(!db || !institutionId || !programEl || !intakeEl || !periodEl){
            notify('Your institution academic context could not be verified. Assignment targeting has been stopped.','error');
            return false;
        }
        if(targetingState.loading)return false;
        targetingState.loading=true;
        [programEl,intakeEl,periodEl].forEach(el=>{el.disabled=true;});
        try{
            const {data:programs,error:programError}=await db.from('programs')
                .select('id,program_code,program_name,program_type,structure_type,duration_months,status')
                .eq('institution_id',institutionId).eq('status','active').order('program_code',{ascending:true});
            if(programError)throw programError;
            const activePrograms=programs||[];
            targetingState.programs=activePrograms;
            targetingState.institutionId=institutionId;
            const preferredProgram=normalizeTarget(preferred.program||programEl.value||state.profile?.program||state.profile?.program_type);
            const programOptions=activePrograms.map(p=>({
                value:p.program_code,
                label:(p.program_name||p.program_code)+' · '+p.program_code
            }));
            populateSelect('olProgram',programOptions,activePrograms.length?'Select institution programme':'No active programmes configured',preferredProgram);
            const programCode=normalizeTarget(programEl.value);
            const program=activePrograms.find(p=>p.program_code===programCode);
            if(!program){
                await loadInstitutionalAcademicUnits('', '');
                intakeEl.replaceChildren(new Option('Select a configured programme first',''));
                periodEl.replaceChildren(new Option('Select a configured programme first',''));
                throw new Error('Select an active programme configured by your institution.');
            }
            if(!window.CampusAcademicStructure?.resolve)throw new Error('The institutional academic structure service is unavailable.');
            const structure=await window.CampusAcademicStructure.resolve(db,institutionId,programCode,{refresh:true});
            if(!structure?.program || !Array.isArray(structure.periods))throw new Error('The selected programme has no valid institutional academic structure.');
            targetingState.structure=structure;
            targetingState.periods=structure.periods||[];
            await loadInstitutionalAcademicUnits(programCode,preferred.unitCode||'');

            const {data:intakes,error:intakeError}=await db.from('program_intakes')
                .select('intake_year,intake_name,intake_month,status')
                .eq('institution_id',institutionId).eq('program_id',program.id)
                .order('intake_year',{ascending:false});
            if(intakeError)throw intakeError;
            const activeIntakes=(intakes||[]).filter(x=>!['inactive','cancelled'].includes(String(x.status||'').toLowerCase()));
            targetingState.intakes=activeIntakes;
            const intakeOptions=[];
            const seenYears=new Set();
            activeIntakes.forEach(row=>{
                const value=normalizeTarget(row.intake_year);
                if(!value||seenYears.has(value))return;
                seenYears.add(value);
                const label=[row.intake_name,value,row.intake_month].filter(Boolean).join(' · ');
                intakeOptions.push({value,label});
            });
            const preferredIntake=normalizeTarget(preferred.intake||intakeEl.value);
            if(preferredIntake&&!seenYears.has(preferredIntake)){
                intakeOptions.push({value:preferredIntake,label:'Saved intake '+preferredIntake+' (not currently active)'});
            }
            populateSelect('olIntake',intakeOptions,intakeOptions.length?'Select configured intake':'No active intakes configured',preferredIntake);

            const periodOptions=targetingState.periods.map(p=>({value:p.name,label:p.name}));
            const preferredPeriod=normalizeTarget(preferred.block||periodEl.value);
            if(preferredPeriod&&!periodOptions.some(p=>p.value===preferredPeriod)){
                periodOptions.push({value:preferredPeriod,label:'Saved period '+preferredPeriod+' (not currently configured)'});
            }
            const periodLabel=structure.singular||program.structure_type||'Academic period';
            populateSelect('olBlock',periodOptions,'All '+(structure.pluralLower||'academic periods'),preferredPeriod);
            const labelNode=periodEl.parentElement?.querySelector('label');
            if(labelNode)labelNode.textContent=periodLabel+' (optional)';
            const scopeHint=$('olAcademicScopeHint');
            if(scopeHint){
                const years=Number(structure.config?.total_years||0);
                scopeHint.textContent=periodOptions.length
                    ? `${structure.plural||'Academic periods'} and configured intakes for ${program.program_name||program.program_code} are loaded from institutional settings${years>0?' · '+years+' academic years':''}.`
                    : 'No active academic periods are configured for this programme. Ask your institutional administrator to complete Programme Structure settings.';
            }
            intakeEl.disabled=!intakeOptions.length;
            periodEl.disabled=!periodOptions.length;
            programEl.disabled=!activePrograms.length;
            targetingState.loaded=true;
            return true;
        }catch(err){
            console.error('Institution academic targeting load failed:',err);
            programEl.disabled=false;
            intakeEl.replaceChildren(new Option('Academic intake unavailable',''));
            periodEl.replaceChildren(new Option('Academic structure unavailable',''));
            intakeEl.disabled=true;periodEl.disabled=true;
            notify('Could not load the programme, intake and academic period configured by your institution: '+(err.message||err),'error');
            return false;
        }finally{
            targetingState.loading=false;
        }
    }
    // Compatibility helpers used by the lecturer page's targeting controls.
    // Keep all programme/intake/period options sourced from institutional settings.
    async function refreshIntakesForProgram(programCode){
        const program=normalizeTarget(programCode||$('olProgram')?.value);
        if(!program)return false;
        return loadAssignmentTargeting({program,intake:'',block:''});
    }
    async function refreshBlocksForProgramIntake(programCode,intakeYear){
        const program=normalizeTarget(programCode||$('olProgram')?.value);
        const intake=normalizeTarget(intakeYear||$('olIntake')?.value);
        if(!program)return false;
        return loadAssignmentTargeting({program,intake,block:normalizeTarget($('olBlock')?.value)});
    }
    function wireAssignmentTargeting(){
        const program=$('olProgram');
        if(program&&!program.dataset.targetingBound){
            program.dataset.targetingBound='1';
            program.addEventListener('change',()=>{
                const code=normalizeTarget(program.value);
                loadAssignmentTargeting({program:code,intake:'',block:''});
            });
        }
    }
    function fillProfileDefaults(){
        const p=state.profile||{};
        const program=normalizeTarget(p.program||p.program_code||p.program_type||'');
        if($('olProgram')&&program)$('olProgram').value=program;
    }
    async function openAssignmentModal(a=null){
      try{
        await resolveUser();
        wireAssignmentTargeting();
        const preferred={
            program:a?.program||state.profile?.program||state.profile?.program_type||state.profile?.department||'',
            intake:a?.intake||a?.intake_year||state.profile?.intake_year||state.profile?.admission_year||'',
            block:a?.block||state.profile?.block||state.profile?.current_block||'',
            unitCode:a?.unit_code||''
        };
        $('olAssignmentId').value=a?.id||'';
        $('olAssignmentModalTitle').textContent=a?'Edit Assignment':'Create Assignment';
        $('olTitle').value=a?.title||'';
        $('olType').value=a?.assignment_type||'assignment';
        $('olUnitCode').value=a?.unit_code||'';
        $('olUnitName').value=a?.unit_name||'';
        if($('olUnitSelect')){ $('olUnitSelect').value=''; $('olUnitSelect').disabled=true; }
        $('olDueAt').value=a?.due_at?new Date(a.due_at).toISOString().slice(0,16):'';
        $('olMaxMarks').value=a?.max_marks||20;
        $('olMaxAttempts').value=a?.max_attempts||1;
        $('olInstructions').value=a?.instructions||'';
        $('olAllowUpload').checked=a?.allow_document_upload!==false;
        $('olAllowResubmit').checked=!!a?.allow_resubmission;
        resetQuestionEditors([]);
        $('olAssignmentModal').style.display='flex';
        await loadAssignmentTargeting(preferred);
        await populateAssignmentGradingFields(a);
        return true;
      }catch(err){
        console.error('[Online Learning] open assignment modal failed:',err);
        notify(err?.message||'Could not open the assignment form.','error');
        return false;
      }
    }
    async function editAssignment(id){
        try{
            const a=state.assignments.find(x=>x.id===id);if(!a)throw new Error('Assignment not found.');
            const db=client();if(!db)throw new Error('Supabase client unavailable.');
            const institutionId=normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId);
            const {data,error}=await db.from('online_assignment_questions').select('*')
                .eq('institution_id',institutionId).eq('assignment_id',id).order('question_order');
            if(error)throw error;
            await openAssignmentModal(a);
            resetQuestionEditors(data||[]);
        }catch(err){console.error('[Online Learning] edit assignment failed:',err);notify(err?.message||'Could not open assignment for editing.','error');}
    }
    async function saveAssignment(e,forcePublish=false){
        e?.preventDefault();
        try{
        const db=client(); if(!db)return false;
        await resolveUser();
        if(!state.userId){notify('Lecturer user ID could not be resolved.','error');return false;}

        const id=$('olAssignmentId').value;
        const institutionId=normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId);
        if(!institutionId){notify('Institution context is unavailable. Assignment was not saved.','error');return false;}
        const selectedGradingMode=$('olGradingMode')?.value||'topic_keywords';
        const gradingMode=selectedGradingMode==='manual'?'topic_keywords':selectedGradingMode;
        if(!['topic_keywords','marking_key'].includes(gradingMode)){
            notify('Choose a supported grading mode before saving.','error');return false;
        }
        const markingKeyId=$('olMarkingKeyId')?.value||null;
        const keywords=parseJsonArray($('olGradingKeywords')?.value||'');
        const expectedTopics=String($('olExpectedTopics')?.value||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
        const guidance=$('olGradingGuidance')?.value.trim()||null;

        if(!$('olUnitCode')?.value.trim()){notify('Select an institutional academic unit for the selected programme.','error');return false;}

        const dueValue=$('olDueAt').value;
        const dueDate=dueValue?new Date(dueValue):null;
        if(!dueDate || Number.isNaN(dueDate.getTime())){notify('Please enter a valid due date/time.','error');return false;}

        const payload={
            title:$('olTitle').value.trim(),
            assignment_type:$('olType').value,
            unit_code:$('olUnitCode').value.trim(),
            unit_name:$('olUnitName').value.trim()||null,
            program:$('olProgram').value.trim(),
            intake:$('olIntake').value.trim(),
            block:$('olBlock').value.trim()||null,
            due_at:dueDate.toISOString(),
            max_marks:Number($('olMaxMarks').value),
            max_attempts:Number($('olMaxAttempts').value)||1,
            instructions:$('olInstructions').value.trim()||null,
            allow_document_upload:$('olAllowUpload').checked,
            allow_resubmission:$('olAllowResubmit').checked,
            grading_mode:gradingMode,
            marking_key_id:gradingMode==='marking_key'?markingKeyId:null,
            grading_keywords:keywords,
            expected_topics:expectedTopics,
            grading_guidance:guidance,
            created_by:state.userId,
            institution_id:normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId),
            published:!!forcePublish
        };

        if(gradingMode==='marking_key' && !markingKeyId){
            notify('Select an institutional marking key before saving this assignment.','error');
            return false;
        }
        if(gradingMode==='marking_key'){
            if(!markingKeyState.loaded) await loadMarkingKeys();
            const verified=markingKeyState.keys.find(k=>String(k.id)===String(markingKeyId));
            if(!verified||verified.is_active!==true||verified.institution_id!==institutionId){
                notify('The selected marking key is not active or does not belong to this institution.','error');
                return false;
            }
            if(String(verified.validation_status||'').toLowerCase()!=='verified'){
                notify('Only a VERIFIED institutional marking key can be used for a marking-key assignment.','error');
                return false;
            }
        }

        let assignment,err;
        if(id){
            const r=await db.from('online_assignments').update(payload).eq('id',id).eq('institution_id',institutionId).select().single();
            assignment=r.data;err=r.error;
        }else{
            const r=await db.from('online_assignments').insert(payload).select().single();
            assignment=r.data;err=r.error;
        }
        if(err){console.error(err);notify('Could not save assignment: '+err.message,'error');return false;}

        await db.from('online_assignment_questions').delete().eq('institution_id',institutionId).eq('assignment_id',assignment.id);
        const qs=collectQuestions();
        if(qs.length){
            const rows=qs.map(q=>({...q,assignment_id:assignment.id,institution_id:institutionId}));
            const r=await db.from('online_assignment_questions').insert(rows);
            if(r.error){notify('Assignment saved, but questions failed: '+r.error.message,'warning');return false;}
        }
        closeModal('olAssignmentModal');
        notify(forcePublish?'Assignment published.':'Assignment saved as draft.','success');
        await load();
        return true;
        }catch(err){
            console.error('[Online Learning] save assignment failed:',err);
            notify(err?.message||'Could not save the assignment.','error');
            return false;
        }
    }
    async function saveAndPublish(){return saveAssignment(null,true);}
    async function togglePublish(id,publish){
        try{
            const db=client();if(!db)throw new Error('Supabase client unavailable.');
            const institutionId=normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId);
            const {error}=await db.from('online_assignments').update({published:publish})
                .eq('institution_id',institutionId).eq('id',id);
            if(error)throw error;
            notify(publish?'Published to eligible students.':'Assignment unpublished.','success');
            await load();
        }catch(err){console.error('[Online Learning] publish toggle failed:',err);notify(err?.message||'Could not update assignment publishing status.','error');}
    }
    async function deleteAssignment(id){
        if(!confirm('Delete this assignment and its questions? This should only be done before student submissions exist.'))return;
        try{
            const db=client();if(!db)throw new Error('Supabase client unavailable.');
            const institutionId=normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId);
            const {error}=await db.from('online_assignments').delete().eq('institution_id',institutionId).eq('id',id);
            if(error)throw error;
            notify('Assignment deleted.','success');
            await load();
        }catch(err){console.error('[Online Learning] delete assignment failed:',err);notify(err?.message||'Could not delete assignment.','error');}
    }
    // ============================================================
    // DOCUMENT VIEWER + ACADEMIC INTEGRITY AGENT
    // ============================================================
    function collectSubmissionQuestions(questions,answers){
        return (questions||[]).map((q,i)=>({
            id:q.id, question_order:q.question_order||i+1, question_text:q.question_text||'', question_type:q.question_type||'short_answer',
            marks:Number(q.marks)||0, correct_answer:q.correct_answer||null, accepted_answers:q.accepted_answers||[], keywords:q.keywords||[], keyword_marks:Number(q.keyword_marks)||0,
            answer:answers?.[q.id] ?? answers?.[String(q.id)] ?? ''
        }));
    }
    // ============================================================

    // ============================================================
    // DETERMINISTIC INSTITUTIONAL GRADING WORKSPACE
    // ============================================================
    // No AI / LLM / provider is used anywhere in this grading path.
    // The browser selects the institutional key and submits the document
    // text to the secure Edge Function. The server-side deterministic
    // rubric engine is authoritative. The browser is presentation only.
    // ============================================================

    const markingKeyState = { keys: [], loaded:false };

    // ===== Submission document helpers =====
    function extOf(name=''){
        const clean=String(name||'').toLowerCase().split('?')[0].split('#')[0];
        const x=clean.includes('.')?clean.split('.').pop():'';
        return x==='jpeg'?'jpg':x;
    }

    function loadScriptOnce(src,id){
        return new Promise((resolve,reject)=>{
            if(id && document.getElementById(id)) return resolve();
            const s=document.createElement('script');
            s.src=src;
            if(id)s.id=id;
            s.onload=resolve;
            s.onerror=()=>reject(new Error('Could not load '+src));
            document.head.appendChild(s);
        });
    }

    async function signedDocumentUrl(s){
        const db=client();
        if(!db) throw new Error('Supabase client is unavailable.');
        if(!s?.file_path) throw new Error('No uploaded document is attached to this submission.');

        // Submission uploads are stored in one configured bucket. Trying unrelated
        // legacy buckets only creates noisy 400s and cannot recover a missing object.
        const bucket=window.NCHSM_ASSIGNMENT_BUCKET || STORAGE_BUCKET;
        const {data,error}=await db.storage.from(bucket).createSignedUrl(s.file_path,3600);
        if(error){
            const message=String(error.message||'');
            if(/not found|no such key|object not found/i.test(message)){
                throw new Error('The submission record exists, but its uploaded document is missing from storage. Ask the student to upload the document again before marking.');
            }
            throw new Error(message||'Unable to open the submitted document. Check storage access and try again.');
        }
        if(!data?.signedUrl) throw new Error('Supabase did not return a signed URL for the submitted document.');
        return data.signedUrl;
    }

    const gradingState = {
        submission:null,
        assignment:null,
        key:null,
        criteria:[],
        grades:new Map(),
        automaticReport:null,
        selectedCriterionIndex:0,
        loaded:false
    };

    function parseJsonArray(value){
        if(Array.isArray(value)) return value;
        if(value==null || value==='') return [];
        try{
            const parsed=JSON.parse(value);
            return Array.isArray(parsed)?parsed:[];
        }catch(e){
            return String(value).split(',').map(x=>x.trim()).filter(Boolean);
        }
    }

    function criterionNodes(criteria,parent=''){
        const out=[];
        const mark=v=>{const n=Number(v);return Number.isFinite(n)&&n>=0?n:null;};
        for(const c of (Array.isArray(criteria)?criteria:[])){
            if(!c || typeof c!=='object') continue;
            const name=String(c.criterion||c.title||c.name||'').trim();
            const description=String(c.description||'').trim();
            const max=mark(c.max_marks) ?? mark(c.marks) ?? mark(c.allocated_marks);
            const path=parent ? `${parent} > ${name}` : name;
            const requirements=Array.isArray(c.requirements) ? c.requirements.map((r,i)=>({
                ...r,
                id:String(r?.id||`requirement_${i+1}`),
                description:String(r?.description||r?.title||r?.name||r?.id||`Requirement ${i+1}`),
                evidence_terms:Array.isArray(r?.evidence_terms)?r.evidence_terms.map(String):
                    Array.isArray(r?.keywords)?r.keywords.map(String):[],
                max_marks:mark(r?.max_marks) ?? mark(r?.marks) ?? mark(r?.allocated_marks),
                weight:Number.isFinite(Number(r?.weight))?Number(r.weight):null
            })):[];
            if(max!==null){
                out.push({criterion:name||path,description,max_marks:max,path,source:c,requirements});
            }else if(Array.isArray(c.subcriteria)){
                out.push(...criterionNodes(c.subcriteria,path));
            }
        }
        return out;
    }

    async function loadMarkingKeys(){
        const db=client(); if(!db)throw new Error('Supabase client is unavailable.');
        await resolveUser();
        const institutionId=normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId);
        if(!institutionId)throw new Error('Institution context is unavailable. Marking keys cannot be loaded safely.');
        const r=await db.from('online_marking_keys')
            .select('id,title,description,max_marks,criteria,keywords,expected_topics,grading_guidance,version,is_active,created_by,grading_schema_version,source_document,source_notes,allocated_marks,validation_status,institution_id')
            .eq('institution_id',institutionId)
            .order('title',{ascending:true});
        if(r.error) throw r.error;
        markingKeyState.keys=r.data||[];
        markingKeyState.loaded=true;
        markingKeyState.institutionId=institutionId;
        populateQuickMarkingKeySelect();
        return markingKeyState.keys;
    }

    function setQuickMarkingKeyState(message){
        const select=$('olQuickMarkingKey');
        if(select)select.innerHTML='<option value="">'+esc(message)+'</option>';
        const version=$('olQuickMarkingKeyVersion');
        if(version)version.innerHTML='<option value="">Select version</option>';
        const max=$('olQuickKeyMaxMarks');
        if(max)max.textContent='—';
    }

    function populateQuickMarkingKeySelect(){
        const select=$('olQuickMarkingKey');
        if(!select)return;
        const previous=select.value;
        const eligible=markingKeyState.keys.filter(k=>k.is_active===true&&String(k.validation_status||'').toLowerCase()==='verified');
        select.innerHTML='<option value="">'+(eligible.length?'Select verified marking key':'No verified marking keys yet')+'</option>'+
            eligible.map(k=>'<option value="'+esc(k.id)+'">'+esc(k.title||'Marking Key')+' · v'+esc(k.version||1)+'</option>').join('');
        const selected=eligible.find(k=>String(k.id)===String(previous))||eligible[0]||null;
        select.value=selected?String(selected.id):'';
        const version=$('olQuickMarkingKeyVersion');
        if(version){
            version.innerHTML=selected?'<option value="'+esc(selected.version||1)+'">Version '+esc(selected.version||1)+'</option>':'<option value="">Select version</option>';
            version.value=selected?String(selected.version||1):'';
        }
        const max=$('olQuickKeyMaxMarks');
        if(max)max.textContent=selected?(String(selected.max_marks??'—')+' marks'):'—';
        if(!select.dataset.quickKeyBound){
            select.dataset.quickKeyBound='1';
            select.addEventListener('change',()=>{
                const key=markingKeyState.keys.find(k=>String(k.id)===String(select.value));
                if(version){
                    version.innerHTML=key?'<option value="'+esc(key.version||1)+'">Version '+esc(key.version||1)+'</option>':'<option value="">Select version</option>';
                    version.value=key?String(key.version||1):'';
                }
                if(max)max.textContent=key?(String(key.max_marks??'—')+' marks'):'—';
            });
        }
    }

    function markingKeyVersionsFor(id){
        return markingKeyState.keys.filter(k=>String(k.id)===String(id));
    }

    function renderKeyStatus(key){
        const status=$('olMarkingKeyStatus');
        if(!status)return;
        if(!key){
            status.innerHTML='<span class="ol-badge ol-draft">Not selected</span>';
            return;
        }
        const ok=String(key.validation_status||'').toLowerCase()==='verified';
        status.innerHTML=`<span class="ol-badge ${ok?'ol-published':'ol-review'}">${esc(key.validation_status||'UNVERIFIED')}</span>`;
    }

    async function populateAssignmentGradingFields(a=null){
        const key=$('olMarkingKeyId'), version=$('olMarkingKeyVersion'), mode=$('olGradingMode');
        if(!key)return;
        await loadMarkingKeys();
        const currentId=a?.marking_key_id||'';
        const eligibleKeys=markingKeyState.keys.filter(k=>k.is_active===true&&String(k.validation_status||'').toLowerCase()==='verified');
        key.innerHTML='<option value="">Select verified marking key</option>'+
            eligibleKeys.map(k=>`<option value="${esc(k.id)}">${esc(k.title||'Marking Key')} · v${esc(k.version||1)}</option>`).join('');
        key.value=currentId;
        if(version){
            const selected=markingKeyState.keys.find(k=>String(k.id)===String(currentId));
            version.innerHTML=selected?
                `<option value="${esc(selected.version||'1')}">Version ${esc(selected.version||'1')}</option>`:
                '<option value="">Select version</option>';
            version.value=selected?String(selected.version||'1'):'';
        }
        renderKeyStatus(markingKeyState.keys.find(k=>String(k.id)===String(currentId))||null);
        if(mode) mode.value=(a?.grading_mode==='marking_key'?'marking_key':'topic_keywords');

        if(!key.dataset.gradingBound){
            key.dataset.gradingBound='1';
            key.addEventListener('change',()=>{
                const selected=markingKeyState.keys.find(k=>String(k.id)===String(key.value));
                if(version){
                    version.innerHTML=selected?
                        `<option value="${esc(selected.version||'1')}">Version ${esc(selected.version||'1')}</option>`:
                        '<option value="">Select version</option>';
                    version.value=selected?String(selected.version||'1'):'';
                }
                renderKeyStatus(selected);
                if(selected && $('olMaxMarks')) $('olMaxMarks').value=selected.max_marks||$('olMaxMarks').value;
                const validation=$('olMarkingKeyValidation');
                if(validation){
                    const verified=String(selected?.validation_status||'').toLowerCase()==='verified';
                    validation.className='ol-validation '+(verified?'ok':'warn');
                    validation.innerHTML=verified?
                        '<i class="fas fa-circle-check"></i><div>Verified institutional marking key selected.</div>':
                        '<i class="fas fa-circle-info"></i><div>Select a verified marking key before publishing.</div>';
                }
            });
        }
        if(mode && !mode.dataset.gradingBound){
            mode.dataset.gradingBound='1';
            mode.addEventListener('change',()=>{
                const panel=$('olAssignmentMarkingKeyPanel');
                if(panel) panel.style.display=mode.value==='marking_key'?'block':'none';
            });
        }
        const panel=$('olAssignmentMarkingKeyPanel');
        if(panel) panel.style.display=mode?.value==='marking_key'?'block':'none';
    }

    async function getAssignmentGradingConfig(assignment){
        const db=client();
        if(!assignment?.marking_key_id) return {mode:assignment?.grading_mode||'topic_keywords',markingKey:null};
        const institutionId=normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId);
        if(!institutionId||assignment.institution_id!==institutionId)throw new Error('Assignment institution scope could not be verified.');
        const r=await db.from('online_marking_keys')
            .select('id,title,description,max_marks,criteria,keywords,expected_topics,grading_guidance,version,is_active,created_by,grading_schema_version,source_document,source_notes,allocated_marks,validation_status,institution_id')
            .eq('id',assignment.marking_key_id).eq('institution_id',institutionId)
            .eq('is_active',true).eq('validation_status','verified').maybeSingle();
        if(r.error) throw r.error;
        return {mode:assignment?.grading_mode||'marking_key',markingKey:r.data||null};
    }

    async function fetchSubmissionMarkingKey(id){
        const s=state.submissions.find(x=>x.id===id);
        if(!s) throw new Error('Submission could not be found.');
        const assignment=state.assignments.find(a=>a.id===s.assignment_id)||{};
        const cfg=await getAssignmentGradingConfig(assignment);
        if(cfg.mode!=='marking_key'||!cfg.markingKey){
            throw new Error('This assignment does not have an active institutional marking key.');
        }
        gradingState.submission=s;
        gradingState.assignment=assignment;
        gradingState.key=cfg.markingKey;
        gradingState.criteria=criterionNodes(parseJsonArray(cfg.markingKey.criteria));
        window._activeSubmissionMarkingKey=cfg.markingKey;
        window._activeSubmissionMarkingKeyId=cfg.markingKey.id;
        return cfg.markingKey;
    }

    function renderGradingKeyHeader(key){
        const title=$('olGradeKeyTitle'), meta=$('olGradeKeyMeta'), max=$('olGradeMaxMarks');
        if(title) title.textContent=key?.title||'Marking key not selected';
        if(meta) meta.textContent=key ?
            `Version ${key.version||'1'} · ${key.validation_status||'unverified'} · Institutional rubric` :
            'Select the institutional marking key assigned to this assessment.';
        if(max) max.textContent=key?.max_marks!=null?String(key.max_marks):'—';
        const keySelect=$('olGradeMarkingKey');
        if(keySelect && key) keySelect.value=key.id;
        const version=$('olGradeMarkingKeyVersion');
        if(version){
            version.innerHTML=key?`<option value="${esc(key.version||'1')}">Version ${esc(key.version||'1')}</option>`:'<option value="">Select version</option>';
            if(key)version.value=String(key.version||'1');
        }
    }

    function renderRubricNavigation(){
        const panel=$('olRubricPanel');
        if(!panel)return;
        const grades=gradingState.grades;
        panel.innerHTML=gradingState.criteria.length ? gradingState.criteria.map((c,i)=>{
            const g=grades.get(i);
            const finalMark=g?.final_mark ?? g?.automatic_mark ?? null;
            const complete=finalMark!==null && finalMark!==undefined;
            const max=Number(c.max_marks)||0;
            return `<button type="button" class="ol-rubric-item ${i===gradingState.selectedCriterionIndex?'active':''}" data-rubric-index="${i}" style="display:block;width:100%;text-align:left;border:0;border-radius:9px;padding:10px;margin-bottom:5px;background:${i===gradingState.selectedCriterionIndex?'#f1f5ff':'transparent'};cursor:pointer">
                <div style="display:flex;justify-content:space-between;gap:8px"><strong>${esc(c.criterion||`Criterion ${i+1}`)}</strong><span style="font-size:13px;color:${complete?'#059669':'#94a3b8'}">${complete?'✓ ':''}${finalMark??'—'}/${max}</span></div>
                <div style="font-size:13px;color:#64748b;margin-top:3px">${esc(c.description||'')}</div>
            </button>`;
        }).join(''):'<div class="ol-empty" style="padding:35px 10px">No criteria found in this marking key.</div>';
        panel.querySelectorAll('[data-rubric-index]').forEach(btn=>btn.addEventListener('click',()=>{
            gradingState.selectedCriterionIndex=Number(btn.dataset.rubricIndex)||0;
            renderRubricNavigation();
            renderSelectedCriterion();
        }));
        const totalMax=gradingState.criteria.reduce((s,c)=>s+Number(c.max_marks||0),0);
        const done=[...grades.values()].filter(g=>g?.final_mark!==null&&g?.final_mark!==undefined).length;
        if($('olRubricTotal')) $('olRubricTotal').textContent=`${done} / ${gradingState.criteria.length}`;
    }

    function ensureCriterionMarkingUi(){
        const input=$('olCriterionFinalMark');
        if(!input)return;
        const body=input.closest('.ol-criterion-body');
        const saveBtn=body?.querySelector('button[onclick*="saveCriterionMark"]');
        if(saveBtn){
            saveBtn.classList.add('nchsm-save-criterion-mark');
            saveBtn.style.setProperty('display','flex','important');
            saveBtn.style.setProperty('visibility','visible','important');
            saveBtn.style.setProperty('opacity','1','important');
            saveBtn.style.setProperty('position','sticky','important');
            saveBtn.style.setProperty('bottom','-1px','important');
            saveBtn.style.setProperty('z-index','50','important');
        }
        const parent=input.parentElement;
        if(parent && !parent.querySelector('[data-ol-criterion-max-hint]')){
            const hint=document.createElement('div');
            hint.setAttribute('data-ol-criterion-max-hint','1');
            hint.style.cssText='margin-top:6px;font-size:13.5px;font-weight:800;color:#64748b;display:flex;align-items:center;justify-content:space-between;gap:8px';
            hint.innerHTML='<span>Maximum for this criterion</span><strong id="olCriterionMaxHint" style="color:#4c1d95">—</strong>';
            parent.appendChild(hint);
        }
        if(!document.getElementById('nchsmCriterionMarkingFixCss')){
            const style=document.createElement('style');
            style.id='nchsmCriterionMarkingFixCss';
            style.textContent=`
#online-learning-content .ol-criterion-reference{
    display:flex!important;
    flex-direction:column!important;
    min-height:0!important;
    overflow:hidden!important;
}
#online-learning-content .ol-criterion-body{
    position:relative!important;
    min-height:0!important;
    max-height:calc(100% - 43px)!important;
    overflow-y:auto!important;
    overflow-x:hidden!important;
    padding:12px 12px 78px!important;
    box-sizing:border-box!important;
    scrollbar-width:thin!important;
}
#online-learning-content .ol-criterion-body::-webkit-scrollbar{width:7px!important}
#online-learning-content .ol-criterion-body::-webkit-scrollbar-thumb{background:#cbd5e1!important;border-radius:10px!important}
#online-learning-content #olCriterionFinalMark{
    display:block!important;
    visibility:visible!important;
    opacity:1!important;
    box-sizing:border-box!important;
    width:100%!important;
}
#online-learning-content .ol-criterion-body > .ol-btn.ol-primary:last-child,
#online-learning-content .ol-criterion-body .nchsm-save-criterion-mark{
    display:flex!important;
    visibility:visible!important;
    opacity:1!important;
    position:sticky!important;
    bottom:-1px!important;
    z-index:50!important;
    align-items:center!important;
    justify-content:center!important;
    min-height:48px!important;
    height:48px!important;
    width:100%!important;
    margin:14px 0 0!important;
    border-radius:10px!important;
    font-weight:900!important;
    box-shadow:0 -10px 18px rgba(255,255,255,.98),0 4px 12px rgba(76,29,149,.18)!important;
    background:#4c1d95!important;
    color:#fff!important;
    border:0!important;
    cursor:pointer!important;
}
#online-learning-content .ol-criterion-body > .ol-btn.ol-primary:last-child:hover,
#online-learning-content .ol-criterion-body .nchsm-save-criterion-mark:hover{filter:brightness(.97)!important}
`;
            document.head.appendChild(style);
        }
    }

    function renderSelectedCriterion(){
        ensureCriterionMarkingUi();
        const i=gradingState.selectedCriterionIndex;
        const c=gradingState.criteria[i];
        const g=gradingState.grades.get(i)||{};
        if(!c){
            if($('olSelectedCriterionTitle'))$('olSelectedCriterionTitle').textContent='—';
            if($('olEvidencePanel'))$('olEvidencePanel').innerHTML='<div class="ol-empty" style="padding:25px 10px">Select a criterion.</div>';
            return;
        }
        const auto=Number(g.automatic_mark??0), final=Number(g.final_mark??auto);
        const max=Number(c.max_marks)||0;
        if($('olSelectedCriterionTitle'))$('olSelectedCriterionTitle').textContent=c.criterion||`Criterion ${i+1}`;
        if($('olCriterionAutomaticMark'))$('olCriterionAutomaticMark').value=auto;
        if($('olCriterionFinalMark')){
            $('olCriterionFinalMark').value=final;
            $('olCriterionFinalMark').max=max;
            $('olCriterionFinalMark').setAttribute('aria-label',`Lecturer Final Mark, maximum ${max}`);
            $('olCriterionFinalMark').title=`Maximum allowed for this criterion: ${max} mark${max===1?'':'s'}`;
        }
        const maxHint=$('olCriterionMaxHint');
        if(maxHint)maxHint.textContent=`${max} mark${max===1?'':'s'}`;
        if($('olCriterionProgressText'))$('olCriterionProgressText').textContent=`${final} / ${max}`;
        if($('olCriterionProgressBar'))$('olCriterionProgressBar').style.width=(max?Math.max(0,Math.min(100,final/max*100)):0)+'%';
        if($('olCriterionStatus')) $('olCriterionStatus').textContent=g.manual_adjusted?'MANUAL ADJUSTMENT':(g.evidence?.length?'EVIDENCE FOUND':'NOT GRADED');
        const ep=$('olEvidencePanel');
        if(ep){
            const reqs=g.requirements||[];
            ep.innerHTML=reqs.length?reqs.map(r=>{
                const score=Math.round(Number(r.score||0)*100);
                const marks=Math.round(Number(r.allocated_marks||0)*Number(r.score||0)*100)/100;
                const state=score>=85?'FULL':score>0?'PARTIAL':'NOT DEMONSTRATED';
                return `<div class="ol-evidence-item"><i class="fas ${state==='FULL'?'fa-circle-check':state==='PARTIAL'?'fa-circle-half-stroke':'fa-circle-xmark'}"></i><b>${esc(r.description||r.id)}</b><div style="font-size:13px;color:#64748b;margin-top:3px">${esc(state)} · ${esc(marks)}/${esc(r.allocated_marks||0)}</div>${r.matched?.length?`<div style="font-size:13px;color:#475569;margin-top:3px">Matched: ${esc(r.matched.join(', '))}</div>`:''}${r.evidence_excerpt?`<div style="margin-top:5px;padding:6px;background:#fff;border-radius:6px;font-size:13px;color:#475569">${esc(r.evidence_excerpt)}</div>`:''}</div>`;
            }).join(''):'<div class="ol-empty" style="padding:25px 10px">No evidence report yet. Run Auto Grade.</div>';
        }
        if($('olCriterionComment')) $('olCriterionComment').value=g.comment||'';
    }

    function renderGradingTotals(){
        const max=Number(gradingState.key?.max_marks||gradingState.assignment?.max_marks||100);
        const auto=[...gradingState.grades.values()].reduce((s,g)=>s+Number(g?.automatic_mark||0),0);
        const final=[...gradingState.grades.values()].reduce((s,g)=>s+Number(g?.final_mark??g?.automatic_mark??0),0);
        const autoClamped=Math.min(max,Math.max(0,auto));
        const finalClamped=Math.min(max,Math.max(0,final));
        if($('olAutomaticGradeTotal'))$('olAutomaticGradeTotal').textContent=autoClamped.toFixed(2);
        if($('olAutomaticGradeMax'))$('olAutomaticGradeMax').textContent=max;
        if($('olFinalGradeTotal'))$('olFinalGradeTotal').textContent=finalClamped.toFixed(2);
        if($('olFinalGradeMax'))$('olFinalGradeMax').textContent=max;
        if($('olFinalGradePercentage'))$('olFinalGradePercentage').textContent=(max?((finalClamped/max)*100).toFixed(2):'0.00')+'%';
        if($('olGradeAdjustmentNote')){
            const adjusted=Math.abs(finalClamped-autoClamped)>0.0001;
            $('olGradeAdjustmentNote').style.display=adjusted?'inline':'none';
            $('olGradeAdjustmentNote').textContent=adjusted?'Manual adjustments applied':'';
        }
        return {auto:autoClamped,final:finalClamped,max};
    }

    // ============================================================
    // LAST GRADING STATE — shows the most recently saved marks/state
    // when a lecturer opens Review. This does not change grading data.
    // ============================================================
    function renderLastGradingSummary(s, assignment){
        const host=$('olLastGradingSummary');
        if(!host || !s)return;

        const report=(s.grading_report && typeof s.grading_report==='object') ? s.grading_report : {};
        const max=Number(
            report.max ??
            report.max_marks ??
            s.max_marks ??
            assignment?.max_marks ??
            100
        ) || 100;

        const finalRaw=report.final ?? report.marks_awarded ?? s.final_mark ?? s.lecturer_final_mark ?? s.marks_obtained;
        const autoRaw=report.automatic ?? report.automatic_marks ?? report.marks_obtained ?? s.automatic_marks ?? s.auto_mark;
        const final=Number(finalRaw);
        const automatic=Number(autoRaw);

        const stage=s.result_released
            ? 'Released'
            : s.review_required
                ? 'Returned for Revision'
                : (Number.isFinite(final) || report.rubric_grades?.length)
                    ? 'Grading Saved'
                    : 'Not Yet Graded';

        const stageIcon=s.result_released?'fa-circle-check':s.review_required?'fa-rotate-left':(stage==='Grading Saved'?'fa-floppy-disk':'fa-hourglass-start');
        const timestamp=s.graded_at || s.last_graded_at || s.updated_at || s.created_at || s.submitted_at;
        const criteria=Array.isArray(report.rubric_grades)?report.rubric_grades:[];
        const savedCriteria=criteria.filter(g=>g && (g.final_mark!==undefined || g.automatic_mark!==undefined)).length;

        const markText=Number.isFinite(final) ? `${final}/${max}` : '—';
        const autoText=Number.isFinite(automatic) ? `${automatic}/${max}` : '—';

        host.innerHTML=`
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
            <div>
              <div style="font-size:13.5px;color:#64748b;font-weight:700;text-transform:uppercase;letter-spacing:.04em">
                <i class="fas ${stageIcon}"></i> Last grading state
              </div>
              <div style="font-size:16px;font-weight:800;color:#17324d;margin-top:3px">${esc(stage)}</div>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <span style="background:#f1f5f9;border-radius:10px;padding:7px 10px;font-size:13.5px">
                <b>Final:</b> ${esc(markText)}
              </span>
              <span style="background:#f1f5f9;border-radius:10px;padding:7px 10px;font-size:13.5px">
                <b>Automatic:</b> ${esc(autoText)}
              </span>
              ${savedCriteria?`<span style="background:#f1f5f9;border-radius:10px;padding:7px 10px;font-size:13.5px"><b>Criteria saved:</b> ${savedCriteria}/${criteria.length}</span>`:''}
            </div>
          </div>
          <div style="font-size:13.5px;color:#64748b;margin-top:7px">
            ${timestamp?`Last grading update: <b>${esc(fmtDate(timestamp))}</b>`:'Last grading update: <b>Not recorded</b>'}
          </div>`;
    }

    // ============================================================
    // ASSIGNMENT DOCUMENT COMMENTS — same interaction pattern as
    // Research Papers: select text, add a comment, highlight it,
    // review comments and resolve them. Stored locally per submission
    // just like the current Research commenting workflow.
    // ============================================================
    function assignmentCommentKey(s){return 'nchsm_lecturer_assignment_'+String(s?.id||'')+':comments'}
    function assignmentStoredComments(s){
        try{
            const x=JSON.parse(localStorage.getItem(assignmentCommentKey(s))||'[]');
            return Array.isArray(x)?x:[];
        }catch(e){return []}
    }
    function assignmentSaveComments(s,list){
        try{localStorage.setItem(assignmentCommentKey(s),JSON.stringify(list||[]))}catch(e){}
    }
    function assignmentCommentId(){
        return 'ac_'+Date.now()+'_'+Math.random().toString(36).slice(2,9);
    }
    function assignmentGetEditor(){
        return document.querySelector('#olDocumentPreview .ol-assignment-editor[contenteditable="true"]');
    }
    function assignmentSaveSelection(){
        const editor=assignmentGetEditor(),sel=window.getSelection();
        if(!editor||!sel||!sel.rangeCount)return null;
        const range=sel.getRangeAt(0);
        if(!editor.contains(range.commonAncestorContainer))return null;
        return range.cloneRange();
    }
    function assignmentSelectionText(){
        const editor=assignmentGetEditor(),sel=window.getSelection();
        if(!editor||!sel||!sel.rangeCount)return '';
        const range=sel.getRangeAt(0);
        return editor.contains(range.commonAncestorContainer)?String(sel.toString()||'').trim():'';
    }
    function assignmentRefreshCommentMarks(s){
        const editor=assignmentGetEditor();
        if(!editor)return;
        editor.querySelectorAll('[data-ol-assignment-comment]').forEach(n=>{
            const parent=n.parentNode;
            while(n.firstChild)parent.insertBefore(n.firstChild,n);
            parent.removeChild(n);
        });
        assignmentStoredComments(s).forEach(c=>{
            if(!c.text)return;
            const walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT);
            let node,found=null;
            while(node=walker.nextNode()){
                const at=String(node.nodeValue||'').indexOf(c.text);
                if(at>=0){found={node,at};break;}
            }
            if(!found)return;
            const range=document.createRange();
            range.setStart(found.node,found.at);
            range.setEnd(found.node,found.at+c.text.length);
            const mark=document.createElement('mark');
            mark.dataset.olAssignmentComment=c.id;
            mark.style.background='#fff1a8';
            mark.style.borderBottom='2px solid #e3ad00';
            mark.title=(c.author_name||'Lecturer')+': '+c.comment;
            try{range.surroundContents(mark)}catch(e){}
        });
    }
    function assignmentRenderComments(s){
        const panel=$('olAssignmentCommentsList');
        if(!panel)return;
        const comments=assignmentStoredComments(s);
        panel.innerHTML=comments.length ? comments.map(c=>`
          <div style="border:1px solid #dbe6ef;border-radius:9px;padding:9px;margin-bottom:7px;background:#fbfdff;font-size:13.5px">
            <strong style="display:block;color:#18304d">${esc(c.author_name||'Lecturer')}</strong>
            <small style="display:block;color:#94a3b8;margin:2px 0 6px">${esc(c.created_at?new Date(c.created_at).toLocaleString():'')}</small>
            <div style="background:#fffaf0;border-left:3px solid #f5c542;padding:6px;margin-bottom:6px">“${esc(c.text||'')}”</div>
            <div style="color:#475569;line-height:1.5">${esc(c.comment||'')}</div>
            <button type="button" class="ol-btn ol-muted" style="margin-top:7px;font-size:13px" data-ol-resolve-comment="${esc(c.id)}">Resolve</button>
          </div>`).join('') :
          '<div class="ol-empty" style="padding:15px 8px;font-size:13.5px">No comments yet. Select text in the document and click <b>Comment</b>.</div>';

        panel.querySelectorAll('[data-ol-resolve-comment]').forEach(btn=>{
            btn.onclick=()=>{
                const list=assignmentStoredComments(s).filter(c=>String(c.id)!==String(btn.dataset.olResolveComment));
                assignmentSaveComments(s,list);
                assignmentRefreshCommentMarks(s);
                assignmentRenderComments(s);
            };
        });
    }
    function assignmentAddComment(s){
        const editor=assignmentGetEditor();
        const range=assignmentSaveSelection();
        const text=assignmentSelectionText();
        if(!editor||!range||!text)return notify('Select text in the student document first.','warning');
        const comment=prompt('Add a comment for the selected text:');
        if(!comment||!comment.trim())return;
        const profile=state.profile||{};
        const item={
            id:assignmentCommentId(),
            text,
            comment:comment.trim(),
            author_name:profile.full_name||profile.name||state.userEmail||'Lecturer',
            created_at:new Date().toISOString()
        };
        const list=assignmentStoredComments(s);
        list.push(item);
        assignmentSaveComments(s,list);
        assignmentRefreshCommentMarks(s);
        assignmentRenderComments(s);
    }
    function assignmentInstallCommentTools(s){
        const editor=assignmentGetEditor();
        if(!editor)return;
        if(editor.dataset.commentToolsInstalled!=='1'){
            editor.dataset.commentToolsInstalled='1';
            editor.addEventListener('mouseup',()=>{});
            editor.addEventListener('keyup',()=>{});
        }
        assignmentRefreshCommentMarks(s);
        assignmentRenderComments(s);
    }

    async function loadSubmissionDocumentIntoWorkspace(s){
        const box=$('olDocumentPreview');
        if(!box || !s?.file_path){
            if(box)box.innerHTML='<div class="ol-doc-placeholder"><i class="fas fa-file-circle-question"></i><div>No uploaded document.</div></div>';
            return;
        }
        box.innerHTML='<div class="ol-empty">Opening student document…</div>';
        try{
            const url=await signedDocumentUrl(s);
            const ext=extOf(s.file_name||s.file_path||'');
            $('olOpenDocumentBtn')?.addEventListener('click',()=>window.open(url,'_blank','noopener'),{once:true});
            if($('olDownloadDocumentBtn')){
                $('olDownloadDocumentBtn').onclick=()=>{const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';a.click();};
            }
            if(ext==='pdf'){
                box.innerHTML=`<div style="border-bottom:1px solid #e2e8f0;padding:8px;background:#fff">
                    <span style="font-size:13.5px;color:#64748b"><i class="fas fa-info-circle"></i> PDF preview is available here. Text comments are currently enabled for DOC/DOCX and text-based submissions.</span>
                  </div>
                  <iframe class="ol-document-frame" style="width:100%;height:620px;border:0" src="${esc(url)}" title="Student submission"></iframe>`;
            }else if(ext==='docx'||ext==='doc'){
                const documentResponse=await fetch(url); if(!documentResponse.ok) throw new Error(`Could not download the submitted document (${documentResponse.status}).`); const blob=await documentResponse.blob();
                await loadScriptOnce('https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js','olMammoth');
                const out=await window.mammoth.convertToHtml({arrayBuffer:await blob.arrayBuffer()});
                box.innerHTML=`<div style="display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap">
                    <div style="flex:1 1 680px;min-width:0">
                      <div style="position:sticky;top:0;z-index:5;background:#fff;border-bottom:1px solid #e2e8f0;padding:8px;display:flex;gap:7px;align-items:center;flex-wrap:wrap">
                        <button type="button" class="ol-btn ol-warning" id="olAssignmentCommentBtn"><i class="fas fa-comment-dots"></i> Comment</button>
                        <span style="font-size:13.5px;color:#64748b">Select text in the document, then click Comment.</span>
                      </div>
                      <article class="ol-docx ol-assignment-editor" contenteditable="true" spellcheck="false" style="max-width:850px;margin:0 auto;padding:38px 48px;line-height:1.65;background:#fff;min-height:100%">${out.value||'<p>No readable text found.</p>'}</article>
                    </div>
                    <aside style="flex:0 0 300px;max-width:100%;border:1px solid #e2e8f0;border-radius:12px;background:#fff;padding:10px;position:sticky;top:10px;max-height:620px;overflow:auto">
                      <div style="font-weight:800;color:#18304d;margin-bottom:8px"><i class="fas fa-comments"></i> Document Comments</div>
                      <div id="olAssignmentCommentsList"></div>
                    </aside>
                  </div>`;
                const commentBtn=$('olAssignmentCommentBtn');
                if(commentBtn) commentBtn.onclick=()=>assignmentAddComment(s);
                gradingState.documentText=await window.mammoth.extractRawText({arrayBuffer:await blob.arrayBuffer()}).then(r=>r.value||'');
                assignmentInstallCommentTools(s);
            }else if(['txt','md','csv'].includes(ext)){
                const text=await (await fetch(url)).text();
                gradingState.documentText=text;
                box.innerHTML=`<div style="display:flex;gap:10px;align-items:flex-start;flex-wrap:wrap">
                  <div style="flex:1 1 680px;min-width:0">
                    <div style="position:sticky;top:0;z-index:5;background:#fff;border-bottom:1px solid #e2e8f0;padding:8px">
                      <button type="button" class="ol-btn ol-warning" id="olAssignmentCommentBtn"><i class="fas fa-comment-dots"></i> Comment</button>
                      <span style="font-size:13.5px;color:#64748b;margin-left:6px">Select text, then comment.</span>
                    </div>
                    <article class="ol-assignment-editor" contenteditable="true" style="white-space:pre-wrap;background:#fff;padding:25px;max-width:900px;margin:0 auto;min-height:100%;line-height:1.6">${esc(text)}</article>
                  </div>
                  <aside style="flex:0 0 300px;max-width:100%;border:1px solid #e2e8f0;border-radius:12px;background:#fff;padding:10px;position:sticky;top:10px;max-height:620px;overflow:auto">
                    <div style="font-weight:800;color:#18304d;margin-bottom:8px"><i class="fas fa-comments"></i> Document Comments</div>
                    <div id="olAssignmentCommentsList"></div>
                  </aside>
                </div>`;
                const commentBtn=$('olAssignmentCommentBtn');
                if(commentBtn) commentBtn.onclick=()=>assignmentAddComment(s);
                assignmentInstallCommentTools(s);
            }else if(['png','jpg','jpeg','gif','webp'].includes(ext)){
                box.innerHTML=`<div style="padding:20px;text-align:center"><img src="${esc(url)}" style="max-width:100%;max-height:700px;object-fit:contain"></div>`;
            }else{
                box.innerHTML=`<div class="ol-empty">Preview unavailable for ${esc(ext||'this file type')}. Use Open or Download.</div>`;
            }
        }catch(e){
            console.error('Document workspace:',e);
            box.innerHTML=`<div class="ol-empty" style="color:#b91c1c">${esc(e.message||e)}</div>`;
        }
    }

    async function runDeterministicGrade(){
        const s=gradingState.submission;
        const key=gradingState.key;
        if(!s||!key)return notify('Open a submission and select its institutional marking key first.','warning');
        const btn=$('olRunAutoGradeBtn');
        if(btn){btn.disabled=true;btn.innerHTML='<i class="fas fa-circle-notch fa-spin"></i> Auto Grading…';}
        if($('olGradingStatusBadge')) $('olGradingStatusBadge').textContent='GRADING';
        try{
            if(!gradingState.documentText){
                const url=await signedDocumentUrl(s);
                const ext=extOf(s.file_name||s.file_path||'');
                if(ext==='docx'||ext==='doc'){
                    const response=await fetch(url);
                    if(!response.ok) throw new Error(`Could not download the submitted document (${response.status}).`);
                    const blob=await response.blob();
                    await loadScriptOnce('https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js','olMammoth');
                    const r=await window.mammoth.extractRawText({arrayBuffer:await blob.arrayBuffer()});
                    gradingState.documentText=r.value||'';
                }else if(ext==='txt'||ext==='md'||ext==='csv'){
                    const documentResponse=await fetch(url); if(!documentResponse.ok) throw new Error(`Could not download the submitted document (${documentResponse.status}).`); gradingState.documentText=await documentResponse.text();
                }else if(ext==='pdf'){
                    await loadScriptOnce('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js','olPdfJs');
                    const pdfResponse=await fetch(url); if(!pdfResponse.ok) throw new Error(`Could not download the submitted PDF (${pdfResponse.status}).`); const pdf=await window.pdfjsLib.getDocument({data:await pdfResponse.arrayBuffer()}).promise;
                    let t='';
                    for(let i=1;i<=pdf.numPages;i++){const pg=await pdf.getPage(i);const c=await pg.getTextContent();t+=c.items.map(x=>x.str).join(' ')+'\n';}
                    gradingState.documentText=t;
                }
            }
            if(!String(gradingState.documentText||'').trim()) throw new Error('No readable document text was extracted.');
            const db=client();
            if(!db?.functions?.invoke) throw new Error('Deterministic grading service is unavailable.');
            const result=await db.functions.invoke('grade-online-submission',{
                body:{
                    submission_id:s.id,
                    assignment_id:s.assignment_id,
                    marking_key_id:key.id,
                    document_text:String(gradingState.documentText)
                }
            });
            if(result.error)throw result.error;
            const report=result.data?.report||result.data;
            if(!report||report.marks_awarded===undefined)throw new Error('The grading service returned an invalid deterministic report.');
            gradingState.automaticReport=report;
            gradingState.grades.clear();
            (report.rubric_grades||[]).forEach((g,i)=>{
                gradingState.grades.set(i,{
                    automatic_mark:Number(g.marks_awarded||0),
                    final_mark:Number(g.marks_awarded||0),
                    requirements:g.requirements||[],
                    evidence:g.evidence||'',
                    rationale:g.rationale||'',
                    comment:''
                });
            });
            renderRubricNavigation();renderSelectedCriterion();renderGradingTotals();
            if($('olGradingStatusBadge'))$('olGradingStatusBadge').textContent='AUTO GRADED';
            notify(`Deterministic grade completed: ${report.marks_awarded}/${report.max_marks} (${report.percentage}%). Review before submitting.`,'success');
        }catch(e){
            console.error('Deterministic grading:',e);
            if($('olGradingStatusBadge'))$('olGradingStatusBadge').textContent='ERROR';
            notify(e.message||'Deterministic grading failed.','error');
        }finally{
            if(btn){btn.disabled=false;btn.innerHTML='<i class="fas fa-bolt"></i> Auto Grade';}
        }
    }

    function saveCriterionMark(){
        const i=gradingState.selectedCriterionIndex;
        const c=gradingState.criteria[i];
        if(!c)return;
        const g=gradingState.grades.get(i)||{automatic_mark:0};
        const final=clampMarks($('olCriterionFinalMark')?.value,c.max_marks);
        g.final_mark=final;
        g.manual_adjusted=Math.abs(final-Number(g.automatic_mark||0))>0.0001;
        g.comment=$('olCriterionComment')?.value.trim()||'';
        gradingState.grades.set(i,g);
        renderRubricNavigation();renderSelectedCriterion();renderGradingTotals();
        notify(`Criterion saved: ${final}/${c.max_marks}`,'success');
    }

    function gradingReportPayload(){
        const totals=renderGradingTotals();
        const rubric_grades=gradingState.criteria.map((c,i)=>{
            const g=gradingState.grades.get(i)||{};
            return {
                criterion:c.criterion,
                max_marks:Number(c.max_marks||0),
                automatic_mark:Number(g.automatic_mark||0),
                final_mark:Number(g.final_mark??g.automatic_mark??0),
                manual_adjusted:!!g.manual_adjusted,
                comment:g.comment||'',
                requirements:g.requirements||[],
                evidence:g.evidence||'',
                rationale:g.rationale||''
            };
        });
        return { ...totals, rubric_grades };
    }

    async function saveGradingDraft(){
        const s=gradingState.submission;
        if(!s)return;
        const db=client();
        const report=gradingReportPayload();
        if(!db)throw new Error('Supabase client unavailable.');
        const rpc=await db.rpc('save_online_submission_grade',{
            p_submission_id:s.id,
            p_assignment_id:s.assignment_id,
            p_marking_key_id:gradingState.key?.id||null,
            p_marks_awarded:report.final,
            p_max_marks:report.max,
            p_percentage:report.max?Number(((report.final/report.max)*100).toFixed(2)):0,
            p_confidence:gradingState.automaticReport?.confidence??null,
            p_report:report,
            p_model:null,
            p_grader_version:'SUPABASE_DETERMINISTIC_RUBRIC_ENGINE_V10',
            p_release:false
        });
        if(rpc.error)throw rpc.error;
        const local=state.submissions.find(x=>x.id===s.id);
        if(local){local.marks_obtained=report.final;local.max_marks=report.max;local.feedback=report.rubric_grades.map(g=>g.comment).filter(Boolean).join('\n')||local.feedback;local.status='graded';local.result_released=false;}
        renderGradingTotals();
        notify(`Draft saved: ${report.final}/${report.max}.`,'success');
        await loadSubmissions();
    }

    async function returnSubmission(){
        const s=gradingState.submission;if(!s)return;
        const reason=prompt('Enter the reason / correction required for returning this submission:');
        if(reason===null)return;
        const db=client();if(!db)throw new Error('Supabase client unavailable.');
        const report=gradingReportPayload();
        const r=await db.rpc('save_online_submission_grade',{
            p_submission_id:s.id,p_assignment_id:s.assignment_id,p_marking_key_id:gradingState.key?.id||null,
            p_marks_awarded:report.final,p_max_marks:report.max,
            p_percentage:report.max?Number(((report.final/report.max)*100).toFixed(2)):0,
            p_confidence:gradingState.automaticReport?.confidence??null,
            p_report:{...report,return_reason:reason},
            p_model:null,p_grader_version:'SUPABASE_DETERMINISTIC_RUBRIC_ENGINE_V10',p_release:false
        });
        if(r.error)throw r.error;
        await db.from('online_submissions').update({review_required:true,status:'submitted',feedback:reason}).eq('id',s.id);
        const emailSent=await sendAssignmentCorrectionNotification(s,gradingState.assignment,reason);
        if(emailSent) notify('Submission returned for revision. Student correction notification sent.','success');
        else notify('Submission returned for revision, but the student notification could not be sent.','warning');
        closeModal('olSubmissionModal');await loadSubmissions();
    }

    // ============================================================
    // 📧 ASSIGNMENT RESULT NOTIFICATION
    // Notification only — no marks, percentages or grades are sent.
    // Uses the same Supabase send-email service as Research.
    // ============================================================
    async function sendAssignmentResultNotification(submission, assignment){
        try{
            const db=client();
            if(!db) return false;

            let student=null;
            if(submission?.student_id){
                const lookup=await db.from('consolidated_user_profiles_table')
                    .select('user_id,full_name,student_id,admission_number,email,program,intake_year,current_block,block')
                    .eq('user_id',submission.student_id)
                    .maybeSingle();
                if(!lookup.error && lookup.data) student=lookup.data;
            }

            if(!student?.email){
                console.warn('⚠️ No email found for assignment student:',submission?.student_id);
                return false;
            }

            const name=esc(student.full_name||student.admission_number||student.student_id||'Student');
            const title=esc(assignment?.title||submission?.online_assignments?.title||'Online Assignment');
            const unit=esc(assignment?.unit_code||submission?.online_assignments?.unit_code||'');

            const html=`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>Assignment Graded</title>
<style>
body{font-family:'Segoe UI',Tahoma,sans-serif;margin:0;padding:0;background:#f0f4f8;color:#243447}.container{max-width:580px;margin:0 auto;padding:20px}.card{background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,.1)}
.header{background:linear-gradient(135deg,#0A3D62,#1a5276);padding:30px 35px;text-align:center;color:#fff}.header h1{margin:0;font-size:24px}.header p{margin:4px 0 0;opacity:.82}.body{padding:30px 35px}.notice{background:#ECFDF5;border:2px solid #10B981;border-radius:16px;padding:22px;text-align:center;margin:18px 0}.notice .icon{font-size:2.6rem;display:block;margin-bottom:8px}.notice .message{font-size:1.08rem;color:#065F46;font-weight:700}.info{background:#f8fafc;border-radius:14px;padding:20px 24px;margin:18px 0;border-left:4px solid #0A3D62}.info p{margin:7px 0;font-size:16px}.label{color:#64748b;font-weight:500}.value{color:#0A3D62;font-weight:650}.btn{display:inline-block;background:linear-gradient(135deg,#0A3D62,#1a5276);color:#fff!important;padding:14px 32px;border-radius:12px;text-decoration:none;font-weight:600;margin:8px 0}.footer{background:#f8fafc;padding:22px 35px;text-align:center;border-top:1px solid #eef2f7}.footer p{font-size:14.5px;color:#8a9aa8;margin:4px 0}@media(max-width:480px){.header{padding:22px 18px}.body{padding:22px 18px}.footer{padding:18px}}
</style></head><body><div class="container"><div class="card">
<div class="header"><h1>📝 Assignment Graded</h1><p>Nakuru College of Health Sciences and Management</p></div>
<div class="body"><p>Dear <strong>${name}</strong>,</p>
<div class="notice"><span class="icon">✅</span><div class="message">Your assignment has been graded</div><div style="color:#065F46;font-size:16.5px;margin-top:6px">Your lecturer has completed the assessment and the result is now available in your student portal.</div></div>
<div class="info"><p><span class="label">📚 Assignment</span><br><span class="value">${title}</span></p>${unit?`<p><span class="label">📖 Unit</span><br><span class="value">${unit}</span></p>`:''}</div>
<div style="text-align:center;margin:25px 0 10px"><a class="btn" href="https://nchsm.co.ke">🔑 Open Student Portal</a></div>
<p style="font-size:14.5px;color:#64748b;text-align:center">Please log in to your student portal to view the released result and any lecturer feedback.</p>
</div><div class="footer"><p><strong>Nakuru College of Health Sciences and Management</strong></p><p>📞 +254 790 969 743 &nbsp;|&nbsp; 📧 admin@nchsm.co.ke</p><p>This is an automated notification. Please do not reply to this email.</p></div>
</div></div></body></html>`;

            const result=await db.functions.invoke('send-email',{body:{
                to:student.email,
                subject:`📝 Assignment Graded - ${assignment?.title||submission?.online_assignments?.title||'Online Assignment'}`,
                html,
                from:'NCHSM Online Learning <admin@nchsm.co.ke>'
            }});
            if(result.error){
                console.error('❌ Assignment result email failed:',result.error);
                return false;
            }
            if(result.data && result.data.success===false){
                console.error('❌ Assignment result email failed:',result.data.error||result.data);
                return false;
            }
            console.log(`✅ Assignment graded notification sent to ${student.email}`);
            return true;
        }catch(error){
            console.error('❌ Assignment result email error:',error);
            return false;
        }
    }

    async function sendAssignmentCorrectionNotification(submission, assignment, feedback){
        try{
            const db=client();
            if(!db) return false;
            let student=null;
            if(submission?.student_id){
                const lookup=await db.from('consolidated_user_profiles_table')
                    .select('user_id,full_name,student_id,admission_number,email')
                    .eq('user_id',submission.student_id)
                    .maybeSingle();
                if(!lookup.error && lookup.data) student=lookup.data;
            }
            if(!student?.email) return false;

            const name=esc(student.full_name||student.admission_number||student.student_id||'Student');
            const title=esc(assignment?.title||submission?.online_assignments?.title||'Online Assignment');
            const safeFeedback=feedback?esc(feedback):'';

            const html=`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><title>Assignment Corrections Required</title>
<style>body{font-family:'Segoe UI',Tahoma,sans-serif;margin:0;padding:0;background:#f0f4f8;color:#243447}.container{max-width:580px;margin:0 auto;padding:20px}.card{background:#fff;border-radius:20px;overflow:hidden;box-shadow:0 10px 40px rgba(0,0,0,.1)}.header{background:linear-gradient(135deg,#0A3D62,#1a5276);padding:30px 35px;text-align:center;color:#fff}.header h1{margin:0;font-size:24px}.body{padding:30px 35px}.notice{background:#FFF7ED;border:2px solid #F59E0B;border-radius:16px;padding:22px;text-align:center;margin:18px 0}.notice .icon{font-size:2.6rem;display:block}.notice .message{font-size:1.08rem;color:#92400E;font-weight:700}.info{background:#f8fafc;border-radius:14px;padding:20px 24px;margin:18px 0;border-left:4px solid #0A3D62}.info p{margin:7px 0;font-size:16px}.value{color:#0A3D62;font-weight:650}.feedback{background:#EFF6FF;border:1px solid #BFDBFE;border-radius:12px;padding:16px;margin:18px 0}.feedback h3{margin:0 0 8px;color:#1E40AF;font-size:16px}.feedback p{margin:0;white-space:pre-wrap;line-height:1.6;font-size:16px}.btn{display:inline-block;background:linear-gradient(135deg,#0A3D62,#1a5276);color:#fff!important;padding:14px 32px;border-radius:12px;text-decoration:none;font-weight:600}.footer{background:#f8fafc;padding:22px 35px;text-align:center;border-top:1px solid #eef2f7}.footer p{font-size:14.5px;color:#8a9aa8;margin:4px 0}</style></head><body><div class="container"><div class="card">
<div class="header"><h1>📝 Assignment Corrections Required</h1><p>Nakuru College of Health Sciences and Management</p></div><div class="body"><p>Dear <strong>${name}</strong>,</p>
<div class="notice"><span class="icon">📝</span><div class="message">Corrections are required</div><div style="color:#7C5A2B;font-size:16.5px;margin-top:6px">Your lecturer has reviewed your assignment and returned it for correction. Please log in to your student portal to review the feedback and make the required changes.</div></div>
<div class="info"><p>📚 <strong>Assignment</strong><br><span class="value">${title}</span></p></div>
${safeFeedback?`<div class="feedback"><h3>💬 Lecturer Feedback</h3><p>${safeFeedback}</p></div>`:''}
<div style="text-align:center;margin:25px 0"><a class="btn" href="https://nchsm.co.ke">🔑 Open Student Portal</a></div>
</div><div class="footer"><p><strong>Nakuru College of Health Sciences and Management</strong></p><p>📞 +254 790 969 743 &nbsp;|&nbsp; 📧 admin@nchsm.co.ke</p><p>This is an automated notification. Please do not reply to this email.</p></div></div></div></body></html>`;

            const result=await db.functions.invoke('send-email',{body:{
                to:student.email,
                subject:`📝 Assignment Corrections Required - ${assignment?.title||submission?.online_assignments?.title||'Online Assignment'}`,
                html,
                from:'NCHSM Online Learning <admin@nchsm.co.ke>'
            }});
            if(result.error || (result.data && result.data.success===false)) return false;
            return true;
        }catch(e){ console.error('Assignment correction email error:',e); return false; }
    }

    async function submitFinalGrade(){
        const s=gradingState.submission;if(!s)return;
        const report=gradingReportPayload();
        if(String(gradingState.assignment?.grading_mode||'manual')==='marking_key'){
            const incomplete=gradingState.criteria.some((c,i)=>{
                const g=gradingState.grades.get(i);
                return !g || g.final_mark===null || g.final_mark===undefined || Number(g.final_mark)<0;
            });
            if(incomplete){
                notify('Complete and save every rubric criterion before submitting the final grade.','warning');
                return;
            }
        }
        const confirmed=confirm(`Submit final grade ${report.final}/${report.max} (${report.max?((report.final/report.max)*100).toFixed(2):0}%)?\\n\\nThis will release the final lecturer grade to the student.`);
        if(!confirmed)return;
        const db=client();
        const r=await db.rpc('save_online_submission_grade',{
            p_submission_id:s.id,p_assignment_id:s.assignment_id,p_marking_key_id:gradingState.key?.id||null,
            p_marks_awarded:report.final,p_max_marks:report.max,
            p_percentage:report.max?Number(((report.final/report.max)*100).toFixed(2)):0,
            p_confidence:gradingState.automaticReport?.confidence??null,
            p_report:report,p_model:null,p_grader_version:'SUPABASE_DETERMINISTIC_RUBRIC_ENGINE_V10',p_release:true
        });
        if(r.error)throw r.error;
        const emailSent=await sendAssignmentResultNotification(s,gradingState.assignment);
        if(emailSent) notify('Final grade submitted and released. Student notification sent.','success');
        else notify('Final grade submitted and released, but the student notification could not be sent.','warning');
        closeModal('olSubmissionModal');await loadSubmissions();
    }

    async function openSubmissionDocument(){
        const s=gradingState.submission;if(!s)return;
        await loadSubmissionDocumentIntoWorkspace(s);
    }

    async function downloadSubmissionDocument(){
        const s=gradingState.submission;if(!s)return;
        const url=await signedDocumentUrl(s);
        const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';a.click();
    }

    async function reviewSubmission(id){
        try{
            const db=client();
            const s=state.submissions.find(x=>x.id===id);
            if(!s)throw new Error('Submission not found.');
            const assignment=state.assignments.find(a=>a.id===s.assignment_id)||{};
            gradingState.submission=s;gradingState.assignment=assignment;gradingState.documentText='';gradingState.automaticReport=null;
            gradingState.grades=new Map();gradingState.selectedCriterionIndex=0;gradingState.loaded=true;

            if(String(assignment.grading_mode||'manual')==='marking_key'){
                await fetchSubmissionMarkingKey(id);
            }else{
                const max=resolveSubmissionMaxMarks(s,assignment)||100;
                gradingState.key={
                    id:null,
                    title:'Manual Marking',
                    version:'—',
                    validation_status:'manual',
                    max_marks:max,
                    criteria:[{criterion:'Final Manual Grade',description:'Lecturer-entered final mark',max_marks:max,requirements:[]}]
                };
                gradingState.criteria=criterionNodes(gradingState.key.criteria);
                window._activeSubmissionMarkingKey=null;
                window._activeSubmissionMarkingKeyId=null;
            }
            renderGradingKeyHeader(gradingState.key);
            renderRubricNavigation();
            renderSelectedCriterion();
            renderGradingTotals();

            const profiles=await db.from('consolidated_user_profiles_table')
                .select('full_name,student_id,admission_number,email')
                .eq('user_id',s.student_id).maybeSingle();
            const p=profiles.data||{};
            if($('olGradingStudentMeta'))$('olGradingStudentMeta').textContent=
                `${p.full_name||'Student'} · ${p.admission_number||p.student_id||s.student_id||''} · ${assignment.title||s.online_assignments?.title||'Assignment'}`;
            if($('olGradingStatusBadge'))$('olGradingStatusBadge').textContent=s.result_released?'RELEASED':(s.review_required?'REVIEW':(String(assignment.grading_mode||'manual')==='marking_key'?'DRAFT':'MANUAL'));

            // Load prior deterministic report if it exists.
            if(s.grading_report && typeof s.grading_report==='object'){
                const prior=s.grading_report.rubric_grades||[];
                prior.forEach((g,i)=>gradingState.grades.set(i,g));
                gradingState.automaticReport=s.grading_report;
            }
            renderRubricNavigation();renderSelectedCriterion();renderGradingTotals();
            renderLastGradingSummary(s,assignment);
            $('olSubmissionModal').dataset.submissionId=id;
            $('olSubmissionModal').style.display='flex';
            await loadSubmissionDocumentIntoWorkspace(s);
        }catch(e){
            console.error('Review submission:',e);
            notify(e.message||'Could not open grading workspace.','error');
        }
    }

    function updateGradePercentage(){ renderGradingTotals(); }

    // ============================================================
    // MARKING KEY MANAGER
    // ============================================================
    let managerSelectedKeyId=null;

    function renderMarkingKeyList(){
        const list=$('olMarkingKeyList');
        if(!list)return;
        if(!markingKeyState.keys.length){
            list.innerHTML='<div class="ol-empty" style="padding:30px 10px">No institutional marking keys found.</div>';
            return;
        }
        list.innerHTML=markingKeyState.keys.map(k=>{
            const active=String(k.id)===String(managerSelectedKeyId);
            const verified=String(k.validation_status||'').toLowerCase()==='verified';
            return `<button type="button" data-key-id="${esc(k.id)}" style="display:block;width:100%;text-align:left;border:1px solid ${active?'#a5b4fc':'#e5e7eb'};background:${active?'#f5f3ff':'#fff'};border-radius:10px;padding:11px;margin-bottom:7px;cursor:pointer">
                <div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
                    <strong style="font-size:14.5px;color:#0f172a">${esc(k.title||'Untitled Key')}</strong>
                    <span class="ol-badge ${verified?'ol-published':'ol-review'}">${esc(k.validation_status||'UNVERIFIED')}</span>
                </div>
                <div style="font-size:13px;color:#64748b;margin-top:4px">v${esc(k.version||'1')} · ${esc(k.max_marks||0)} marks</div>
            </button>`;
        }).join('');
        list.querySelectorAll('[data-key-id]').forEach(b=>b.addEventListener('click',()=>{
            managerSelectedKeyId=b.dataset.keyId;
            previewMarkingKey(managerSelectedKeyId);
            renderMarkingKeyList();
        }));
    }

    function renderMarkingKeyEditor(key){
        const title=$('olKeyEditorTitle'),meta=$('olKeyEditorMeta'),body=$('olCriteriaEditorBody'),summary=$('olKeyValidationSummary');
        if(!key){
            if(title)title.textContent='Select a marking key';
            if(meta)meta.textContent='No key selected.';
            if(body)body.innerHTML='<div class="ol-empty">Choose a key or create a new one.</div>';
            if(summary){summary.className='ol-validation warn';summary.textContent='Select a key to view its validation status.';}
            return;
        }
        if(title)title.textContent=key.title||'Marking Key';
        if(meta)meta.textContent=`Version ${key.version||'1'} · ${key.max_marks||0} marks · ${key.source_document||'Institutional source'}`;
        const raw=parseJsonArray(key.criteria);
        const criteria=criterionNodes(raw);
        const sum=criteria.reduce((n,c)=>n+Number(c.max_marks||0),0);
        const verified=String(key.validation_status||'').toLowerCase()==='verified'&&key.is_active===true;
        if(summary){
            summary.className='ol-validation '+(verified?'ok':'warn');
            summary.innerHTML=verified
                ? `<i class="fas fa-circle-check"></i><div><b>Verified and active</b> · ${criteria.length} criteria · ${sum} structured marks. Create a new version before changing this approved key.</div>`
                : `<i class="fas fa-circle-info"></i><div><b>${esc(key.validation_status||'Unverified')}</b> · Review the title, criteria and marks, then save and validate.</div>`;
        }
        if(!body)return;
        body.innerHTML=`<div class="ol-key-edit-list">
            <section style="border:1px solid #dbe3ef;border-radius:12px;padding:12px;margin-bottom:12px;background:#f8fafc">
                <label>Marking key title</label>
                <input data-key-title value="${esc(key.title||'')}" placeholder="e.g. Anatomy of the Cardiovascular System" style="width:100%;margin:5px 0 0">
                <div style="font-size:12px;color:#64748b;margin-top:5px">Institutional rubric title. The total maximum is calculated from the criterion marks.</div>
            </section>
            ${raw.map((c,i)=>`
                <section data-key-criterion-row style="border:1px solid #dbe3ef;border-radius:12px;padding:12px;margin-bottom:10px;background:#fff">
                    <div style="display:flex;gap:9px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:8px">
                        <strong>Criterion ${i+1}</strong>
                        <button type="button" class="ol-btn ol-danger" data-remove-key-criterion style="padding:6px 10px">Remove</button>
                    </div>
                    <label>Criterion title</label>
                    <input data-key-criterion value="${esc(c.criterion||c.title||c.name||'')}" placeholder="e.g. Anatomy of the heart" style="width:100%;margin:4px 0 9px">
                    <label>Description / marking guidance</label>
                    <textarea data-key-description rows="2" style="width:100%;margin:4px 0 9px">${esc(c.description||'')}</textarea>
                    <label>Allocated marks</label>
                    <input data-key-max type="number" min="0.01" step="0.01" value="${esc(c.max_marks??c.marks??c.allocated_marks??0)}" style="width:100%;margin:4px 0 9px">
                    <label>Sub-requirements (JSON array: description, max_marks, evidence_terms)</label>
                    <textarea data-key-requirements rows="4" spellcheck="false" style="width:100%;font-family:monospace;font-size:12px;margin:4px 0">${esc(JSON.stringify(Array.isArray(c.requirements)?c.requirements:[],null,2))}</textarea>
                    <div style="font-size:12px;color:#64748b">If sub-requirements are provided, their marks must add up to this criterion's allocated marks.</div>
                </section>`).join('')}
            <button type="button" class="ol-btn ol-outline" data-ol-action="addMarkingKeyCriterion"><i class="fas fa-plus"></i> Add criterion</button>
        </div>`;
        body.querySelectorAll('[data-remove-key-criterion]').forEach(btn=>btn.addEventListener('click',()=>{
            btn.closest('[data-key-criterion-row]')?.remove();
        }));
    }

    function addMarkingKeyCriterion(){
        const body=$('olCriteriaEditorBody');
        if(!body)return;
        const list=body.querySelector('.ol-key-edit-list');
        if(!list)return notify('Select or create a marking key first.','warning');
        const row=document.createElement('section');
        row.setAttribute('data-key-criterion-row','');
        row.style.cssText='border:1px solid #dbe3ef;border-radius:12px;padding:12px;margin-bottom:10px;background:#fff';
        row.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><strong>New criterion</strong><button type="button" class="ol-btn ol-danger" data-remove-key-criterion style="padding:6px 10px">Remove</button></div><label>Criterion title</label><input data-key-criterion placeholder="Criterion title" style="width:100%;margin:4px 0 9px"><label>Description / marking guidance</label><textarea data-key-description rows="2" style="width:100%;margin:4px 0 9px"></textarea><label>Allocated marks</label><input data-key-max type="number" min="0.01" step="0.01" value="0" style="width:100%;margin:4px 0 9px"><label>Sub-requirements (JSON array: description, max_marks, evidence_terms)</label><textarea data-key-requirements rows="4" spellcheck="false" style="width:100%;font-family:monospace;font-size:12px;margin:4px 0"></textarea>';
        row.querySelector('[data-remove-key-criterion]')?.addEventListener('click',()=>row.remove());
        list.insertBefore(row,list.querySelector('button'));
        row.scrollIntoView({block:'nearest',behavior:'smooth'});
    }

    async function saveMarkingKeyDraft(){
        const key=markingKeyState.keys.find(k=>String(k.id)===String(managerSelectedKeyId));
        if(!key)throw new Error('Select a marking key first.');
        const db=client();if(!db)throw new Error('Supabase client unavailable.');
        await resolveUser();
        const institutionId=normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId);
        if(!institutionId||key.institution_id!==institutionId)throw new Error('Marking key institution scope could not be verified.');
        const rows=[...document.querySelectorAll('#olCriteriaEditorBody [data-key-criterion-row]')];
        if(String(key.validation_status||'').toLowerCase()==='verified'&&key.is_active===true)
            throw new Error('This marking key is already verified and active. Select New Version to make changes without altering the approved version.');
        const title=document.querySelector('#olCriteriaEditorBody [data-key-title]')?.value.trim()||'';
        if(!title)throw new Error('Enter a title for this marking key.');
        const criteria=rows.map((row,i)=>{
            const criterion=row.querySelector('[data-key-criterion]')?.value.trim()||'';
            const description=row.querySelector('[data-key-description]')?.value.trim()||'';
            const max_marks=Number(row.querySelector('[data-key-max]')?.value);
            const rawReq=row.querySelector('[data-key-requirements]')?.value.trim()||'[]';
            let requirements;
            try{requirements=JSON.parse(rawReq);}catch(_){throw new Error('Criterion '+(i+1)+' has invalid sub-requirements JSON.');}
            if(!Array.isArray(requirements))throw new Error('Criterion '+(i+1)+' sub-requirements must be a JSON array.');
            const normalized=requirements.map((req,n)=>{
                const desc=String(req?.description||req?.title||req?.name||'').trim();
                const marks=Number(req?.max_marks??req?.marks??req?.allocated_marks);
                if(!desc||!Number.isFinite(marks)||marks<=0)throw new Error('Criterion '+(i+1)+', sub-requirement '+(n+1)+' needs a description and positive marks.');
                return {...req,description:desc,max_marks:marks,evidence_terms:Array.isArray(req.evidence_terms)?req.evidence_terms.map(String):[]};
            });
            if(normalized.length){
                const reqTotal=normalized.reduce((n,req)=>n+req.max_marks,0);
                if(Math.abs(reqTotal-max_marks)>0.001)throw new Error('Criterion "'+criterion+'" allocates '+max_marks+' marks but its sub-requirements total '+reqTotal+'. Make them equal.');
            }
            return {criterion,description,max_marks,requirements:normalized};
        });
        const total=criteria.reduce((n,c)=>n+(Number(c.max_marks)||0),0);
        if(criteria.some(c=>!c.criterion||!Number.isFinite(c.max_marks)||c.max_marks<=0))throw new Error('Every criterion needs a title and positive allocated marks.');
        if(!criteria.length)throw new Error('Add at least one marking criterion.');
        const r=await db.from('online_marking_keys').update({
            title,criteria,max_marks:total,allocated_marks:total,
            validation_status:'unverified',is_active:false,updated_at:new Date().toISOString()
        }).eq('id',key.id).eq('institution_id',institutionId).eq('created_by',state.userId).select().single();
        if(r.error)throw r.error;
        const index=markingKeyState.keys.findIndex(k=>String(k.id)===String(key.id));
        if(index>=0)markingKeyState.keys[index]=r.data;
        renderMarkingKeyList();renderMarkingKeyEditor(r.data);
        notify('Marking key draft saved. Validate it before using it in an assignment.','success');
        return r.data;
    }

    function downloadMarkingKeyTemplate(){
        const template={
            title:"Anatomy of the Cardiovascular System",
            description:"Essay marking rubric",
            max_marks:20,
            criteria:[
                {criterion:"Overview and components of the cardiovascular system",description:"Identifies and explains the main components.",max_marks:2,requirements:[
                    {description:"Identifies the heart and blood vessels",max_marks:1,evidence_terms:["heart","blood vessels"]},
                    {description:"Explains blood as a transport medium",max_marks:1,evidence_terms:["blood","transport"]}
                ]},
                {criterion:"Anatomy of the heart",description:"Explains the position, coverings, chambers, walls and valves.",max_marks:5,requirements:[
                    {description:"Location and orientation",max_marks:1,evidence_terms:["mediastinum","thoracic cavity"]},
                    {description:"Pericardium and heart wall layers",max_marks:1,evidence_terms:["pericardium","myocardium","endocardium"]},
                    {description:"Four chambers",max_marks:1,evidence_terms:["atria","ventricles"]},
                    {description:"Heart valves",max_marks:1,evidence_terms:["tricuspid","mitral","pulmonary","aortic"]},
                    {description:"Septa and internal structures",max_marks:1,evidence_terms:["interatrial septum","interventricular septum"]}
                ]},
                {criterion:"Structure of blood vessels",description:"Compares arteries, veins and capillaries.",max_marks:4,requirements:[]},
                {criterion:"Pulmonary and systemic circulation",description:"Explains the two circulation pathways.",max_marks:4,requirements:[]},
                {criterion:"Major blood vessels",description:"Identifies major vessels and their anatomical connections.",max_marks:3,requirements:[]},
                {criterion:"Organisation and presentation",description:"Clear, accurate and logically organised explanation.",max_marks:2,requirements:[]}
            ]
        };
        const blob=new Blob([JSON.stringify(template,null,2)],{type:"application/json"});
        const url=URL.createObjectURL(blob);const a=document.createElement("a");
        a.href=url;a.download="campus-nexus-marking-key-template.json";document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
        notify("Marking key template downloaded. Complete it and upload the JSON file.","success");
    }

    const markingKeyTemplateData=()=>({
        title:"Anatomy of the Cardiovascular System",
        description:"Essay marking rubric",
        max_marks:20,
        criteria:[
            {criterion:"Overview and components of the cardiovascular system",description:"Identifies and explains the main components.",max_marks:2,requirements:[
                {description:"Identifies the heart and blood vessels",max_marks:1,evidence_terms:["heart","blood vessels"]},
                {description:"Explains blood as a transport medium",max_marks:1,evidence_terms:["blood","transport"]}
            ]},
            {criterion:"Anatomy of the heart",description:"Explains the position, coverings, chambers, walls and valves.",max_marks:5,requirements:[
                {description:"Location and orientation",max_marks:1,evidence_terms:["mediastinum","thoracic cavity"]},
                {description:"Pericardium and heart wall layers",max_marks:1,evidence_terms:["pericardium","myocardium","endocardium"]},
                {description:"Four chambers",max_marks:1,evidence_terms:["atria","ventricles"]},
                {description:"Heart valves",max_marks:1,evidence_terms:["tricuspid","mitral","pulmonary","aortic"]},
                {description:"Septa and internal structures",max_marks:1,evidence_terms:["interatrial septum","interventricular septum"]}
            ]},
            {criterion:"Structure of blood vessels",description:"Compares arteries, veins and capillaries.",max_marks:4,requirements:[]},
            {criterion:"Pulmonary and systemic circulation",description:"Explains the two circulation pathways.",max_marks:4,requirements:[]},
            {criterion:"Major blood vessels",description:"Identifies major vessels and their anatomical connections.",max_marks:3,requirements:[]},
            {criterion:"Organisation and presentation",description:"Clear, accurate and logically organised explanation.",max_marks:2,requirements:[]}
        ]
    });
    function loadMarkingKeyLibrary(src,test){
        if(test())return Promise.resolve();
        return new Promise((resolve,reject)=>{
            const existing=[...document.scripts].find(x=>x.src===src);
            const script=existing||document.createElement("script");
            const done=()=>test()?resolve():reject(new Error("The document library did not initialise."));
            script.onload=done;script.onerror=()=>reject(new Error("Could not load document support library. Check your internet connection and retry."));
            if(!existing){script.src=src;script.async=true;document.head.appendChild(script);}
        });
    }
    async function downloadMarkingKeyDocxTemplate(){
        try{
            await loadMarkingKeyLibrary("https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js",()=>!!window.docx?.Document);
            const d=window.docx,t=markingKeyTemplateData();
            const children=[new d.Paragraph({text:"CAMPUS NEXUS — MARKING KEY TEMPLATE",heading:d.HeadingLevel.HEADING_1}),
                new d.Paragraph({children:[new d.TextRun({text:"Title: ",bold:true}),new d.TextRun(t.title)]}),
                new d.Paragraph({children:[new d.TextRun({text:"Question / assessment: ",bold:true}),new d.TextRun("Discuss the anatomy of the cardiovascular system.")]}),
                new d.Paragraph({children:[new d.TextRun({text:"Question type: ",bold:true}),new d.TextRun("Essay")]}),
                new d.Paragraph({children:[new d.TextRun({text:"Maximum marks: ",bold:true}),new d.TextRun(String(t.max_marks))]}),
                new d.Paragraph({text:"Marking criteria",heading:d.HeadingLevel.HEADING_2})];
            t.criteria.forEach((c,i)=>{
                children.push(new d.Paragraph({text:(i+1)+". "+c.criterion,heading:d.HeadingLevel.HEADING_3}));
                children.push(new d.Paragraph({text:"Guidance: "+c.description}));
                children.push(new d.Paragraph({text:"Allocated marks: "+c.max_marks}));
                if(c.requirements.length){
                    children.push(new d.Paragraph({text:"Sub-requirements:"}));
                    c.requirements.forEach(r=>children.push(new d.Paragraph({text:"• "+r.description+" — "+r.max_marks+" mark(s); evidence terms: "+r.evidence_terms.join(", "),bullet:{indent:360}})));
                }else children.push(new d.Paragraph({text:"Sub-requirements: Add optional marking points here."}));
            });
            children.push(new d.Paragraph({text:"IMPORT DATA — KEEP THIS SECTION",heading:d.HeadingLevel.HEADING_2}),
                new d.Paragraph({text:"Use one criterion per line in this exact format: Criterion title | marks | marking guidance"}));
            t.criteria.forEach(c=>{
                children.push(new d.Paragraph({text:c.criterion+" | "+c.max_marks+" | "+c.description}));
                c.requirements.forEach(req=>children.push(new d.Paragraph({text:"REQ | "+c.criterion+" | "+req.description+" | "+req.max_marks+" | "+req.evidence_terms.join(", ")})));
            });
            children.push(new d.Paragraph({text:"Lecturer instructions",heading:d.HeadingLevel.HEADING_2}),
                new d.Paragraph({text:"Edit the criteria and marks. Ensure criterion marks total the maximum marks. Keep the IMPORT DATA lines in the stated format so Campus Nexus can extract them. Upload the completed DOCX into Campus Nexus for review and validation. Do not include student answers or confidential student information."}));
            const doc=new d.Document({sections:[{children}]});
            const blob=await d.Packer.toBlob(doc);const url=URL.createObjectURL(blob);
            const a=document.createElement("a");a.href=url;a.download="campus-nexus-marking-key-template.docx";document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
            notify("Word marking key template downloaded.","success");
        }catch(e){console.error(e);notify(e.message||"Could not create Word template.","error");}
    }
    async function downloadMarkingKeyPdfTemplate(){
        try{
            await loadMarkingKeyLibrary("https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js",()=>!!window.jspdf?.jsPDF);
            const pdf=new window.jspdf.jsPDF({unit:"mm",format:"a4"}),t=markingKeyTemplateData();
            const left=16,right=194;let y=18;
            const line=(value,size=10,bold=false,indent=0)=>{pdf.setFont("helvetica",bold?"bold":"normal");pdf.setFontSize(size);const lines=pdf.splitTextToSize(String(value),right-left-indent);if(y+lines.length*5>280){pdf.addPage();y=18;}pdf.text(lines,left+indent,y);y+=lines.length*5+2;};
            line("CAMPUS NEXUS — MARKING KEY TEMPLATE",16,true);y+=3;
            line("Title: "+t.title,12,true);line("Question: Discuss the anatomy of the cardiovascular system.");line("Question type: Essay");line("Maximum marks: "+t.max_marks);y+=3;line("MARKING CRITERIA",13,true);
            t.criteria.forEach((c,i)=>{line((i+1)+". "+c.criterion+" ("+c.max_marks+" marks)",11,true);line(c.description,10,false,3);c.requirements.forEach(r=>line("• "+r.description+" — "+r.max_marks+" mark(s); evidence terms: "+r.evidence_terms.join(", "),9,false,6));if(!c.requirements.length)line("Sub-requirements: Add optional marking points here.",9,false,6);y+=2;});
            y+=2;line("IMPORT DATA — KEEP THIS SECTION",12,true);line("Use one criterion per line: Criterion title | marks | marking guidance",9);
            t.criteria.forEach(c=>{
                line(c.criterion+" | "+c.max_marks+" | "+c.description,9);
                c.requirements.forEach(req=>line("REQ | "+c.criterion+" | "+req.description+" | "+req.max_marks+" | "+req.evidence_terms.join(", "),8));
            });
            y+=2;line("LECTURER INSTRUCTIONS",12,true);line("Edit the criteria and marks. Ensure criterion marks total the maximum marks. Keep the IMPORT DATA lines in the stated format so Campus Nexus can extract them. Upload the completed PDF into Campus Nexus for review and validation.");
            pdf.save("campus-nexus-marking-key-template.pdf");notify("PDF marking key template downloaded.","success");
        }catch(e){console.error(e);notify(e.message||"Could not create PDF template.","error");}
    }

    async function extractMarkingKeyFileText(file){
        const ext=String(file.name||"").split(".").pop().toLowerCase();
        if(ext==="json")return {kind:"json",text:await file.text()};
        if(ext==="txt")return {kind:"text",text:await file.text()};
        if(ext==="pdf"){
            await loadMarkingKeyLibrary("https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",()=>!!(window.pdfjsLib||window.pdfjsLibGlobal));
            const pdfjs=window.pdfjsLib||window.pdfjsLibGlobal;
            if(!pdfjs)throw new Error("PDF text extraction library is unavailable.");
            if(pdfjs.GlobalWorkerOptions&&!pdfjs.GlobalWorkerOptions.workerSrc)pdfjs.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
            const data=new Uint8Array(await file.arrayBuffer());const pdf=await pdfjs.getDocument({data}).promise;let text="";
            for(let n=1;n<=pdf.numPages;n++){const page=await pdf.getPage(n);const content=await page.getTextContent();text+=content.items.map(x=>x.str).join(" ")+"\n";}
            return {kind:"text",text};
        }
        if(ext==="docx"){
            await loadMarkingKeyLibrary("https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js",()=>!!window.mammoth);
            if(!window.mammoth)throw new Error("Word document extraction library is unavailable.");
            const result=await window.mammoth.extractRawText({arrayBuffer:await file.arrayBuffer()});return {kind:"text",text:result.value||""};
        }
        throw new Error("Unsupported file. Upload the JSON template, TXT, PDF or DOCX.");
    }

    function parseMarkingKeyText(text){
        // Import lines: Criterion | marks | guidance
        // Optional sub-requirement lines: REQ | criterion title | description | marks | evidence terms
        const lines=String(text||"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
        let title="Imported marking key",declaredMax=null;
        const criteria=[];
        const requirements=[];
        for(const line of lines){
            const titleMatch=line.match(/^title\s*:\s*(.+)$/i);
            if(titleMatch){title=titleMatch[1].trim();continue;}
            const maxMatch=line.match(/^(?:maximum\s+marks|max(?:imum)?\s+marks)\s*:\s*(\d+(?:\.\d+)?)$/i);
            if(maxMatch){declaredMax=Number(maxMatch[1]);continue;}
            const parts=line.split("|").map(x=>x.trim());
            if(/^REQ$/i.test(parts[0])&&parts.length>=4){
                const marks=Number(parts[3]);
                if(parts[1]&&parts[2]&&Number.isFinite(marks)&&marks>0)
                    requirements.push({parent:parts[1],requirement:{description:parts[2],max_marks:marks,evidence_terms:(parts[4]||"").split(",").map(x=>x.trim()).filter(Boolean)}});
                continue;
            }
            if(parts.length>=2){
                const marks=Number(parts[1]);
                if(parts[0]&&!/^criterion\s*$/i.test(parts[0])&&Number.isFinite(marks)&&marks>0)
                    criteria.push({criterion:parts[0].replace(/^\d+\.\s*/,""),max_marks:marks,description:parts.slice(2).join(" | "),requirements:[]});
            }
        }
        requirements.forEach(item=>{
            const parent=criteria.find(c=>c.criterion.toLowerCase()===item.parent.toLowerCase());
            if(parent)parent.requirements.push(item.requirement);
        });
        if(!criteria.length)throw new Error("No criteria were recognised. Use the template format: Criterion title | marks | marking guidance.");
        return {title,description:"Imported from uploaded document",max_marks:declaredMax,criteria};
    }

    async function importMarkingKeyFile(file){
        try{
            if(!file)return false;
            const key=markingKeyState.keys.find(k=>String(k.id)===String(managerSelectedKeyId));
            if(!key)throw new Error("Create or select a marking key draft first, then upload the marking key into it.");
            const parsed=await extractMarkingKeyFileText(file);
            let data;
            if(parsed.kind==="json"){
                try{data=JSON.parse(parsed.text);}catch(_){throw new Error("The JSON file is not valid.");}
                if(!data||!Array.isArray(data.criteria))throw new Error("Template must contain a criteria array.");
            }else data=parseMarkingKeyText(parsed.text);
            const criteria=data.criteria.map((c,i)=>{
                const marks=Number(c.max_marks??c.marks??c.allocated_marks);
                if(!String(c.criterion||c.title||c.name||"").trim()||!Number.isFinite(marks)||marks<=0)
                    throw new Error("Criterion "+(i+1)+" needs a title and positive marks.");
                return {criterion:String(c.criterion||c.title||c.name).trim(),description:String(c.description||""),max_marks:marks,
                    requirements:Array.isArray(c.requirements)?c.requirements:[]};
            });
            const total=criteria.reduce((n,c)=>n+c.max_marks,0);
            if(data.max_marks!=null&&Math.abs(Number(data.max_marks)-total)>0.001)
                throw new Error("Imported criteria total "+total+" marks, but the template declares "+data.max_marks+". Correct the totals before importing.");
            const body=$("olCriteriaEditorBody");
            if(!body)throw new Error("Marking key editor is unavailable.");
            body.innerHTML='<div class="ol-key-edit-list">'+criteria.map((c,i)=>`
                <section data-key-criterion-row style="border:1px solid #dbe3ef;border-radius:12px;padding:12px;margin-bottom:10px;background:#fff">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px"><strong>Criterion ${i+1}</strong><button type="button" class="ol-btn ol-danger" data-remove-key-criterion style="padding:6px 10px">Remove</button></div>
                    <label>Criterion title</label><input data-key-criterion value="${esc(c.criterion)}" style="width:100%;margin:4px 0 9px">
                    <label>Description / marking guidance</label><textarea data-key-description rows="2" style="width:100%;margin:4px 0 9px">${esc(c.description)}</textarea>
                    <label>Allocated marks</label><input data-key-max type="number" min="0.01" step="0.01" value="${c.max_marks}" style="width:100%;margin:4px 0 9px">
                    <label>Sub-requirements (JSON array)</label><textarea data-key-requirements rows="4" spellcheck="false" style="width:100%;font-family:monospace;font-size:12px;margin:4px 0">${esc(JSON.stringify(c.requirements,null,2))}</textarea>
                </section>`).join("")+'<button type="button" class="ol-btn ol-outline" data-ol-action="addMarkingKeyCriterion"><i class="fas fa-plus"></i> Add criterion</button></div>';
            body.querySelectorAll("[data-remove-key-criterion]").forEach(btn=>btn.addEventListener("click",()=>btn.closest("[data-key-criterion-row]")?.remove()));
            const importedTitle=String(data.title||key.title||"Imported marking key").trim();
            const titleInput=body.querySelector("[data-key-title]");
            if(titleInput)titleInput.value=importedTitle;
            const title=$("olKeyEditorTitle");if(title)title.textContent=importedTitle;
            const meta=$("olKeyEditorMeta");if(meta)meta.textContent="Imported draft · "+total+" marks · Review before saving";
            notify("Imported "+criteria.length+" criteria. Review the content, then Save Draft and Validate & Activate.","success");
            return true;
        }catch(error){console.error("[Online Learning] marking key import failed:",error);notify(error.message||"Could not import marking key.","error");return false;}
    }

    async function openMarkingKeyManager(){
        try{
            await loadMarkingKeys();
            managerSelectedKeyId=markingKeyState.keys[0]?.id||null;
            renderMarkingKeyList();
            previewMarkingKey(managerSelectedKeyId);
            $('olMarkingKeyModal').style.display='flex';
        }catch(e){console.error(e);notify('Could not load marking keys: '+(e.message||e),'error');}
    }

    async function previewMarkingKey(id){
        const keyId=id||$('olQuickMarkingKey')?.value||managerSelectedKeyId;
        const key=markingKeyState.keys.find(k=>String(k.id)===String(keyId));
        if(!key)return notify('Select a verified marking key first.','warning');
        managerSelectedKeyId=key.id;
        renderMarkingKeyEditor(key);
        const modal=$('olMarkingKeyModal');
        if(modal)modal.style.display='flex';
        return key;
    }

    async function previewAssignmentMarkingKey(){
        const id=$('olMarkingKeyId')?.value;
        const key=markingKeyState.keys.find(k=>String(k.id)===String(id));
        if(!key)return notify('Select a marking key first.','warning');
        renderMarkingKeyEditor(key);
        const title=key.title||'Marking Key';
        alert(`${title}\nVersion ${key.version||'1'}\nStatus: ${key.validation_status||'unverified'}\nMaximum: ${key.max_marks||0} marks\n\nThe full criteria are shown in the Marking Key Manager.`);
    }

    async function duplicateMarkingKey(){
        const source=markingKeyState.keys.find(k=>String(k.id)===String(managerSelectedKeyId));
        if(!source)return notify('Select a marking key first.','warning');
        const next=Number(source.version||1)+1;
        const title=prompt('Title for the new marking-key version:',`${source.title} v${next}`);
        if(title===null)return;
        const db=client();if(!db)throw new Error('Supabase client unavailable.');
        await resolveUser();
        const payload={
            title:title.trim()||source.title,
            description:source.description||null,
            max_marks:source.max_marks,
            criteria:source.criteria,
            keywords:source.keywords||[],
            expected_topics:source.expected_topics||[],
            grading_guidance:source.grading_guidance||null,
            version:next,
            is_active:false,
            created_by:state.userId,
            grading_schema_version:source.grading_schema_version||2,
            source_document:source.source_document||null,
            source_notes:source.source_notes||null,
            allocated_marks:source.allocated_marks||source.max_marks,
            institution_id:normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId),
            validation_status:'unverified'
        };
        const r=await db.from('online_marking_keys').insert(payload).select().single();
        if(r.error)throw r.error;
        notify(`Created marking-key version ${next} as a draft. It must be validated/published according to institutional workflow.`,'success');
        await loadMarkingKeys();managerSelectedKeyId=r.data.id;renderMarkingKeyList();renderMarkingKeyEditor(r.data);
    }

    async function createMarkingKey(){
        const title=prompt('New institutional marking key title:');
        if(title===null||!title.trim())return;
        const db=client();if(!db)throw new Error('Supabase client unavailable.');
        await resolveUser();
        const r=await db.from('online_marking_keys').insert({
            title:title.trim(),
            description:null,max_marks:100,criteria:[],keywords:[],expected_topics:[],
            grading_guidance:null,version:1,is_active:false,created_by:state.userId,
            grading_schema_version:2,source_document:null,source_notes:null,
            allocated_marks:100,institution_id:normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId),
            validation_status:'unverified'
        }).select().single();
        if(r.error)throw r.error;
        notify('Draft marking key created. Add the institutional criteria in the manager/editor workflow.','success');
        await loadMarkingKeys();managerSelectedKeyId=r.data.id;renderMarkingKeyList();renderMarkingKeyEditor(r.data);
    }

    async function validateMarkingKey(){
        const button=document.querySelector('[data-ol-action="validateMarkingKey"]');
        const original=button?.innerHTML;
        if(button){button.disabled=true;button.innerHTML='<i class="fas fa-circle-notch fa-spin"></i> Validating…';}
        try{
            const key=await saveMarkingKeyDraft();
            const criteria=criterionNodes(parseJsonArray(key.criteria));
            const total=criteria.reduce((n,c)=>n+Number(c.max_marks||0),0);
            const max=Number(key.max_marks||0);
            const problems=[];
            if(!String(key.title||'').trim())problems.push('Marking key title is missing.');
            if(!criteria.length)problems.push('Add at least one criterion.');
            criteria.forEach((c,i)=>{
                const marks=Number(c.max_marks);
                if(!String(c.criterion||'').trim()||!Number.isFinite(marks)||marks<=0)
                    problems.push('Criterion '+(i+1)+' needs a title and positive marks.');
                if(Array.isArray(c.requirements)&&c.requirements.length){
                    const invalid=c.requirements.some(r=>!String(r.description||'').trim()||!Number.isFinite(Number(r.max_marks))||Number(r.max_marks)<=0);
                    if(invalid)problems.push('Criterion "'+c.criterion+'" has an incomplete sub-requirement.');
                    const subTotal=c.requirements.reduce((n,r)=>n+Number(r.max_marks||0),0);
                    if(Math.abs(subTotal-marks)>0.001)
                        problems.push('Sub-requirements for "'+c.criterion+'" total '+subTotal+' but the criterion allocates '+marks+'.');
                }
            });
            if(!Number.isFinite(max)||max<=0)problems.push('Maximum marks must be greater than zero.');
            if(Math.abs(total-max)>0.001)problems.push('Criteria total '+total+' marks, but the marking key maximum is '+max+'.');
            if(problems.length){
                const db=client();
                const institutionId=normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId);
                const rejected=await db.from('online_marking_keys')
                    .update({validation_status:'needs_review',is_active:false,updated_at:new Date().toISOString()})
                    .eq('id',key.id).eq('institution_id',institutionId).select().maybeSingle();
                if(rejected.error)throw rejected.error;
                if(rejected.data){
                    const index=markingKeyState.keys.findIndex(k=>String(k.id)===String(key.id));
                    if(index>=0)markingKeyState.keys[index]=rejected.data;
                    renderMarkingKeyList();renderMarkingKeyEditor(rejected.data);
                }
                const summary=$('olKeyValidationSummary');
                if(summary){summary.className='ol-validation warn';summary.innerHTML='<b>Needs review</b><ul>'+problems.map(p=>'<li>'+esc(p)+'</li>').join('')+'</ul>';}
                notify('Validation failed. Correct the highlighted marking-key issues and try again.','warning');
                return {valid:false,problems,total,max};
            }
            const db=client();
            const institutionId=normalizeTarget(state.profile?.institution_id||window.CURRENT_INSTITUTION_ID||window.currentInstitutionId);
            if(!db||!institutionId)throw new Error('Database or institution context is unavailable.');
            // Let RLS decide whether this lecturer/HOD/admin may activate this tenant's key.
            // Filtering by created_by here incorrectly blocks authorised HOD/admin reviewers.
            const update=await db.from('online_marking_keys')
                .update({validation_status:'verified',is_active:true,updated_at:new Date().toISOString()})
                .eq('id',key.id).eq('institution_id',institutionId).select().maybeSingle();
            if(update.error)throw update.error;
            if(!update.data)throw new Error('No marking key was updated. Check your institution access and permission to validate this key.');
            const index=markingKeyState.keys.findIndex(k=>String(k.id)===String(key.id));
            if(index>=0)markingKeyState.keys[index]=update.data;
            renderMarkingKeyList();renderMarkingKeyEditor(update.data);
            notify('Marking key verified and activated for this institution.','success');
            return {valid:true,problems:[],total,max};
        }catch(e){
            console.error('[Online Learning] marking key validation failed:',e);
            const summary=$('olKeyValidationSummary');
            if(summary){summary.className='ol-validation warn';summary.innerHTML='<b>Validation could not complete</b><div>'+esc(e.message||String(e))+'</div>';}
            notify(e.message||'Could not validate marking key.','error');
            return {valid:false,problems:[e.message||String(e)]};
        }finally{
            if(button){button.disabled=false;button.innerHTML=original||'<i class="fas fa-shield-check"></i> Validate & Activate';}
        }
    }

    async function viewSubmissionDocument(id){
        try{const s=state.submissions.find(x=>x.id===id);if(!s)throw new Error('Submission not found.');await renderDocument(s);$('olDocumentViewer').style.display='flex';}
        catch(e){console.error(e);notify('Could not open the uploaded document: '+e.message,'error');}
    }
    function closeDocumentViewer(){if($('olDocumentViewer'))$('olDocumentViewer').style.display='none';}


    // ============================================================
    // V15 GRADING UI COMPATIBILITY / ACTION LAYER
    // Matches the pixel-matched V17 HTML without changing the
    // deterministic grading engine or database model.
    // ============================================================
    function syncGradingUiFromState(){
        try{
            const s=gradingState.submission;
            if(!s)return;

            const set=(id,v)=>{const el=$(id);if(el)el.textContent=(v===null||v===undefined||v==='')?'—':String(v);};
            const max=Number(gradingState.maxMarks||gradingState.assignment?.max_marks||s.max_marks||100)||100;
            const report=gradingReportPayload ? gradingReportPayload() : null;
            const automatic=Number(
                gradingState.automaticReport?.total ??
                gradingState.automaticReport?.marks_obtained ??
                s.automatic_marks ??
                s.auto_mark ??
                s.marks_obtained ??
                0
            ) || 0;
            const finalMark=Number(
                report?.final ??
                s.final_mark ??
                s.lecturer_final_mark ??
                s.marks_obtained ??
                automatic
            ) || 0;

            set('olFinalGradeTotal',finalMark.toFixed(2));
            set('olFinalGradeMax',max.toFixed(2));
            set('olAutomaticGradeTotal',automatic.toFixed(2));
            set('olAutomaticGradeMax',max.toFixed(2));
            set('olFinalGradePercentage',(max?((finalMark/max)*100):0).toFixed(2)+'%');

            const status=s.result_released?'RELEASED':(s.status||'DRAFT').replace(/_/g,' ').toUpperCase();
            const badge=$('olGradingStatusBadge');
            if(badge)badge.textContent=status;

            const meta=$('olGradingStudentMeta');
            if(meta){
                const name=s.student_name||s.student?.full_name||s.student?.name||s.full_name||'Student';
                const adm=s.admission_number||s.student_admission_number||s.student_id||'';
                const title=s.assignment_title||gradingState.assignment?.title||'Assignment';
                meta.textContent=[name,adm,title].filter(Boolean).join(' · ');
            }
        }catch(err){
            console.warn('[Online Learning] grading UI sync failed',err);
        }
    }

    function saveGrade(){
        // "Save Grade" is a non-release save of the current lecturer marks.
        return saveGradingDraft();
    }

    function saveDraftGrade(){
        return saveGradingDraft();
    }

    function releaseGrade(){
        return submitFinalGrade();
    }

    function refreshAfterGradeAction(){
        syncGradingUiFromState();
        try{renderSubmissions();}catch(_){}
        try{renderAssignments();}catch(_){}
    }

    // Make HTML action names stable across versions.
    window.__NCHSM_OnlineLearning_GradeActions={
        saveGrade,saveDraftGrade,releaseGrade,refreshAfterGradeAction
    };


    return {
        syncSubmissionMaximumMarks,
        resolveSubmissionMaxMarks,
        init,
        load,
        renderAssignments,
        loadSubmissions,
        openAssignmentModal,
        editAssignment,
        saveAssignment,
        saveAndPublish,
        addQuestionEditor,
        renumberQuestions,
        togglePublish,
        deleteAssignment,
        loadAssignmentTargeting,
        refreshIntakesForProgram,
        refreshBlocksForProgramIntake,
        loadMarkingKeys,
        markingKeyState,
        openMarkingKeyManager,
        previewMarkingKey,
        previewAssignmentMarkingKey,
        duplicateMarkingKey,
        validateMarkingKey,
        createMarkingKey,
        downloadMarkingKeyTemplate,
        downloadMarkingKeyDocxTemplate,
        downloadMarkingKeyPdfTemplate,
        importMarkingKeyFile,
        addMarkingKeyCriterion,
        saveMarkingKeyDraft,
        getAssignmentGradingConfig,
        fetchSubmissionMarkingKey,
        populateAssignmentGradingFields,
        reviewSubmission,
        runDeterministicGrade,
        autoGradeUsingMarkingKey: runDeterministicGrade,
        saveCriterionMark,
        saveGradingDraft,
        saveGrade,
        saveDraftGrade,
        releaseGrade,
        returnSubmission,
        submitFinalGrade,
        openSubmissionDocument,
        openSubmissionDocument: openSubmissionDocument,
        downloadSubmissionDocument,
        downloadSubmission: downloadSubmissionDocument,
        updateGradePercentage,
        closeModal,
        viewSubmissionDocument,
        closeDocumentViewer,
    };

})();
;


// Public compatibility API used by lecturer.html and older targeting controls.
// Keep this explicit so a future refactor cannot silently omit the helper.
if (window.LecturerOnlineLearning && typeof window.LecturerOnlineLearning.refreshIntakesForProgram !== 'function') {
    window.LecturerOnlineLearning.refreshIntakesForProgram = async function(programCode) {
        const program = String(programCode || document.getElementById('olProgram')?.value || '').trim();
        if (!program) return false;
        return window.LecturerOnlineLearning.loadAssignmentTargeting({ program, intake: '', block: '' });
    };
}

/* ============================================================
   V15 STATIC HTML ACTION BRIDGE
   ============================================================ */
(function(){
    'use strict';
    function getMod(){return window.LecturerOnlineLearning||null;}
    function invoke(name,el){
        const mod=getMod();
        if(!mod || typeof mod[name]!=='function'){
            console.error('[Online Learning] Action unavailable:',name);
            if(typeof window.showNotification==='function')
                window.showNotification('Online Learning is still loading. Refresh the page and try again.','error');
            return;
        }
        try{
            const args=[];
            if(el?.dataset?.olId)args.push(el.dataset.olId);
            if(el?.dataset?.olPublish!==undefined)args.push(el.dataset.olPublish==='true');
            const result=mod[name](...args);
            if(result && typeof result.then==='function'){
                result.catch(err=>{
                    console.error('[Online Learning] Action failed:',name,err);
                    if(typeof window.showNotification==='function')
                        window.showNotification(err?.message||'Action failed.','error');
                });
            }
        }catch(err){
            console.error('[Online Learning] Action failed:',name,err);
        }
    }
    document.addEventListener('click',function(e){
        const b=e.target && e.target.closest ? e.target.closest('[data-ol-action]') : null;
        if(!b||b.dataset.olActionHandled==='1')return;
        b.dataset.olActionHandled='1';
        e.preventDefault();
        e.stopPropagation();
        invoke(b.dataset.olAction,b);
    },true);
    document.addEventListener('change',function(e){
        const el=e.target;
        if(el.id==='olCriterionFinalMark' && window.LecturerOnlineLearning){
            try{
                if(typeof window.LecturerOnlineLearning.updateGradePercentage==='function')
                    window.LecturerOnlineLearning.updateGradePercentage();
            }catch(_){}
        }
    });
})();
