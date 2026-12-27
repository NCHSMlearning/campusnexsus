/* Campus Nexus Institution Admin — tenant-scoped marks capture.
 * Mirrors the Super Admin CAT/exam calculation and submission workflow.
 * Every marks read/write is constrained to the verified institution_id.
 */
(() => {
 "use strict";
 const aliases={"iaMECaptureNotice":"iaMECaptureNotice","iaMEProgramSelect":"me_program_select","iaMEBlockSelect":"me_block_select","iaMEUnitSelect":"me_subject_select","iaMEAssessmentType":"me_assessment_type","iaMEYearSelect":"me_year_select","iaMEStudyYearSelect":"me_study_year_select","iaMEIntakeSelect":"me_intake_select"}; const $=id=>document.getElementById(id)||document.getElementById(aliases[id]||"");
 let api=null,units=[],rows=[],retakesByAdmission=new Map(),programTypes=new Map(),programsLoading=false,marksLoading=false,marksLoadRequest=0,saving=false,page=1,pageSize=30,academicStructure=null,lastNotice="",lastNoticeBad=false;
 const db=()=>{if(!api?.db||!api?.institutionId||!api?.user?.id)throw new Error("Your institution administrator session is not ready.");return api.db;};
 const tenant=()=>api.institutionId;
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const say=(message,bad=false)=>{lastNotice=String(message||"");lastNoticeBad=!!bad;const el=$("iaMECaptureNotice");if(el){el.textContent=lastNotice;el.style.color=bad?"#a12b2b":"#16634a";}const visible=$("meMarksStatus");if(visible){visible.textContent=lastNotice;visible.style.color=bad?"#991b1b":"#16634a";}};
 function confirmInPage(message,title="Confirm action",confirmLabel="Continue"){
  return new Promise(resolve=>{
   let modal=document.getElementById("iaMarksEntryConfirm");
   if(!modal){modal=document.createElement("div");modal.id="iaMarksEntryConfirm";modal.style.cssText="position:fixed;inset:0;z-index:100800;background:rgba(15,23,42,.62);display:none;align-items:center;justify-content:center;padding:16px";document.body.append(modal);}
   modal.innerHTML='<section role="dialog" aria-modal="true" aria-labelledby="iaMarksConfirmTitle" style="width:min(460px,100%);background:#fff;border-radius:16px;padding:22px;box-shadow:0 24px 70px #0004"><h3 id="iaMarksConfirmTitle" style="margin:0 0 9px;color:#0f172a">'+esc(title)+'</h3><p style="margin:0;color:#475569;font-size:13px;line-height:1.55;white-space:pre-line">'+esc(message)+'</p><div style="display:flex;justify-content:flex-end;gap:9px;margin-top:20px"><button type="button" data-cancel style="padding:9px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#fff">Cancel</button><button type="button" data-yes style="padding:9px 14px;border:0;border-radius:8px;background:#0f766e;color:#fff;font-weight:700">'+esc(confirmLabel)+'</button></div></section>';
   modal.style.display="flex";
   const finish=value=>{modal.style.display="none";modal.onclick=null;document.removeEventListener("keydown",onKey);resolve(value);};
   const onKey=e=>{if(e.key==="Escape")finish(false);if(e.key==="Enter")finish(true);};
   modal.onclick=e=>{if(e.target===modal)finish(false);};
   modal.querySelector("[data-cancel]").onclick=()=>finish(false);
   modal.querySelector("[data-yes]").onclick=()=>finish(true);
   document.addEventListener("keydown",onKey);
   modal.querySelector("[data-yes]").focus();
  });
 }


 async function formInPage({title="Enter details",message="",fields=[],submitLabel="Save"}={}){
  return new Promise(resolve=>{
   let modal=document.getElementById("iaMarksEntryForm");
   if(!modal){modal=document.createElement("div");modal.id="iaMarksEntryForm";modal.style.cssText="position:fixed;inset:0;z-index:100810;background:rgba(15,23,42,.62);display:none;align-items:center;justify-content:center;padding:16px";document.body.append(modal);}
   const fieldHtml=fields.map(f=>'<label style="display:block;margin:12px 0;font-size:13px;font-weight:700;color:#334155">'+esc(f.label)+'<input data-form-field="'+esc(f.name)+'" type="'+esc(f.type||"text")+'" '+(f.type==="number"?'min="'+esc(f.min??0)+'" max="'+esc(f.max??100)+'" step="'+esc(f.step??"0.5")+'"':'')+' value="'+esc(f.value??"")+'" placeholder="'+esc(f.placeholder||"")+'" '+(f.required?"required":"")+' style="display:block;width:100%;box-sizing:border-box;margin-top:6px;padding:11px;border:1px solid #cbd5e1;border-radius:8px;font:inherit"></label>').join("");
   modal.innerHTML='<section role="dialog" aria-modal="true" aria-labelledby="iaMarksFormTitle" style="width:min(480px,100%);max-height:90vh;overflow:auto;background:#fff;border-radius:16px;padding:22px;box-shadow:0 24px 70px #0004"><h3 id="iaMarksFormTitle" style="margin:0 0 8px;color:#0f172a">'+esc(title)+'</h3><p style="margin:0;color:#475569;font-size:13px;line-height:1.55">'+esc(message)+'</p>'+fieldHtml+'<div data-form-error role="alert" style="color:#b91c1c;font-size:12px;min-height:18px"></div><div style="display:flex;justify-content:flex-end;gap:9px;margin-top:14px"><button type="button" data-form-cancel style="padding:9px 14px;border:1px solid #cbd5e1;border-radius:8px;background:#fff">Cancel</button><button type="button" data-form-submit style="padding:9px 14px;border:0;border-radius:8px;background:#0f766e;color:#fff;font-weight:700">'+esc(submitLabel)+'</button></div></section>';
   modal.style.display="flex";
   const finish=value=>{modal.style.display="none";modal.onclick=null;document.removeEventListener("keydown",onKey);resolve(value);};
   const onKey=e=>{if(e.key==="Escape")finish(null);};
   modal.onclick=e=>{if(e.target===modal)finish(null);};
   modal.querySelector("[data-form-cancel]").onclick=()=>finish(null);
   modal.querySelector("[data-form-submit]").onclick=()=>{const values={};let invalid=false;fields.forEach(f=>{const input=modal.querySelector('[data-form-field="'+f.name+'"]');const value=input?.value??"";values[f.name]=value;if(f.required&&!String(value).trim())invalid=true;if(f.type==="number"&&value!==""&&(!Number.isFinite(Number(value))||Number(value)<Number(f.min??0)||Number(value)>Number(f.max??100)))invalid=true;});if(invalid){modal.querySelector("[data-form-error]").textContent="Enter valid values in the required fields.";return;}finish(values);};
   document.addEventListener("keydown",onKey);modal.querySelector("[data-form-field]")?.focus();
  });
 }
 const programKey=program=>String(program||"").trim().toUpperCase();
  const isTVET=program=>{
   const key=programKey(program),meta=programTypes.get(key)||{};
   const category=String(meta.category||"").trim().toLowerCase(),type=String(meta.program_type||"").trim().toLowerCase(),name=String(meta.program_name||"").trim().toLowerCase();
   if(["KRCHN","DCHN"].includes(key)||category.includes("nursing")||type.includes("nursing")||name.includes("nursing"))return false;
   if(category==="tvet"||category.includes("technical and vocational"))return true;
   if(["tvet","competency","cbt"].includes(type))return true;
   return key!=="";
  };
 const passThreshold=program=>Number(activeAssessmentConfig?.pass_mark??(isTVET(program)?50:60));
 const gradeFor=(score,program)=>{const n=Number(score);if(!Number.isFinite(n))return "PENDING";const rules=[...(activeAssessmentConfig?.grades||legacyAssessmentConfig(program,currentAssessmentType()).grades)].sort((a,b)=>Number(b.min)-Number(a.min));return rules.find(x=>n>=Number(x.min))?.grade||"PENDING";};
 function calculate(cat1,cat2,exam,type,program){
  const c1=Math.min(Math.max(Number(cat1)||0,0),30),c2=Math.min(Math.max(Number(cat2)||0,0),30),e=Math.min(Math.max(Number(exam)||0,0),100);
  let total=0;
  if(isTVET(program)){
   switch(type){case "single_cat":total=(((c1||c2)+e)/130)*100;break;case "exam_only":total=e;break;case "cats_only":total=((c1+c2)/60)*100;break;case "cat_only":total=((c1||c2)/30)*100;break;default:total=((c1+c2+e)/160)*100;}
  }else{
   switch(type){case "single_cat":total=((c1||c2)+e);break;case "exam_only":total=e;break;case "cats_only":total=((c1+c2)/60)*100;break;case "cat_only":total=((c1||c2)/30)*100;break;default:total=((c1+c2)/60*30)+Math.min(e,70);}
  }
  return Math.min(Math.round(total*10)/10,100);
 }
 let activeAssessmentConfig=null;
 const legacyAssessmentConfig=(program,type="full")=>{const tvet=isTVET(program);let weights=tvet?[18.75,18.75,62.5]:[15,15,70];if(type==="exam_only")weights=[0,0,100];else if(type==="cats_only")weights=[50,50,0];else if(type==="cat_only")weights=[100,0,0];else if(type==="single_cat")weights=tvet?[0,23.076923,76.923077]:[0,30,70];return {components:[{key:"cat1_score",label:"CAT 1",max:30,weight:weights[0]},{key:"cat2_score",label:"CAT 2",max:30,weight:weights[1]},{key:"exam_score",label:"Exam",max:type==="full"?(tvet?100:70):100,weight:weights[2]}],pass_mark:tvet?50:60,grades:tvet?[{grade:"A",min:80},{grade:"B",min:65},{grade:"C",min:50},{grade:"E",min:0}]:[{grade:"A",min:75},{grade:"B",min:65},{grade:"C",min:60},{grade:"D",min:0}]};};
 async function loadAssessmentConfig(){
  const program=$("iaMEProgramSelect")?.value||"",unit=$("iaMEUnitSelect")?.value||"";
  if(!program){activeAssessmentConfig=null;return;}
  loadColumnPrefsFromStorage();
  const type=currentAssessmentType(),fallback=legacyAssessmentConfig(program,"full");
  try{
   const base={institution_id:tenant(),program_code:program,unit_name:unit||"*"};
   let result=await db().from("institution_assessment_configs").select("config,version,assessment_type").match(base).eq("assessment_type","full").maybeSingle();
   if(result.error)throw result.error;
   if(!result.data&&type!=="full"){result=await db().from("institution_assessment_configs").select("config,version,assessment_type").match(base).eq("assessment_type",type).maybeSingle();if(result.error)throw result.error;}
   activeAssessmentConfig=result.data?.config?{...fallback,...result.data.config,version:result.data.version}:fallback;
   const configured=(activeAssessmentConfig.components||[]).filter(x=>typeof x.enabled==="boolean");
   if(configured.length){configured.forEach(x=>{const id=x.key==="cat1_score"?"cat1":x.key==="cat2_score"?"cat2":x.key==="exam_score"?"exam":null;if(id)meColumnPrefs[id]=x.enabled;});saveColumnPrefsToStorage();renderUnitColumns();}
  }catch(e){console.warn("[Institution assessment config] Using legacy defaults:",e.message);activeAssessmentConfig=fallback;}
 }
 function componentIsEnabled(key){
  const id=key==="cat1_score"?"cat1":key==="cat2_score"?"cat2":key==="exam_score"?"exam":null;
  if(!id)return true;
  if(Object.prototype.hasOwnProperty.call(meColumnPrefs,id))return meColumnPrefs[id]!==false;
  const component=(activeAssessmentConfig?.components||[]).find(x=>x.key===key);
  return component?.enabled!==false;
 }
 function assessmentTotal(c1,c2,exam,type,program){
  const cfg=activeAssessmentConfig||legacyAssessmentConfig(program,type);
  const vals={cat1_score:Number(c1)||0,cat2_score:Number(c2)||0,exam_score:Number(exam)||0};
  const components=(cfg.components||[]).map(x=>({...x,active:componentIsEnabled(x.key)}));
  const cats=components.filter(x=>["cat1_score","cat2_score"].includes(x.key));
  const enabledCats=cats.filter(x=>x.active);
  const examComponent=components.find(x=>x.key==="exam_score");
  const active=components.filter(x=>x.active);
  if(!active.length)throw new Error("Enable at least one assessment component before calculating marks.");
  for(const x of active){if(!Number.isFinite(vals[x.key])||vals[x.key]<0||vals[x.key]>Number(x.max))throw new Error("A score exceeds the configured maximum for "+x.label+". Check the assessment limits.");}
  const weights=new Map(active.map(x=>[x.key,Number(x.weight)||0]));
  if(enabledCats.length===1&&cats.length===2){const survivor=enabledCats[0];weights.set(survivor.key,cats.reduce((sum,x)=>sum+(Number(x.weight)||0),0));}
  if(!examComponent||!examComponent.active){
   const catWeight=enabledCats.reduce((sum,x)=>sum+(weights.get(x.key)||0),0);
   if(catWeight<=0)throw new Error("The enabled assessment components need a positive weighting.");
   enabledCats.forEach(x=>weights.set(x.key,(weights.get(x.key)||0)/catWeight*100));
  }else if(enabledCats.length===0){weights.set("exam_score",100);}
  const totalWeight=active.reduce((sum,x)=>sum+(weights.get(x.key)||0),0);
  if(Math.abs(totalWeight-100)>0.001)throw new Error("The enabled assessment component weights must total 100%. Current total: "+totalWeight.toFixed(1)+"%.");
  return Math.min(100,Math.round(active.reduce((sum,x)=>sum+(vals[x.key]/Number(x.max))*(weights.get(x.key)||0),0)*10)/10);
 }
 function snapshotForCurrentColumns(config){
  const source=config||activeAssessmentConfig||legacyAssessmentConfig($("iaMEProgramSelect")?.value||"","full");
  return {...source,components:(source.components||[]).map(x=>({...x,enabled:componentIsEnabled(x.key)}))};
 }
 function openAssessmentConfig(){
  const cfg=activeAssessmentConfig||legacyAssessmentConfig($("iaMEProgramSelect")?.value||"",currentAssessmentType());
  const program=$("iaMEProgramSelect")?.value||"",unit=$("iaMEUnitSelect")?.value||"*";
  let modal=document.getElementById("iaAssessmentConfigModal");
  if(!modal){modal=document.createElement("div");modal.id="iaAssessmentConfigModal";modal.style.cssText="position:fixed;inset:0;z-index:100520;background:rgba(15,23,42,.62);display:none;align-items:center;justify-content:center;padding:16px";document.body.append(modal);}
  modal.innerHTML='<section style="width:min(680px,96vw);max-height:90vh;overflow:auto;background:#fff;border-radius:16px;padding:22px;box-shadow:0 24px 70px #0004"><div style="display:flex;justify-content:space-between;align-items:center"><div><small style="color:#64748b;font-weight:800">INSTITUTION ASSESSMENT SETTINGS</small><h2 style="margin:5px 0">Configure marks calculation</h2><p style="margin:0;color:#64748b;font-size:12px">'+esc(program)+' · '+esc(unit)+'</p></div><button type="button" id="iaAssessmentConfigClose">✕</button></div><p style="font-size:12px;color:#475569">Set each component maximum and its contribution to the final 100%. Component weights must total exactly 100%.</p><div id="iaAssessmentComponents">'+(cfg.components||[]).map((x,i)=>'<div data-component-row style="display:grid;grid-template-columns:1.2fr 1fr 1fr;gap:8px;margin:9px 0"><label style="font-size:12px">Component<input data-label value="'+esc(x.label)+'" style="display:block;width:100%;padding:9px;border:1px solid #cbd5e1;border-radius:7px"></label><label style="font-size:12px">Maximum<input data-max type="number" min="0.5" step="0.5" value="'+esc(x.max)+'" style="display:block;width:100%;padding:9px;border:1px solid #cbd5e1;border-radius:7px"></label><label style="font-size:12px">Weight (%)<input data-weight type="number" min="0" max="100" step="0.5" value="'+esc(x.weight)+'" style="display:block;width:100%;padding:9px;border:1px solid #cbd5e1;border-radius:7px"></label></div>').join("")+'</div><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:14px"><label>Pass mark (%) <input id="iaAssessmentPass" type="number" min="0" max="100" step="0.5" value="'+esc(cfg.pass_mark)+'" style="width:90px;padding:8px;border:1px solid #cbd5e1;border-radius:7px"></label><label>Grade A ≥ <input id="iaGradeA" type="number" min="0" max="100" value="'+esc(cfg.grades?.find(x=>x.grade==="A")?.min??80)+'" style="width:65px;padding:8px;border:1px solid #cbd5e1;border-radius:7px"></label><label>Grade B ≥ <input id="iaGradeB" type="number" min="0" max="100" value="'+esc(cfg.grades?.find(x=>x.grade==="B")?.min??65)+'" style="width:65px;padding:8px;border:1px solid #cbd5e1;border-radius:7px"></label><label>Grade C ≥ <input id="iaGradeC" type="number" min="0" max="100" value="'+esc(cfg.grades?.find(x=>x.grade==="C")?.min??50)+'" style="width:65px;padding:8px;border:1px solid #cbd5e1;border-radius:7px"></label><b id="iaAssessmentWeightTotal">Weight: 100%</b></div><div id="iaAssessmentConfigStatus" role="status" style="font-size:12px;margin-top:10px"></div><div style="display:flex;justify-content:flex-end;gap:9px;margin-top:18px"><button type="button" id="iaAssessmentConfigCancel">Cancel</button><button type="button" id="iaAssessmentConfigSave" style="background:#0f766e;color:white;border:0;border-radius:8px;padding:10px 16px;font-weight:700">Save configuration</button></div></section>';
  modal.style.display="flex";
  const rowsHost=modal.querySelector("#iaAssessmentComponents");
  const updateWeight=()=>{const sum=[...rowsHost.querySelectorAll("[data-weight]")].reduce((a,x)=>a+(Number(x.value)||0),0);modal.querySelector("#iaAssessmentWeightTotal").textContent="Weight: "+sum.toFixed(1)+"%";modal.querySelector("#iaAssessmentWeightTotal").style.color=Math.abs(sum-100)<.001?"#047857":"#b91c1c";};
  rowsHost.addEventListener("input",updateWeight);updateWeight();
  modal.querySelector("#iaAssessmentAddComponent")?.remove();
  const close=()=>modal.style.display="none";modal.querySelector("#iaAssessmentConfigClose").onclick=close;modal.querySelector("#iaAssessmentConfigCancel").onclick=close;
  modal.querySelector("#iaAssessmentConfigSave").onclick=async()=>{
   const components=[...rowsHost.querySelectorAll("[data-component-row]")].map((row,i)=>({key:i===0?"cat1_score":i===1?"cat2_score":i===2?"exam_score":"component_"+(i+1),label:row.querySelector("[data-label]").value.trim()||"Component "+(i+1),max:Number(row.querySelector("[data-max]").value),weight:Number(row.querySelector("[data-weight]").value)}));
   const sum=components.reduce((a,x)=>a+x.weight,0),status=modal.querySelector("#iaAssessmentConfigStatus");
   if(!components.length||components.some(x=>!Number.isFinite(x.max)||x.max<=0||!Number.isFinite(x.weight)||x.weight<0)||Math.abs(sum-100)>.001){status.textContent="Enter valid positive maximums and weights that total exactly 100%.";status.style.color="#b91c1c";return;}
   if(components.length!==3||components.some((x,i)=>x.key!==["cat1_score","cat2_score","exam_score"][i])){status.textContent="This marks-entry screen currently supports CAT 1, CAT 2 and Exam. Additional assessment fields need a matching database marks column before they can be enabled.";status.style.color="#b91c1c";return;}
   const pass=Number(modal.querySelector("#iaAssessmentPass").value);if(!Number.isFinite(pass)||pass<0||pass>100){status.textContent="Pass mark must be between 0 and 100.";status.style.color="#b91c1c";return;}
   const defaults=legacyAssessmentConfig(program,currentAssessmentType()).grades,gradeNames=defaults.map(x=>x.grade),gradeA=Number(modal.querySelector("#iaGradeA").value),gradeB=Number(modal.querySelector("#iaGradeB").value),gradeC=Number(modal.querySelector("#iaGradeC").value);if([gradeA,gradeB,gradeC].some(x=>!Number.isFinite(x)||x<0||x>100)||!(gradeA>gradeB&&gradeB>gradeC)){status.textContent="Grade thresholds must descend: A above B above C, all between 0 and 100.";status.style.color="#b91c1c";return;}const config={components,pass_mark:pass,grades:[{grade:gradeNames[0],min:gradeA},{grade:gradeNames[1],min:gradeB},{grade:gradeNames[2],min:gradeC},{grade:gradeNames[3],min:0}]};
   const button=modal.querySelector("#iaAssessmentConfigSave");button.disabled=true;button.textContent="Saving…";
   try{
    const payload={institution_id:tenant(),program_code:program,unit_name:unit,assessment_type:"full",config:{...config,components:components.map(x=>({...x,enabled:componentIsEnabled(x.key)}))},version:Number(cfg.version||0)+1,updated_by:api.user.id,updated_at:new Date().toISOString()};
    const {error}=await db().from("institution_assessment_configs").upsert(payload,{onConflict:"institution_id,program_code,unit_name,assessment_type"});if(error)throw error;
    activeAssessmentConfig={...config,components:components.map(x=>({...x,enabled:componentIsEnabled(x.key)})),version:payload.version};say("Assessment configuration saved for "+program+" · "+unit+". Existing published results were not changed.");close();renderRows();
   }catch(e){status.textContent="Could not save configuration: "+e.message;status.style.color="#b91c1c";button.disabled=false;button.textContent="Save configuration";}
  };
 }
 function option(el,value,label){const o=document.createElement("option");o.value=String(value??"");o.textContent=String(label??value??"");el.append(o);}
 function fill(id,values,placeholder){const el=$(id);if(!el)return;const old=el.value;el.replaceChildren();option(el,"",placeholder);[...new Set(values.filter(v=>v!==null&&v!==undefined&&String(v).trim()!=="").map(String))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})).forEach(v=>option(el,v,v));if([...el.options].some(o=>o.value===old))el.value=old;}
 async function loadPrograms(){
  if(programsLoading)return;programsLoading=true;
  try{
   // These lookups are intentionally independent. A marks-history or intake
   // RLS/query error must not prevent the academic-year selector from loading.
   const requests=await Promise.allSettled([
    db().from("programs").select("program_code,program_name,status,category,program_type").eq("institution_id",tenant()).order("program_code"),
    db().from("units_catalog").select("program").eq("institution_id",tenant()).eq("status","active").limit(5000),
    db().from("student_marks").select("academic_year").eq("institution_id",tenant()).not("academic_year","is",null).limit(5000),
    db().from("program_intakes").select("intake_year").eq("institution_id",tenant()).not("intake_year","is",null).limit(1000),
    db().from("student_unit_registrations").select("academic_year").eq("institution_id",tenant()).not("academic_year","is",null).limit(5000)
   ]);
   const valueAt=i=>requests[i].status==="fulfilled"&&!requests[i].value.error?requests[i].value.data||[]:[];
   const programRequest=requests[0];
   if(programRequest.status!=="fulfilled"||programRequest.value.error){
    const error=programRequest.status==="rejected"?programRequest.reason:programRequest.value.error;
    throw new Error("Institution programmes could not be loaded: "+(error?.message||"database request failed"));
   }
   requests.forEach((r,i)=>{if(i>0&&(r.status==="rejected"||r.value?.error))console.warn("[Institution marks capture] Optional filter source "+i+" unavailable:",r.status==="rejected"?r.reason?.message:r.value.error.message);});
   // The active tenant programme catalogue is the only source of programme
   // options. Do not merge units_catalog legacy codes: that table can contain
   // retired, imported or unrelated programmes that have no academic setup.
   const programRows=valueAt(0).filter(x=>String(x.status||"active").toLowerCase()==="active"&&x.program_code);
   const programSelect=$("iaMEProgramSelect"),previousProgram=programSelect?.value||"";
   if(programSelect){
    programSelect.replaceChildren();option(programSelect,"","Select programme");
    programRows.sort((a,b)=>String(a.program_name||a.program_code).localeCompare(String(b.program_name||b.program_code)));
    programRows.forEach(x=>option(programSelect,x.program_code,x.program_name||x.program_code));
    if(programRows.some(x=>x.program_code===previousProgram))programSelect.value=previousProgram;
   }
   const years=[...valueAt(2).map(x=>x.academic_year),...valueAt(3).map(x=>x.intake_year),...valueAt(4).map(x=>x.academic_year),new Date().getFullYear()]
    .map(x=>String(x??"").trim()).filter(x=>/^\d{4}$/.test(x));
   const yearValues=[...new Set(years)].sort((a,b)=>Number(b)-Number(a));
   fill("iaMEYearSelect",yearValues,"Select marks year");
   const yearSelect=$("iaMEYearSelect");if(yearSelect&&!yearSelect.value&&yearValues.length)yearSelect.value=yearValues[0];
   // The programme may already be selected in the static HTML when this
   // module boots. Resolve its institutional structure immediately so the
   // academic-period label and options are correct without another click.
   if(programSelect?.value)await loadBlocks();
   else{fill("iaMEBlockSelect",[],"Select academic period");const label=$("me_period_label");if(label)label.textContent="Academic Period";}
   say(programRows.length+" active institutional programme(s) loaded. Academic periods come from each programme's configured structure.");
  }catch(e){say("Marks-entry filters could not be loaded: "+e.message,true);}
  finally{programsLoading=false;}
 }
 async function loadBlocks(){
  marksLoadRequest++;rows=[];page=1;
  const selectedProgram=$("iaMEProgramSelect")?.value||"";
  fill("iaMEBlockSelect",[],"Select academic period");fill("iaMEStudyYearSelect",[],"All years of study");fill("iaMEUnitSelect",[],"Select unit");units=[];academicStructure=null;fill("iaMEIntakeSelect",[],"All intakes");
  if(!selectedProgram)return;
  try{
   // Resolve the institution's configured programme first. The resolver may
   // return its canonical programme when a legacy profile code is used.
   let structurePeriods=[],configuredType="Block",periodError=null;
   if(!window.CampusAcademicStructure)throw new Error("Institutional academic-structure service is not loaded. Refresh the dashboard and check the Academic Structure module.");
   academicStructure=await window.CampusAcademicStructure.resolve(db(),tenant(),selectedProgram,{refresh:true});
   if(academicStructure?.program){
    configuredType=academicStructure.type||configuredType;
    structurePeriods=(academicStructure.periods||[]).map(x=>typeof x==="string"?x:(x?.name||x?.block_name||"")).filter(Boolean);
   }
   if(!academicStructure?.program)throw new Error("No institutional academic structure is configured for "+selectedProgram+". Check the programme in Academic Structure settings.");
   const programResult=await db().from("programs").select("id,structure_type,category,program_type,program_name,program_code").eq("program_code",selectedProgram).eq("institution_id",tenant()).maybeSingle();
   if(programResult.error)throw programResult.error;
   const programRow=programResult.data||academicStructure?.program||null;
   const programId=programRow?.id||null;
   const programCode=programRow?.program_code||selectedProgram;
   // The structure resolver's institution-scoped configuration is authoritative.
   if(!academicStructure?.type&&programRow?.structure_type)configuredType=programRow.structure_type;

   const intakeSelect=$("iaMEIntakeSelect");
   if(intakeSelect){
    let intakeRows=[];
    if(programId){
     const result=await db().from("program_intakes").select("intake_name,intake_year,intake_month,status").eq("institution_id",tenant()).eq("program_id",programId).order("intake_year",{ascending:false});
     if(result.error)throw result.error;
     intakeRows=result.data||[];
    }
    const previous=intakeSelect.value;intakeSelect.replaceChildren();
    const all=document.createElement("option");all.value="all";all.textContent="All intakes";intakeSelect.append(all);
    const monthCode=v=>{const raw=String(v||"").trim().toLowerCase();const names={january:"01",jan:"01",february:"02",feb:"02",march:"03",mar:"03",april:"04",apr:"04",may:"05",june:"06",jun:"06",july:"07",jul:"07",august:"08",aug:"08",september:"09",sep:"09",sept:"09",october:"10",oct:"10",november:"11",nov:"11",december:"12",dec:"12"};return names[raw]||(/^\\d{1,2}$/.test(raw)?raw.padStart(2,"0"):"00");};
    intakeRows.filter(x=>!["inactive","cancelled"].includes(String(x.status||"").toLowerCase())).forEach(x=>{const y=String(x.intake_year||"").trim();if(!y)return;const m=monthCode(x.intake_month);const o=document.createElement("option");o.value=y+"-"+m;const label=String(x.intake_name||x.intake_month||"Intake").trim();o.textContent=new RegExp("(^|\\\\D)"+y+"($|\\\\D)").test(label)?label:label+" "+y;intakeSelect.append(o);});
    intakeSelect.value=[...intakeSelect.options].some(o=>o.value===previous)?previous:"all";
   }

   let configuredRows=[];
   if(programId){
    const canonical=await db().from("program_blocks").select("block_name,block_sequence").eq("program_id",programId).eq("institution_id",tenant()).eq("status","active").order("block_sequence");
    if(!canonical.error)configuredRows=(canonical.data||[]).map(x=>x.block_name).filter(Boolean);
    else periodError=periodError||canonical.error;
   }
   // Only the institution's programme structure determines the period options.
   // Legacy unit-catalogue labels are not allowed to add or replace periods.
   const periodNames=[...new Set(structurePeriods.length?structurePeriods:configuredRows)];
   const type=configuredType||"Block",singular=String(type).toLowerCase();
   const select=$("iaMEBlockSelect");if(select){select.setAttribute("aria-label","Marks entry "+singular);select.setAttribute("data-academic-structure",type);}
   const periodLabel=$("me_period_label");if(periodLabel)periodLabel.textContent=type;
   fill("iaMEBlockSelect",periodNames,"Select "+singular);
   let catalogueRows=[];
   try{
    const catalogue=await db().from("units_catalog").select("year").eq("program",programCode).eq("institution_id",tenant()).eq("status","active").limit(5000);
    if(catalogue.error)console.warn("[Institution marks capture] Unit catalogue unavailable while loading study years:",catalogue.error.message);
    else catalogueRows=catalogue.data||[];
   }catch(catalogueError){console.warn("[Institution marks capture] Study-year lookup failed:",catalogueError?.message||catalogueError);}
   const studyYears=[...new Set(catalogueRows.map(x=>Number(x.year)).filter(x=>Number.isInteger(x)&&x>0))].sort((a,b)=>a-b);
   fill("iaMEStudyYearSelect",studyYears.map(String),"All years of study");
   if(!periodNames.length)throw new Error(periodError?.message||"No active academic periods were returned for "+selectedProgram+". Check the programme's configured academic structure.");
   say(periodNames.length+" academic period(s) loaded for "+selectedProgram+". Choose a "+singular+", unit and academic year.");
  }catch(e){say("Academic periods could not be loaded: "+e.message,true);}
 }
 async function loadUnits(){
  marksLoadRequest++;rows=[];page=1;
  const program=$("iaMEProgramSelect")?.value||"",block=$("iaMEBlockSelect")?.value||"",studyYear=$("iaMEStudyYearSelect")?.value||"";
  fill("iaMEUnitSelect",[],"Select unit");units=[];
  if(!program||!block)return;
  try{
   const {data:directProgram,error:programError}=await db().from("programs").select("id,category,program_type,program_name,program_code").eq("program_code",program).eq("institution_id",tenant()).maybeSingle();if(programError)throw programError;
   const programRow=directProgram||academicStructure?.program||null,programCode=programRow?.program_code||program;
   let mappedIds=[];
   if(programRow?.id){const mapped=await db().from("program_courses").select("unit_catalog_id,block_name").eq("program_id",programRow.id).not("unit_catalog_id","is",null);if(mapped.error)throw mapped.error;mappedIds=(mapped.data||[]).filter(x=>!x.block_name||x.block_name===block).map(x=>x.unit_catalog_id).filter(Boolean);// A mapping can use a legacy block label. Do not hide valid catalogue units merely because its block_name differs from the selected label.
   if((mapped.data||[]).length&&!mappedIds.length)console.warn("[Institution marks capture] No exact program-course block mapping; using institution unit catalogue.");}
   let query=db().from("units_catalog").select("id,unit_code,unit_name,assessment_type,program,block,year").eq("program",programCode).eq("block",block).eq("status","active").eq("institution_id",tenant()).order("unit_name",{ascending:true}).limit(1000);
   if(studyYear)query=query.eq("year",Number(studyYear));
   if(mappedIds.length)query=query.in("id",mappedIds);
   const {data,error}=await query;if(error)throw error;units=data||[];
   const el=$("iaMEUnitSelect");el.replaceChildren();option(el,"","Select unit");units.forEach(u=>{const o=document.createElement("option");o.value=u.unit_name;o.textContent=(u.unit_code?u.unit_code+" · ":"")+u.unit_name;o.dataset.code=u.unit_code||"";o.dataset.assessment=u.assessment_type||"full";el.append(o);});if(units.length===1){el.value=units[0].unit_name;syncAssessmentType();await loadStudents();}else syncAssessmentType();
  }catch(e){say("Units could not be loaded: "+e.message,true);}
 }
 function syncAssessmentType(){const unit=units.find(u=>u.unit_name===($("iaMEUnitSelect")?.value||""));const el=$("iaMEAssessmentType");if(!el)return;if(unit?.assessment_type&&[...el.options].some(o=>o.value===unit.assessment_type)){el.value=unit.assessment_type;el.disabled=true;}else el.disabled=false;}
 function profileIndex(profiles){const m=new Map();profiles.forEach(p=>[p.user_id,p.student_uuid,p.student_id,p.admission_number].filter(Boolean).forEach(k=>m.set(String(k),p)));return m;}
 async function loadStudents(){
  await loadAssessmentConfig();
  const requestId=++marksLoadRequest;
  const program=$("iaMEProgramSelect")?.value||"",block=$("iaMEBlockSelect")?.value||"",unit=$("iaMEUnitSelect")?.value||"",year=$("iaMEYearSelect")?.value||"";
  if(!program||!block||!unit||!year){rows=[];renderRows();say("Select programme, academic period, unit and academic year first.",true);return;}
  marksLoading=true;rows=[];page=1;
  const dynamic=$("marksEntryDynamicContent"),placeholder=$("marksEntryPlaceholder"),host=$("me_marks_container");
  if(dynamic)dynamic.style.display="block";if(placeholder)placeholder.style.display="none";
  if(host)host.innerHTML='<div style="padding:42px 20px;text-align:center;color:#64748b"><i class="fas fa-spinner fa-spin" style="font-size:28px"></i><h3>Loading marks entry</h3><p>Retrieving registered learners and saved marks for '+esc(unit)+'…</p></div>';
  say("Loading approved registrations and existing marks…");
  try{
   const registrationResult=await db().from("student_unit_registrations").select("*").eq("institution_id",tenant()).eq("program",program).eq("block",block).eq("academic_year",Number(year)).eq("status","approved").limit(5000);
   // If the academic-management entitlement hides registrations, retain a safe
   // marks-only fallback so existing institution marks can still be reviewed.
   if(registrationResult.error)throw new Error("Approved registrations could not be retrieved. Check the institution's Academic Management access and registration permissions. "+registrationResult.error.message);
   const registrations=registrationResult.data||[];
   if(registrations.length===5000)throw new Error("The registration result reached the 5,000-row safety limit. Narrow the selection by programme, period or intake before loading marks.");
   const selectedUnit=units.find(u=>u.unit_name===unit)||{};
   const targetCode=String(selectedUnit.unit_code||"").trim();
   const normalizeUnit=value=>String(value||"").normalize("NFKC").trim().replace(/\\s+/g," ").toLocaleLowerCase();
   const normalizedCode=value=>String(value||"").normalize("NFKC").trim().replace(/\\s+/g," ").toUpperCase();
   const matching=registrations.filter(r=>{
    const registrationCode=normalizedCode(r.unit_code),registrationName=normalizeUnit(r.unit_name);
    return targetCode?(registrationCode===normalizedCode(targetCode)||(!registrationCode&&registrationName===normalizeUnit(unit))):registrationName===normalizeUnit(unit);
   });
   const studentIds=[...new Set(matching.map(r=>r.student_id).filter(Boolean).map(String))];
   let profiles=[];
   const profileAdmissions=[...new Set(matching.map(r=>String(r.admission_number||"").trim()).filter(Boolean))];
   const profileLookups=[];
   for(let i=0;i<studentIds.length;i+=150){
    const batch=studentIds.slice(i,i+150);
    profileLookups.push(
     db().from("consolidated_user_profiles_table").select("user_id,student_id,student_uuid,admission_number,full_name,program,institution_id,intake_year,intake_month").eq("institution_id",tenant()).in("user_id",batch).limit(1000),
     db().from("consolidated_user_profiles_table").select("user_id,student_id,student_uuid,admission_number,full_name,program,institution_id,intake_year,intake_month").eq("institution_id",tenant()).in("student_uuid",batch).limit(1000),
     db().from("consolidated_user_profiles_table").select("user_id,student_id,student_uuid,admission_number,full_name,program,institution_id,intake_year,intake_month").eq("institution_id",tenant()).in("student_id",batch).limit(1000)
    );
   }
   for(let i=0;i<profileAdmissions.length;i+=150){
    const batch=profileAdmissions.slice(i,i+150);
    profileLookups.push(
     db().from("consolidated_user_profiles_table").select("user_id,student_id,student_uuid,admission_number,full_name,program,institution_id,intake_year,intake_month").eq("institution_id",tenant()).in("admission_number",batch).limit(1000)
    );
   }
   const lookupResults=await Promise.all(profileLookups);
   const failed=lookupResults.find(result=>result.error);
   if(failed)throw new Error("Student profile lookup failed for approved registrations. No marks were loaded to avoid silently omitting learners. "+failed.error.message);
   const uniqueProfiles=new Map();
   lookupResults.flatMap(result=>result.data||[]).forEach(profile=>uniqueProfiles.set(profile.user_id||profile.student_uuid||profile.student_id||profile.admission_number,profile));
   profiles=[...uniqueProfiles.values()];
   if(requestId!==marksLoadRequest)return;
   const intakeChoice=$("iaMEIntakeSelect")?.value||"all";
    const intakeMatches=p=>{if(intakeChoice==="all")return true;const [wantedYear,wantedMonth]=intakeChoice.split("-");const y=String(p?.intake_year||"").match(/(?:19|20)\\d{2}/)?.[0]||String(p?.intake_year||"");if(y!==wantedYear)return false;if(wantedMonth==="00")return true;const raw=String(p?.intake_month||"").trim().toLowerCase();const aliases={jan:"01",january:"01",feb:"02",february:"02",mar:"03",march:"03",apr:"04",april:"04",may:"05",jun:"06",june:"06",jul:"07",july:"07",aug:"08",august:"08",sep:"09",sept:"09",september:"09",oct:"10",october:"10",nov:"11",november:"11",dec:"12",december:"12"};const month=aliases[raw]||(/^\\d{1,2}$/.test(raw)?raw.padStart(2,"0"):"");return month===wantedMonth;};
    const intakeStudentIds=new Set(profiles.filter(intakeMatches).flatMap(p=>[p.user_id,p.student_id,p.admission_number].filter(Boolean).map(String)));
    const filteredMatching=matching.filter(reg=>intakeChoice==="all"||intakeStudentIds.has(String(reg.student_id)));
    const byKey=profileIndex(profiles);
   const missingProfileCount=filteredMatching.filter(reg=>!byKey.has(String(reg.student_id))).length;
   const missingIdentityCount=filteredMatching.filter(reg=>{const p=byKey.get(String(reg.student_id))||{};return !String(reg.admission_number||p.admission_number||p.student_id||"").trim();}).length;
   const {data:marks,error:markError}=await db().from("student_marks").select("id,student_id,admission_number,student_name,program,block,subject_name,academic_year,assessment_type,assessment_config_snapshot,cat1_score,cat2_score,exam_score,final_score,grade,final_grade,approval_status,published,retake_status,retake_score,created_at").eq("institution_id",tenant()).eq("program",program).eq("block",block).eq("subject_name",unit).eq("academic_year",Number(year)).order("created_at",{ascending:true}).limit(5000);
   if(markError)throw markError;
   const {data:retakes,error:retakeError}=await db().from("student_retakes").select("admission_number,subject_name,attempt_number,exam_score,total_score,grade,status,remarks,created_at").eq("institution_id",tenant()).eq("program",program).eq("block",block).eq("subject_name",unit).eq("academic_year",String(year)).order("attempt_number",{ascending:true});
   if(retakeError)throw retakeError;
   retakesByAdmission=new Map();(retakes||[]).forEach(x=>{const key=String(x.admission_number||"");if(!retakesByAdmission.has(key))retakesByAdmission.set(key,[]);retakesByAdmission.get(key).push(x);});
   if(requestId!==marksLoadRequest)return;
   const byMarkKey=new Map();(marks||[]).forEach(m=>[m.student_id,m.admission_number].filter(Boolean).forEach(k=>byMarkKey.set(String(k),m)));
   const built=filteredMatching.map(reg=>{
    const p=byKey.get(String(reg.student_id))||{};
    const admission=String(reg.admission_number||p.admission_number||p.student_id||"").trim();
    if(!admission)return null;
    const existing=byMarkKey.get(admission)||byMarkKey.get(String(reg.student_id))||null;
    return {id:existing?.id||null,student_id:existing?.student_id||reg.student_id,admission_number:existing?.admission_number||admission,student_name:existing?.student_name||p.full_name||reg.student_name||"Student",program,block,subject_name:unit,academic_year:Number(year),registration_status:"approved",historical:false,profile_missing:!byKey.has(String(reg.student_id)),assessment_type:existing?.assessment_type||$("iaMEAssessmentType")?.value||"full",assessment_config_snapshot:existing?.assessment_config_snapshot||null,cat1_score:existing?.cat1_score??0,cat2_score:existing?.cat2_score??0,exam_score:existing?.exam_score??0,final_score:existing?.final_score??0,has_score:!!existing&&existing.final_score!==null&&existing.final_score!==undefined&&existing.final_score!=="",grade:existing?.grade||"",retake_status:existing?.retake_status||"",retake_score:existing?.retake_score??null,retake_count:existing?.retake_count??0,retake_date:existing?.retake_date||null,final_grade:existing?.final_grade||"",final_status:existing?.final_status||"",approval_status:existing?.approval_status||"draft",published:existing?.published===true};
   }).filter(Boolean);
   rows=built;
   const present=new Set(rows.flatMap(r=>[r.student_id,r.admission_number].filter(Boolean).map(String)));
   // Preserve legacy marks for review, but never mix unregistered records into
   // the editable approved-registration cohort.
   (marks||[]).forEach(m=>{
    const keys=[m.student_id,m.admission_number].filter(Boolean).map(String);
    if(!keys.some(k=>present.has(k))){
     rows.push({...m,student_name:m.student_name||"Student",registration_status:"historical",historical:true,profile_missing:false});
     keys.forEach(k=>present.add(k));
    }
   });
   if(requestId!==marksLoadRequest)return;
   renderRows();
   refreshAssignmentHistory().catch(e=>console.warn("[Institution lecturer assignments]",e.message));
   say(filteredMatching.length+" approved registration(s) matched this unit; "+rows.filter(r=>r.historical).length+" historical row(s) included and editable. Published rows can also be edited; saving changed results returns them to approval."+(missingProfileCount?" "+missingProfileCount+" profile(s) could not be matched; registration identity was retained.":"")+(missingIdentityCount?" "+missingIdentityCount+" registration(s) have no usable admission identity and were excluded.":""));
  }catch(e){if(requestId!==marksLoadRequest)return;console.error("[Institution marks capture]",e);say("Marks could not be loaded: "+e.message,true);const host=$("me_marks_container");if(host)host.innerHTML='<div style="padding:32px;text-align:center;color:#991b1b"><i class="fas fa-triangle-exclamation" style="font-size:30px"></i><h3>Unable to load marks</h3><p>'+esc(e.message)+'</p><button type="button" onclick="loadMarksEntry()" style="padding:9px 16px;background:#4C1D95;color:#fff;border:0;border-radius:7px">Retry</button></div>';const dynamic=$("marksEntryDynamicContent");if(dynamic)dynamic.style.display="block";const placeholder=$("marksEntryPlaceholder");if(placeholder)placeholder.style.display="none";}
  finally{if(requestId===marksLoadRequest)marksLoading=false;}
 }
 function renderRows(){
  const host=$("me_marks_container"),save=$( "iaMESaveCapture");if(!host)return;
  const dynamic=$("marksEntryDynamicContent"),placeholder=$("marksEntryPlaceholder");
  const hasSelection=!!($("iaMEProgramSelect")?.value&&$("iaMEBlockSelect")?.value&&$("iaMEUnitSelect")?.value&&$("iaMEYearSelect")?.value);if(dynamic)dynamic.style.display=hasSelection?"block":"none";if(placeholder)placeholder.style.display=hasSelection?"none":"block";
  const program=$( "iaMEProgramSelect")?.value||"",effectiveType=currentAssessmentType(),unit=$( "iaMEUnitSelect")?.value||"";
  const nursing=!isTVET(program),cfg=activeAssessmentConfig||legacyAssessmentConfig(program),examMax=Number(cfg.components?.find(x=>x.key==="exam_score")?.max??(nursing?70:100)),cat1Max=Number(cfg.components?.find(x=>x.key==="cat1_score")?.max??30),cat2Max=Number(cfg.components?.find(x=>x.key==="cat2_score")?.max??30);
  const showCat1=meColumnPrefs.cat1!==false,showCat2=meColumnPrefs.cat2!==false,showExam=meColumnPrefs.exam!==false;
  const q=($( "meMarksSearch")?.value||"").trim().toLowerCase();
  const filtered=rows.map((r,index)=>({r,index})).filter(({r})=>!q||[r.student_name,r.admission_number].some(v=>String(v??"").toLowerCase().includes(q)));
  const totalPages=Math.max(1,Math.ceil(filtered.length/pageSize));page=Math.min(page,totalPages);
  const info=$( "meMarksPageInfo");if(info)info.textContent="Page "+page+" of "+totalPages+" · "+filtered.length+" students";
  const prev=$( "meMarksPrevPage"),next=$( "meMarksNextPage");if(prev)prev.disabled=page<=1;if(next)next.disabled=page>=totalPages;
  // Roster metrics describe the selected unit cohort, not only learners who already have marks.
  const cohort=rows.filter(r=>!r.historical&&r.registration_status==="approved");
  const published=cohort.filter(r=>r.published).length;
  // A persisted mark row or a locally edited row is a scored attempt; a new untouched
  // registration has no result yet. This preserves genuine zero scores.
  const scored=cohort.filter(r=>r.has_score===true||r.dirty===true);
  const effectiveScore=r=>{const attempts=retakesByAdmission.get(String(r.admission_number||""))||[];const latest=attempts[attempts.length-1];if(latest&&Number.isFinite(Number(latest.total_score)))return Number(latest.total_score);return Number(r.final_score);};
  const average=scored.length?scored.reduce((a,r)=>a+effectiveScore(r),0)/scored.length:null;
  const passed=scored.filter(r=>effectiveScore(r)>=passThreshold(program)).length;
  const stats={"me_total_students":cohort.length,"me_total_subjects":units.length,"me_pass_rate":scored.length?Math.round(passed/scored.length*100)+"%":"—","me_class_avg":average===null?"—":average.toFixed(1)+"%","me_at_risk":scored.filter(r=>effectiveScore(r)<passThreshold(program)).length,"me_published_count":published};
  Object.entries(stats).forEach(([id,value])=>{const el=$(id);if(el)el.textContent=String(value);});
  const selected=$("selectedProgramName");if(selected)selected.textContent=program||"None selected";
  const typeLabel=$("selectedProgramType");if(typeLabel)typeLabel.textContent=program?(nursing?"Nursing programme":"TVET programme"):"None selected";
  const label=$("autoAssessmentTypeLabel");if(label)label.textContent=effectiveType.replace(/_/g," ").toUpperCase();
  const unitLabel=$("me_column_subject_name");if(unitLabel)unitLabel.textContent=unit||"Current Unit";
  if(!rows.length){host.innerHTML='<div style="text-align:center;padding:42px 20px;color:#64748b"><i class="fas fa-users-slash" style="font-size:36px"></i><h3>No students found for this unit yet</h3><p>Add learners manually to this unit, or review the unit registrations.</p><div style="display:flex;justify-content:center;gap:9px;flex-wrap:wrap;margin-top:16px"><button type="button" onclick="openMarksStudentManager()" style="padding:10px 16px;background:#0f766e;color:#fff;border:0;border-radius:8px;font-weight:700;cursor:pointer"><i class="fas fa-users-cog"></i> Manage Students</button><button type="button" onclick="openUnitColumnSettings()" style="padding:10px 16px;background:#4C1D95;color:#fff;border:0;border-radius:8px;font-weight:700;cursor:pointer"><i class="fas fa-columns"></i> Manage Columns</button></div></div>';if(save)save.disabled=true;return;}
  let html='<div id="meMarksStatus" role="status" style="padding:9px 12px;margin-bottom:12px;border-radius:7px;background:#f0fdf4;color:#16634a;font-size:12px">' + esc(lastNotice) + '</div><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px"><div><h3 style="margin:0;color:#0f172a">'+esc(unit)+'</h3><small style="color:#64748b">'+esc(program)+' · '+esc($( "iaMEBlockSelect")?.value||"")+' · '+esc($( "iaMEYearSelect")?.value||"")+' · '+rows.length+' students</small></div><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input id="meMarksSearch" type="search" placeholder="Search learner or admission…" style="padding:9px 12px;border:1px solid #cbd5e1;border-radius:7px;min-width:190px"><button type="button" onclick="openAssessmentConfig()" style="padding:9px 14px;background:#1d4ed8;color:#fff;border:0;border-radius:7px;font-weight:700;cursor:pointer">Assessment settings</button><button type="button" onclick="openMarksStudentManager()" style="padding:9px 14px;background:#0f766e;color:#fff;border:0;border-radius:7px;font-weight:700;cursor:pointer"><i class="fas fa-users-cog"></i> Manage Students</button><button type="button" onclick="openUnitColumnSettings()" style="padding:9px 14px;background:#4C1D95;color:#fff;border:0;border-radius:7px;font-weight:700;cursor:pointer"><i class="fas fa-columns"></i> Manage Columns</button><button type="button" onclick="saveMarksEntry()" style="padding:9px 16px;background:#059669;color:#fff;border:0;border-radius:7px;font-weight:600;cursor:pointer">Save All Marks</button><button type="button" onclick="exportMarksEntry()" style="padding:9px 16px;background:#4C1D95;color:#fff;border:0;border-radius:7px;cursor:pointer">Export CSV</button><button type="button" onclick="loadMarksEntry()" style="padding:9px 16px;background:#64748b;color:#fff;border:0;border-radius:7px;cursor:pointer">Refresh</button></div></div>';
  html+='<div style="overflow-x:auto"><table id="me_marks_table" style="width:100%;border-collapse:collapse;font-size:13px;min-width:760px"><thead><tr style="background:linear-gradient(135deg,#667eea,#764ba2);color:#fff"><th style="padding:10px">#</th><th style="padding:10px;text-align:left">Admission</th><th style="padding:10px;text-align:left">Student name</th>';
  if(showCat1)html+='<th style="padding:10px">CAT 1 (0–'+cat1Max+' )</th>';if(showCat2)html+='<th style="padding:10px">CAT 2 (0–'+cat2Max+' )</th>';if(showExam)html+='<th style="padding:10px">Exam (0–'+examMax+')</th>';
  html+='<th style="padding:10px">Total %</th><th style="padding:10px">Grade</th><th style="padding:10px">Points</th><th style="padding:10px">Result</th><th style="padding:10px">Retake</th><th style="padding:10px">Workflow</th></tr></thead><tbody>';
  filtered.slice((page-1)*pageSize,page*pageSize).forEach(({r,index},i)=>{
   const attempts=retakesByAdmission.get(String(r.admission_number||""))||[],latestRetake=attempts[attempts.length-1],score=latestRetake&&Number.isFinite(Number(latestRetake.total_score))?Number(latestRetake.total_score):(Number(r.final_score)||0),passed=score>=passThreshold(program)&&score>0,status=score<=0?"pending":passed?"pass":"fail",grade=gradeFor(score,program),points=grade==="A"?4:grade==="B"?3:grade==="C"?2:0,rating=grade==="A"?(nursing?"Distinction":"Mastery"):grade==="B"?(nursing?"Credit":"Proficient"):grade==="C"?(nursing?"Pass":"Competent"):(nursing?"Fail":"Not yet competent");
   const lock=false,cell='padding:8px;text-align:center;border-bottom:1px solid #e5e7eb';
   html+='<tr data-index="'+index+'" data-result-status="'+status+'" style="background:'+(status==="pass"?"#dcfce7":status==="fail"?"#fef9c3":"#fff")+'"><td style="'+cell+'">'+(i+1+(page-1)*pageSize)+'</td><td style="'+cell+';text-align:left">'+esc(r.admission_number)+'</td><td style="'+cell+';text-align:left">'+esc(r.student_name)+'</td>';
   const input=(key,max)=>'<input type="number" min="0" max="'+max+'" step="0.5" data-score="'+key+'" value="'+esc(r[key]??0)+'" '+(lock?"disabled":"")+' style="width:68px;padding:6px;border:1px solid #cbd5e1;border-radius:6px;text-align:center" />';
   if(showCat1)html+='<td style="'+cell+'">'+input("cat1_score",cat1Max)+'</td>';if(showCat2)html+='<td style="'+cell+'">'+input("cat2_score",cat2Max)+'</td>';if(showExam)html+='<td style="'+cell+'">'+input("exam_score",examMax)+'</td>';
   const retakePassed=latestRetake&&String(latestRetake.status||"").toUpperCase()==="PASS";const retakeCell=latestRetake?esc("Attempt "+attempts.length+" · "+String(latestRetake.status||"Recorded")+" · "+Number(latestRetake.total_score||0).toFixed(1)+"%"):(status==="fail"?'<button type="button" data-init-retake="'+index+'" style="padding:6px 10px;border:0;border-radius:7px;background:#b45309;color:#fff;font-weight:700;cursor:pointer">'+(attempts.length?"Retake again":"Retake")+"</button>":(attempts.length?esc("Attempt "+attempts.length+" · "+(latestRetake.status||"Recorded")):"—"));
   html+='<td data-final style="'+cell+';font-weight:700">'+(score>0?score.toFixed(1):"—")+'</td><td data-grade style="'+cell+';font-weight:700">'+(score>0?grade:"—")+'</td><td data-points style="'+cell+'">'+(score>0?points.toFixed(1):"—")+'</td><td data-rating style="'+cell+'">'+(score>0?rating.toUpperCase():"PENDING")+'</td><td style="'+cell+'">'+retakeCell+'</td><td style="'+cell+'">'+(r.published?'<span style="color:#047857;font-weight:700">Published · edit reopens approval</span>':r.historical?'<span style="color:#92400e;font-weight:700">Historical · editable</span>':esc(r.approval_status||"Draft"))+'</td></tr>';
  });
  html+='</tbody></table></div><div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:12px;flex-wrap:wrap"><span id="meMarksPageInfo" style="font-size:12px;color:#64748b"></span><div><button id="meMarksPrevPage" type="button" style="padding:7px 12px;border:1px solid #cbd5e1;border-radius:6px;background:#fff">Previous</button> <button id="meMarksNextPage" type="button" style="padding:7px 12px;border:1px solid #cbd5e1;border-radius:6px;background:#fff">Next</button></div></div><div style="margin-top:10px;color:#64748b;font-size:12px">Green = pass · Yellow = below pass mark · Published marks can be edited. Saving changes automatically approves the revised marks and returns them to unpublished status until republished.</div>';
  host.innerHTML=html;
  host.querySelectorAll("[data-score]").forEach(input=>input.addEventListener("input",()=>updatePreview(Number(input.closest("tr").dataset.index))));
  if(save)save.disabled=!rows.some(r=>r.dirty===true);
  const compat=$("iaMEEditorRows")?.closest(".ia-parity-tenant-controls");if(compat)compat.hidden=true;
 }
 async function initiateInstitutionRetake(index){
  const r=rows[index];if(!r)return;
  const score=Number(r.final_score)||0;
  const prior=retakesByAdmission.get(String(r.admission_number||""))||[];const latest=prior[prior.length-1];
  if(latest&&String(latest.status||"").toUpperCase()==="PASS"){say("This learner has already passed the latest retake. A further attempt is not available.",true);return;}
  if(score<=0||score>=passThreshold(r.program)){say("Retakes are available only for students with a recorded failing result.",true);return;}
  const attemptNumber=prior.length+1;
  const form=await formInPage({title:"Record supplementary / retake examination",message:r.student_name+" · "+r.admission_number+" · Attempt #"+attemptNumber,submitLabel:"Record retake",fields:[{name:"score",label:"Examination score (0–100)",type:"number",min:0,max:100,step:0.5,required:true},{name:"remarks",label:"Remarks (optional)",type:"text",value:"Retake attempt #"+attemptNumber}]});
  if(!form)return;
  const examScore=Number(form.score),total=calculate(0,0,examScore,"exam_only",r.program),grade=gradeFor(total,r.program);
  const remarks=String(form.remarks||"");
  const payload={admission_number:r.admission_number,student_name:r.student_name,block:r.block,subject_name:r.subject_name,program:r.program,academic_year:String(r.academic_year),attempt_number:attemptNumber,exam_score:examScore,total_score:total,grade,status:total>=passThreshold(r.program)?"PASS":"FAIL",remarks,institution_id:tenant(),created_at:new Date().toISOString(),updated_at:new Date().toISOString()};
  try{
   const {data,error}=await db().from("student_retakes").insert(payload).select("id,admission_number,attempt_number,exam_score,total_score,grade,status,remarks,created_at").single();
   if(error)throw error;
   if(!retakesByAdmission.has(String(r.admission_number)))retakesByAdmission.set(String(r.admission_number),[]);
   retakesByAdmission.get(String(r.admission_number)).push(data);
   say("Retake attempt #"+attemptNumber+" recorded for "+r.student_name+". Result: "+payload.status+".");
   renderRows();
  }catch(e){console.error("[Institution retake]",e);say("Retake could not be recorded: "+e.message,true);}
 }
 window.initiateInstitutionRetake=initiateInstitutionRetake;window.openAssessmentConfig=openAssessmentConfig;
 function updatePreview(index){
  const row=rows[index],tr=$("me_marks_container")?.querySelector('tr[data-index="'+index+'"]');if(!row||!tr)return;
  const vals={};let invalid=null;tr.querySelectorAll("[data-score]").forEach(input=>{const value=input.value.trim()===""?0:Number(input.value),max=Number(input.max)||100;vals[input.dataset.score]=value;if(!Number.isFinite(value)||value<0||value>max)invalid="Enter a score between 0 and "+max+" for "+input.dataset.score.replace("_score","").toUpperCase()+".";});
  if(invalid){const status=$("meMarksStatus");if(status){status.textContent=invalid;status.style.color="#b91c1c";}return;}
  const type=row.assessment_type||currentAssessmentType(),previousConfig=activeAssessmentConfig;if(row.assessment_config_snapshot)activeAssessmentConfig=row.assessment_config_snapshot;let total,grade;try{total=assessmentTotal(vals.cat1_score??row.cat1_score,vals.cat2_score??row.cat2_score,vals.exam_score??row.exam_score,type,row.program);grade=gradeFor(total,row.program);}catch(e){activeAssessmentConfig=previousConfig;const status=$("meMarksStatus");if(status){status.textContent=e.message;status.style.color="#b91c1c";}return;}activeAssessmentConfig=previousConfig;
  row.cat1_score=vals.cat1_score??row.cat1_score;row.cat2_score=vals.cat2_score??row.cat2_score;row.exam_score=vals.exam_score??row.exam_score;row.assessment_type=type;row.final_score=total;row.grade=grade;row.dirty=true;
  const previewGrade=row.grade,points=previewGrade==="A"?4:previewGrade==="B"?3:previewGrade==="C"?2:0,nursing=!isTVET(row.program),passed=total>=passThreshold(row.program)&&total>0;
  const rating=previewGrade==="A"?(nursing?"DISTINCTION":"MASTERY"):previewGrade==="B"?(nursing?"CREDIT":"PROFICIENT"):previewGrade==="C"?(nursing?"PASS":"COMPETENT"):(nursing?"FAIL":"NOT YET COMPETENT");
  tr.querySelector("[data-final]").textContent=total>0?total.toFixed(1):"—";tr.querySelector("[data-grade]").textContent=total>0?previewGrade:"—";tr.querySelector("[data-points]").textContent=total>0?points.toFixed(1):"—";tr.querySelector("[data-rating]").textContent=total>0?rating:"PENDING";
  tr.dataset.resultStatus=total<=0?"pending":passed?"pass":"fail";tr.style.background=total<=0?"#fff":passed?"#dcfce7":"#fef9c3";
 }
 function exportCaptureCsv(){if(!rows.length){say("Load students before exporting marks.",true);return;}const cols=["student_name","admission_number","program","block","subject_name","academic_year","assessment_type","cat1_score","cat2_score","exam_score","final_score","grade","retake_status","retake_score","final_grade","final_status","approval_status","published"];const csv=[cols.join(","),...rows.map(r=>cols.map(k=>'"'+String(r[k]??"").replace(/"/g,'""')+'"').join(","))].join("\n");const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="Institution_Marks_Capture.csv";a.click();URL.revokeObjectURL(url);}
 async function saveMarks(){
  if(saving)return;const invalidInput=[...document.querySelectorAll("#me_marks_container [data-score]")].find(input=>{const value=input.value.trim()===""?0:Number(input.value),max=Number(input.max)||100;return !Number.isFinite(value)||value<0||value>max;});if(invalidInput){invalidInput.focus();say("Correct the invalid "+invalidInput.dataset.score.replace("_score","").toUpperCase()+" score before saving. Allowed range: 0–"+invalidInput.max+".",true);return;}const editable=rows.filter(r=>r.dirty===true);if(!editable.length){say("No changed marks to save. Enter or change a score first.",true);return;}
  if(!await confirmInPage("Save and approve "+editable.length+" changed mark record(s)? Previously published results will be unpublished until the revised marks are republished.","Save and approve marks","Save and approve"))return;
  saving=true;const button=$("iaMESaveCapture");const originalButtonHtml=button?.innerHTML;if(button)button.disabled=true;const type=currentAssessmentType();const now=new Date().toISOString();
  $("iaMEAssessmentType")?.value||"full";let saved=0,errors=[];
  try{
   for(let i=0;i<editable.length;i+=8){
    const batch=editable.slice(i,i+8);
    const outcomes=await Promise.all(batch.map(async r=>{
     const rowType=r.assessment_type||type;const previousConfig=activeAssessmentConfig;if(r.assessment_config_snapshot)activeAssessmentConfig=r.assessment_config_snapshot;
     let total,grade;try{total=assessmentTotal(r.cat1_score,r.cat2_score,r.exam_score,rowType,r.program);grade=gradeFor(total,r.program);}catch(e){activeAssessmentConfig=previousConfig;errors.push(r.admission_number+": "+e.message);return false;}activeAssessmentConfig=previousConfig;
     const retakeStatus=String(r.retake_status||"").trim().toLowerCase(),retakeScore=r.retake_score===null||r.retake_score===undefined||r.retake_score===""?null:Number(r.retake_score),passedRetake=["pass","passed","competent","competent/pass"].includes(retakeStatus);
     const patch={student_name:r.student_name,program:r.program,block:r.block,subject_name:r.subject_name,academic_year:r.academic_year,assessment_type:rowType,assessment_config_snapshot:snapshotForCurrentColumns(r.assessment_config_snapshot||legacyAssessmentConfig(r.program,rowType)),cat1_score:Number(r.cat1_score)||0,cat2_score:Number(r.cat2_score)||0,exam_score:Number(r.exam_score)||0,final_score:total,grade,retake_status:retakeStatus||null,retake_score:retakeScore,final_grade:passedRetake&&retakeScore!==null?gradeFor(retakeScore,r.program):(r.final_grade||grade),approval_status:"approved",approved_by:api.user.id,approved_at:now,rejection_reason:null,published:false,published_at:null,published_by:null,updated_at:now};
     try{
      let result;
      if(r.id)result=await db().from("student_marks").update(patch).eq("id",r.id).eq("institution_id",tenant()).select("id").maybeSingle();
      else result=await db().from("student_marks").insert({...patch,student_id:r.student_id,admission_number:r.admission_number,institution_id:tenant(),created_at:now}).select("id").single();
      if(result.error)throw result.error;if(!result.data?.id)throw new Error("The mark row was not updated.");r.id=result.data.id;r.final_score=total;r.has_score=true;r.grade=grade;r.approval_status="approved";r.approved_by=api.user.id;r.approved_at=now;r.published=false;r.historical=false;r.dirty=false;return true;
     }catch(e){errors.push(r.admission_number+": "+e.message);return false;}
    }));
    saved+=outcomes.filter(Boolean).length;
   }
   try{await db().rpc("log_marks_security_event",{p_action:"institution_admin_marks_entry_approved",p_target_table:"student_marks",p_target_id:null,p_description:"Institution administrator entered and approved marks",p_status:errors.length?"partial":"success",p_details:{institution_id:tenant(),program:$("iaMEProgramSelect")?.value,block:$("iaMEBlockSelect")?.value,unit:$("iaMEUnitSelect")?.value,academic_year:$("iaMEYearSelect")?.value,saved,failed:errors.length}});}catch(e){console.warn("[Institution marks capture] Audit failed:",e.message);}
   say(errors.length?"Saved "+saved+" marks; "+errors.length+" failed. First error: "+errors[0]:"Successfully saved and approved "+saved+" marks. They remain unpublished until results are published.",!!errors.length);
   if(errors.length){renderRows();}else{if(window.InstitutionAdminResults?.refresh)await window.InstitutionAdminResults.refresh();await loadStudents();}
  }finally{saving=false;if(button){button.disabled=!rows.some(r=>r.dirty===true);button.innerHTML='<i class="fa-solid fa-floppy-disk"></i> Save and approve marks';}}
 }

 const ME_COLUMNS=[
  {id:"sno",label:"#",required:true,match:t=>t.trim()==="#"||/^(s\.?no\.?|#)$/i.test(t.trim())},
  {id:"admission",label:"Admission",required:true,match:t=>/admission/i.test(t)},
  {id:"name",label:"Name",required:true,match:t=>/student|name/i.test(t)},
  {id:"cat1",label:"CAT 1",match:t=>/cat\s*1|cat1/i.test(t)},
  {id:"cat2",label:"CAT 2",match:t=>/cat\s*2|cat2/i.test(t)},
  {id:"exam",label:"Exam",match:t=>/exam/i.test(t)},
  {id:"total",label:"Total",match:t=>/total/i.test(t)},
  {id:"grade",label:"Grade",match:t=>/grade/i.test(t)},
  {id:"points",label:"Points",match:t=>/points/i.test(t)},
  {id:"rating",label:"Rating",match:t=>/rating|result/i.test(t)},
  {id:"retake",label:"Retake",match:t=>/retake/i.test(t)},
  {id:"approval",label:"Approval / Status",match:t=>/approval|status|workflow/i.test(t)}
 ];
 let meColumnPrefs={};
 const meColumnKey=()=> "cn:ia-marks-columns:"+tenant()+":"+[$("iaMEProgramSelect")?.value,$("iaMEBlockSelect")?.value,$("iaMEUnitSelect")?.value,$("iaMEYearSelect")?.value].join("|");
 function loadColumnPrefsFromStorage(){try{meColumnPrefs=JSON.parse(localStorage.getItem(meColumnKey())||"{}");}catch(e){meColumnPrefs={};}}
 function saveColumnPrefsToStorage(){try{localStorage.setItem(meColumnKey(),JSON.stringify(meColumnPrefs));}catch(e){}}
 async function persistAssessmentColumnSettings(){
  const program=$("iaMEProgramSelect")?.value||"",unit=$("iaMEUnitSelect")?.value||"*";if(!program)return;
  const base=activeAssessmentConfig||legacyAssessmentConfig(program,"full");
  const config={...base,components:(base.components||[]).map(x=>({...x,enabled:componentIsEnabled(x.key)}))};
  const payload={institution_id:tenant(),program_code:program,unit_name:unit,assessment_type:"full",config,version:Number(base.version||0)+1,updated_by:api.user.id,updated_at:new Date().toISOString()};
  const {error}=await db().from("institution_assessment_configs").upsert(payload,{onConflict:"institution_id,program_code,unit_name,assessment_type"});
  if(error)throw error;activeAssessmentConfig={...config,version:payload.version};
 }
 function loadUnitColumnSettings(){loadColumnPrefsFromStorage();const configured=(activeAssessmentConfig?.components||[]).filter(x=>typeof x.enabled==="boolean");configured.forEach(x=>{const id=x.key==="cat1_score"?"cat1":x.key==="cat2_score"?"cat2":x.key==="exam_score"?"exam":null;if(id)meColumnPrefs[id]=x.enabled;});saveColumnPrefsToStorage();renderUnitColumns();applyColumnVisibility();}
 function currentAssessmentType(){const p=meColumnPrefs||{},a=p.cat1!==false,b=p.cat2!==false,c=p.exam!==false;if(c)return a&&b?"full":(a||b)?"single_cat":"exam_only";return a&&b?"cats_only":"cat_only";}
 function renderUnitColumns(){const host=$("me_column_settings");if(!host)return;host.innerHTML=ME_COLUMNS.map(c=>'<label style="display:flex;align-items:center;gap:7px;padding:8px 10px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:7px;font-size:12px"><input type="checkbox" data-me-column="'+c.id+'" '+(c.required||meColumnPrefs[c.id]!==false?"checked":"")+(c.required?" disabled":"")+'><span>'+esc(c.label)+(c.required?' (required)':"")+'</span></label>').join("");host.querySelectorAll("[data-me-column]").forEach(el=>el.addEventListener("change",async()=>{const id=el.dataset.meColumn,previous=meColumnPrefs[id];if(["cat1","cat2","exam"].includes(id)&&!el.checked&&["cat1","cat2","exam"].every(key=>key===id||meColumnPrefs[key]===false)){el.checked=true;say("At least one assessment component must remain enabled.",true);return;}meColumnPrefs[id]=el.checked;saveColumnPrefsToStorage();if(["cat1","cat2","exam"].includes(id)){renderRows();try{await persistAssessmentColumnSettings();say(id.toUpperCase()+" "+(el.checked?"enabled":"disabled")+". Assessment weighting has been recalculated and saved for this institution and unit.");}catch(e){if(previous===undefined)delete meColumnPrefs[id];else meColumnPrefs[id]=previous;saveColumnPrefsToStorage();renderRows();say("Could not save the assessment component setting: "+e.message,true);}}else applyColumnVisibility();}));}
 function applyColumnVisibility(){const table=$("me_marks_table")||$("me_marks_container")?.querySelector("table");if(!table)return;[...table.querySelectorAll("thead th")].forEach((th,i)=>{const col=ME_COLUMNS.find(c=>c.match(th.textContent||""));if(!col)return;const visible=col.required||meColumnPrefs[col.id]!==false;[th,...table.querySelectorAll("tbody tr")].forEach(tr=>{if(tr.children[i])tr.children[i].style.display=visible?"":"none";});});}
 async function resetUnitColumns(){if(!await confirmInPage("Reset columns to the default layout for this unit? Assessment components will all be enabled again.","Reset columns","Reset columns"))return;meColumnPrefs={cat1:true,cat2:true,exam:true};saveColumnPrefsToStorage();try{await persistAssessmentColumnSettings();renderUnitColumns();renderRows();say("Columns reset. CAT 1, CAT 2 and Exam are enabled and the assessment weights have been restored.");}catch(e){say("Could not reset assessment columns: "+e.message,true);}}
 let activeMarksColumnKey="";
 const originalRenderRows=renderRows;renderRows=function(){const key=meColumnKey();if(key!==activeMarksColumnKey){activeMarksColumnKey=key;loadColumnPrefsFromStorage();const configured=(activeAssessmentConfig?.components||[]).filter(x=>typeof x.enabled==="boolean");configured.forEach(x=>{const id=x.key==="cat1_score"?"cat1":x.key==="cat2_score"?"cat2":x.key==="exam_score"?"exam":null;if(id)meColumnPrefs[id]=x.enabled;});saveColumnPrefsToStorage();renderUnitColumns();}originalRenderRows();applyColumnVisibility();};
 function ensureMarksStudentModal(){let modal=$("iaMarksStudentManager");if(modal)return modal;modal=document.createElement("div");modal.id="iaMarksStudentManager";modal.style.cssText="position:fixed;inset:0;z-index:100500;background:rgba(15,23,42,.58);display:none;align-items:center;justify-content:center;padding:18px";modal.innerHTML='<section style="width:min(1000px,98vw);max-height:90vh;overflow:auto;background:#fff;border-radius:14px;box-shadow:0 25px 70px #0f172a55"><header style="position:sticky;top:0;background:#fff;padding:18px 20px;border-bottom:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;z-index:1"><div><h3 style="margin:0;color:#0f172a">Manage Unit Students</h3><p id="iaMarksManagerContext" style="margin:5px 0 0;color:#64748b;font-size:12px"></p></div><button type="button" onclick="closeMarksStudentManager()" style="border:0;background:#f1f5f9;border-radius:8px;padding:8px 12px;cursor:pointer">Close ✕</button></header><div style="padding:18px 20px"><div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px"><input id="iaMarksManagerSearch" type="search" placeholder="Search learner name or admission number…" style="flex:1;min-width:220px;padding:10px;border:1px solid #cbd5e1;border-radius:8px"><button type="button" onclick="addSelectedStudentsToUnit()" style="background:#0f766e;color:white;border:0;border-radius:8px;padding:10px 15px;font-weight:700;cursor:pointer">Add selected learners</button><button type="button" onclick="clearAllStudentsFromMarksUnit()" style="background:#fff1f2;color:#be123c;border:1px solid #fecdd3;border-radius:8px;padding:10px 15px;cursor:pointer">Clear unit learners</button></div><div id="iaMarksManagerStatus" role="status" style="font-size:12px;color:#475569;margin-bottom:10px"></div><div id="iaMarksManagerRows" style="overflow:auto"><p>Loading learners…</p></div></div></section>';modal.addEventListener("click",e=>{if(e.target===modal)closeMarksStudentManager();});document.body.append(modal);return modal;}
 let marksManagerProfiles=[],marksManagerEnrolled=[];
 async function openMarksStudentManager(){const program=$("iaMEProgramSelect")?.value||"",block=$("iaMEBlockSelect")?.value||"",unit=$("iaMEUnitSelect")?.value||"",year=$("iaMEYearSelect")?.value||"";if(!program||!block||!unit||!year){say("Select programme, academic year, block and unit first.",true);return;}const modal=ensureMarksStudentModal();modal.style.display="flex";$("iaMarksManagerContext").textContent=program+" · "+block+" · "+unit+" · "+year;$("iaMarksManagerRows").innerHTML='<p style="padding:25px;text-align:center">Loading institution learners…</p>';$("iaMarksManagerStatus").textContent="";try{const [pr,mr]=await Promise.all([db().from("consolidated_user_profiles_table").select("user_id,student_id,admission_number,full_name,program,block,institution_id,role").eq("institution_id",tenant()).eq("role","student").eq("program",program).order("full_name",{ascending:true}).limit(5000),db().from("student_marks").select("id,student_id,admission_number,student_name,published,approval_status").eq("institution_id",tenant()).eq("program",program).eq("block",block).eq("subject_name",unit).eq("academic_year",Number(year)).limit(5000)]);if(pr.error)throw pr.error;if(mr.error)throw mr.error;marksManagerProfiles=pr.data||[];marksManagerEnrolled=mr.data||[];renderMarksStudentManager();}catch(e){$("iaMarksManagerRows").innerHTML='<p style="padding:20px;color:#b91c1c">Unable to load learners: '+esc(e.message)+'</p>';console.error("[Institution marks manager]",e);}}
 function isValidStudentUuid(value){return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value||"").trim());}
 function profileAdmission(p){return String(p.admission_number||p.student_id||"").trim();}
 function renderMarksStudentManager(){const host=$("iaMarksManagerRows");if(!host)return;const enrolled=new Map();marksManagerEnrolled.forEach(m=>[m.admission_number,m.student_id].filter(Boolean).forEach(k=>enrolled.set(String(k),m)));const q=($("iaMarksManagerSearch")?.value||"").trim().toLowerCase();const records=marksManagerProfiles.map(p=>({p,admission:profileAdmission(p),uuid:String(p.user_id||"").trim()})).filter(x=>x.admission&&(!q||[x.p.full_name,x.admission].some(v=>String(v||"").toLowerCase().includes(q)))).map(x=>({...x,mark:enrolled.get(x.admission)||enrolled.get(x.uuid)||null}));const count=records.filter(x=>x.mark).length;const invalid=records.filter(x=>!isValidStudentUuid(x.uuid)).length;$("iaMarksManagerStatus").textContent=records.length+" learners · "+count+" already added · "+(records.length-count)+" available."+(invalid?" "+invalid+" profile(s) have no valid account UUID and cannot be added.":"");if(!records.length){host.innerHTML='<p style="padding:25px;text-align:center;color:#64748b">No matching student profiles found for this institution and programme.</p>';return;}host.innerHTML='<table style="width:100%;border-collapse:collapse;font-size:13px;min-width:600px"><thead><tr style="background:#f1f5f9;text-align:left"><th style="padding:10px"><input type="checkbox" id="iaMarksManagerSelectAll"></th><th style="padding:10px">Learner</th><th style="padding:10px">Admission</th><th style="padding:10px">Current block</th><th style="padding:10px">Unit status</th><th style="padding:10px">Action</th></tr></thead><tbody>'+records.map(({p,admission,uuid,mark})=>'<tr style="border-top:1px solid #e2e8f0"><td style="padding:10px">'+(mark?'—':(isValidStudentUuid(uuid)?'<input type="checkbox" class="iaMarksManagerSelect" value="'+esc(admission)+'">':'—'))+'</td><td style="padding:10px">'+esc(p.full_name||"Student")+'</td><td style="padding:10px">'+esc(admission)+'</td><td style="padding:10px">'+esc(p.block||"—")+'</td><td style="padding:10px">'+(mark?'<b style="color:#0f766e">Added</b>':(isValidStudentUuid(uuid)?'Not added':'<b style="color:#b45309">Account UUID missing</b>'))+'</td><td style="padding:10px">'+(mark?'<button type="button" data-remove-admission="'+esc(admission)+'" '+(mark.published?'disabled':'')+' style="border:1px solid #fecaca;background:#fff1f2;color:#be123c;border-radius:6px;padding:6px 9px;cursor:pointer">Remove</button>':'—')+'</td></tr>').join("")+'</tbody></table>';host.querySelector("#iaMarksManagerSelectAll")?.addEventListener("change",e=>host.querySelectorAll(".iaMarksManagerSelect").forEach(cb=>cb.checked=e.target.checked));host.querySelectorAll("[data-remove-admission]").forEach(btn=>btn.addEventListener("click",()=>removeStudentFromMarksUnit(btn.dataset.removeAdmission)));}
 async function addSelectedStudentsToUnit(){const selected=[...document.querySelectorAll(".iaMarksManagerSelect:checked")].map(x=>x.value);if(!selected.length){$("iaMarksManagerStatus").textContent="Select at least one learner to add.";return;}const program=$("iaMEProgramSelect").value,block=$("iaMEBlockSelect").value,unit=$("iaMEUnitSelect").value,year=Number($("iaMEYearSelect").value);const existing=new Set(marksManagerEnrolled.flatMap(m=>[m.admission_number,m.student_id].filter(Boolean).map(String)));const chosen=marksManagerProfiles.filter(p=>selected.includes(profileAdmission(p)));const invalid=chosen.filter(p=>!isValidStudentUuid(p.user_id));if(invalid.length){$("iaMarksManagerStatus").textContent=invalid.length+" selected profile(s) do not have a valid account UUID. They were not submitted.";return;}const inserts=chosen.filter(p=>![String(p.admission_number||""),String(p.student_id||""),String(p.user_id||"")].some(k=>existing.has(k))).map(p=>({institution_id:tenant(),student_id:String(p.user_id).trim(),admission_number:profileAdmission(p),student_name:p.full_name||"Student",program,block,subject_name:unit,academic_year:year,assessment_type:currentAssessmentType(),cat1_score:0,cat2_score:0,exam_score:0,final_score:0,grade:null,approval_status:"draft",published:false,created_at:new Date().toISOString(),updated_at:new Date().toISOString()}));if(!inserts.length){$("iaMarksManagerStatus").textContent="Selected learners are already added.";return;}if(!await confirmInPage("Add "+inserts.length+" learner(s) to "+unit+"?","Add learners","Add learners"))return;const result=await db().from("student_marks").insert(inserts).select("id,student_id,admission_number,student_name,published,approval_status");if(result.error){$("iaMarksManagerStatus").textContent="Could not add learners: "+result.error.message;return;}marksManagerEnrolled.push(...(result.data||[]));renderMarksStudentManager();await loadStudents();say(inserts.length+" learner(s) added. Admission numbers were preserved; marks are blank and unpublished.");}
 async function removeStudentFromMarksUnit(admission){const mark=marksManagerEnrolled.find(m=>String(m.admission_number||"")===String(admission)||String(m.student_id||"")===String(admission));if(!mark)return;if(mark.published){say("Published marks are locked and cannot be removed.",true);return;}if(!await confirmInPage("Remove "+admission+" from this unit? Its unpublished marks row will be deleted.","Remove learner","Remove learner"))return;const r=await db().from("student_marks").delete().eq("id",mark.id).eq("institution_id",tenant()).eq("published",false).select("id");if(r.error){say("Could not remove learner: "+r.error.message,true);return;}marksManagerEnrolled=marksManagerEnrolled.filter(m=>m.id!==mark.id);renderMarksStudentManager();await loadStudents();say("Learner removed from this unit.");}
 async function clearAllStudentsFromMarksUnit(){const list=marksManagerEnrolled.filter(m=>!m.published);if(!list.length){say("There are no unpublished learner rows to clear.",true);return;}if(!await confirmInPage("Remove "+list.length+" unpublished learner rows? Published marks will be retained.","Clear unit learners","Remove learners"))return;const r=await db().from("student_marks").delete().eq("institution_id",tenant()).eq("published",false).in("id",list.map(m=>m.id)).select("id");if(r.error){say("Could not clear unit learners: "+r.error.message,true);return;}marksManagerEnrolled=marksManagerEnrolled.filter(m=>m.published);renderMarksStudentManager();await loadStudents();say("Unpublished rows cleared. Published marks were retained.");}
 function closeMarksStudentManager(){if($("iaMarksStudentManager"))$("iaMarksStudentManager").style.display="none";}
 function openUnitColumnSettings(){const panel=$("meColumnSettingsPanel")||$("me_column_settings");if(!panel){say("Column settings are not available yet.",true);return;}panel.scrollIntoView({behavior:"smooth",block:"center"});const first=panel.querySelector("[data-me-column]");if(first)first.focus();panel.style.outline="3px solid #c4b5fd";setTimeout(()=>{panel.style.outline="";},1400);}
 window.openUnitColumnSettings=openUnitColumnSettings;window.openMarksStudentManager=openMarksStudentManager;window.closeMarksStudentManager=closeMarksStudentManager;window.addSelectedStudentsToUnit=addSelectedStudentsToUnit;window.removeStudentFromMarksUnit=removeStudentFromMarksUnit;window.clearAllStudentsFromMarksUnit=clearAllStudentsFromMarksUnit;window.loadUnitColumnSettings=loadUnitColumnSettings;window.renderUnitColumns=renderUnitColumns;window.applyColumnVisibility=applyColumnVisibility;window.resetUnitColumns=resetUnitColumns;

 function bind(){
  // Hero actions use delegated JavaScript listeners rather than inline onclick.
  // This keeps them working under the site's Content Security Policy.
  const runHeroAction=async(action,label)=>{
   try{await action();}
   catch(error){console.error("[Institution marks entry] "+label,error);say(label+" failed: "+(error?.message||error),true);}
  };
  $("iaMEHeroSubmit")?.addEventListener("click",()=>runHeroAction(saveMarks,"Submit for approval"));
  $("iaMEHeroStudents")?.addEventListener("click",()=>runHeroAction(openMarksStudentManager,"Select students"));
  $("iaMEHeroRefresh")?.addEventListener("click",()=>runHeroAction(async()=>{
   const program=$("iaMEProgramSelect")?.value,block=$("iaMEBlockSelect")?.value,unit=$("iaMEUnitSelect")?.value,year=$("iaMEYearSelect")?.value;
   if(program&&block&&unit&&year)await loadStudents();else await loadPrograms();
  },"Refresh"));
  $("iaMEHeroExport")?.addEventListener("click",()=>runHeroAction(exportCaptureCsv,"Export current unit"));
  $("iaMELoadStudents")?.addEventListener("click",loadStudents);
  $("iaMESaveCapture")?.addEventListener("click",saveMarks);$("iaMEExportCapture")?.addEventListener("click",exportCaptureCsv);$("iaMECaptureSearch")?.addEventListener("input",()=>{page=1;renderRows();});$("iaMEPrevPage")?.addEventListener("click",()=>{page=Math.max(1,page-1);renderRows();});$("iaMENextPage")?.addEventListener("click",()=>{page++;renderRows();});
  $("iaMEAssessmentType")?.addEventListener("change",()=>rows.forEach((r,i)=>updatePreview(i)));
  document.addEventListener("input",e=>{if(e.target.id==="iaMarksManagerSearch")renderMarksStudentManager();if(e.target.id==="meMarksSearch"){page=1;renderRows();}});
  document.addEventListener("click",e=>{const retakeButton=e.target.closest("[data-init-retake]");if(retakeButton){initiateInstitutionRetake(Number(retakeButton.dataset.initRetake));return;}if(e.target.closest("#meMarksPrevPage")){page=Math.max(1,page-1);renderRows();}else if(e.target.closest("#meMarksNextPage")){page++;renderRows();}if(e.target.closest('#iaNav [data-view="marks-entry"]')){if(!$("iaMEProgramSelect")?.options?.length||$("iaMEProgramSelect")?.options?.length<=1)loadPrograms();}});
 }
 function wait(){api=window.CampusInstitutionAdmin;if(!api?.db||!api?.institutionId||!api?.user?.id){setTimeout(wait,250);return;}bind();loadPrograms();}
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",wait,{once:true});else wait();
 window.InstitutionAdminMarksEntry={load:loadStudents,refresh:async()=>{if($("iaMEProgramSelect")?.value&&$("iaMEBlockSelect")?.value&&$("iaMEUnitSelect")?.value)return loadStudents();return loadPrograms();},loadBlocks,loadUnits,save:saveMarks,export:exportCaptureCsv};
 window.loadMEBlocks=loadBlocks;window.loadMEUnits=loadUnits;window.loadMarksEntry=loadStudents;window.saveMarksEntry=saveMarks;window.exportMarksEntry=exportCaptureCsv;

 function assignmentContext(){
  const program=$("iaMEProgramSelect")?.value||"",block=$("iaMEBlockSelect")?.value||"",unit=$("iaMEUnitSelect")?.value||"",year=$("iaMEYearSelect")?.value||"";
  if(!program||!block||!unit||!year)throw new Error("Select programme, academic period, unit and academic year first.");
  return {program,block,unit,year:String(year)};
 }
 function ensureLecturerAssignmentModal(){
  let modal=$("iaLecturerAssignmentModal");if(modal)return modal;
  modal=document.createElement("div");modal.id="iaLecturerAssignmentModal";
  modal.style.cssText="position:fixed;inset:0;z-index:100510;background:rgba(15,23,42,.62);display:none;align-items:center;justify-content:center;padding:16px";
  modal.innerHTML='<section style="width:min(1050px,98vw);max-height:92vh;overflow:auto;background:#fff;border-radius:16px;box-shadow:0 25px 80px #0f172a55"><header style="position:sticky;top:0;z-index:2;background:#fff;border-bottom:1px solid #e2e8f0;padding:18px 20px;display:flex;justify-content:space-between;align-items:center;gap:12px"><div><div style="font-size:10px;font-weight:800;letter-spacing:.12em;color:#64748b">INSTITUTION-SCOPED WORKFLOW</div><h2 style="margin:4px 0;color:#0f172a;font-size:20px">Assign lecturers to this unit</h2><p id="iaLecturerAssignmentContext" style="margin:4px 0 0;color:#64748b;font-size:12px"></p></div><button type="button" id="iaLecturerAssignmentClose" style="border:0;background:#f1f5f9;border-radius:9px;padding:9px 12px;cursor:pointer">Close ✕</button></header><div style="padding:18px 20px"><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:14px"><input id="iaLecturerAssignmentSearch" type="search" placeholder="Search lecturer name, email or staff ID…" style="flex:1;min-width:230px;padding:11px;border:1px solid #cbd5e1;border-radius:9px"><button type="button" id="iaLecturerAssignmentRefresh" style="padding:10px 14px;border:1px solid #cbd5e1;background:#fff;border-radius:9px;cursor:pointer">Refresh history</button><button type="button" id="iaLecturerAssignmentClear" style="padding:10px 14px;border:1px solid #fecaca;background:#fff1f2;color:#be123c;border-radius:9px;cursor:pointer">Clear this unit</button></div><div id="iaLecturerAssignmentStatus" role="status" style="font-size:12px;color:#475569;margin:8px 0 12px"></div><div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:16px"><section style="min-width:0"><h3 style="font-size:14px;margin:0 0 8px;color:#0f172a">Available lecturers</h3><div id="iaLecturerAssignmentCandidates" style="max-height:48vh;overflow:auto;border:1px solid #e2e8f0;border-radius:10px"><p style="padding:16px;color:#64748b">Loading lecturers…</p></div><button type="button" id="iaLecturerAssignmentSave" style="margin-top:12px;width:100%;padding:11px 14px;background:#0f766e;color:white;border:0;border-radius:9px;font-weight:700;cursor:pointer">Assign selected lecturers</button></section><section style="min-width:0"><h3 style="font-size:14px;margin:0 0 8px;color:#0f172a">Current assignment history</h3><div id="iaLecturerAssignmentHistory" style="max-height:48vh;overflow:auto;border:1px solid #e2e8f0;border-radius:10px"><p style="padding:16px;color:#64748b">Loading assignments…</p></div></section></div></div></section>';
  modal.addEventListener("click",e=>{if(e.target===modal)modal.style.display="none";});
  modal.querySelector("#iaLecturerAssignmentClose").addEventListener("click",()=>modal.style.display="none");
  modal.querySelector("#iaLecturerAssignmentRefresh").addEventListener("click",refreshAssignmentHistory);
  modal.querySelector("#iaLecturerAssignmentClear").addEventListener("click",clearAllAssignments);
  modal.querySelector("#iaLecturerAssignmentSave").addEventListener("click",saveLecturerAssignments);
  modal.querySelector("#iaLecturerAssignmentSearch").addEventListener("input",renderLecturerCandidates);
  document.body.append(modal);return modal;
 }
 let assignmentLecturers=[],assignmentRows=[];
 async function refreshAssignmentHistory(){
  try{
   const ctx=assignmentContext(),host=$("iaLecturerAssignmentHistory");if(host)host.innerHTML='<p style="padding:16px;color:#64748b">Refreshing…</p>';
   const {data,error}=await db().from("lecturer_subject_assignments").select("id,lecturer_id,lecturer_name,program,block,subject_name,subject_code,academic_year,institution_id,created_at").eq("institution_id",tenant()).eq("program",ctx.program).eq("block",ctx.block).eq("subject_name",ctx.unit).eq("academic_year",ctx.year).order("created_at",{ascending:false}).limit(500);
   if(error)throw error;assignmentRows=data||[];renderAssignmentHistory();
   const status=$("iaLecturerAssignmentStatus");if(status)status.textContent=assignmentRows.length+" lecturer assignment(s) for this unit.";
  }catch(e){const host=$("iaLecturerAssignmentHistory");if(host)host.innerHTML='<p style="padding:16px;color:#b91c1c">Could not load assignment history: '+esc(e.message)+'</p>';say("Assignment history could not be loaded: "+e.message,true);}
 }
 function renderAssignmentHistory(){
  const tableHtml=assignmentRows.length?'<table style="width:100%;border-collapse:collapse;font-size:12px"><thead><tr style="background:#f8fafc;text-align:left"><th style="padding:9px">Lecturer</th><th style="padding:9px">Assigned</th><th style="padding:9px">Action</th></tr></thead><tbody>'+assignmentRows.map(a=>'<tr style="border-top:1px solid #e2e8f0"><td style="padding:9px"><b>'+esc(a.lecturer_name||"Lecturer")+'</b><div style="color:#64748b">'+esc(a.lecturer_id)+'</div></td><td style="padding:9px">'+esc(a.created_at?new Date(a.created_at).toLocaleDateString():"—")+'</td><td style="padding:9px"><button type="button" data-remove-assignment="'+esc(a.id)+'" style="padding:6px 9px;border:1px solid #fecaca;background:#fff1f2;color:#be123c;border-radius:7px;cursor:pointer">Drop</button></td></tr>').join("")+'</tbody></table>':'<p style="padding:18px;color:#64748b;text-align:center">No lecturers assigned to this unit yet.</p>';
  const hosts=[$("iaLecturerAssignmentHistory"),$("me_assignment_history")].filter(Boolean);
  hosts.forEach(host=>{host.innerHTML=tableHtml;host.querySelectorAll("[data-remove-assignment]").forEach(btn=>btn.addEventListener("click",()=>removeLecturerAssignment(btn.dataset.removeAssignment)));});
  const cards=$("me_lecturer_assignments");if(cards){cards.innerHTML=assignmentRows.length?assignmentRows.map(a=>'<article style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:12px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc"><div style="min-width:0"><b style="display:block;color:#0f172a">'+esc(a.lecturer_name||"Lecturer")+'</b><small style="color:#64748b">'+esc(a.program||"")+' · '+esc(a.block||"")+'</small></div><button type="button" data-remove-assignment="'+esc(a.id)+'" style="padding:7px 10px;border:1px solid #fecaca;background:#fff1f2;color:#be123c;border-radius:7px;cursor:pointer">Drop</button></article>').join(""):'<div style="color:#94a3b8;font-size:13px;grid-column:1/-1;text-align:center;padding:20px">No lecturer assignments for the selected unit.</div>';cards.querySelectorAll("[data-remove-assignment]").forEach(btn=>btn.addEventListener("click",()=>removeLecturerAssignment(btn.dataset.removeAssignment)));}
 }
 function renderLecturerCandidates(){
  const host=$("iaLecturerAssignmentCandidates");if(!host)return;
  const existing=new Set(assignmentRows.map(a=>String(a.lecturer_id)));
  const q=($("iaLecturerAssignmentSearch")?.value||"").trim().toLowerCase();
  const filtered=assignmentLecturers.filter(p=>[p.full_name,p.email,p.staff_id].some(v=>String(v||"").toLowerCase().includes(q)));
  if(!filtered.length){host.innerHTML='<p style="padding:18px;color:#64748b;text-align:center">No active lecturer profiles match this search.</p>';return;}
  host.innerHTML=filtered.map(p=>{const id=String(p.user_id||"");const assigned=existing.has(id);return '<label style="display:flex;align-items:center;gap:10px;padding:11px;border-bottom:1px solid #e2e8f0;cursor:'+(assigned?'default':'pointer')+';opacity:'+(assigned?'.65':'1')+'"><input type="checkbox" class="iaLecturerAssignmentPick" value="'+esc(id)+'" '+(assigned?'checked disabled':'')+'><span style="min-width:0"><b style="display:block;color:#0f172a">'+esc(p.full_name||"Lecturer")+'</b><small style="color:#64748b">'+esc(p.staff_id||p.email||"")+' · '+esc(p.program||p.department||"")+'</small></span><span style="margin-left:auto;font-size:10px;color:'+(assigned?'#0f766e':'#64748b')+'">'+(assigned?'Assigned':'Available')+'</span></label>';}).join("");
 }
 async function showLecturerAssignmentModal(){
  try{
   const ctx=assignmentContext(),modal=ensureLecturerAssignmentModal();modal.style.display="flex";
   $("iaLecturerAssignmentContext").textContent=ctx.program+" · "+ctx.block+" · "+ctx.unit+" · "+ctx.year;
   $("iaLecturerAssignmentCandidates").innerHTML='<p style="padding:16px;color:#64748b">Loading active lecturers…</p>';
   const {data,error}=await db().from("consolidated_user_profiles_table").select("user_id,full_name,email,staff_id,program,department,status,login_enabled,institution_id").eq("institution_id",tenant()).eq("role","lecturer").in("status",["active","approved"]).eq("login_enabled",true).order("full_name",{ascending:true}).limit(1000);
   if(error)throw error;assignmentLecturers=data||[];
   await refreshAssignmentHistory();renderLecturerCandidates();
  }catch(e){say("Lecturers could not be loaded: "+e.message,true);}
 }
 async function saveLecturerAssignments(){
  try{
   const ctx=assignmentContext(),selected=[...document.querySelectorAll(".iaLecturerAssignmentPick:checked:not(:disabled)")].map(x=>x.value);
   if(!selected.length){$("iaLecturerAssignmentStatus").textContent="Select at least one lecturer.";return;}
   const chosen=assignmentLecturers.filter(p=>selected.includes(String(p.user_id)));
   const existing=new Set(assignmentRows.map(a=>String(a.lecturer_id)));
   const inserts=chosen.filter(p=>!existing.has(String(p.user_id))).map(p=>({institution_id:tenant(),lecturer_id:String(p.user_id),lecturer_name:p.full_name||"Lecturer",program:ctx.program,block:ctx.block,subject_name:ctx.unit,subject_code:units.find(u=>u.unit_name===ctx.unit)?.unit_code||null,academic_year:ctx.year,department:p.department||null}));
   if(!inserts.length){$("iaLecturerAssignmentStatus").textContent="All selected lecturers are already assigned.";return;}
   const button=$("iaLecturerAssignmentSave");if(button){button.disabled=true;button.textContent="Saving…";}
   const {data,error}=await db().from("lecturer_subject_assignments").insert(inserts).select("id,lecturer_id,lecturer_name,program,block,subject_name,subject_code,academic_year,institution_id,created_at");
   if(error)throw error;assignmentRows.push(...(data||[]));renderAssignmentHistory();renderLecturerCandidates();
   $("iaLecturerAssignmentStatus").textContent=(data||[]).length+" lecturer(s) assigned successfully.";
   if(window.showNotification)window.showNotification("Lecturer assignments saved.","success");
  }catch(e){$("iaLecturerAssignmentStatus").textContent="Could not save assignments: "+e.message;say("Could not save lecturer assignments: "+e.message,true);}
  finally{const button=$("iaLecturerAssignmentSave");if(button){button.disabled=false;button.textContent="Assign selected lecturers";}}
 }
 async function removeLecturerAssignment(id){
  if(!await confirmInPage("Remove this lecturer from the selected unit?","Remove lecturer","Remove lecturer"))return;
  try{const {data,error}=await db().from("lecturer_subject_assignments").delete().eq("id",id).eq("institution_id",tenant()).select("id").maybeSingle();if(error)throw error;if(!data)throw new Error("Assignment not found in this institution.");assignmentRows=assignmentRows.filter(a=>a.id!==id);renderAssignmentHistory();renderLecturerCandidates();}catch(e){say("Could not remove assignment: "+e.message,true);}
 }
 async function clearAllAssignments(){
  const ctx=assignmentContext();if(!assignmentRows.length){say("There are no assignments to clear for this unit.",true);return;}
  if(!await confirmInPage("Remove all "+assignmentRows.length+" lecturer assignment(s) for "+ctx.unit+" in "+ctx.program+" · "+ctx.block+"? This will not affect other units or institutions.","Clear lecturer assignments","Remove assignments"))return;
  try{const ids=assignmentRows.map(a=>a.id);const {data,error}=await db().from("lecturer_subject_assignments").delete().eq("institution_id",tenant()).eq("program",ctx.program).eq("block",ctx.block).eq("subject_name",ctx.unit).eq("academic_year",ctx.year).in("id",ids).select("id");if(error)throw error;assignmentRows=[];renderAssignmentHistory();renderLecturerCandidates();$("iaLecturerAssignmentStatus").textContent=(data||[]).length+" assignment(s) cleared for this unit.";}catch(e){say("Could not clear assignments: "+e.message,true);}
 }
 function unavailable(name){return ()=>say(name+" is not yet connected to the institution-scoped workflow.",true);}
 window.publishCurrentUnitMarks=()=>say("Marks cannot be published from entry. Submit them for approval, then publish approved marks in Marks Approval.");
 window.openStudentPublishModal=openMarksStudentManager;
 window.showLecturerAssignmentModal=showLecturerAssignmentModal;
 window.refreshAssignmentHistory=refreshAssignmentHistory;
 window.clearAllAssignments=clearAllAssignments;
 window.updateSelectedProgramDisplay=()=>{const p=$("iaMEProgramSelect")?.value||"";const n=$("selectedProgramName");if(n)n.textContent=p||"None selected";const t=$("selectedProgramType");if(t)t.textContent=p?(isTVET(p)?"TVET programme":"Nursing programme"):"None selected";};
})();