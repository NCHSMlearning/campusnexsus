/* Campus Nexus — Institution User Management
 * Full-field institution directory modeled on Super Admin Manage Users.
 * Every read is tenant-scoped; no global Super Admin management RPC is used.
 */
(() => {
  'use strict';
  const state = { api:null, rows:[], tab:'all', search:'', role:'all', status:'all', program:'all', block:'all', page:0, pageSize:20, loading:false, selected:new Set() };
  const $ = id => document.getElementById(id);
  const norm = v => String(v ?? '').trim().toLowerCase();
  const label = v => String(v ?? 'Unknown').replace(/[_-]+/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
  const safe = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const val = v => v === null || v === undefined || v === '' ? '—' : String(v);
  const date = v => { if(!v)return '—'; const d=new Date(v); return Number.isNaN(d.getTime())?'—':d.toLocaleString(); };
  const roleOf = u => norm(u.role || u.role_id);
  const statusOf = u => norm(u.status || (u.approved === true ? 'approved' : 'pending'));
  const academicPeriodOf = u => {
    const semester = u.current_semester || u.semester;
    const term = u.current_term || u.term;
    const block = u.current_block || u.block;
    const structure = norm(u.structure_type || u.academic_structure || u.period_label);
    if (semester && (structure.includes('semester') || !term || /semester/i.test(String(term)))) return /^semester\\s*/i.test(String(semester)) ? String(semester) : 'Semester ' + String(semester);
    if (term && (structure.includes('term') || !block || /semester|term/i.test(String(term)))) return String(term);
    if (block) return String(block);
    return term ? String(term) : (semester ? 'Semester ' + semester : '');
  };
  const blockOf = u => [academicPeriodOf(u), u.current_year || u.year_of_study].filter(Boolean).join(' / ') || '';
  const intakeLabelOf = u => {
    const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
    const raw=String(u.intake_month||'').trim();
    const month=/^\\d{1,2}$/.test(raw)?months[Number(raw)-1]:(raw?raw.charAt(0).toUpperCase()+raw.slice(1).toLowerCase():'');
    return [month,u.intake_year].filter(Boolean).join(' ') || u.intake_year || '—';
  };
  const identityOf = u => u.admission_number || u.student_id || u.staff_id || u.id || '—';
  const message = (v,bad=false) => { const n=$('iaUsersMessage'); if(n){n.textContent=v||'';n.classList.toggle('error',!!bad);} };
  function filtered(){
    const q=norm(state.search);
    return state.rows.filter(u=>{
      const r=roleOf(u), s=statusOf(u), block=norm(blockOf(u));
      if(state.tab==='pending' && !['pending','pending_application','submitted','awaiting_approval'].includes(s)) return false;
      if(state.tab==='students' && r!=='student') return false;
      if(state.tab==='lecturers' && !['lecturer','tutor','clinical_instructor'].includes(r)) return false;
      if(state.tab==='administrators' && !['institution_admin','director','finance_officer','registrar','hod','admin'].includes(r)) return false;
      if(state.role!=='all' && r!==state.role) return false;
      if(state.status!=='all' && s!==state.status) return false;
      if(state.program!=='all' && norm(u.program || u.department)!==norm(state.program)) return false;
      if(state.block!=='all' && block!==norm(state.block)) return false;
      if(q && ![identityOf(u),u.full_name,u.email,u.phone,u.role,u.program,u.department,u.admission_number,u.student_id,u.staff_id,u.intake_year,u.block,u.current_block,u.current_year,u.current_term,u.current_semester,u.semester,u.intake_month].some(x=>norm(x).includes(q))) return false;
      return true;
    });
  }
  function populateFilter(id, values, title){
    const el=$(id); if(!el)return;
    const current=el.value||'all';
    el.replaceChildren(new Option(title,'all'));
    [...new Set(values.filter(Boolean).map(String))].sort((a,b)=>a.localeCompare(b)).forEach(v=>el.add(new Option(v,v)));
    el.value=[...el.options].some(o=>o.value===current)?current:'all';
  }
  function renderStats(){
    const all=state.rows, pending=all.filter(u=>['pending','submitted','awaiting_approval'].includes(statusOf(u)));
    const active=all.filter(u=>['active','approved'].includes(statusOf(u)));
    const disabled=all.filter(u=>u.login_enabled===false);
    $('iaUsersTotal').textContent=all.length.toLocaleString();
    $('iaUsersActive').textContent=active.length.toLocaleString();
    $('iaUsersPending').textContent=pending.length.toLocaleString();
    $('iaUsersDisabled').textContent=disabled.length.toLocaleString();
    $('iaUsersAllCount').textContent=all.length;
    $('iaUsersPendingCount').textContent=pending.length;
    const nav=$('iaUsersNavCount'); if(nav)nav.textContent=pending.length||all.length;
    populateFilter('iaUsersProgramFilter',all.map(u=>u.program||u.department),'All programmes');
    populateFilter('iaUsersBlockFilter',all.map(blockOf),'All academic periods / years');
  }
  function cell(tr,value){
    const td=document.createElement('td'); td.textContent=val(value); tr.append(td); return td;
  }
  function render(){
    const data=filtered(), start=state.page*state.pageSize, page=data.slice(start,start+state.pageSize), body=$('iaUsersRows');
    if(!body)return;
    body.replaceChildren();
    if(!page.length){
      const tr=document.createElement('tr'),td=document.createElement('td');td.colSpan=9;td.className='ia-users-empty';td.textContent=state.loading?'Loading users…':'No users match this view or filter.';tr.append(td);body.append(tr);
    } else page.forEach(u=>{
      const tr=document.createElement('tr'), checkCell=document.createElement('td'), check=document.createElement('input');
      check.type='checkbox';check.checked=state.selected.has(u.id);check.setAttribute('aria-label','Select '+(u.full_name||u.email||'user'));
      check.addEventListener('change',()=>{if(check.checked)state.selected.add(u.id);else state.selected.delete(u.id);updateSelectAll();});
      checkCell.append(check);tr.append(checkCell);
      const nameCell=document.createElement('td');nameCell.className='ia-users-person-cell';
      const person=document.createElement('div');person.className='ia-users-person';
      const avatar=document.createElement('span');avatar.className='ia-users-table-avatar';
      const initials=(u.full_name||u.email||'U').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();avatar.textContent=initials;
      const personMeta=document.createElement('span');personMeta.className='ia-users-person-meta';
      const personName=document.createElement('strong');personName.textContent=u.full_name||'Name unavailable';
      const personId=document.createElement('small');personId.textContent=identityOf(u);
      personMeta.append(personName,personId);person.append(avatar,personMeta);nameCell.append(person);tr.append(nameCell);
      resolveUserPhoto(u.profile_photo_url||u.passport_url,u.user_id).then(url=>{
        if(!url||!avatar.isConnected)return;
        const img=document.createElement('img');img.src=url;img.alt='';img.referrerPolicy='no-referrer';
        img.onerror=()=>{img.remove();avatar.textContent=initials;};avatar.replaceChildren(img);
      }).catch(()=>{});
      cell(tr,u.email);
      const roleCell=document.createElement('td');roleCell.className='ia-users-role-cell';
      const roleSelect=document.createElement('select');roleSelect.className='ia-users-table-role-select';roleSelect.setAttribute('aria-label','Change role for '+(u.full_name||u.email||'user'));
      const currentRole=String(u.role||u.role_id||'student').toLowerCase();
      const roleChoices=[['student','Student'],['lecturer','Lecturer'],['hod','Head of Department (HOD)'],['staff','Staff'],['finance_officer','Finance Officer']];
      if(currentRole&&!roleChoices.some(([value])=>value===currentRole))roleChoices.push([currentRole,label(currentRole)+' (current)']);
      roleChoices.forEach(([value,title])=>{const option=document.createElement('option');option.value=value;option.textContent=title;option.selected=value===currentRole;roleSelect.append(option);});
      roleSelect.addEventListener('change',async()=>{
        const nextRole=roleSelect.value,previousRole=currentRole;
        if(nextRole===previousRole)return;
        if(!window.confirm('Change '+(u.full_name||u.email||'this user')+' role to '+label(nextRole)+'?')){roleSelect.value=previousRole;return;}
        roleSelect.disabled=true;roleSelect.classList.add('is-saving');
        try{
          const api=state.api||window.CampusInstitutionAdmin;
          if(!api?.db||!api?.institutionId)throw new Error('Institution session expired. Sign in again.');
          const {data,error}=await api.db.from('consolidated_user_profiles_table').update({role:nextRole,updated_at:new Date().toISOString()})
            .eq('user_id',u.user_id).eq('institution_id',api.institutionId).select('user_id,role');
          if(error)throw error;
          if(!data?.length)throw new Error('No user row was updated. Check your institution permissions.');
          u.role=nextRole;u.role_id=nextRole;
          const directoryRow=state.rows.find(row=>row.user_id===u.user_id);if(directoryRow){directoryRow.role=nextRole;directoryRow.role_id=nextRole;}
          roleSelect.classList.remove('is-saving');roleSelect.classList.add('is-saved');message('User role updated successfully.');
        }catch(error){roleSelect.value=previousRole;roleSelect.classList.remove('is-saving');message(error.message||'Unable to update user role.',true);}
        finally{roleSelect.disabled=false;}
      });
      roleCell.append(roleSelect);tr.append(roleCell);
      cell(tr,u.program||u.department);
      cell(tr,intakeLabelOf(u));
      cell(tr,blockOf(u));
      const statusCell=cell(tr,label(u.status || (u.approved===true?'approved':'pending')));
      const badge=document.createElement('span');badge.className='ia-users-status status-'+statusOf(u).replace(/[^a-z0-9_-]/g,'');badge.textContent=label(u.status || (u.approved===true?'approved':'pending'));statusCell.replaceChildren(badge);
      const actions=document.createElement('td'), view=document.createElement('button'), edit=document.createElement('button');
      view.type='button';view.className='ia-users-review-btn';view.textContent='View';view.addEventListener('click',()=>showDetails(u));
      edit.type='button';edit.className='ia-users-review-btn ia-users-edit-btn';edit.textContent='Edit';edit.addEventListener('click',()=>openEditForm(u));
      if(state.tab==='pending' && ['pending','pending_application','submitted','awaiting_approval'].includes(statusOf(u))){
        const approve=document.createElement('button');approve.type='button';approve.className='ia-users-review-btn ia-users-edit-btn';approve.textContent='Approve';approve.addEventListener('click',()=>approvePendingUser(u,approve));actions.append(approve);
      } else if(['student','lecturer'].includes(roleOf(u)) && ['approved','active'].includes(statusOf(u))){
        const resend=document.createElement('button');resend.type='button';resend.className='ia-users-review-btn ia-users-edit-btn';resend.textContent='Send approval email';resend.addEventListener('click',()=>sendApprovalEmail(u,resend));actions.append(resend);
      }
      actions.append(view,edit);
      if(roleOf(u)==='student'){
        const remove=document.createElement('button');
        remove.type='button';remove.className='ia-users-review-btn';remove.textContent='Delete permanently';
        remove.style.background='#b42318';remove.style.borderColor='#b42318';remove.style.color='#fff';
        remove.disabled=!u.user_id;remove.title='Permanently delete this student and linked records';
        remove.addEventListener('click',()=>deleteStudentAccount(u,remove));
        actions.append(remove);
      }
      tr.append(actions);
      body.append(tr);
    });
    const count=data.length;
    $('iaUsersResultCount').textContent=count+' matching '+(count===1?'account':'accounts');
    $('iaUsersPageInfo').textContent=count?('Showing '+(start+1)+'–'+Math.min(start+state.pageSize,count)+' of '+count):'No records';
    $('iaUsersPrev').disabled=state.page===0;
    $('iaUsersNext').disabled=start+state.pageSize>=count;
    $('iaUsersTableTitle').textContent=({all:'All institution users',pending:'Pending user approvals',students:'Student accounts',lecturers:'Lecturer accounts',administrators:'Institution administrators'})[state.tab];
    $('iaUsersTableDescription').textContent='Full account directory for this institution. User records and actions remain tenant-scoped.';
    document.querySelectorAll('[data-users-tab]').forEach(b=>{const on=b.dataset.usersTab===state.tab;b.classList.toggle('active',on);b.setAttribute('aria-selected',String(on));});
    updateSelectAll();
  }
  function updateSelectAll(){
    const master=$('iaUsersSelectAll');if(!master)return;
    const visible=filtered().slice(state.page*state.pageSize,(state.page+1)*state.pageSize);
    master.checked=visible.length>0&&visible.every(u=>state.selected.has(u.id));
    master.indeterminate=visible.some(u=>state.selected.has(u.id))&&!master.checked;
  }
  async function resolveUserPhoto(photoValue,userId){
    if(!photoValue)return null;
    const value=String(photoValue);
    if(/^https?:\/\//i.test(value))return value;
    const client=state.api?.db||window.CampusInstitutionAdmin?.db;
    if(!client?.storage)return null;
    let bucket='user-documents',path=value;
    const match=value.match(/\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/(.+?)(?:\?.*)?$/);
    if(match){bucket=decodeURIComponent(match[1]);path=decodeURIComponent(match[2]);}
    else if(value.startsWith('user-documents/'))path=value.slice('user-documents/'.length);
    else if(value.startsWith('passports/')){bucket='passports';path=value.slice('passports/'.length);}
    const result=await client.storage.from(bucket).createSignedUrl(path,3600);
    if(result.error){console.warn('[Institution users] Profile photo URL unavailable:',result.error.message);return null;}
    return result.data?.signedUrl||null;
  }

  async function renderUserDocuments(host,user){
    if(!host)return;
    host.replaceChildren();
    const client=state.api?.db||window.CampusInstitutionAdmin?.db;
    const institutionId=(state.api||window.CampusInstitutionAdmin)?.institutionId;
    if(!client||!user?.user_id){host.textContent='Uploaded files unavailable.';return;}
    const files=[];
    try{
      const result=await client.from('user_documents')
        .select('document_type,file_path,file_name,file_url,status,upload_date,created_at')
        .eq('user_id',user.user_id).eq('institution_id',institutionId)
        .order('upload_date',{ascending:false});
      if(!result.error)(result.data||[]).forEach(x=>files.push({
        type:x.document_type||'Document',name:x.file_name||x.document_type||'Uploaded document',
        path:x.file_path||x.file_url,status:x.status||'Uploaded'
      }));
    }catch(error){console.warn('[Institution users] user_documents lookup failed:',error.message);}
    // Older student registrations save files directly under documents/{user_id}.
    try{
      const listed=await client.storage.from('user-documents').list('documents/'+user.user_id,{limit:100});
      if(!listed.error)(listed.data||[]).filter(x=>x?.name&&!x.name.startsWith('.')).forEach(x=>{
        const path='documents/'+user.user_id+'/'+x.name;
        if(!files.some(f=>f.path===path))files.push({type:x.name.split('.')[0].toUpperCase(),name:x.name,path,status:'Stored securely'});
      });
    }catch(error){console.warn('[Institution users] Storage listing failed:',error.message);}
    if(user.passport_url&&user.passport_url!==user.profile_photo_url&&!files.some(x=>x.path===user.passport_url))files.push({
      type:'Passport / ID',name:'Passport / ID document',path:user.passport_url,status:user.doc_id||'Uploaded'
    });
    host.replaceChildren();
    if(!files.length){
      const empty=document.createElement('p');
      empty.textContent='No uploaded files found. KCSE status: '+val(user.doc_kcse)+'; ID / passport status: '+val(user.doc_id)+'.';
      host.append(empty);return;
    }
    const grid=document.createElement('div');grid.className='ia-users-document-grid';
    for(const file of files){
      const card=document.createElement('article');card.className='ia-users-document-card';
      const heading=document.createElement('strong');heading.textContent=label(file.type);
      const detail=document.createElement('small');detail.textContent=file.name+' · '+file.status;
      card.append(heading,detail);
      let bucket='user-documents',path=String(file.path||'');
      const match=path.match(/\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/(.+?)(?:\?.*)?$/);
      if(match){bucket=decodeURIComponent(match[1]);path=decodeURIComponent(match[2]);}
      else if(path.startsWith('user-documents/'))path=path.slice('user-documents/'.length);
      let url=/^https?:\/\//i.test(file.path||'')&&!match?file.path:null;
      if(!url&&path){
        const signed=await client.storage.from(bucket).createSignedUrl(path,3600);
        if(!signed.error)url=signed.data?.signedUrl||null;
        else console.warn('[Institution users] Signed document URL failed:',signed.error.message);
      }
      if(url){
        const isImage=/\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name+' '+path);
        if(isImage){
          const preview=document.createElement('a');preview.href=url;preview.target='_blank';preview.rel='noopener noreferrer';
          const image=document.createElement('img');image.src=url;image.alt=file.name;image.loading='lazy';preview.append(image);card.append(preview);
        }
        const open=document.createElement('a');open.href=url;open.target='_blank';open.rel='noopener noreferrer';
        open.textContent=isImage?'View full image':'Open / view document';card.append(open);
      }else{
        const unavailable=document.createElement('small');unavailable.textContent='File exists, but a secure preview link could not be created.';card.append(unavailable);
      }
      grid.append(card);
    }
    host.append(grid);
  }

  async function uploadUserProfilePhoto(file,user){
    const api=state.api||window.CampusInstitutionAdmin,client=api?.db;
    if(!client||!api?.institutionId||!user?.user_id)throw new Error('Institution session is not ready. Refresh and try again.');
    if(!file||!/^image\/(jpeg|png|webp)$/i.test(file.type))throw new Error('Choose a JPG, PNG or WebP image.');
    if(file.size>2*1024*1024)throw new Error('Profile photo must be 2 MB or smaller.');
    const ext=({ 'image/jpeg':'jpg','image/png':'png','image/webp':'webp'})[file.type]||'jpg';
    const path='profiles/'+user.user_id+'/photo-'+Date.now()+'.'+ext;
    const uploaded=await client.storage.from('user-documents').upload(path,file,{upsert:false,contentType:file.type,cacheControl:'3600'});
    if(uploaded.error)throw uploaded.error;
    const update=await client.from('consolidated_user_profiles_table')
      .update({profile_photo_url:path,passport_url:path,updated_at:new Date().toISOString()})
      .eq('user_id',user.user_id).eq('institution_id',api.institutionId).select('user_id');
    if(update.error||!update.data?.length){
      await client.storage.from('user-documents').remove([path]);
      throw update.error||new Error('The profile photo could not be saved for this institution user.');
    }
    user.profile_photo_url=path;user.passport_url=path;
    const row=state.rows.find(x=>x.user_id===user.user_id);if(row){row.profile_photo_url=path;row.passport_url=path;}
    return await resolveUserPhoto(path,user.user_id);
  }
  function showDetails(u){
    const dialog=$('iaUsersDialog'), body=$('iaUsersDialogBody');if(!dialog||!body)return;
    $('iaUsersDialogTitle').textContent=u.full_name||u.email||'User profile';
    body.replaceChildren();
    const summary=document.createElement('div');summary.className='ia-users-detail-summary';
    const avatar=document.createElement('span');avatar.className='ia-users-avatar large';
    const initials=(u.full_name||u.email||'U').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
    avatar.textContent=initials;
    resolveUserPhoto(u.profile_photo_url||u.passport_url,u.user_id).then(url=>{
      if(!url||!avatar.isConnected)return;
      const img=document.createElement('img');img.src=url;img.alt='Profile photo';img.referrerPolicy='no-referrer';img.style.cursor='zoom-in';img.title='Click to view full image';img.addEventListener('click',()=>window.open(img.src,'_blank','noopener,noreferrer'));
      img.onerror=()=>{img.remove();avatar.textContent=initials;};avatar.replaceChildren(img);
    }).catch(()=>{});
    summary.classList.add('ia-users-profile-hero');
    const meta=document.createElement('div');meta.className='ia-users-profile-meta';
    const nm=document.createElement('strong'),em=document.createElement('small');
    nm.textContent=u.full_name||'Name unavailable';
    em.textContent=u.email||'No email address';
    const chips=document.createElement('div');chips.className='ia-users-profile-chips';
    [[label(u.role||u.role_id),'role'],[label(u.status||statusOf(u)),'status'],[u.login_enabled===false?'Login disabled':'Login enabled','access']].forEach(([text,type])=>{const chip=document.createElement('span');chip.className='ia-users-profile-chip '+type;chip.textContent=text;chips.append(chip);});
    meta.append(nm,em,chips);summary.append(avatar,meta);body.append(summary);
    const sections=[
      ['Personal information',[['Full name',u.full_name],['Email address',u.email],['Phone',u.phone],['Alternative phone',u.alt_phone],['Gender',u.gender],['Date of birth',u.date_of_birth],['National ID',u.national_id],['Address',u.address],['Profile photo',u.profile_photo_url?'Uploaded':'Not uploaded']]],
      ['Guardian / parent information',[['Guardian name',u.guardian_name],['Guardian phone',u.guardian_phone],['Parent email',u.parent_email],['Parent address',u.parent_address]]],
      ['Academic & employment information',[['Role',u.role],['Role ID',u.role_id],['Student ID',u.student_id],['Admission number',u.admission_number],['Staff ID',u.staff_id],['Programme',u.program],['Programme type',u.program_type],['Department',u.department],['Intake month',u.intake_month],['Intake year',u.intake_year],['Admission year',u.admission_year],['Admission date',u.admission_date],['Current academic period',academicPeriodOf(u)],['Semester',u.current_semester||u.semester],['Current term',u.current_term||u.term],['Current academic year',u.current_year],['Year of study',u.year_of_study],['Academic period progress',u.block_progress],['Employment date',u.employment_date],['Designation',u.designation],['Employment type',u.employment_type],['Employment status',u.employment_status],['Contract end date',u.contract_end_date],['Qualifications',u.qualifications],['Specialization',u.specialization],['Professional bio',u.professional_bio]]],
      ['Documents',[['KCSE document status',u.doc_kcse],['ID document status',u.doc_id],['Passport / ID document URL',u.passport_url]]],
      ['Account status & access',[['Account status',u.status],['Login access',u.login_enabled===false?'Disabled':'Enabled'],['Username',u.username],['Last login',date(u.last_login)],['Last activity',date(u.last_activity)],['Login count',u.login_count],['Two-factor authentication',u.two_factor_enabled?'Enabled':'Disabled'],['Registered',date(u.created_at)],['Last updated',date(u.updated_at)],['User ID',u.user_id],['Profile ID',u.id],['Institution ID',u.institution_id]]]
    ];
    sections.forEach(([heading,fields])=>{
      const section=document.createElement('section');section.className='ia-users-detail-section';
      const h=document.createElement('h3');h.textContent=heading;section.append(h);
      const grid=document.createElement('div');grid.className='ia-users-detail-grid';
      fields.forEach(([k,v])=>{const item=document.createElement('div'),dt=document.createElement('small'),dd=document.createElement('strong');dt.textContent=k;dd.textContent=val(v);item.append(dt,dd);grid.append(item);});
      section.append(grid);body.append(section);
    });
    // Put the complete user profile into the same premium two-panel layout
    // as the editor, with navigation across every information category.
    const profileShell=document.createElement('div');profileShell.className='ia-users-view-shell';
    const profileSide=document.createElement('aside');profileSide.className='ia-users-view-sidebar';
    const profileMain=document.createElement('div');profileMain.className='ia-users-view-main';
    const profileIdentity=document.createElement('div');profileIdentity.className='ia-users-view-identity';
    const identityAvatar=avatar.cloneNode(true);profileIdentity.append(identityAvatar);
    resolveUserPhoto(u.profile_photo_url||u.passport_url,u.user_id).then(url=>{
      if(!url||!identityAvatar.isConnected)return;
      const img=document.createElement('img');img.src=url;img.alt='Profile photo';img.referrerPolicy='no-referrer';
      img.onerror=()=>{img.remove();identityAvatar.textContent=(u.full_name||u.email||'U').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();};
      identityAvatar.replaceChildren(img);
    }).catch(()=>{});
    const identityName=document.createElement('strong');identityName.textContent=u.full_name||'Name unavailable';
    const identityCode=document.createElement('small');identityCode.textContent=identityOf(u);
    profileIdentity.append(identityName,identityCode);
    const profileNav=document.createElement('nav');profileNav.className='ia-users-view-nav';profileNav.setAttribute('aria-label','User profile sections');
    const viewIcons=['fa-user','fa-people-roof','fa-graduation-cap','fa-folder-open','fa-shield-halved','fa-clock-rotate-left'];
    sections.forEach(([heading],index)=>{
      const section=body.querySelectorAll('.ia-users-detail-section')[index];
      if(!section)return;
      const nav=document.createElement('button');nav.type='button';nav.className='ia-users-view-nav-item'+(index===0?' is-active':'');
      nav.innerHTML='<i class="fa-solid '+viewIcons[index]+'"></i><span>'+safe(heading)+'</span>';
      nav.addEventListener('click',()=>{profileNav.querySelectorAll('button').forEach(x=>x.classList.toggle('is-active',x===nav));section.scrollIntoView({behavior:'smooth',block:'start'});});
      profileNav.append(nav);
    });
    profileSide.append(profileIdentity,profileNav);
    const profileHeading=document.createElement('div');profileHeading.className='ia-users-view-heading';
    profileHeading.innerHTML='<span class="ia-users-eyebrow">USER PROFILE</span><h3>Account overview</h3><p>Complete personal, academic, document and access information.</p>';
    profileMain.append(profileHeading);
    const detailSections=[...body.querySelectorAll('.ia-users-detail-section')];
    detailSections.forEach(section=>profileMain.append(section));

    const uploadedSection=document.createElement('section');uploadedSection.className='ia-users-detail-section';
    const uploadedHeading=document.createElement('h3');uploadedHeading.textContent='Uploaded files & image previews';
    const uploadedHost=document.createElement('div');uploadedHost.className='ia-users-document-host';
    uploadedSection.append(uploadedHeading,uploadedHost);profileMain.append(uploadedSection);
    renderUserDocuments(uploadedHost,u).catch(error=>{uploadedHost.textContent=error.message||'Unable to load uploaded files.';});
    const historySection=document.createElement('section');historySection.className='ia-users-detail-section ia-users-view-history';
    const historyHeading=document.createElement('h3');historyHeading.textContent=isStaffProfile(u)?'Teaching and staff documents':'Academic history';historySection.append(historyHeading);
    const historyHost=document.createElement('div');historyHost.id='iaUsersAcademicHistory';historyHost.className='ia-users-history';historyHost.textContent='Loading…';historySection.append(historyHost);profileMain.append(historySection);
    const historyNav=document.createElement('button');historyNav.type='button';historyNav.className='ia-users-view-nav-item';historyNav.innerHTML='<i class="fa-solid fa-clock-rotate-left"></i><span>'+(isStaffProfile(u)?'Teaching':'Academic history')+'</span>';
    historyNav.addEventListener('click',()=>{profileNav.querySelectorAll('button').forEach(x=>x.classList.toggle('is-active',x===historyNav));historySection.scrollIntoView({behavior:'smooth',block:'start'});});
    profileNav.append(historyNav);
    const filesNav=document.createElement('button');filesNav.type='button';filesNav.className='ia-users-view-nav-item';
    filesNav.innerHTML='<i class="fa-solid fa-images"></i><span>Uploaded files</span>';
    filesNav.addEventListener('click',()=>{profileNav.querySelectorAll('button').forEach(x=>x.classList.toggle('is-active',x===filesNav));uploadedSection.scrollIntoView({behavior:'smooth',block:'start'});});
    profileNav.append(filesNav);
    loadAcademicHistory(u,historyHost).catch(error=>{historyHost.textContent=error.message||'Unable to load academic history.';});
    const editButton=document.createElement('button');editButton.type='button';editButton.className='ia-users-review-btn ia-users-edit-btn';editButton.innerHTML='<i class="fa-solid fa-user-pen"></i> Edit user details';editButton.addEventListener('click',()=>openEditForm(u));
    if(u.user_id&&u.id)profileMain.append(editButton);profileShell.append(profileSide,profileMain);body.replaceChildren(profileShell);
    if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
  }
  async function openEditForm(u){
    const dialog=$('iaUsersDialog'),body=$('iaUsersDialogBody');if(!dialog||!body)return;
    $('iaUsersDialogTitle').textContent='Edit user profile';
    const field=(key,label,type='text',value=u[key]??'',opts=null,attrs='')=>{
      const id='iaEdit_'+key, v=String(value??'');
      let control='';
      if(type==='select'){const choices=[...(opts||[])];if(v&&!choices.some(([x])=>String(x)===v))choices.push([v,v+' (current)']);control='<select id="'+id+'" name="'+key+'" '+attrs+'>'+choices.map(([x,t])=>'<option value="'+safe(x)+'" '+(String(x)===v?'selected':'')+'>'+safe(t)+'</option>').join('')+'</select>';}
      else if(type==='textarea')control='<textarea id="'+id+'" name="'+key+'" rows="3" '+attrs+'>'+safe(v)+'</textarea>';
      else control='<input id="'+id+'" name="'+key+'" type="'+type+'" value="'+safe(v)+'" '+attrs+'>';
      return '<label class="ia-users-edit-field"><span>'+safe(label)+'</span>'+control+'</label>';
    };
    const roles=[['student','Student'],['lecturer','Lecturer']];
    if(u.role&&!roles.some(x=>x[0]===u.role))roles.push([u.role,label(u.role)+' (current role)']);
    const statusOptions=[['pending','Pending approval'],['approved','Approved'],['blocked','Blocked'],['inactive','Inactive']];
    const profileFields=[
      ['full_name','Full name','text'],['email','Email address','email'],['phone','Phone number','tel'],['alt_phone','Alternative phone','tel'],
      ['gender','Gender','select',[['','Select gender'],['Male','Male'],['Female','Female'],['Other','Other']]],
      ['date_of_birth','Date of birth','date'],['national_id','National ID','text'],['address','Address','text'],
      ['guardian_name','Guardian name','text'],['guardian_phone','Guardian phone','tel'],['parent_email','Parent / guardian email','email'],['parent_address','Parent / guardian address','text'],
      ['student_id','Student / staff ID','text'],['admission_number','Admission number','text'],['staff_id','Staff ID','text'],
      ['program','Programme','select',[['DCHN','DCHN'],['KCHN','KCHN'],['TVET','TVET course'],['KRCHN','KRCHN (legacy)']]],
      ['program_type','Programme type','select',[['Nursing','Nursing'],['TVET','TVET'],['Other','Other']]],
      ['department','Department','select',[]],['intake_year','Intake year','select',[]],['intake_month','Intake month','select',[['','Select intake month'],...['January','February','March','April','May','June','July','August','September','October','November','December'].map(x=>[x,x])]],
      ['block','Block / Term','select',[]],['current_block','Current Block / Term','select',[]],['year_of_study','Year of study','select',[['','Select year of study'],['Year 1','Year 1'],['Year 2','Year 2'],['Year 3','Year 3'],['Year 4','Year 4']]],['admission_date','Admission date','date'],['admission_year','Admission year','select',[]],['employment_date','Employment / appointment date','date'],['designation','Staff designation','select',[['','Select designation'],['Lecturer','Lecturer'],['Senior Lecturer','Senior Lecturer'],['Principal','Principal'],['Deputy Principal','Deputy Principal'],['Head of Department','Head of Department'],['Clinical Instructor','Clinical Instructor'],['Tutor','Tutor'],['Registrar','Registrar'],['Administrator','Administrator'],['Finance Officer','Finance Officer'],['Librarian','Librarian'],['ICT Officer','ICT Officer'],['Support Staff','Support Staff'],['Other','Other']]],['employment_type','Employment type','select',[['','Select employment type'],['Permanent','Permanent'],['Contract','Contract'],['Part-time','Part-time'],['Casual','Casual'],['Internship','Internship'],['Adjunct','Adjunct'],['Visiting','Visiting']]],['employment_status','Employment status','select',[['','Select employment status'],['Active','Active'],['On Leave','On Leave'],['Suspended','Suspended'],['Ended','Ended']]],['contract_end_date','Contract end date','date'],
      ['doc_kcse','KCSE document status','select',[['pending','Pending'],['uploaded','Uploaded'],['verified','Verified'],['rejected','Rejected']]],
      ['doc_id','ID / passport document status','select',[['pending','Pending'],['uploaded','Uploaded'],['verified','Verified'],['rejected','Rejected']]],
      ['profile_photo_url','Profile photo URL','url'],['passport_url','Passport / ID document URL','url'],
      ['qualifications','Qualifications','textarea'],['specialization','Specialization','text'],['professional_bio','Professional bio','textarea']
    ];
    const groups=[
      ['Personal information',profileFields.slice(0,8)],
      ['Guardian / parent information',profileFields.slice(8,12)],
      ['Academic & employment information',profileFields.slice(12,30)],
      ['Documents & professional profile',profileFields.slice(30)]
    ];
    const currentStatus=statusOf(u);
    const statusValue=['approved','active'].includes(currentStatus)?'approved':(['pending','pending_application','submitted','awaiting_approval'].includes(currentStatus)?'pending':(currentStatus==='blocked'?'blocked':'inactive'));
    let html='<form id="iaUsersEditForm" class="ia-users-edit-form"><input type="hidden" name="user_id" value="'+safe(u.user_id||'')+'"><div class="ia-users-edit-hero"><span class="ia-users-edit-hero-icon"><i class="fa-solid fa-user-pen"></i></span><div><strong>Update user profile</strong><small>Manage personal details, academic placement, documents and account access</small></div><span class="ia-users-edit-id">'+safe(identityOf(u))+'</span></div>';
    groups.forEach(([heading,fields])=>{
      const sectionIcons={'Personal information':'fa-user','Guardian / parent information':'fa-people-roof','Academic & employment information':'fa-graduation-cap','Documents & professional profile':'fa-folder-open'};
      html+='<section class="ia-users-edit-section"><h3><span class="ia-users-section-icon"><i class="fa-solid '+(sectionIcons[heading]||'fa-layer-group')+'"></i></span><span>'+heading+'<small>Review and update '+heading.toLowerCase()+'</small></span></h3><div class="ia-users-edit-grid">';
      fields.forEach(([key,title,type,options])=>{
        if(key==='email') html+='<label class="ia-users-edit-field"><span>Email address / login email</span><div class="ia-users-email-edit"><input id="iaEdit_email" name="email" type="email" value="'+safe(u.email||'')+'" required><button type="button" id="iaUsersEmailUpdate">Update login email</button></div><small class="ia-users-edit-hint">Updates the authentication login and institution profile together.</small></label>';
        else if(type==='select')html+=field(key,title,type,u[key],options);
        else html+=field(key,title,type,u[key],null);
      });
      html+='</div></section>';
    });
    html+='<section class="ia-users-edit-section ia-users-access-section"><h3>Account permissions & access</h3><div class="ia-users-edit-grid">';
    html+=field('role','User role','select',u.role,roles);
    html+=field('status','Account status','select',statusValue,statusOptions);
    html+=field('login_enabled','Login access','select',u.login_enabled===false?'false':'true',[['true','Enabled'],['false','Disabled']]);
    html+='</div><p class="ia-users-edit-hint">Blocked or inactive accounts should have login disabled. Approving an account enables login unless you explicitly switch it off.</p></section>';
    html+='<section class="ia-users-edit-section"><h3>Academic history</h3><div id="iaUsersAcademicHistory" class="ia-users-history">Loading academic history…</div></section><div class="ia-users-edit-actions"><button type="submit" class="ia-users-save-btn">Save changes</button><button type="button" class="ia-users-cancel-btn" id="iaUsersEditCancel">Cancel</button></div><div class="ia-users-password-reset"><button type="button" id="iaUsersSendReset">Send password reset link</button><span>Uses the secure Supabase recovery flow; no password is stored in this form.</span></div><p id="iaUsersEditFeedback" role="status"></p></form>';
    body.innerHTML=html;
    // Premium multi-stage editor: retain every existing field and action while
    // presenting each complete section as its own navigable stage.
    const editForm=$('iaUsersEditForm');
    // Keep the editor role-aware: students get academic progression fields;
    // lecturers and other staff get employment fields while retaining department/programme assignment.
    const syncRoleFields=()=>{
      const role=norm(editForm.elements.namedItem('role')?.value||u.role);
      const student=role==='student';
      ['intake_year','intake_month','block','current_block','year_of_study','admission_date','admission_year'].forEach(key=>{const node=$('iaEdit_'+key)?.closest('.ia-users-edit-field');if(node)node.hidden=!student;});
      ['employment_date','designation','employment_type','employment_status','contract_end_date'].forEach(key=>{const node=$('iaEdit_'+key)?.closest('.ia-users-edit-field');if(node)node.hidden=student;});
    };
    editForm.elements.namedItem('role')?.addEventListener('change',syncRoleFields);
    syncRoleFields();
    // The editor is a multi-stage form. Native browser validation can block a
    // submit when an invalid required field is inside a hidden stage, without
    // firing the submit handler. Save is validated explicitly in saveUserEdit.
    editForm.noValidate=true;
    const formSections=[...editForm.querySelectorAll(':scope > .ia-users-edit-section')];
    
    const historySection=formSections.find(section=>section.querySelector('#iaUsersAcademicHistory'))||null;
    const accessSection=formSections.find(section=>section.classList.contains('ia-users-access-section'))||null;
    const ordinarySections=formSections.filter(section=>section!==historySection&&section!==accessSection);
    const documentSection=ordinarySections[3]||null;
    if(documentSection){
      const documentHost=document.createElement('div');documentHost.className='ia-users-document-host';
      const documentHeading=document.createElement('h4');documentHeading.textContent='Existing uploaded files';
      documentSection.append(documentHeading,documentHost);
      renderUserDocuments(documentHost,u).catch(error=>{documentHost.textContent=error.message||'Unable to load uploaded files.';});
    }
    const stageDefinitions=[
      {title:'Personal Information',sub:'Identity and personal details',icon:'fa-user'},
      {title:'Guardian & Contact',sub:'Emergency and family contacts',icon:'fa-address-book'},
      {title:'Academic Information',sub:'Programme, intake and progression',icon:'fa-graduation-cap'},
      {title:'Documents & Professional',sub:'Verification and qualifications',icon:'fa-folder-open'},
      {title:'Account & Access',sub:'Role, status and permissions',icon:'fa-shield-halved'},
      {title:'Academic History',sub:'Units, grades and attendance',icon:'fa-clock-rotate-left'}
    ];
    const shell=document.createElement('div');shell.className='ia-users-edit-shell';
    const sidebar=document.createElement('aside');sidebar.className='ia-users-edit-sidebar';
    sidebar.innerHTML='<div class="ia-users-edit-brand"><span><i class="fa-solid fa-graduation-cap"></i></span><div><b>CAMPUS <em>NEXUS</em></b><small>USER PROFILE MANAGEMENT</small></div></div><div class="ia-users-edit-progress"><span id="iaUsersEditProgress"></span></div><nav class="ia-users-edit-nav" aria-label="Edit user sections"></nav><div class="ia-users-edit-sidebar-note"><i class="fa-solid fa-lock"></i><span>Changes are saved securely to this institution profile.</span></div>';
    const workspace=document.createElement('div');workspace.className='ia-users-edit-workspace';
    const mainHeading=document.createElement('div');mainHeading.className='ia-users-edit-main-heading';
    mainHeading.innerHTML='<div><span class="ia-users-eyebrow">ACCOUNT MANAGEMENT</span><h3>Update user profile</h3><p>Review each section and save all changes when complete.</p></div><span class="ia-users-stage-indicator" id="iaUsersEditStageIndicator">01 / 06</span>';
    const stageHost=document.createElement('div');stageHost.className='ia-users-edit-stage-host';
    const stageNodes=[];
    const allStageSections=[ordinarySections[0],ordinarySections[1],ordinarySections[2],ordinarySections[3],accessSection,historySection];
    stageDefinitions.forEach((definition,index)=>{
      const panel=document.createElement('section');panel.className='ia-users-edit-stage';panel.hidden=index!==0;
      const section=allStageSections[index];
      if(section){
        section.classList.add('ia-users-edit-section');
        panel.appendChild(section);
      }else{
        const empty=document.createElement('div');empty.className='ia-users-stage-empty';empty.textContent='No additional information is available for this section.';panel.appendChild(empty);
      }
      stageHost.appendChild(panel);stageNodes.push(panel);
      const nav=document.createElement('button');nav.type='button';nav.className='ia-users-edit-nav-item';nav.dataset.stage=String(index);
      nav.innerHTML='<span class="ia-users-edit-nav-icon"><i class="fa-solid '+definition.icon+'"></i></span><span><b>'+definition.title+'</b><small>'+definition.sub+'</small></span><i class="fa-solid fa-check ia-users-stage-check"></i>';
      sidebar.querySelector('.ia-users-edit-nav').appendChild(nav);
    });
    const controls=editForm.querySelector('.ia-users-edit-actions');
    const saveControl=controls?.querySelector('.ia-users-save-btn');
    const cancelControl=controls?.querySelector('#iaUsersEditCancel');
    const passwordReset=editForm.querySelector('.ia-users-password-reset');
    const feedbackNode=$('iaUsersEditFeedback');
    const feedback=feedbackNode||document.createElement('p');
    const formHero=editForm.querySelector('.ia-users-edit-hero');
    if(formHero){
      const photoCard=document.createElement('div');photoCard.className='ia-users-photo-editor';
      const photoFrame=document.createElement('div');photoFrame.className='ia-users-photo-frame';
      const photoInitials=(u.full_name||u.email||'U').trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
      photoFrame.textContent=photoInitials;
      const photoImage=document.createElement('img');photoImage.alt='User profile photo';photoImage.hidden=true;
      photoFrame.append(photoImage);
      const photoInfo=document.createElement('div');photoInfo.className='ia-users-photo-info';
      photoInfo.innerHTML='<strong>Profile photo</strong><small>Use a clear JPG, PNG or WebP image. Maximum size 2 MB.</small>';
      const photoActions=document.createElement('div');photoActions.className='ia-users-photo-actions';
      const choosePhoto=document.createElement('button');choosePhoto.type='button';choosePhoto.className='ia-users-photo-choose';choosePhoto.innerHTML='<i class="fa-solid fa-camera"></i> Change photo';
      const photoInput=document.createElement('input');photoInput.type='file';photoInput.accept='image/jpeg,image/png,image/webp';photoInput.hidden=true;photoInput.id='iaUsersProfilePhotoInput';
      const photoStatus=document.createElement('small');photoStatus.className='ia-users-photo-status';photoStatus.setAttribute('role','status');
      choosePhoto.addEventListener('click',()=>photoInput.click());
      photoInput.addEventListener('change',async()=>{
        const file=photoInput.files?.[0];if(!file)return;
        if(!/^image\/(jpeg|png|webp)$/i.test(file.type)||file.size>2*1024*1024){photoStatus.textContent='Choose JPG, PNG or WebP up to 2 MB.';photoStatus.className='ia-users-photo-status error';photoInput.value='';return;}
        const preview=URL.createObjectURL(file);photoImage.src=preview;photoImage.hidden=false;photoFrame.firstChild?.nodeType===3&&photoFrame.firstChild.remove();
        choosePhoto.disabled=true;choosePhoto.innerHTML='<i class="fa-solid fa-spinner fa-spin"></i> Uploading…';photoStatus.textContent='Uploading and saving profile photo…';
        try{
          const signed=await uploadUserProfilePhoto(file,u);
          if(signed){photoImage.src=signed;photoImage.hidden=false;}
          photoStatus.textContent='Profile photo updated successfully.';photoStatus.className='ia-users-photo-status success';
        }catch(error){photoImage.hidden=true;photoImage.removeAttribute('src');photoFrame.textContent=photoInitials;photoStatus.textContent=error.message||'Photo upload failed.';photoStatus.className='ia-users-photo-status error';}
        finally{choosePhoto.disabled=false;choosePhoto.innerHTML='<i class="fa-solid fa-camera"></i> Change photo';photoInput.value='';}
      });
      resolveUserPhoto(u.profile_photo_url||u.passport_url,u.user_id).then(url=>{if(url){photoImage.src=url;photoImage.hidden=false;photoFrame.childNodes.forEach(n=>{if(n.nodeType===3)n.remove();});}});
      photoActions.append(choosePhoto,photoInput,photoStatus);photoInfo.append(photoActions);
      photoCard.append(photoFrame,photoInfo);
      workspace.append(photoCard,formHero);
    }
    workspace.append(mainHeading,stageHost);
    const footer=document.createElement('div');footer.className='ia-users-edit-footer';
    const previous=document.createElement('button');previous.type='button';previous.className='ia-users-edit-prev';previous.innerHTML='<i class="fa-solid fa-arrow-left"></i> Previous';
    const next=document.createElement('button');next.type='button';next.className='ia-users-edit-next';next.innerHTML='Next section <i class="fa-solid fa-arrow-right"></i>';
    const count=document.createElement('span');count.className='ia-users-edit-step-count';count.textContent='Section 1 of 6';
    footer.append(previous,count,next);
    if(cancelControl){cancelControl.classList.add('ia-users-edit-cancel');footer.append(cancelControl);}
    if(saveControl){
      saveControl.classList.add('ia-users-edit-save');
      saveControl.type='button';
      saveControl.addEventListener('click',event=>{
        event.preventDefault();
        if(saveControl.dataset.saving==='true')return;
        saveUserEdit({preventDefault(){},currentTarget:editForm},u);
      });
      footer.append(saveControl);
    }
    if(controls)controls.replaceChildren(footer);
    workspace.append(controls||footer);
    if(passwordReset)workspace.append(passwordReset);
    if(feedbackNode)workspace.append(feedbackNode);
    shell.append(sidebar,workspace);
    editForm.replaceChildren(shell);
    let activeStage=0;
    const renderStage=()=>{
      stageNodes.forEach((panel,index)=>{panel.hidden=index!==activeStage;});
      sidebar.querySelectorAll('.ia-users-edit-nav-item').forEach((button,index)=>{
        button.classList.toggle('is-active',index===activeStage);
        button.classList.toggle('is-complete',index<activeStage);
        button.setAttribute('aria-current',index===activeStage?'step':'false');
      });
      $('iaUsersEditProgress').style.width=((activeStage+1)/stageDefinitions.length*100)+'%';
      $('iaUsersEditStageIndicator').textContent=String(activeStage+1).padStart(2,'0')+' / '+String(stageDefinitions.length).padStart(2,'0');
      count.textContent='Section '+(activeStage+1)+' of '+stageDefinitions.length;
      previous.disabled=activeStage===0;
      next.innerHTML=activeStage===stageDefinitions.length-1?'Review & Save <i class="fa-solid fa-check"></i>':'Next section <i class="fa-solid fa-arrow-right"></i>';
      next.classList.toggle('is-review',activeStage===stageDefinitions.length-1);
      const firstInput=stageNodes[activeStage].querySelector('input,select,textarea');
      if(firstInput)firstInput.focus({preventScroll:true});
    };
    const moveStage=index=>{if(index<0||index>=stageNodes.length)return;activeStage=index;renderStage();};
    sidebar.querySelectorAll('.ia-users-edit-nav-item').forEach(button=>button.addEventListener('click',()=>moveStage(Number(button.dataset.stage))));
    previous.addEventListener('click',()=>moveStage(activeStage-1));
    next.addEventListener('click',()=>{
      if(activeStage<stageNodes.length-1)moveStage(activeStage+1);
      else {
        if(saveControl)saveControl.click();
        else saveUserEdit({preventDefault(){},currentTarget:editForm},u);
      }
    });
    renderStage();
    // Academic dropdowns: use consistent programme, block/term and year choices.
    const currentYear=new Date().getFullYear();
    const yearOptions=Array.from({length:currentYear-2014+6},(_,i)=>String(currentYear+5-i));
    const setOptions=(id,options,current,placeholder)=>{
      const select=$(id);if(!select)return;
      const value=String(current??'');
      select.replaceChildren(new Option(placeholder||'Select…',''));
      options.forEach(item=>select.add(new Option(item.label||item.value,item.value)));
      if(value&&!options.some(item=>String(item.value)===value))select.add(new Option(value+' (current)',value));
      select.value=value;
    };
    const programme=$('iaEdit_program');
    const block=$('iaEdit_block');
    const currentBlock=$('iaEdit_current_block');
    const studyYear=$('iaEdit_year_of_study');
    const intakeYear=$('iaEdit_intake_year');
    const admissionYear=$('iaEdit_admission_year');
    const client=state.api?.db||window.CampusInstitutionAdmin?.db;
    const institutionId=state.api?.institutionId||window.CampusInstitutionAdmin?.institutionId;
    const selectedProgramme=String(u.program||'').trim();
    const programRecords=[];
    const findProgramRecord=code=>{
      const value=String(code||'').trim().toLowerCase();
      let match=programRecords.find(p=>String(p.program_code||'').toLowerCase()===value);
      if(!match&&institutionId==='2b11a73a-6634-4a86-abfe-b712a4e222f9'&&value==='kchn')match=programRecords.find(p=>String(p.program_code||'').toLowerCase()==='krchn');
      return match||null;
    };
    const addCurrent=(rows,value,label)=>{const v=String(value??'').trim();if(v&&!rows.some(x=>String(x.value)===v))rows.push({value:v,label:label||v});};
    const loadInstitutionChoices=async()=>{
      if(!client||!institutionId)throw new Error('Institution context is unavailable.');
      const [programResult,departmentResult]=await Promise.all([
        client.from('programs').select('id,program_code,program_name,program_type,structure_type,duration_months,status').eq('institution_id',institutionId).order('program_code'),
        client.from('consolidated_user_profiles_table').select('department').eq('institution_id',institutionId).not('department','is',null).limit(1000)
      ]);
      if(programResult.error)throw programResult.error;
      if(departmentResult.error)throw departmentResult.error;
      programRecords.splice(0,programRecords.length,...(programResult.data||[]));
      const programmeChoices=programRecords.map(p=>({value:p.program_code,label:p.program_code+' — '+p.program_name,record:p}));
      addCurrent(programmeChoices,selectedProgramme,selectedProgramme+' (current)');
      setOptions('iaEdit_program',programmeChoices,selectedProgramme,'Select programme');
      const departments=[...new Set((departmentResult.data||[]).map(x=>String(x.department||'').trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
      addCurrent(departments.map(x=>({value:x,label:x})),u.department,u.department+' (current)');
      setOptions('iaEdit_department',departments.map(x=>({value:x,label:x})),u.department,'Select department');
      const selectedRecord=findProgramRecord(selectedProgramme);
      const currentType=selectedRecord?.program_type||u.program_type||'';
      const typeSelect=$('iaEdit_program_type');
      if(typeSelect){
        const types=[...new Set(programRecords.map(p=>String(p.program_type||'').trim()).filter(Boolean))];
        addCurrent(types.map(x=>({value:x,label:label(x)})),currentType,currentType+' (current)');
        setOptions('iaEdit_program_type',types.map(x=>({value:x,label:label(x)})),currentType,'Select programme type');
      }
      await updateAcademicChoices('',selectedRecord);
      await updateIntakeChoices(selectedRecord);
      await updateStudyYearChoices(selectedRecord);
    };
    const updateIntakeChoices=async(record)=>{
      const select=$('iaEdit_intake_year');
      if(!select)return;
      let years=[];
      if(record?.id){
        const result=await client.from('program_intakes').select('intake_year,status').eq('institution_id',institutionId).eq('program_id',record.id).order('intake_year',{ascending:false});
        if(result.error)throw result.error;
        years=(result.data||[]).filter(x=>!['cancelled','inactive'].includes(String(x.status||'').toLowerCase())).map(x=>String(x.intake_year)).filter(Boolean);
      }
      const current=String(u.intake_year||'');
      const unique=[...new Set(years)];
      if(current&&!unique.includes(current))unique.unshift(current);
      if(!unique.length){const now=new Date().getFullYear();for(let y=now+2;y>=now-8;y--)unique.push(String(y));}
      setOptions('iaEdit_intake_year',unique.map(value=>({value,label:value})),current,'Select intake year');
    };
    const updateStudyYearChoices=async(record)=>{
      const select=$('iaEdit_year_of_study');if(!select)return;
      let totalYears=0;
      if(record?.id){
        const config=await client.from('program_config').select('program_type,program_level,total_years').eq('institution_id',institutionId).limit(100);
        if(!config.error){
          const type=String(record.program_type||'').toLowerCase();
          const match=(config.data||[]).find(x=>String(x.program_type||x.program_level||'').toLowerCase()===type&&Number(x.total_years)>0);
          totalYears=Number(match?.total_years)||0;
        }
      }
      if(!totalYears&&Number(record?.duration_months)>0)totalYears=Math.ceil(Number(record.duration_months)/12);
      if(!totalYears)totalYears=Number(u.year_of_study?.match?.(/\d+/)?.[0])||4;
      totalYears=Math.min(12,Math.max(1,totalYears));
      const years=Array.from({length:totalYears},(_,i)=>'Year '+(i+1));
      addCurrent(years.map(value=>({value,label:value})),u.year_of_study,u.year_of_study+' (current)');
      setOptions('iaEdit_year_of_study',years.map(value=>({value,label:value})),u.year_of_study,'Select year of study');
    };
    const updateAcademicChoices=async(preferred,record)=>{
      const code=String(programme?.value||'').trim();
      const selectedRecord=record||findProgramRecord(code);
      const savedPeriod=u.current_semester||u.semester||u.current_term||u.current_block||u.block||'';
      const normalizedSavedPeriod=/^\d+$/.test(String(savedPeriod))?'Semester '+savedPeriod:savedPeriod;
      const selected=preferred!==undefined?preferred:(block?.value||currentBlock?.value||normalizedSavedPeriod);
      let structure=null,levels=[];
      try{
        if(selectedRecord?.program_code&&window.CampusAcademicStructure){
          structure=await window.CampusAcademicStructure.resolve(client,institutionId,selectedRecord.program_code,{refresh:true});
          levels=(structure.periods||[]).map(x=>x.name);
        }
      }catch(error){console.warn('[Institution users] Programme period lookup failed:',error.message);}
      const type=structure?.type||(String(selectedRecord?.structure_type||'').toLowerCase().includes('semester')?'Semester':String(selectedRecord?.structure_type||'').toLowerCase().includes('term')?'Term':String(selectedRecord?.structure_type||'').toLowerCase().includes('block')?'Block':String(selectedRecord?.program_type||$('iaEdit_program_type')?.value||u.program_type||'').toUpperCase()==='TVET'?'Term':'Block');
      if(!levels.length)levels=type==='Term'?['Term 1','Term 2','Term 3']:type==='Semester'?['Semester 1','Semester 2']:['Block 1','Block 2','Block 3','Block 4','Block 5','Block 6'];
      const options=levels.map(value=>({value,label:value}));
      setOptions('iaEdit_block',options,selected,'Select '+type.toLowerCase());
      setOptions('iaEdit_current_block',options,selected,'Select current '+type.toLowerCase());
      const blockLabel=block?.closest('.ia-users-edit-field')?.querySelector('span');
      const currentLabel=currentBlock?.closest('.ia-users-edit-field')?.querySelector('span');
      if(blockLabel)blockLabel.textContent=type;
      if(currentLabel)currentLabel.textContent='Current '+type.toLowerCase();
    };
    block?.addEventListener('change',()=>{if(currentBlock)currentBlock.value=block.value;});
    currentBlock?.addEventListener('change',()=>{if(block)block.value=currentBlock.value;});
    programme?.addEventListener('change',async()=>{
      const record=findProgramRecord(programme.value);
      const type=$('iaEdit_program_type');if(type&&record?.program_type)type.value=record.program_type;
      try{await updateAcademicChoices('',record);await updateIntakeChoices(record);await updateStudyYearChoices(record);}
      catch(error){feedback.textContent='Unable to load this programme structure: '+error.message;feedback.className='error';}
    });
    try{await loadInstitutionChoices();}
    catch(error){console.error('[Institution users] Dynamic academic choices failed:',error);feedback.textContent='Some academic dropdowns could not be loaded: '+error.message;feedback.className='error';}

    $('iaUsersEditCancel').addEventListener('click',()=>showDetails(u));
    $('iaUsersEmailUpdate').addEventListener('click',async()=>{
      const button=$('iaUsersEmailUpdate'),input=$('iaEdit_email'),nextEmail=String(input.value||'').trim().toLowerCase();
      if(!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(nextEmail)){feedback.textContent='Enter a valid email address.';feedback.className='error';return;}
      if(nextEmail===String(u.email||'').toLowerCase()){feedback.textContent='This is already the current email address.';feedback.className='';return;}
      button.disabled=true;button.textContent='Updating…';feedback.textContent='';
      try{
        const client=state.api?.db||window.CampusInstitutionAdmin?.db;
        const {data:sessionData,error:sessionError}=await client.auth.getSession();
        if(sessionError||!sessionData?.session)throw new Error('Your session has expired. Sign in again.');
        const response=await fetch('https://irahplkvocaakjxuisto.supabase.co/functions/v1/admin-update-institution-user-email',{
          method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+sessionData.session.access_token},
          body:JSON.stringify({userId:u.user_id,newEmail:nextEmail})
        });
        const result=await response.json();
        if(!response.ok)throw new Error(result.error||'Email update failed.');
        u.email=nextEmail;const row=state.rows.find(x=>x.user_id===u.user_id);if(row)row.email=nextEmail;
        input.value=nextEmail;feedback.textContent='Login email updated successfully.';feedback.className='';
        message('Login email updated successfully.');
      }catch(err){feedback.textContent=err.message||'Unable to update login email.';feedback.className='error';}
      finally{button.disabled=false;button.textContent='Update login email';}
    });
    $('iaUsersSendReset').addEventListener('click',async()=>{const b=$('iaUsersSendReset');b.disabled=true;b.textContent='Sending…';try{const client=state.api?.db||window.CampusInstitutionAdmin?.db;if(!u.email)throw new Error('This account has no email address.');const {error}=await client.auth.resetPasswordForEmail(u.email,{redirectTo:'https://campusnexus.co.ke/admin-reset-password.html'});if(error)throw error;b.textContent='Reset link sent';}catch(err){b.disabled=false;b.textContent='Send password reset link';feedback.textContent=err.message||'Unable to send password reset link.';feedback.className='error';}});
    $('iaEdit_status').addEventListener('change',e=>{
      if(e.target.value==='blocked'||e.target.value==='inactive')$('iaEdit_login_enabled').value='false';
      else if(e.target.value==='approved')$('iaEdit_login_enabled').value='true';
    });
    $('iaUsersEditForm').addEventListener('submit',e=>saveUserEdit(e,u));
    loadAcademicHistory(u).catch(error=>{const host=$('iaUsersAcademicHistory');if(host)host.textContent=error.message||'Unable to load academic history.';});
    if(typeof dialog.showModal==='function'&&!dialog.open)dialog.showModal();else dialog.setAttribute('open','');
  }
  async function readApprovedState(api,userId){
    const {data,error}=await api.db.from('consolidated_user_profiles_table')
      .select('user_id,role,status,login_enabled,institution_id')
      .eq('user_id',userId).eq('institution_id',api.institutionId).maybeSingle();
    if(error)throw error;
    if(!data)throw new Error('The account could not be reloaded after approval. Refresh the directory and check its status.');
    const approved=['approved','active'].includes(norm(data.status));
    const enabled=data.login_enabled===true||String(data.login_enabled).toLowerCase()==='true';
    if(!['student','lecturer'].includes(norm(data.role))||!approved||!enabled||!data.institution_id)
      throw new Error('Approval was not fully saved in the database. Current state: status='+String(data.status||'missing')+', login='+String(data.login_enabled)+'. No approval email was sent. Refresh and retry approval.');
    return data;
  }
  async function approvalEmailError(error){
    let detail=error?.message||'Email service error';
    try{
      const response=error?.context;
      if(response&&typeof response.json==='function'){
        const payload=await response.clone().json();
        detail=payload?.error||payload?.message||detail;
        if(payload?.stage)detail+=' (stage: '+payload.stage+')';
        if(payload?.checks){
          const c=payload.checks;
          detail+=' [role '+(c.approvedRole?'OK':'not approved')+
            ', status '+(c.approvedStatus?'OK':'not approved')+
            ', login '+(c.loginEnabled?'enabled':'disabled')+
            ', institution '+(c.hasInstitution?'linked':'missing')+']';
        }
      }
    }catch(_){}
    return detail;
  }
  async function sendApprovalEmail(user,button){
    button.disabled=true;const old=button.textContent;button.textContent='Checking approval…';
    try{
      const api=state.api||window.CampusInstitutionAdmin;
      if(!api?.db||!api?.institutionId)throw new Error('Institution administrator session expired. Sign in again.');
      await readApprovedState(api,user.user_id);
      button.textContent='Sending…';
      const {data,error}=await api.db.functions.invoke('registration-approved-email',{body:{user_id:user.user_id}});
      if(error)throw new Error(await approvalEmailError(error));
      if(data?.success!==true)throw new Error(data?.error||data?.message||'The email service did not confirm delivery.');
      message(data.alreadySent?'An approval email was already accepted for this account.':'Approval email accepted for delivery.');
    }catch(error){console.error('[Institution approval email]',error);message('Account remains unchanged. Approval email failed: '+(error.message||'Unknown error'),true);}
    finally{button.disabled=false;button.textContent=old;}
  }
  async function deleteStudentAccount(user,button){
    const api=state.api||window.CampusInstitutionAdmin;
    if(!api?.db||!api?.institutionId){message('Institution administrator session expired. Sign in again.',true);return;}
    if(roleOf(user)!=='student'||!user?.user_id){message('Only a linked student account can be permanently deleted.',true);return;}
    const admission=String(user.admission_number||user.student_id||'').trim();
    const expected=admission||String(user.email||'').trim();
    if(!expected){message('This student has no admission number or email for safe confirmation. Contact support.',true);return;}
    const who=user.full_name||user.email||'this student';
    const ok=window.confirm(
      'PERMANENTLY DELETE THIS STUDENT?\n\n' +
      'Name: '+who+'\n' +
      'Admission number: '+(admission||'Not available')+'\n' +
      'Email: '+(user.email||'Not available')+'\n\n' +
      'This permanently removes the student\'s Supabase Auth account and all linked records and uploaded files for this institution. This action cannot be undone.\n\n' +
      'Click OK to permanently delete this student, or Cancel to keep the account.'
    );
    if(!ok)return;
    const old=button?.textContent;
    if(button){button.disabled=true;button.textContent='Deleting…';}
    try{
      const {data,error}=await api.db.functions.invoke('delete-institution-student',{
        body:{user_id:user.user_id,institution_id:api.institutionId,confirmation:expected}
      });
      if(error){
        let serverMessage='';
        try{
          const payload=await error.context?.json();
          serverMessage=payload?.error||payload?.message||'';
        }catch(_){}
        throw new Error(serverMessage||error.message||'Deletion service could not be reached.');
      }
      if(!data?.success)throw new Error(data?.error||'The server did not confirm deletion.');
      state.rows=state.rows.filter(row=>String(row.user_id)!==String(user.user_id));
      state.selected.delete(user.id);
      renderStats();render();
      message('Permanently deleted '+who+'. '+(data.deleted_rows||0)+' linked database rows were removed; Auth account '+(data.auth_deleted?'deleted':'was already absent')+'.');
    }catch(error){
      console.error('[Institution student deletion]',error);
      message('Student deletion was not confirmed: '+(error.message||'Unknown error')+'. Refresh the directory before retrying.',true);
    }finally{
      if(button){button.disabled=false;button.textContent=old||'Delete permanently';}
    }
  }
  async function approvePendingUser(user,button){
    const api=state.api||window.CampusInstitutionAdmin;
    if(!api?.db||!api?.institutionId){message('Institution administrator session expired. Sign in again.',true);return;}
    if(!user?.user_id||!['pending','pending_application','submitted','awaiting_approval'].includes(statusOf(user))){message('This account is no longer pending. Refresh the directory.',true);return;}
    button.disabled=true;const oldLabel=button.textContent;button.textContent='Approving…';
    try{
      const {data,error}=await api.db.rpc('review_institution_registration',{p_user_id:user.user_id,p_decision:'approve',p_reason:null});
      if(error)throw error;
      const result=Array.isArray(data)?data[0]:data;
      if(!result||result.success!==true||result.status!=='approved'||result.login_enabled!==true||String(result.user_id)!==String(user.user_id)||String(result.institution_id)!==String(api.institutionId))
        throw new Error(result?.message||'The account approval could not be confirmed for this institution.');
      await readApprovedState(api,user.user_id);
      await load();
      const {data:emailData,error:emailError}=await api.db.functions.invoke('registration-approved-email',{body:{user_id:user.user_id}});
      if(emailError)message('Account approved successfully. Login remains enabled. Approval email failed: '+(await approvalEmailError(emailError))+'. Use “Send approval email” to retry.',true);
      else if(emailData?.success!==true)message('Account approved successfully. Login remains enabled. Approval email failed: '+(emailData?.error||emailData?.message||'email service unavailable')+'.',true);
      else message('Account approved successfully. Approval email accepted for delivery.');
    }catch(error){console.error('[Institution user approval]',error);message(error.message||'Unable to approve this account.',true);button.disabled=false;button.textContent=oldLabel;await load();}
  }
  const isStaffProfile=u=>String(u.role||u.role_id||'').toLowerCase()!=='student'&&!u.admission_number;
  function historyGroup(host,title,count){
    const section=document.createElement('div');section.className='ia-users-history-group';
    const heading=document.createElement('strong');heading.textContent=title+' ('+count+')';section.append(heading);host.append(section);return section;
  }
  function historyLine(section,text){const line=document.createElement('div');line.className='ia-users-history-row';line.textContent=text;section.append(line);return line;}
  async function loadStaffRecord(host,client,user){
    const institutionId=(state.api||window.CampusInstitutionAdmin)?.institutionId;
    const ids=new Set([user.staff_record_id,user.staff_id,user.user_id].filter(Boolean).map(String));
    const name=String(user.full_name||'').trim().toLowerCase();
    const [assignments,documents]=await Promise.all([
      client.from('lecturer_subject_assignments').select('lecturer_id,lecturer_name,program,block,subject_name,subject_code,academic_year').eq('institution_id',institutionId),
      user.user_id?client.rpc('institution_admin_list_staff_documents',{p_user_id:user.user_id}):Promise.resolve({data:[]})
    ]);
    host.replaceChildren();
    const units=(assignments.data||[]).filter(a=>ids.has(String(a.lecturer_id))||(name&&String(a.lecturer_name||'').trim().toLowerCase()===name));
    const teaching=historyGroup(host,'Assigned units',units.length);
    if(assignments.error)historyLine(teaching,'Not available with current institution permissions.');
    else if(!units.length)historyLine(teaching,'No units are assigned.');
    else units.forEach(a=>historyLine(teaching,[a.subject_code,a.subject_name,a.program,a.block,a.academic_year].filter(Boolean).join(' · ')));
    const docs=Array.isArray(documents.data)?documents.data:[];
    const files=historyGroup(host,'Staff documents',docs.length);
    if(documents.error)historyLine(files,'Not available: '+documents.error.message);
    else if(!docs.length)historyLine(files,'No staff documents have been uploaded.');
    else docs.forEach(doc=>{
      const line=historyLine(files,label(doc.document_type||'Document')+' · '+(doc.file_name||'File')+' ');
      const button=document.createElement('button');button.type='button';button.className='ia-users-review-btn';button.textContent='View';
      button.addEventListener('click',async()=>{
        button.disabled=true;
        try{
          const audit=await client.rpc('staff_profile_log_document_access',{p_document_id:doc.id,p_action:'view'});if(audit.error)throw audit.error;
          const signed=await client.storage.from('staff-profile-vault').createSignedUrl(doc.storage_path,300);if(signed.error)throw signed.error;
          window.CampusViewer.open(signed.data.signedUrl,doc.file_name||'Staff document');
        }catch(error){alert('Unable to open the document: '+(error.message||'Please try again.'));}
        finally{button.disabled=false;}
      });
      line.append(button);
    });
  }
  // Opens the same full profile from another page, such as the staff directory.
  async function openProfile(person){
    state.api=state.api||window.CampusInstitutionAdmin;
    let record={...person};
    if(person.user_id&&state.api?.db){
      const found=await state.api.db.from('consolidated_user_profiles_table').select('*').eq('user_id',person.user_id).eq('institution_id',state.api.institutionId).maybeSingle();
      if(found.data){record={...person};Object.entries(found.data).forEach(([k,v])=>{if(v!==null&&v!=='')record[k]=v;});}
    }
    const section=$('view-user-management'),dialog=$('iaUsersDialog');
    if(!section||!dialog)return;
    if(section.hidden||!section.classList.contains('active')){
      // The dialog lives in the user management page, so show only the dialog from it.
      const wasHidden=section.hidden;section.hidden=false;section.classList.add('ia-profile-only');
      dialog.addEventListener('close',()=>{section.classList.remove('ia-profile-only');section.hidden=wasHidden&&!section.classList.contains('active');},{once:true});
    }
    showDetails(record);
  }
  window.CampusUserProfile={open:openProfile};
  async function loadAcademicHistory(user,target){
    const host=target||$('iaUsersAcademicHistory');if(!host)return;
    host.textContent='Loading academic history…';
    const client=state.api?.db||window.CampusInstitutionAdmin?.db;
    const id=user.user_id;
    if(isStaffProfile(user))return loadStaffRecord(host,client,user);
    if(!client||!id){host.textContent='Academic history is unavailable for this account.';return;}
    const [regs,grades,attendance]=await Promise.all([
      client.from('student_unit_registrations').select('unit_code,unit_name,status,reg_type,submitted_date').eq('student_id',id).order('submitted_date',{ascending:false}).limit(20),
      client.from('exam_grades').select('exam_id,total_score,graded_at').eq('student_id',id).order('graded_at',{ascending:false}).limit(20),
      client.from('geo_attendance_logs').select('check_in_time,session_type,target_name,is_verified').eq('student_id',id).order('check_in_time',{ascending:false}).limit(10)
    ]);
    const gradeExamIds=[...new Set((grades.data||[]).map(row=>row.exam_id).filter(Boolean))];
    let gradeExamMap=new Map();
    if(gradeExamIds.length){
      const institutionId=state.api?.institutionId||window.CampusInstitutionAdmin?.institutionId;
      const examQuery=client.from('exams').select('id,course_code,course_name,block_term,exam_name').eq('institution_id',institutionId).in('id',gradeExamIds);
      const {data:examRows,error:examError}=await examQuery;
      if(examError)console.warn('[Institution users] Exam details unavailable for academic history:',examError.message);
      else gradeExamMap=new Map((examRows||[]).map(exam=>[String(exam.id),exam]));
    }
    const gradesWithExams={...grades,data:(grades.data||[]).map(row=>({...row,exams:gradeExamMap.get(String(row.exam_id))||{}}))};
    host.replaceChildren();
    const addGroup=(title,rows,renderRow)=>{
      const section=document.createElement('div');section.className='ia-users-history-group';
      const heading=document.createElement('strong');heading.textContent=title+' ('+(rows?.data?.length||0)+')';section.append(heading);
      if(rows?.error){const p=document.createElement('p');p.textContent='Not available with current institution permissions.';section.append(p);}
      else if(!rows?.data?.length){const p=document.createElement('p');p.textContent='No records found.';section.append(p);}
      else rows.data.forEach(row=>{const line=document.createElement('div');line.className='ia-users-history-row';line.textContent=renderRow(row);section.append(line);});
      host.append(section);
    };
    const institution=(state.api||window.CampusInstitutionAdmin)?.institutionId;
    const marks=user.admission_number?await client.from('student_marks').select('subject_name,block,final_score,final_grade,grade,published,approval_status').eq('institution_id',institution).eq('admission_number',user.admission_number).order('block').limit(200):{data:[]};
    const retakes=user.admission_number?await client.from('student_retakes').select('subject_name,block,total_score,grade,attempt_number').eq('institution_id',institution).eq('admission_number',user.admission_number).limit(200):{data:[]};
    const retakeOf=m=>(retakes.data||[]).filter(r=>r.subject_name===m.subject_name&&r.block===m.block&&r.total_score!==null).sort((x,y)=>Number(y.attempt_number||0)-Number(x.attempt_number||0))[0];
    addGroup('Examination marks',marks,m=>[m.block,m.subject_name,m.final_score===null?'no score':m.final_score+'%',m.final_grade||m.grade,m.published&&m.approval_status==='approved'?'Released':'Not released',retakeOf(m)?'★ retake '+retakeOf(m).total_score+'% '+(retakeOf(m).grade||''):''].filter(Boolean).join(' · '));
    addGroup('Registered units',regs,r=>[r.unit_code,r.unit_name,r.reg_type,r.status,r.submitted_date?new Date(r.submitted_date).toLocaleDateString():null].filter(Boolean).join(' · '));
    addGroup('Exam grades',gradesWithExams,r=>{const ex=r.exams||{};return [ex.course_code||ex.course_name,ex.exam_name,r.total_score==null?null:String(r.total_score)+'%',r.graded_at?new Date(r.graded_at).toLocaleDateString():null].filter(Boolean).join(' · ');});
    addGroup('Attendance',attendance,r=>[r.target_name,r.session_type,r.is_verified?'Verified':'Unverified',r.check_in_time?new Date(r.check_in_time).toLocaleString():null].filter(Boolean).join(' · '));
  }
  async function saveUserEdit(event,user){
    event.preventDefault();
    const form=event.currentTarget,button=form.querySelector('.ia-users-edit-save')||form.querySelector('.ia-users-save-btn')||form.querySelector('[type="submit"]'),feedback=$('iaUsersEditFeedback');
    if(button.dataset.saving==='true')return;
    button.dataset.saving='true';button.disabled=true;button.textContent='Saving…';
    if(feedback){feedback.textContent='';feedback.className='';}
    try{
      const api=state.api||window.CampusInstitutionAdmin;
      if(!api?.db||!api?.institutionId)throw new Error('Institution session expired. Sign in again.');
      const get=name=>form.elements.namedItem(name)?.value??null;
      // Read access state from the database, not the possibly stale directory row
      // or an old value retained in the edit form.
      const {data:currentAccess,error:accessError}=await api.db.from('consolidated_user_profiles_table')
        .select('status,login_enabled,role,institution_id')
        .eq('user_id',user.user_id).eq('institution_id',api.institutionId).maybeSingle();
      if(accessError)throw accessError;
      if(!currentAccess)throw new Error('This account could not be verified in your institution.');
      const currentStatus=norm(currentAccess.status);
      const requestedStatus=norm(get('status'));
      const payload={
        full_name:get('full_name'),phone:get('phone'),alt_phone:get('alt_phone'),gender:get('gender'),date_of_birth:get('date_of_birth')||null,
        national_id:get('national_id'),address:get('address'),guardian_name:get('guardian_name'),guardian_phone:get('guardian_phone'),
        parent_email:get('parent_email'),parent_address:get('parent_address'),student_id:get('student_id'),admission_number:get('admission_number'),
        staff_id:get('staff_id'),program:get('program'),program_type:get('program_type'),department:get('department'),
        intake_year:get('intake_year'),intake_month:get('intake_month'),block:get('block'),current_block:get('current_block')||get('block'),
        year_of_study:get('year_of_study'),admission_date:get('admission_date')||null,admission_year:get('admission_year'),
        employment_date:get('employment_date')||null,designation:get('designation'),employment_type:get('employment_type'),employment_status:get('employment_status'),contract_end_date:get('contract_end_date')||null,doc_kcse:get('doc_kcse'),doc_id:get('doc_id'),
        profile_photo_url:get('profile_photo_url')||user.profile_photo_url||null,passport_url:get('passport_url')||user.passport_url||null,qualifications:get('qualifications'),
        specialization:get('specialization'),professional_bio:get('professional_bio'),role:get('role'),status:get('status'),
        login_enabled:get('login_enabled')==='true',updated_at:new Date().toISOString()
      };
      const periodLabel=$('iaEdit_block')?.closest('.ia-users-edit-field')?.querySelector('span')?.textContent||'';
      if(/semester/i.test(periodLabel)){
        const semesterNumber=value=>String(value||'').replace(/^semester\\s*/i,'').trim();
        payload.semester=semesterNumber(payload.block)||null;
        payload.current_semester=semesterNumber(payload.current_block)||null;
        payload.current_term=payload.current_block||null;
      }else if(/term/i.test(periodLabel)){
        payload.current_term=payload.current_block||payload.block||null;
      }
      if(!payload.full_name?.trim())throw new Error('Full name is required.');
      if(['blocked','inactive'].includes(payload.status))payload.login_enabled=false;
      const approving = requestedStatus === 'approved' && !['approved','active'].includes(currentStatus);
      const disablingAccess = ['blocked','inactive'].includes(requestedStatus) && requestedStatus!==currentStatus;
      // Never allow a stale form value (for example, Pending) to undo an
      // approval. Approval state is owned by the review RPC, not profile edits.
      payload.status=disablingAccess ? requestedStatus : currentAccess.status;
      payload.login_enabled=disablingAccess ? false : (currentAccess.login_enabled===true||String(currentAccess.login_enabled).toLowerCase()==='true');
      if(approving){
        const {data:review,error:reviewError}=await api.db.rpc('review_institution_registration',{
          p_user_id:user.user_id,p_decision:'approve',p_reason:null
        });
        if(reviewError)throw reviewError;
        const result=Array.isArray(review)?review[0]:review;
        if(!result || result.success!==true || result.status!=='approved' || result.login_enabled!==true)
          throw new Error(result?.message||'The account approval could not be completed.');
      }
      const profileUpdate={...payload};
      if(!disablingAccess || approving){
        delete profileUpdate.status;
        delete profileUpdate.login_enabled;
      }
      const {data,error}=await api.db.from('consolidated_user_profiles_table').update(profileUpdate)
        .eq('user_id',user.user_id).eq('institution_id',api.institutionId).select('*');
      if(error)throw new Error([error.message,error.details,error.hint,error.code?'Code: '+error.code:null].filter(Boolean).join(' · '));
      if(!data?.length)throw new Error('The database did not confirm an updated row. Your institution session or update permission may have expired. No changes were confirmed.');
      // The consolidated profile is canonical. The database trigger mirrors
      // student identity and academic placement to the legacy students row.
      const savedProfile=data[0];
      Object.assign(user,savedProfile);
      const directoryRow=state.rows.find(x=>x.user_id===user.user_id);
      if(directoryRow)Object.assign(directoryRow,savedProfile);
      const editedEmail=String(get('email')||'').trim().toLowerCase();
      let emailNotice='';
      if(editedEmail&&editedEmail!==String(user.email||'').trim().toLowerCase()){
        try{
          const {data:sessionData,error:sessionError}=await api.db.auth.getSession();
          if(sessionError||!sessionData?.session)throw new Error('Session expired before login email could be updated.');
          const response=await fetch('https://irahplkvocaakjxuisto.supabase.co/functions/v1/admin-update-institution-user-email',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+sessionData.session.access_token},body:JSON.stringify({userId:user.user_id,newEmail:editedEmail})});
          const result=await response.json();if(!response.ok)throw new Error(result.error||'Login email update failed.');
          user.email=editedEmail;const row=state.rows.find(x=>x.user_id===user.user_id);if(row)row.email=editedEmail;
        }catch(emailError){emailNotice=' Profile details were saved, but the login email was not changed: '+(emailError.message||'email update failed')+'.';}
      }
      if(approving){
        await readApprovedState(api,user.user_id);
        const {data:emailData,error:emailError}=await api.db.functions.invoke('registration-approved-email',{body:{user_id:user.user_id}});
        if(emailError)emailNotice=' Account approved, but the approval email could not be sent: '+(await approvalEmailError(emailError))+'.';
        else if(emailData?.success!==true)emailNotice=' Account approved, but the approval email was not sent: '+(emailData?.error||emailData?.message||'email service unavailable')+'.';
        else emailNotice=' Approval email notification accepted for delivery.';
      }
      await load();
      showDetails(state.rows.find(x=>x.user_id===user.user_id)||user);
      message('User profile updated successfully.'+emailNotice,!!emailNotice);
    }catch(error){
      console.error('[Institution user edit]',error);
      feedback.textContent=error.message||'Unable to save user details.';
      feedback.className='error';
    }finally{button.dataset.saving='false';button.disabled=false;button.textContent='Save changes';}
  }
  async function load(){
    if(state.loading)return;
    const api=window.CampusInstitutionAdmin;
    if(!api?.db||!api?.institutionId){message('Institution administrator session is not ready. Refresh the page.',true);return;}
    state.api=api;state.loading=true;message('Loading your institution user directory…');render();
    try{
      const columns='id,user_id,email,full_name,phone,alt_phone,date_of_birth,gender,national_id,address,profile_photo_url,role,role_id,student_id,admission_number,staff_id,program,program_type,department,status,created_at,updated_at,current_block,block,block_program_year,block_progress,intake_year,intake_month,semester,current_semester,current_term,term,year_of_study,admission_year,admission_date,employment_date,designation,employment_type,employment_status,contract_end_date,login_enabled,username,last_login,last_activity,login_count,two_factor_enabled,guardian_name,guardian_phone,parent_email,parent_address,qualifications,specialization,professional_bio,doc_kcse,doc_id,passport_url,institution_id';
      const {data,error}=await api.db.from('consolidated_user_profiles_table').select(columns)
        .eq('institution_id',api.institutionId).or(window.cnNotApplicant).order('created_at',{ascending:false}).limit(2000);
      if(error)throw error;
      state.rows=Array.isArray(data)?data:[];
      // Merge missing academic progression from the tenant-scoped students row.
      try{
        const studentResult=await api.db.from('students')
          .select('user_id,current_year,current_term,current_block,block,intake_year,intake_month,course,admission_number')
          .eq('institution_id',api.institutionId);
        if(!studentResult.error){
          const byUser=new Map((studentResult.data||[]).map(row=>[String(row.user_id),row]));
          state.rows.forEach(user=>{
            const student=byUser.get(String(user.user_id));if(!student)return;
            ['current_year','current_term','current_block','block','intake_year','intake_month','admission_number'].forEach(key=>{
              if((user[key]===null||user[key]===undefined||user[key]==='')&&student[key]!==null&&student[key]!==undefined)user[key]=student[key];
            });
            if(!user.program&&student.course)user.program=student.course;
          });
        }else console.warn('[Institution users] Student progression lookup unavailable:',studentResult.error.message);
      }catch(studentError){console.warn('[Institution users] Student progression lookup failed:',studentError.message);}

      const institutionName=api.institution?.name||api.institution?.institution_name||'your institution';
      $('iaUsersInstitutionName').textContent=institutionName;
      state.selected.clear();renderStats();render();message('Directory refreshed '+new Date().toLocaleTimeString()+'.');
    }catch(e){console.error('[Institution User Management]',e);state.rows=[];renderStats();render();message(e.message||'Unable to load institution users.',true);}
    finally{state.loading=false;render();}
  }
  function bind(){
    document.querySelectorAll('[data-users-tab]').forEach(b=>b.addEventListener('click',()=>{state.tab=b.dataset.usersTab;state.page=0;render();}));
    $('iaUsersSearch')?.addEventListener('input',e=>{state.search=e.target.value;state.page=0;render();});
    $('iaUsersRoleFilter')?.addEventListener('change',e=>{state.role=e.target.value;state.page=0;render();});
    $('iaUsersStatusFilter')?.addEventListener('change',e=>{state.status=e.target.value;state.page=0;render();});
    $('iaUsersProgramFilter')?.addEventListener('change',e=>{state.program=e.target.value;state.page=0;render();});
    $('iaUsersBlockFilter')?.addEventListener('change',e=>{state.block=e.target.value;state.page=0;render();});
    $('iaUsersPageSize')?.addEventListener('change',e=>{state.pageSize=Math.max(1,Number(e.target.value)||20);state.page=0;render();});
    $('iaUsersSelectAll')?.addEventListener('change',e=>{const visible=filtered().slice(state.page*state.pageSize,(state.page+1)*state.pageSize);visible.forEach(u=>e.target.checked?state.selected.add(u.id):state.selected.delete(u.id));render();});
    $('iaUsersRefresh')?.addEventListener('click',load);
    $('iaUsersPrev')?.addEventListener('click',()=>{state.page=Math.max(0,state.page-1);render();});
    $('iaUsersNext')?.addEventListener('click',()=>{state.page++;render();});
    $('iaUsersDialog')?.addEventListener('click',e=>{if(e.target===$('iaUsersDialog'))$('iaUsersDialog').close();});
    document.querySelector('[data-users-close]')?.addEventListener('click',()=>$('iaUsersDialog').close());
  }

  async function openAddStudent(){
    const api=window.CampusInstitutionAdmin;
    if(!api?.db||!api?.institutionId)throw new Error('Institution administrator session is not ready.');
    let dialog=$('iaAddStudentDialog');
    if(!dialog){
      dialog=document.createElement('dialog');dialog.id='iaAddStudentDialog';
      dialog.style.cssText='width:min(980px,calc(100vw - 24px));max-height:92vh;overflow:auto;border:0;border-radius:18px;padding:0;box-shadow:0 24px 80px rgba(15,35,65,.28);color:#17324a';
      dialog.innerHTML=`
      <form id="iaAddStudentForm" style="padding:0">
       <header style="position:sticky;top:0;z-index:2;background:#fff;padding:20px 24px;border-bottom:1px solid #e5edf5;display:flex;justify-content:space-between;gap:12px;align-items:center">
        <div><small style="color:#0e7490;font-weight:800;letter-spacing:.12em">STUDENT ENROLMENT</small><h2 style="margin:5px 0">Create student account</h2><p style="margin:0;color:#64748b">Create the student profile and first-login credentials in one step.</p></div>
        <button type="button" id="iaAddStudentClose" aria-label="Close" style="border:0;background:#f1f5f9;border-radius:10px;width:40px;height:40px;font-size:22px">×</button>
       </header>
       <div style="padding:22px 24px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px">
        <h3 style="grid-column:1/-1;margin:0">1. Personal information</h3>
        <label>First name *<input name="first_name" required minlength="2" maxlength="80" autocomplete="given-name"></label>
        <label>Other names<input name="other_names" maxlength="120" autocomplete="additional-name"></label>
        <label>Email address *<input name="email" type="email" required maxlength="180" autocomplete="email"></label>
        <label>Primary phone *<input name="phone" type="tel" required maxlength="35" autocomplete="tel"></label>
        <label>Alternative phone<input name="alt_phone" type="tel" maxlength="35"></label>
        <label>Date of birth<input name="date_of_birth" type="date"></label>
        <label>Gender<select name="gender"><option value="">Select gender</option><option>Female</option><option>Male</option><option>Other</option><option>Prefer not to say</option></select></label>
        <label>National ID / Passport<input name="national_id" maxlength="50"></label>
        <label style="grid-column:1/-1">Residential address<textarea name="address" rows="2" maxlength="500"></textarea></label>
        <h3 style="grid-column:1/-1;margin:8px 0 0">2. Guardian / next of kin</h3>
        <label>Guardian full name<input name="guardian_name" maxlength="160"></label>
        <label>Guardian phone<input name="guardian_phone" type="tel" maxlength="35"></label>
        <label>Parent / guardian email<input name="parent_email" type="email" maxlength="180"></label>
        <label>Parent / guardian address<input name="parent_address" maxlength="500"></label>
        <h3 style="grid-column:1/-1;margin:8px 0 0">3. Admission and programme placement</h3>
        <label>Programme *<select name="program_id" id="iaAddStudentProgram" required><option value="">Loading active programmes…</option></select></label>
        <label>Student type<select name="student_type"><option value="new">New student</option><option value="continuing">Continuing student</option><option value="transfer">Transfer student</option></select></label>
        <label>Admission number *<input name="admission_number" required maxlength="60"></label>
        <label>Student ID *<input name="student_id" required maxlength="60"></label>
        <label>Intake year *<select name="intake_year" id="iaAddStudentIntakeYear" required><option value="">Select programme first</option></select></label>
        <label>Intake month *<select name="intake_month" id="iaAddStudentIntakeMonth" required><option value="">Select intake year first</option></select></label>
        <label>Admission date<input name="admission_date" type="date"></label>
        <label>Year of study<select name="year_of_study" id="iaAddStudentYear"><option value="">Select year</option></select></label>
        <label id="iaAddStudentSemesterWrap">Current semester<select name="current_semester" id="iaAddStudentSemester"><option value="">Select programme first</option></select></label>
        <label id="iaAddStudentBlockWrap" hidden>Current block / academic period<select name="current_block" id="iaAddStudentBlock"><option value="">Select programme first</option></select></label>
        <h3 style="grid-column:1/-1;margin:8px 0 0">4. First-login credentials</h3>
        <label>Temporary password *<input name="temporary_password" type="password" required minlength="10" autocomplete="new-password"></label>
        <label>Confirm temporary password *<input name="confirm_password" type="password" required minlength="10" autocomplete="new-password"></label>
        <p style="grid-column:1/-1;margin:0;padding:12px;background:#eff6ff;border-radius:10px;color:#1e40af;font-size:13px">The password is used only to create the secure login. It is never saved in the student profile. Give it to the student securely. Campus Nexus will require a new password at first sign-in.</p>
        <p id="iaAddStudentFeedback" role="status" aria-live="polite" style="grid-column:1/-1;margin:0;color:#b42318"></p>
       </div>
       <footer style="position:sticky;bottom:0;background:#fff;border-top:1px solid #e5edf5;padding:16px 24px;display:flex;justify-content:flex-end;gap:10px"><button type="button" id="iaAddStudentCancel" class="ia-secondary-btn">Cancel</button><button type="submit" id="iaAddStudentSubmit" class="ia-primary-btn">Create student account</button></footer>
      </form>`;
      document.body.append(dialog);
      dialog.querySelectorAll('label').forEach(label=>{label.style.cssText='display:flex;flex-direction:column;gap:7px;font-size:13px;font-weight:700;color:#475569;min-width:0';label.querySelectorAll('input,select,textarea').forEach(el=>el.style.cssText='width:100%;box-sizing:border-box;min-height:42px;border:1px solid #cbd5e1;border-radius:9px;padding:9px 11px;font:inherit;background:#fff;color:#0f172a');});
      const close=()=>dialog.close();
      $('iaAddStudentClose').addEventListener('click',close);$('iaAddStudentCancel').addEventListener('click',close);
      $('iaAddStudentForm').addEventListener('submit',submitAddStudent);
    }
    const programSelect=$('iaAddStudentProgram');
    programSelect.innerHTML='<option value="">Loading active programmes…</option>';
    const {data:programs,error}=await api.db.from('programs').select('id,program_name,program_code,program_type,category,structure_type,duration_months').eq('institution_id',api.institutionId).eq('status','active').order('program_name').limit(500);
    if(error)throw error;
    programSelect.innerHTML='<option value="">Select programme</option>'+(programs||[]).map(p=>'<option value="'+safe(p.id)+'" data-structure="'+safe(p.structure_type||'')+'" data-duration="'+safe(p.duration_months||'')+'">'+safe(p.program_name)+' ('+safe(p.program_code)+')</option>').join('');
    programSelect.onchange=()=>refreshStudentAcademicOptions(programSelect.value).catch(e=>message(e.message||'Unable to load academic structure.',true));
    $('iaAddStudentIntakeYear').onchange=()=>refreshStudentIntakeMonths(programSelect.value,$('iaAddStudentIntakeYear').value).catch(e=>message(e.message||'Unable to load intake months.',true));
    await refreshStudentAcademicOptions(programSelect.value);
    dialog.showModal();
  }
  function setSelectOptions(select,items,placeholder){
    if(!select)return;
    select.replaceChildren(new Option(placeholder,''));
    (items||[]).forEach(item=>select.add(new Option(item.label??String(item.value),String(item.value))));
  }
  async function refreshStudentIntakeMonths(programId,year){
    const api=window.CampusInstitutionAdmin,monthSelect=$('iaAddStudentIntakeMonth');
    if(!programId||!year){setSelectOptions(monthSelect,[],'Select intake year first');return;}
    const {data,error}=await api.db.from('program_intakes').select('intake_month,intake_name').eq('institution_id',api.institutionId).eq('program_id',programId).eq('intake_year',Number(year)).eq('status','active').order('intake_month');
    if(error)throw error;
    const months=[...new Map((data||[]).map(x=>{
      const raw=String(x.intake_month||x.intake_name||'').trim();
      const m=raw.match(/(January|February|March|April|May|June|July|August|September|October|November|December|JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC|01|02|03|04|05|06|07|08|09|10|11|12)/i);
      const value=m?m[0]:raw;
      const labels={JAN:'January',FEB:'February',MAR:'March',APR:'April',MAY:'May',JUN:'June',JUL:'July',AUG:'August',SEP:'September',OCT:'October',NOV:'November',DEC:'December'};
      const label=labels[value.toUpperCase()]||(/^\d{1,2}$/.test(value)?new Date(2000,Number(value)-1,1).toLocaleString('en',{month:'long'}):value);
      return [value,{value,label}];
    }).filter(x=>x[0]))].map(x=>x[1]);
    if(!months.length){
      const allMonths=['January','February','March','April','May','June','July','August','September','October','November','December'].map((label,index)=>({value:label,label}));
      setSelectOptions(monthSelect,allMonths,'Select intake month');
    }else setSelectOptions(monthSelect,months,'Select intake month');
  }
  async function refreshStudentAcademicOptions(programId){
    const api=window.CampusInstitutionAdmin;
    const yearSelect=$('iaAddStudentIntakeYear'),studySelect=$('iaAddStudentYear'),semesterSelect=$('iaAddStudentSemester'),blockSelect=$('iaAddStudentBlock');
    const programOption=$('iaAddStudentProgram')?.selectedOptions?.[0];
    if(!programId||!programOption){[yearSelect,studySelect,semesterSelect,blockSelect].forEach(x=>setSelectOptions(x,[],'Select programme first'));return;}
    const [{data:intakes,error:intakeError},{data:blocks,error:blockError}]=await Promise.all([
      api.db.from('program_intakes').select('intake_year,intake_month,intake_name').eq('institution_id',api.institutionId).eq('program_id',programId).eq('status','active').order('intake_year',{ascending:false}),
      api.db.from('program_blocks').select('block_name,block_sequence').eq('institution_id',api.institutionId).eq('program_id',programId).eq('status','active').order('block_sequence')
    ]);
    if(intakeError)throw intakeError;if(blockError)throw blockError;
    const years=[...new Set((intakes||[]).map(x=>Number(x.intake_year)).filter(Number.isFinite))].sort((a,b)=>b-a);
    setSelectOptions(yearSelect,years.map(y=>({value:y,label:String(y)})),years.length?'Select intake year':'No active intake years configured');
    if(!years.length){
      const current=new Date().getFullYear(),fallback=Array.from({length:8},(_,i)=>current+3-i);
      setSelectOptions(yearSelect,fallback.map(y=>({value:y,label:String(y)})),'Select intake year');
    }
    if(yearSelect.options.length>1){yearSelect.value=String(yearSelect.options[1].value);await refreshStudentIntakeMonths(programId,yearSelect.value);}
    const duration=Number(programOption.dataset.duration||0);
    const yearsOfStudy=duration>0?Math.max(1,Math.ceil(duration/12)):Math.max(1,(blocks||[]).length);
    setSelectOptions(studySelect,Array.from({length:Math.min(yearsOfStudy,12)},(_,i)=>({value:'Year '+(i+1),label:'Year '+(i+1)})),'Select year of study');
    const structure=String(programOption.dataset.structure||'').toLowerCase();
    const isSemester=structure.includes('semester');
    $('iaAddStudentSemesterWrap').hidden=!isSemester;$('iaAddStudentBlockWrap').hidden=isSemester;
    if(isSemester){
      const semCount=duration>0?Math.max((blocks||[]).length,Math.ceil(duration/6)):(blocks||[]).length;
      const semesters=Array.from({length:Math.min(semCount||2,20)},(_,i)=>({value:'Semester '+(i+1),label:'Semester '+(i+1)}));
      setSelectOptions(semesterSelect,semesters,'Select semester');
      setSelectOptions(blockSelect,[],'Not applicable for semester programmes');
    }else{
      const periods=(blocks||[]).map(x=>({value:x.block_name,label:x.block_name}));
      setSelectOptions(blockSelect,periods,'Select academic block / period');
      setSelectOptions(semesterSelect,[],'Not applicable for block programmes');
    }
  }
  async function submitAddStudent(event){
    event.preventDefault();
    const form=event.currentTarget,button=$('iaAddStudentSubmit'),feedback=$('iaAddStudentFeedback');
    const data=Object.fromEntries(new FormData(form).entries());
    if(data.temporary_password!==data.confirm_password){feedback.textContent='The temporary passwords do not match.';return;}
    if(data.temporary_password.length<10){feedback.textContent='Use a temporary password of at least 10 characters.';return;}
    button.disabled=true;button.textContent='Creating account…';feedback.style.color='#475569';feedback.textContent='Validating student details and creating the secure account…';
    try{
      const api=window.CampusInstitutionAdmin;
      const {data:result,error}=await api.db.functions.invoke('institution-admin-add-student',{body:data});
      if(error)throw error;
      if(!result?.success)throw new Error(result?.error||'Student account creation was not confirmed.');
      form.reset();$('iaAddStudentDialog').close();
      message('Student account created: '+result.full_name+' · '+result.admission_number+'. Give the temporary password to the student securely.');
      state.tab='students';state.page=0;await load();
    }catch(error){feedback.style.color='#b42318';feedback.textContent=error.message||'Unable to create student account.';message(feedback.textContent,true);}
    finally{button.disabled=false;button.textContent='Create student account';}
  }

  function init(){
    if(!$('view-user-management'))return;
    bind();
    $('iaAddStudent')?.addEventListener('click',()=>openAddStudent().catch(e=>message(e.message||'Unable to open Add Student.',true)));
    let attempts=0;const attempt=()=>{const api=window.CampusInstitutionAdmin;if(api?.db&&api?.institutionId){load();return;}if(++attempts<80)setTimeout(attempt,250);else message('Institution administrator session is not ready. Refresh the page and sign in again.',true);};attempt();
    document.querySelectorAll('[data-view="user-management"]').forEach(b=>b.addEventListener('click',()=>{if(!state.rows.length&&!state.loading)load();}));
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
