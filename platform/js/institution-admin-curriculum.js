/* Institution Admin Curriculum workspace. Tenant-scoped catalogue and registration workflows. */
(() => {
 "use strict";
 const $=id=>document.getElementById(id);
 let api=null, catalog=[], registrations=[], catalogFormReady=false;
 // Lazy curriculum data loading: do not query these datasets on the dashboard.
 const loaded={catalog:false,registrations:false,control:false};
 const activeView=()=>document.querySelector(".ia-view.active")?.id?.replace("view-","")||"overview";
 async function loadForView(view){
  if(view==="unit-catalog"&&!loaded.catalog)await loadCatalog();
  if(view==="unit-registration"){
   const tasks=[];
   if(!loaded.registrations)tasks.push(loadRegistrations());
   if(!loaded.control)tasks.push(loadUnitRegistrationControl());
   tasks.push(loadUnitFinanceThreshold());
   if(tasks.length)await Promise.allSettled(tasks);
  }
 }
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const tenant=()=>{if(!api?.institutionId)throw new Error("Institution session is not ready.");return api.institutionId;};
 const db=()=>{if(!api?.db)throw new Error("Institution database session is not ready.");return api.db;};
 const notify=(m,t="info")=>{if(typeof window.showNotification==="function")window.showNotification(m,t);else if(typeof window.showFeedback==="function")window.showFeedback(m,t);else alert(m);};
 const val=(o,...keys)=>{for(const k of keys){if(o?.[k]!==undefined&&o[k]!==null&&o[k]!=="")return o[k];}return "—";};
 const date=v=>{if(!v)return "—";const d=new Date(v);return Number.isNaN(d.getTime())?esc(v):d.toLocaleDateString();};
 const kenyaInputToIso=value=>{
  if(!value)return null;
  const d=new Date(value+":00+03:00");
  if(Number.isNaN(d.getTime()))throw new Error("Enter a valid date and time.");
  return d.toISOString();
 };
 const isoToKenyaInput=value=>{
  if(!value)return "";
  const d=new Date(value);if(Number.isNaN(d.getTime()))return "";
  return d.toLocaleString("sv-SE",{timeZone:"Africa/Nairobi",hour12:false}).replace(" ","T").slice(0,16);
 };
 const currentSchedule=()=>({
  opens:kenyaInputToIso($("iaUnitRegistrationOpensAt")?.value||""),
  closes:kenyaInputToIso($("iaUnitRegistrationClosesAt")?.value||"")
 });
 function renderUnitRegistrationControl(data){
  const status=$("iaUnitRegistrationControlStatus"),toggle=$("iaUnitRegistrationToggle");
  const open=data?.is_open===true,manualOpen=data?.manual_open!==false,statusKey=data?.status|| (open?"open":"manually_closed");
  const labels={open:"Unit registration is OPEN",scheduled:"Registration is SCHEDULED",deadline_passed:"Registration deadline has PASSED",manually_closed:"Unit registration is MANUALLY CLOSED",closed:"Unit registration is CLOSED"};
  if(status){status.textContent=labels[statusKey]||"Unit registration is CLOSED";status.dataset.state=open?"open":"closed";}
  if(toggle){toggle.checked=manualOpen;toggle.disabled=false;toggle.setAttribute("aria-label",manualOpen?"Manually close unit registration":"Manually open unit registration");}
  const opens=$("iaUnitRegistrationOpensAt"),closes=$("iaUnitRegistrationClosesAt");
  if(opens)opens.value=isoToKenyaInput(data?.opens_at);
  if(closes)closes.value=isoToKenyaInput(data?.closes_at);
  const hint=$("iaUnitRegistrationControlHint");
  if(hint)hint.textContent=statusKey==="scheduled"?"Registration is scheduled to open at the selected Kenya time.":open?"Students can submit new unit registrations until the closing deadline.":"Students cannot submit new unit registrations. Existing records and approvals remain available.";
  const note=$("iaUnitRegistrationScheduleNote");
  if(note)note.textContent=data?.opens_at||data?.closes_at?"Schedule saved. All displayed dates and times use Kenya time (EAT, UTC+3).":"Set an opening date and/or closing deadline. Leave a field blank for no restriction on that side of the window.";
 }
 function ensureUnitFinanceControl(){
  if($("iaUnitFinanceThreshold"))return;
  const schedule=$("iaUnitRegistrationSchedule");if(!schedule)return;
  const panel=document.createElement("section");panel.className="ia-panel";panel.style.cssText="margin:16px 0;padding:18px";
  panel.innerHTML='<div style="display:flex;gap:16px;align-items:flex-end;justify-content:space-between;flex-wrap:wrap"><div style="min-width:220px;flex:1"><span class="ia-reg-section-kicker">FINANCE ELIGIBILITY</span><h2 style="margin:5px 0">Minimum fee payment for unit registration</h2><p style="margin:0;color:var(--ia-muted,#64748b)">Students must have paid at least this percentage of their institution-assessed fees before submitting unit registrations. This setting is institution-specific and applies even while registration is open.</p></div><label style="display:flex;flex-direction:column;gap:7px;font-weight:700">Minimum paid<select id="iaUnitFinanceThreshold" class="ia-module-search" style="min-width:140px"><option value="0">No minimum</option><option value="20">20%</option><option value="30">30%</option><option value="40">40%</option><option value="45">45%</option><option value="50">50%</option><option value="55">55%</option></select></label><button type="button" class="ia-primary-btn" id="iaUnitFinanceSave">Save finance requirement</button></div><p id="iaUnitFinanceNotice" role="status" style="margin:12px 0 0;color:var(--ia-muted,#64748b)">Loading institution finance requirement…</p>';
  schedule.insertAdjacentElement("afterend",panel);
  $("iaUnitFinanceSave").addEventListener("click",saveUnitFinanceThreshold);
 }
 async function loadUnitFinanceThreshold(){
  ensureUnitFinanceControl();
  try{
   const {data,error}=await db().from("institution_finance_clearance_settings").select("minimum_payment_percentage").eq("institution_id",tenant()).maybeSingle();
   if(error)throw error;
   $("iaUnitFinanceThreshold").value=String(data?.minimum_payment_percentage??20);
   $("iaUnitFinanceNotice").textContent=Number(data?.minimum_payment_percentage??20)===0?"No minimum payment is required for unit registration.":"Students need at least "+Number(data?.minimum_payment_percentage??20)+"% verified fee payment to register units.";
  }catch(e){$("iaUnitFinanceNotice").textContent="Could not load finance requirement: "+e.message;}
 }
 async function saveUnitFinanceThreshold(){
  const button=$("iaUnitFinanceSave"),select=$("iaUnitFinanceThreshold"),notice=$("iaUnitFinanceNotice");
  const value=Number(select.value);if(![0,20,30,40,45,50,55].includes(value)){notice.textContent="Choose a supported payment percentage.";return;}
  button.disabled=true;button.textContent="Saving…";
  try{
   const {data:userData}=await db().auth.getUser();
   const {error}=await db().from("institution_finance_clearance_settings").upsert({institution_id:tenant(),minimum_payment_percentage:value,updated_at:new Date().toISOString(),updated_by:userData?.user?.id||null},{onConflict:"institution_id"});
   if(error)throw error;
   notice.textContent=value===0?"Saved. No minimum fee payment is required for unit registration.":"Saved. Students need at least "+value+"% verified fee payment before registering units.";
  }catch(e){notice.textContent="Could not save finance requirement: "+e.message;}
  finally{button.disabled=false;button.textContent="Save finance requirement";}
 }
 async function loadUnitRegistrationControl(){
  const status=$("iaUnitRegistrationControlStatus"),toggle=$("iaUnitRegistrationToggle");
  if(status)status.textContent="Checking registration access…";
  if(toggle)toggle.disabled=true;
  try{
   const {data,error}=await db().rpc("get_my_unit_registration_control");
   if(error)throw error;
   renderUnitRegistrationControl(data||{});loaded.control=true;
  }catch(e){
   if(status)status.textContent="Unable to read registration status";
   if(toggle)toggle.disabled=true;
   console.warn("[Institution Admin] Unit-registration control unavailable:",e);
   if(status)status.textContent="Registration access could not be reached. Tap Refresh to retry.";
   const hint=$("iaUnitRegistrationControlHint");if(hint)hint.textContent="The database did not respond. Your existing registrations have not been changed.";
  }
 }
 async function persistUnitRegistrationControl(isOpen,showSuccess=true){
  const toggle=$("iaUnitRegistrationToggle"),status=$("iaUnitRegistrationControlStatus");
  if(toggle)toggle.disabled=true;
  try{
   const schedule=currentSchedule();
   if(schedule.opens&&schedule.closes&&new Date(schedule.closes)<=new Date(schedule.opens))throw new Error("The closing deadline must be later than the opening date and time.");
   const {data,error}=await db().rpc("set_my_unit_registration_control",{
    p_is_open:isOpen,
    p_closed_message:"Unit registration is currently closed. Please contact your institution administrator.",
    p_opens_at:schedule.opens,
    p_closes_at:schedule.closes
   });
   if(error)throw error;
   renderUnitRegistrationControl(data||{});
   if(showSuccess)notify(data?.status==="scheduled"?"Registration schedule saved. Student registration will open automatically.":data?.is_open?"Unit registration settings saved.":"Unit registration is closed.","success");
  }catch(e){
   notify("Unable to save unit registration settings: "+e.message,"error");
   await loadUnitRegistrationControl();
  }finally{if(toggle)toggle.disabled=false;}
 }
 async function saveUnitRegistrationSchedule(){
  const button=$("iaUnitRegistrationSaveSchedule");
  if(button){button.disabled=true;button.innerHTML='<i class="fa-solid fa-spinner fa-spin"></i> Saving schedule…';}
  try{
   const schedule=currentSchedule();
   if(schedule.opens&&schedule.closes&&new Date(schedule.closes)<=new Date(schedule.opens))throw new Error("The closing deadline must be later than the opening date and time.");
   await persistUnitRegistrationControl(true,true);
  }catch(e){notify(e.message,"error");}
  finally{if(button){button.disabled=false;button.innerHTML='<i class="fa-solid fa-calendar-check"></i> Save registration schedule';}}
 }
 async function loadCatalog(){
  const body=$("iaUnitCatalogRows");
  if(body)body.innerHTML='<tr><td colspan="11" class="ia-empty"><span class="ia-catalog-loading"><i class="fa-solid fa-circle-notch fa-spin"></i> Loading this institution’s academic units…</span></td></tr>';
  const refresh=$("iaUnitCatalogRefresh");if(refresh){refresh.disabled=true;refresh.dataset.originalText=refresh.innerHTML;refresh.innerHTML='<i class="fa-solid fa-circle-notch fa-spin"></i> Loading…';}
  try{
   const institutionId=tenant();
   const {data,error}=await db().from("units_catalog")
    .select("id,institution_id,unit_code,unit_name,program,block,term,year,credits,hours,total_hours,unit_type,status")
    .eq("institution_id",institutionId)
    .order("program",{ascending:true}).order("block",{ascending:true}).order("unit_code",{ascending:true}).limit(5000);
   if(error)throw error;
   catalog=Array.isArray(data)?data:[];
   loaded.catalog=true;
   const filterOptions=[
    ["iaUnitCatalogProgram","program","All programmes"],
    ["iaUnitCatalogYear","year","All academic years"],
    ["iaUnitCatalogBlock","block","All blocks / terms"],
    ["iaUnitCatalogType","unit_type","All unit types"],
    ["iaUnitCatalogStatus","status","All statuses"]
   ];
   filterOptions.forEach(([id,key,label])=>{
    const select=$(id);if(!select)return;
    const previous=select.value;
    const values=[...new Set(catalog.map(x=>String(x[key]??"").trim()).filter(Boolean))].sort((x,y)=>key==="year"?Number(x)-Number(y):x.localeCompare(y));
    select.innerHTML='<option value="">'+label+'</option>'+values.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join("");
    select.value=values.includes(previous)?previous:"";
   });
   renderCatalog();
  }catch(e){
   loaded.catalog=false;
   if(body)body.innerHTML='<tr><td colspan="10" class="ia-empty ia-catalog-error"><i class="fa-solid fa-triangle-exclamation"></i><strong>Could not load the unit catalogue</strong><span>'+esc(e.message||"Please check your connection and institution access.")+'</span><button type="button" class="ia-secondary-btn" id="iaUnitCatalogRetry">Try again</button></td></tr>';
   $("iaUnitCatalogRetry")?.addEventListener("click",loadCatalog);
   console.error("[Institution unit catalogue]",e);
  }finally{
   if(refresh){refresh.disabled=false;refresh.innerHTML=refresh.dataset.originalText||'<i class="fa-solid fa-rotate"></i> Refresh';}
  }
 }
 function renderCatalog(){
  const body=$("iaUnitCatalogRows");if(!body)return;
  const q=($("iaUnitCatalogSearch")?.value||"").trim().toLowerCase();
  const filters={program:$("iaUnitCatalogProgram")?.value||"",year:$("iaUnitCatalogYear")?.value||"",block:$("iaUnitCatalogBlock")?.value||"",unit_type:$("iaUnitCatalogType")?.value||"",status:$("iaUnitCatalogStatus")?.value||""};
  const rows=catalog.filter(x=>
   Object.entries(filters).every(([key,value])=>!value||String(x[key]??"")===value)&&
   (!q||[x.unit_code,x.unit_name,x.program,x.block,x.term,x.year,x.unit_type,x.status].some(v=>String(v??"").toLowerCase().includes(q)))
  );
  const active=catalog.filter(x=>String(x.status||"active").toLowerCase()==="active").length;
  const programs=new Set(catalog.map(x=>String(x.program||"").trim()).filter(Boolean)).size;
  const blocks=new Set(catalog.map(x=>String(x.block||"").trim()).filter(Boolean)).size;
  [["iaUnitCatalogTotal",catalog.length],["iaUnitCatalogActive",active],["iaUnitCatalogPrograms",programs],["iaUnitCatalogBlocks",blocks]].forEach(([id,value])=>{const el=$(id);if(el)el.textContent=Number(value).toLocaleString();});
  if(!rows.length){
   body.innerHTML='<tr><td colspan="10" class="ia-empty">'+(catalog.length?'No units match your search or programme filter.':'No academic units have been assigned to this institution yet.')+'</td></tr>';
   return;
  }
  body.innerHTML=rows.map(x=>'<tr>'+
   '<td data-label="Select"><input type="checkbox" class="ia-catalog-select" data-catalog-select="'+esc(x.id)+'" aria-label="Select '+esc(x.unit_code||x.unit_name)+'"></td>'+
   '<td data-label="Unit code"><strong class="ia-catalog-code">'+esc(x.unit_code||"—")+'</strong></td>'+
   '<td data-label="Unit name"><span class="ia-catalog-name">'+esc(x.unit_name||"—")+'</span></td>'+
   '<td data-label="Programme">'+esc(x.program||"—")+'</td>'+
   '<td data-label="Block / term">'+esc(x.block||x.term||"—")+'</td>'+
   '<td data-label="Academic year">'+esc(x.year??"—")+'</td>'+
   '<td data-label="Credits">'+esc(x.credits??"—")+'</td>'+
   '<td data-label="Hours">'+esc(x.total_hours??x.hours??"—")+'</td>'+
   '<td data-label="Unit type">'+esc(x.unit_type||"—")+'</td>'+
   '<td data-label="Status"><span class="ia-catalog-status '+(String(x.status||"active").toLowerCase()==="active"?"is-active":"is-inactive")+'">'+esc(x.status||"Active")+'</span></td>'+
   '<td data-label="Actions"><div class="ia-catalog-row-actions"><button type="button" class="ia-secondary-btn ia-catalog-edit" data-catalog-edit="'+esc(x.id)+'"><i class="fa-solid fa-pen"></i> Edit</button><button type="button" class="ia-catalog-delete" data-catalog-delete="'+esc(x.id)+'"><i class="fa-solid fa-trash"></i> Delete</button></div></td>'+
  '</tr>').join("");
  // Always return to the first columns after filtering/reloading. The remaining
  // columns, including Actions, stay available through the horizontal scroller.
  const scroller=body.closest(".ia-table-scroll");
  if(scroller)scroller.scrollLeft=0;
 }


 function ensureCatalogDialog(){
  if(catalogFormReady)return;
  const host=document.createElement("div");
  host.innerHTML='<dialog id="iaUnitCatalogDialog" class="ia-catalog-dialog" aria-labelledby="iaUnitCatalogDialogTitle"><form id="iaUnitCatalogForm" method="dialog"><div class="ia-catalog-dialog-head"><div><span class="ia-eyebrow">INSTITUTION CURRICULUM</span><h2 id="iaUnitCatalogDialogTitle">Add academic unit</h2><p>Choose values configured in this institution academic settings.</p></div><button type="button" class="ia-icon-btn" id="iaUnitCatalogClose" aria-label="Close">×</button></div><div class="ia-catalog-form-grid"><label>Unit code<input name="unit_code" required maxlength="60"></label><label>Unit name<input name="unit_name" required maxlength="200"></label><label>Programme<select name="program" required><option value="">Loading institution programmes…</option></select></label><label>Block / semester<select name="block" required><option value="">Select programme first</option></select></label><label>Term / semester<select name="term"><option value="">Select programme first</option></select></label><label>Academic year<select name="year"><option value="">Select programme first</option></select></label><label>Credits<input name="credits" type="number" min="0" step="0.5"></label><label>Contact hours<input name="hours" type="number" min="0" step="0.5"></label><label>Total hours<input name="total_hours" type="number" min="0" step="0.5" required></label><label>Unit type<select name="unit_type"><option value="">Select type</option><option value="core">Core</option><option value="elective">Elective</option><option value="clinical">Clinical</option><option value="practical">Practical</option><option value="theory">Theory</option></select></label><label>Status<select name="status"><option value="active">Active</option><option value="inactive">Inactive</option></select></label></div><p class="ia-catalog-settings-note" id="iaCatalogSettingsNote">Programme, block and academic year options are loaded from this institution settings.</p><p class="ia-catalog-form-error" id="iaUnitCatalogFormError" role="alert"></p><div class="ia-catalog-dialog-actions"><button type="button" class="ia-secondary-btn" id="iaUnitCatalogCancel">Cancel</button><button type="submit" class="ia-primary-btn" id="iaUnitCatalogSave">Save unit</button></div></form></dialog>';
  document.body.append(host);
  const dialog=$("iaUnitCatalogDialog"),form=$("iaUnitCatalogForm");
  const close=()=>{if(dialog?.open)dialog.close();};
  $("iaUnitCatalogClose")?.addEventListener("click",close);
  $("iaUnitCatalogCancel")?.addEventListener("click",close);
  dialog?.addEventListener("click",event=>{if(event.target===dialog)close();});
  form?.addEventListener("submit",saveCatalogUnit);
  form?.elements.namedItem("program")?.addEventListener("change",async()=>{try{await loadCatalogProgramSettings("","","");}catch(error){$("iaUnitCatalogFormError").textContent=error.message;}});
  form?.elements.namedItem("hours")?.addEventListener("input",event=>{
   const total=form.elements.namedItem("total_hours");
   if(total&&!total.dataset.userEdited)total.value=event.target.value;
  });
  form?.elements.namedItem("total_hours")?.addEventListener("input",event=>{event.target.dataset.userEdited="1";});
  catalogFormReady=true;
 }
 function setCatalogSelect(select,items,placeholder,current=""){
  if(!select)return;
  const values=[...new Set((items||[]).map(v=>String(v??"").trim()).filter(Boolean))];
  if(current&&!values.includes(String(current)))values.unshift(String(current));
  select.innerHTML='<option value="">'+esc(placeholder)+'</option>'+values.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join("");
  select.value=current&&values.includes(String(current))?String(current):"";
 }
 async function loadCatalogProgramSettings(currentBlock="",currentTerm="",currentYear=""){
  const form=$("iaUnitCatalogForm");if(!form)return;
  const programSelect=form.elements.namedItem("program"),blockSelect=form.elements.namedItem("block"),termSelect=form.elements.namedItem("term"),yearSelect=form.elements.namedItem("year");
  const programCode=programSelect?.value||"";
  if(!programCode){
   setCatalogSelect(blockSelect,[],"Select programme first");
   setCatalogSelect(termSelect,[],"Select programme first");
   setCatalogSelect(yearSelect,[],"Select programme first");
   return;
  }
  const program=window.__iaCatalogPrograms?.find(p=>String(p.program_code)===programCode);
  if(!program)throw new Error("The selected programme is not configured for this institution.");
  const [blocksResult,intakesResult]=await Promise.all([
   db().from("program_blocks").select("block_name,block_sequence").eq("institution_id",tenant()).eq("program_id",program.id).eq("status","active").order("block_sequence",{ascending:true}),
   db().from("program_intakes").select("intake_year,intake_name").eq("institution_id",tenant()).eq("program_id",program.id).eq("status","active").order("intake_year",{ascending:false})
  ]);
  if(blocksResult.error)throw blocksResult.error;
  if(intakesResult.error)throw intakesResult.error;
  const terms=[...new Set(catalog.filter(x=>String(x.program||"").toLowerCase()===programCode.toLowerCase()).map(x=>String(x.term||"").trim()).filter(Boolean))].sort((x,y)=>x.localeCompare(y,undefined,{numeric:true}));
  setCatalogSelect(blockSelect,(blocksResult.data||[]).map(x=>x.block_name),"Select configured block / semester",currentBlock);
  setCatalogSelect(termSelect,terms,"Select configured term / semester",currentTerm);
  const years=[...new Set((intakesResult.data||[]).map(x=>String(x.intake_year||"").trim()).filter(Boolean))].sort((x,y)=>Number(y)-Number(x));
  setCatalogSelect(yearSelect,years,"Select configured academic year",currentYear);
  const note=$("iaCatalogSettingsNote");
  if(note)note.textContent="Options are institution-scoped. Blocks come from Programme Structure; academic years come from Programme Intakes; terms use existing catalogue terms for this programme.";
 }
 async function openCatalogForm(row=null){
  ensureCatalogDialog();
  const form=$("iaUnitCatalogForm"),dialog=$("iaUnitCatalogDialog");
  if(!form||!dialog)return;
  form.reset();$("iaUnitCatalogFormError").textContent="";
  form.elements.namedItem("total_hours").dataset.userEdited="";
  const values=row||{status:"active"};
  for(const key of ["unit_code","unit_name","credits","hours","total_hours","unit_type","status"]){
   const field=form.elements.namedItem(key);if(field&&values[key]!=null)field.value=String(values[key]);
  }
  $("iaUnitCatalogDialogTitle").textContent=row?"Edit academic unit":"Add academic unit";
  $("iaUnitCatalogSave").textContent=row?"Save changes":"Add unit";
  form.dataset.editId=row?String(row.id):"";
  const programSelect=form.elements.namedItem("program");
  try{
   const {data,error}=await db().from("programs").select("id,program_code,program_name,structure_type,status").eq("institution_id",tenant()).eq("status","active").order("program_code");
   if(error)throw error;
   window.__iaCatalogPrograms=data||[];
   programSelect.innerHTML='<option value="">Select institution programme</option>'+window.__iaCatalogPrograms.map(p=>'<option value="'+esc(p.program_code)+'">'+esc(p.program_code+" — "+p.program_name)+'</option>').join("");
   // Use programme code as the stored units_catalog.program value.
   if(row?.program)programSelect.value=String(row.program);
   if(!row?.program&&programSelect.options.length>1)programSelect.selectedIndex=1;
   await loadCatalogProgramSettings(row?.block||"",row?.term||"",row?.year||"");
   if(!dialog.open)dialog.showModal();
  }catch(error){
   $("iaUnitCatalogFormError").textContent="Unable to load institutional academic settings: "+error.message;
   if(!dialog.open)dialog.showModal();
  }
 }
 async function saveCatalogUnit(event){
  event.preventDefault();
  const form=$("iaUnitCatalogForm"),button=$("iaUnitCatalogSave"),errorNode=$("iaUnitCatalogFormError");
  const values=Object.fromEntries(new FormData(form).entries());
  const contactHours=values.hours===""?0:Number(values.hours);
  const totalHours=values.total_hours===""?contactHours:Number(values.total_hours);
  const selectedProgram=window.__iaCatalogPrograms?.find(p=>String(p.program_code)===String(values.program||""));
  const payload={
   unit_code:String(values.unit_code||"").trim(),unit_name:String(values.unit_name||"").trim(),program:String(selectedProgram?.program_code||"").trim(),
   block:String(values.block||"").trim(),term:String(values.term||"").trim()||null,year:String(values.year||"").trim()||null,
   credits:values.credits===""?null:Number(values.credits),hours:contactHours,total_hours:totalHours,
   unit_type:values.unit_type||null,status:values.status||"active",institution_id:tenant(),updated_at:new Date().toISOString()
  };
  if(!payload.unit_code||!payload.unit_name||!payload.program||!payload.block){errorNode.textContent="Unit code, unit name, programme and configured block / semester are required.";return;}
  if([payload.credits,payload.hours,payload.total_hours].some(v=>v!==null&&(!Number.isFinite(v)||v<0))){errorNode.textContent="Credits and hours must be valid non-negative numbers.";return;}
  const editId=form.dataset.editId||"";
  button.disabled=true;button.textContent=editId?"Saving…":"Adding…";errorNode.textContent="";
  try{
   const duplicate=catalog.find(x=>String(x.unit_code||"").toLowerCase()===payload.unit_code.toLowerCase()&&String(x.program||"").toLowerCase()===payload.program.toLowerCase()&&String(x.id)!==editId);
   if(duplicate)throw new Error("A unit with this code already exists in this programme.");
   if(editId){
    const {data,error}=await db().from("units_catalog").update(payload).eq("id",editId).eq("institution_id",tenant()).select("id").maybeSingle();
    if(error)throw error;
    if(!data)throw new Error("No unit was updated. Check your institution permissions and refresh the catalogue.");
   }else{
    const {data,error}=await db().from("units_catalog").insert(payload).select("id").single();
    if(error)throw error;
    if(!data?.id)throw new Error("The unit was not confirmed as saved.");
   }
   $("iaUnitCatalogDialog").close();notify(editId?"Unit details updated successfully.":"Unit added successfully.","success");
   loaded.catalog=false;await loadCatalog();
  }catch(err){errorNode.textContent=err.message||"Unable to save this unit.";}
  finally{button.disabled=false;button.textContent=editId?"Save changes":"Add unit";}
 }
 async function loadRegistrations(){
  const targets=["iaUnitRegistrationPendingRows","iaUnitRegistrationApprovedRows","iaUnitRegistrationRejectedRows"];
  targets.forEach(id=>{const el=$(id);if(el)el.innerHTML='<tr><td colspan="6" class="ia-empty">Loading registrations…</td></tr>';});
  try{
   const {data,error}=await db().from("student_unit_registrations").select("*").eq("institution_id",tenant()).order("submitted_date",{ascending:false}).limit(5000);
   if(error)throw error;
   registrations=data||[];
   const studentIds=[...new Set(registrations.map(r=>r.student_id).filter(Boolean))];
   if(studentIds.length){
    const {data:profiles,error:profileError}=await db().from("consolidated_user_profiles_table")
     .select("user_id,full_name,student_id,admission_number,email")
     .eq("institution_id",tenant()).in("user_id",studentIds);
    if(profileError)console.warn("[Institution Admin] Student profile lookup failed; displaying registration records with available identifiers:",profileError.message);
    const byUser=new Map((profiles||[]).map(p=>[String(p.user_id),p]));
    registrations=registrations.map(r=>({...r,_studentProfile:byUser.get(String(r.student_id))||null}));
   }
   renderRegistrations();loaded.registrations=true;
  }catch(e){
   targets.forEach(id=>{const el=$(id);if(el)el.innerHTML='<tr><td colspan="6" class="ia-empty">Unable to load registrations: '+esc(e.message)+'</td></tr>';});
   console.warn("[Institution Admin] Unit registrations unavailable:",e);
  }
 }
 const norm=v=>String(v??"").trim().toLowerCase();
 const groupPeriod=r=>[r.program||"Programme not set",r.block||"Period not set",r.term||"",r.academic_year||"",r.intake_year||""].join(" · ");
 function registrationGroups(rows){
  const map=new Map();
  rows.forEach(r=>{
   const p=r._studentProfile||{};
   const person=String(r.student_id||p.student_id||r.admission_number||"unknown");
   const key=[person,groupPeriod(r)].join("::");
   if(!map.has(key))map.set(key,{key,rows:[],profile:p,first:r});
   map.get(key).rows.push(r);
  });
  return [...map.values()].sort((a,b)=>String(b.first.submitted_date||"").localeCompare(String(a.first.submitted_date||"")));
 }
 function groupStudentName(g){
  const p=g.profile||{},r=g.first;
  return val(p,"full_name")!=="—"?p.full_name:val(r,"student_name","full_name","name","admission_number","student_id");
 }
 function renderRegistrationGroup(g,status){
  const selected=window.__iaSelectedRegistrationGroups?.has(g.key)||false;
  const r=g.first,p=g.profile||{},name=groupStudentName(g),admission=val(p,"admission_number","student_id")!=="—"?val(p,"admission_number","student_id"):val(r,"admission_number");
  const id=esc(g.key),period=groupPeriod(r),pending=status==="pending",detailColspan=pending?7:6;
  const expanded=!!window.__iaExpandedRegistrationGroups?.has(g.key);
  const units=g.rows.map(x=>{
   const canAct=pending;
   return '<div class="ia-reg-unit-row"><div class="ia-reg-unit-main"><b>'+esc(val(x,"unit_name","course_name"))+'</b><small>'+esc(val(x,"unit_code","course_code"))+' · '+esc(val(x,"credits"))+' credits</small></div><span class="ia-reg-unit-status">'+esc(norm(x.status)||"pending")+'</span>'+(canAct?'<div class="ia-reg-actions"><button class="ia-primary-btn" data-unit-reg-action="approved" data-unit-reg-id="'+esc(x.id)+'">Approve</button><button class="ia-secondary-btn" data-unit-reg-action="rejected" data-unit-reg-id="'+esc(x.id)+'">Reject</button></div>':'')+'</div>';
  }).join("");
  const bulk=pending?'<button class="ia-primary-btn" data-unit-reg-group-action="approved" data-unit-reg-group="'+id+'">Approve all '+g.rows.length+' units</button>':'';
  const submitted=date(g.rows.map(x=>x.submitted_date||x.created_at).filter(Boolean).sort().at(-1));
  return '<tr class="ia-reg-group-row">'+(pending?'<td><input type="checkbox" class="ia-reg-group-select" data-reg-group-select="'+id+'" '+(selected?"checked":"")+' aria-label="Select student registration group"></td>':"")+'<td><button type="button" class="ia-reg-expand" data-reg-group-toggle="'+id+'" aria-expanded="'+expanded+'"><i class="fa-solid fa-chevron-'+(expanded?"down":"right")+'"></i><span><b>'+esc(name)+'</b><small>'+esc(admission)+'</small></span></button></td><td>'+esc(val(r,"program"))+'</td><td>'+esc(period)+'</td><td><span class="ia-reg-unit-count">'+g.rows.length+' unit'+(g.rows.length===1?"":"s")+'</span></td><td>'+submitted+'</td><td><div class="ia-reg-actions">'+bulk+'<button type="button" class="ia-secondary-btn" data-reg-group-toggle="'+id+'">'+(expanded?"Hide units":"View units")+'</button></div></td></tr>'+
  (expanded?'<tr class="ia-reg-detail-row"><td colspan="'+detailColspan+'"><div class="ia-reg-unit-list">'+units+'</div></td></tr>':"");
 }
 function selectedFilter(id){return norm($(id)?.value);}
 function filteredRegistrationRows(status){
  const q=norm($("iaUnitRegistrationSearch")?.value);
  const program=selectedFilter("iaRegFilterProgramme"),year=selectedFilter("iaRegFilterAcademicYear"),intake=selectedFilter("iaRegFilterIntake"),block=selectedFilter("iaRegFilterBlock"),term=selectedFilter("iaRegFilterTerm");
  const regType=selectedFilter("iaRegFilterType");
  return registrations.filter(r=>{
   if(norm(r.status||"pending")!==status)return false;
   if(program&&norm(r.program)!==program)return false;
   if(year&&norm(r.academic_year)!==year)return false;
   if(intake&&norm(r.intake_year)!==intake)return false;
   if(block&&norm(r.block)!==block)return false;
   if(term&&norm(r.term)!==term)return false;
   if(regType&&norm(r.reg_type||"normal")!==regType)return false;
   return !q||[groupStudentName({first:r,profile:r._studentProfile}),r._studentProfile?.student_id,r._studentProfile?.admission_number,r._studentProfile?.email,r.unit_name,r.unit_code,r.program,r.block,r.term,r.academic_year,r.intake_year].some(v=>norm(v).includes(q));
  });
 }
 function populateRegistrationFilters(){
  const definitions=[
   ["iaRegFilterProgramme","program","All programmes"],
   ["iaRegFilterAcademicYear","academic_year","All academic years"],
   ["iaRegFilterIntake","intake_year","All intakes"],
   ["iaRegFilterBlock","block","All blocks"],
   ["iaRegFilterTerm","term","All semesters / terms"]
  ];
  definitions.forEach(([id,key,placeholder])=>{
   const el=$(id);if(!el)return;
   const previous=el.value;
   const values=[...new Set(registrations.map(r=>String(r[key]??"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:"base"}));
   el.innerHTML='<option value="">'+placeholder+'</option>'+values.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join("");
   if(values.includes(previous))el.value=previous;
  });
 }
 function clearRegistrationFilters(){
  ["iaUnitRegistrationSearch","iaRegFilterProgramme","iaRegFilterAcademicYear","iaRegFilterIntake","iaRegFilterBlock","iaRegFilterTerm","iaRegFilterType"].forEach(id=>{const el=$(id);if(el)el.value="";});
  renderRegistrations();
 }
 function renderRegistrationTable(status,targetId){
  const body=$(targetId);if(!body)return;
  const rows=filteredRegistrationRows(status);
  const groups=registrationGroups(rows);
  const countNode=$(status==="pending"?"iaRegPendingGroups":status==="approved"?"iaRegApprovedGroups":status==="completed"?"iaRegCompletedGroups":"iaRegRejectedGroups");
  if(countNode)countNode.textContent=groups.length+" student group"+(groups.length===1?"":"s");
  body.innerHTML=groups.length?groups.map(g=>renderRegistrationGroup(g,status)).join(""):'<tr><td colspan="'+(status==="pending"?7:6)+'" class="ia-empty">No '+status+' registrations found.</td></tr>';
 }
 function renderRegistrations(){
  populateRegistrationFilters();
  const count=s=>registrations.filter(r=>norm(r.status||"pending")===s).length;
  $("iaRegTotal").textContent=registrations.length;$("iaRegPending").textContent=count("pending");$("iaRegApproved").textContent=count("approved");$("iaRegRejected").textContent=count("rejected");if($("iaRegCompleted"))$("iaRegCompleted").textContent=count("completed");
  [["Pending","pending"],["Approved","approved"],["Completed","completed"],["Rejected","rejected"]].forEach(([label,status])=>{const node=$("iaRegTab"+label);if(node)node.textContent=count(status);});
  renderRegistrationTable("pending","iaUnitRegistrationPendingRows");
  renderRegistrationTable("approved","iaUnitRegistrationApprovedRows");
  renderRegistrationTable("rejected","iaUnitRegistrationRejectedRows");
  renderRegistrationTable("completed","iaUnitRegistrationCompletedRows");
 }
 async function decideRegistration(id,status){
  const row=registrations.find(r=>String(r.id)===String(id));if(!row)throw new Error("Registration was not found in this institution.");
  if(norm(row.status||"pending")!=="pending")throw new Error("Only pending registrations can be reviewed.");
  const patch={status,updated_at:new Date().toISOString()};
  if(status==="approved"){
   patch.approval_date=new Date().toISOString().slice(0,10);patch.approved_at=new Date().toISOString();
   try{const {data}=await db().auth.getUser();if(data?.user?.id)patch.approved_by=data.user.id;}catch(_){}
  }
  const {data,error}=await db().from("student_unit_registrations").update(patch).eq("id",id).eq("institution_id",tenant()).eq("status","pending").select("id").maybeSingle();
  if(error)throw error;if(!data)throw new Error("No registration was updated. It may already have been reviewed or your institution permissions may have changed.");
 }
 async function decideRegistrationGroup(groupKey,status){
  const group=registrationGroups(registrations.filter(r=>norm(r.status||"pending")==="pending")).find(g=>g.key===groupKey);
  if(!group)throw new Error("Pending student registration group not found.");
  const ids=group.rows.map(r=>r.id);
  const patch={status,updated_at:new Date().toISOString()};
  if(status==="approved"){
   patch.approval_date=new Date().toISOString().slice(0,10);patch.approved_at=new Date().toISOString();
   try{const {data}=await db().auth.getUser();if(data?.user?.id)patch.approved_by=data.user.id;}catch(_){}
  }
  const {data,error}=await db().from("student_unit_registrations").update(patch).eq("institution_id",tenant()).in("id",ids).eq("status","pending").select("id");
  if(error)throw error;
  if((data||[]).length!==ids.length)throw new Error("Only "+(data||[]).length+" of "+ids.length+" units were updated. Refresh the list and review the remaining pending units.");
 }

 async function deleteCatalogUnit(id,button){
  const unit=catalog.find(x=>String(x.id)===String(id));
  if(!unit){notify("Unit not found. Refresh the catalogue and try again.","error");return;}
  const label=[unit.unit_code,unit.unit_name].filter(Boolean).join(" - ");
  if(!window.confirm("Delete this academic unit?\n\n"+label+"\n\nThis cannot be undone. If registrations or other records depend on it, deletion will be blocked."))return;
  const original=button?.innerHTML;
  if(button){button.disabled=true;button.innerHTML='<i class="fa-solid fa-spinner fa-spin"></i> Deleting';}
  try{
   const {data,error}=await db().from("units_catalog").delete().eq("id",id).eq("institution_id",tenant()).select("id").maybeSingle();
   if(error)throw error;
   if(!data)throw new Error("No unit was deleted. Check institution permissions and refresh the catalogue.");
   catalog=catalog.filter(x=>String(x.id)!==String(id));
   loaded.catalog=true;
   renderCatalog();
   notify("Academic unit deleted successfully.","success");
  }catch(error){
   console.error("[Institution unit catalogue delete]",error);
   notify("Unable to delete unit: "+(error.message||"The record may be referenced by registrations or other records."),"error");
  }finally{if(button){button.disabled=false;button.innerHTML=original||'<i class="fa-solid fa-trash"></i> Delete';}}
 }

 function selectedCatalogIds(){
  return [...document.querySelectorAll("#iaUnitCatalogRows [data-catalog-select]:checked")].map(el=>el.dataset.catalogSelect);
 }
 function csvCell(value){const s=String(value??"");return '"'+s.replace(/"/g,'""')+'"';}
 function exportCatalogCSV(){
  const headers=["unit_code","unit_name","program","block","term","year","credits","hours","total_hours","unit_type","status"];
  const lines=[headers.join(","),...catalog.map(row=>headers.map(k=>csvCell(row[k])).join(","))];
  const blob=new Blob(["\ufeff"+lines.join("\r\n")],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="institution-unit-catalogue.csv";a.click();URL.revokeObjectURL(url);
 }
 function parseCatalogCSV(text){
  const rows=[];let row=[],cell="",quoted=false;
  for(let i=0;i<text.length;i++){const ch=text[i],next=text[i+1];
   if(ch==='"'&&quoted&&next==='"'){cell+='"';i++;}
   else if(ch==='"')quoted=!quoted;
   else if(ch===","&&!quoted){row.push(cell);cell="";}
   else if((ch==="\n"||ch==="\r")&&!quoted){if(ch==="\r"&&next==="\n")i++;row.push(cell);if(row.some(v=>v.trim()))rows.push(row);row=[];cell="";}
   else cell+=ch;
  }
  row.push(cell);if(row.some(v=>v.trim()))rows.push(row);
  if(rows.length<2)throw new Error("The CSV file has no unit rows.");
  const headers=rows.shift().map(v=>v.trim().toLowerCase());
  const required=["unit_code","unit_name","program","block"];
  required.forEach(k=>{if(!headers.includes(k))throw new Error("Missing required CSV column: "+k);});
  return rows.map((cells,index)=>{const item={};headers.forEach((h,i)=>item[h]=(cells[i]||"").trim());if(!item.unit_code||!item.unit_name||!item.program||!item.block)throw new Error("Row "+(index+2)+" is missing unit code, unit name, programme or block.");return item;});
 }
 async function importCatalogCSV(file){
  const button=$("iaUnitCatalogImportBtn");if(!file)return;
  try{
   const rows=parseCatalogCSV(await file.text());
   const existing=new Set(catalog.map(x=>(String(x.unit_code).toLowerCase()+"|"+String(x.program).toLowerCase())));
   const seen=new Set();
   for(let i=0;i<rows.length;i++){const key=rows[i].unit_code.toLowerCase()+"|"+rows[i].program.toLowerCase();if(existing.has(key)||seen.has(key))throw new Error("Duplicate unit code in programme: "+rows[i].unit_code+" (CSV row "+(i+2)+").");seen.add(key);}
   if(!confirm("Import "+rows.length+" units into this institution catalogue?\n\nExisting records will not be overwritten."))return;
   button.disabled=true;
   const payload=rows.map(x=>({
    unit_code:x.unit_code,unit_name:x.unit_name,program:x.program,block:x.block,term:x.term||null,year:x.year||null,
    credits:x.credits===""?null:Number(x.credits),hours:x.hours===""?0:Number(x.hours),
    total_hours:x.total_hours===""?(x.hours===""?0:Number(x.hours)):Number(x.total_hours),
    unit_type:x.unit_type||null,status:x.status||"active",institution_id:tenant()
   }));
   const {error}=await db().from("units_catalog").insert(payload);
   if(error)throw error;
   notify(rows.length+" units imported successfully.","success");loaded.catalog=false;await loadCatalog();
  }catch(error){notify("CSV import failed: "+error.message,"error");}
  finally{if(button)button.disabled=false;$("iaUnitCatalogImportFile").value="";}
 }
 async function bulkSetCatalogStatus(status){
  const ids=selectedCatalogIds();if(!ids.length){notify("Select at least one unit first.","warning");return;}
  if(!confirm("Set "+ids.length+" selected unit(s) to "+status+"?"))return;
  try{
   const {data,error}=await db().from("units_catalog").update({status,updated_at:new Date().toISOString()}).eq("institution_id",tenant()).in("id",ids).select("id");
   if(error)throw error;
   if((data||[]).length!==ids.length)throw new Error("Only "+(data||[]).length+" of "+ids.length+" units were updated.");
   notify(ids.length+" units updated.","success");loaded.catalog=false;await loadCatalog();
  }catch(error){notify("Bulk update failed: "+error.message,"error");}
 }
 function bind(){
  $("iaUnitCatalogRefresh")?.addEventListener("click",()=>{loaded.catalog=false;loadCatalog();});
  $("iaUnitCatalogAdd")?.addEventListener("click",()=>openCatalogForm());
  $("iaUnitCatalogExport")?.addEventListener("click",exportCatalogCSV);
  $("iaUnitCatalogActivate")?.addEventListener("click",()=>bulkSetCatalogStatus("active"));
  $("iaUnitCatalogDeactivate")?.addEventListener("click",()=>bulkSetCatalogStatus("inactive"));

  $("iaUnitCatalogImportBtn")?.addEventListener("click",()=>$("iaUnitCatalogImportFile")?.click());
  $("iaUnitCatalogImportFile")?.addEventListener("change",event=>importCatalogCSV(event.target.files?.[0]));
  $("iaUnitCatalogSelectAll")?.addEventListener("change",event=>document.querySelectorAll("#iaUnitCatalogRows [data-catalog-select]").forEach(el=>el.checked=event.target.checked));

  $("iaUnitCatalogRows")?.addEventListener("click",event=>{
   const button=event.target.closest("[data-catalog-edit]");if(!button)return;
   const row=catalog.find(x=>String(x.id)===button.dataset.catalogEdit);
   if(row)openCatalogForm(row);else notify("This unit could not be identified. Refresh the catalogue and try again.","error");
  });
  $("iaUnitCatalogRows")?.addEventListener("click",event=>{
   const button=event.target.closest("[data-catalog-delete]");
   if(!button)return;
   deleteCatalogUnit(button.dataset.catalogDelete,button);
  });

  $("iaUnitCatalogSearch")?.addEventListener("input",renderCatalog);
  $("iaUnitCatalogRows")?.addEventListener("change",event=>{if(event.target.matches("[data-catalog-select]")){const all=[...document.querySelectorAll("#iaUnitCatalogRows [data-catalog-select]")];const selectAll=$("iaUnitCatalogSelectAll");if(selectAll)selectAll.checked=all.length>0&&all.every(el=>el.checked);}});

  ["iaUnitCatalogProgram","iaUnitCatalogYear","iaUnitCatalogBlock","iaUnitCatalogType","iaUnitCatalogStatus"].forEach(id=>$(id)?.addEventListener("change",renderCatalog));
  $("iaUnitRegistrationRefresh")?.addEventListener("click",()=>{loaded.registrations=false;loaded.control=false;loadForView("unit-registration");});
  document.querySelector("#view-unit-registration .ia-reg-status-tabs")?.addEventListener("click",event=>{const button=event.target.closest("[data-reg-status-tab]");if(!button)return;const status=button.dataset.regStatusTab;document.querySelectorAll("#view-unit-registration [data-reg-status-tab]").forEach(el=>el.classList.toggle("active",el===button));document.querySelectorAll("#view-unit-registration [data-reg-panel]").forEach(panel=>{panel.hidden=panel.dataset.regPanel!==status;});});
  $("iaUnitRegistrationToggle")?.addEventListener("change",e=>persistUnitRegistrationControl(!!e.target.checked,true));
  $("iaUnitRegistrationSaveSchedule")?.addEventListener("click",saveUnitRegistrationSchedule);
  $("iaUnitRegistrationClearSchedule")?.addEventListener("click",async()=>{const o=$("iaUnitRegistrationOpensAt"),c=$("iaUnitRegistrationClosesAt");if(o)o.value="";if(c)c.value="";await persistUnitRegistrationControl(true,true);});
  $("iaUnitRegistrationSearch")?.addEventListener("input",renderRegistrations);
  ["iaRegFilterProgramme","iaRegFilterAcademicYear","iaRegFilterIntake","iaRegFilterBlock","iaRegFilterTerm","iaRegFilterType"].forEach(id=>$(id)?.addEventListener("change",renderRegistrations));
  $("iaRegFiltersReset")?.addEventListener("click",clearRegistrationFilters);
  window.__iaSelectedRegistrationGroups=window.__iaSelectedRegistrationGroups||new Set();
  function syncRegistrationBulkControls(){
   const selected=window.__iaSelectedRegistrationGroups;
   const count=$("iaRegSelectedGroupsCount");if(count)count.textContent=selected.size+" selected";
   const approve=$("iaRegBulkApprove"),reject=$("iaRegBulkReject");
   if(approve)approve.disabled=!selected.size;if(reject)reject.disabled=!selected.size;
   const all=[...document.querySelectorAll("#iaUnitRegistrationPendingRows [data-reg-group-select]")];
   const selectAll=$("iaRegSelectAllPending");
   if(selectAll){selectAll.checked=all.length>0&&all.every(el=>el.checked);selectAll.indeterminate=all.some(el=>el.checked)&&!selectAll.checked;}
  }
  async function bulkDecideRegistrationGroups(status){
   const keys=[...window.__iaSelectedRegistrationGroups];if(!keys.length)return;
   if(!confirm((status==="approved"?"Approve":"Reject")+" all pending units in "+keys.length+" selected student group(s)?"))return;
   const buttons=[$("iaRegBulkApprove"),$("iaRegBulkReject")];buttons.forEach(b=>{if(b)b.disabled=true;});
   let completed=0,failed=[];
   for(const key of keys){
    try{await decideRegistrationGroup(key,status);completed++;window.__iaSelectedRegistrationGroups.delete(key);}
    catch(error){failed.push(error.message||"Unknown error");}
   }
   loaded.registrations=false;await loadRegistrations();
   syncRegistrationBulkControls();
   if(failed.length)notify(completed+" group(s) updated; "+failed.length+" failed. "+failed[0],"warning");
   else notify(completed+" student group(s) "+status+".","success");
  }

  $("iaRegBulkApprove")?.addEventListener("click",()=>bulkDecideRegistrationGroups("approved"));
  $("iaRegBulkReject")?.addEventListener("click",()=>bulkDecideRegistrationGroups("rejected"));
  $("iaRegSelectAllPending")?.addEventListener("change",event=>{
   const visible=registrationGroups(filteredRegistrationRows("pending"));
   visible.forEach(g=>event.target.checked?window.__iaSelectedRegistrationGroups.add(g.key):window.__iaSelectedRegistrationGroups.delete(g.key));
   renderRegistrations();syncRegistrationBulkControls();
  });
  $("iaUnitRegistrationPendingRows")?.addEventListener("change",event=>{
   const box=event.target.closest("[data-reg-group-select]");if(!box)return;
   if(box.checked)window.__iaSelectedRegistrationGroups.add(box.dataset.regGroupSelect);else window.__iaSelectedRegistrationGroups.delete(box.dataset.regGroupSelect);
   syncRegistrationBulkControls();
  });

  window.__iaExpandedRegistrationGroups=window.__iaExpandedRegistrationGroups||new Set();
  window.__iaSelectedRegistrationGroups=window.__iaSelectedRegistrationGroups||new Set();
  document.addEventListener("click",async e=>{
   const toggle=e.target.closest("[data-reg-group-toggle]");
   if(toggle){const key=toggle.dataset.regGroupToggle;if(window.__iaExpandedRegistrationGroups.has(key))window.__iaExpandedRegistrationGroups.delete(key);else window.__iaExpandedRegistrationGroups.add(key);renderRegistrations();return;}
   const bulk=e.target.closest("[data-unit-reg-group-action]");
   if(bulk){bulk.disabled=true;try{await decideRegistrationGroup(bulk.dataset.unitRegGroup,bulk.dataset.unitRegGroupAction);window.__iaSelectedRegistrationGroups?.delete(bulk.dataset.unitRegGroup);notify("All units in this student period were "+bulk.dataset.unitRegGroupAction+".","success");await loadRegistrations();}catch(err){notify("Unable to update student registrations: "+err.message,"error");}finally{bulk.disabled=false;}return;}
   const b=e.target.closest("[data-unit-reg-action]");
   if(b){b.disabled=true;try{await decideRegistration(b.dataset.unitRegId,b.dataset.unitRegAction);notify("Unit registration "+b.dataset.unitRegAction+".","success");await loadRegistrations();}catch(err){notify("Unable to update registration: "+err.message,"error");}finally{b.disabled=false;}}
  });
  // Module-owned navigation hook: lazy-load curriculum when its view is opened.
  // This deliberately avoids changing the Institution Admin boot/auth sequence.
  document.addEventListener("click",event=>{
   const nav=event.target.closest("#iaNav [data-view]");
   if(!nav)return;
   const view=nav.dataset.view;
   Promise.resolve().then(()=>loadForView(view));
  });
  window.addEventListener("campusnexus:institution-view-changed",event=>{loadForView(event.detail?.view||activeView());});
  window.addEventListener("campusnexus:institution-change",()=>{loaded.catalog=false;loaded.registrations=false;loaded.control=false;loadForView(activeView());});
  window.addEventListener("campusnexus:curriculum-refresh",()=>{loaded.catalog=false;if(activeView()==="unit-catalog")loadCatalog();});
 }
 function start(){api=window.CampusInstitutionAdmin;if(!api?.db||!api?.institutionId){setTimeout(start,120);return;}bind();loadForView(activeView());}
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start,{once:true});else start();
})();
