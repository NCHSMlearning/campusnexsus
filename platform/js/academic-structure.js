/* Campus Nexus — institution-scoped academic structure resolver.
 * Programme structure is always read using institution_id + program_code.
 * program_blocks remains the compatible storage for Blocks, Semesters and Terms.
 */
(function(global){
 'use strict';
 const cache=new Map(),clean=v=>String(v??'').trim(),valid=c=>c&&typeof c.from==='function';
 const normalizeType=v=>{const s=clean(v).toLowerCase().replace(/[_-]+/g,' ');return /semester/.test(s)?'Semester':/term/.test(s)?'Term':'Block';};
 const labels=v=>{const singular=normalizeType(v);return {type:singular,singular,plural:singular==='Block'?'Blocks':singular==='Semester'?'Semesters':'Terms',lower:singular.toLowerCase(),pluralLower:singular==='Block'?'blocks':singular==='Semester'?'semesters':'terms'};};
 async function resolve(client,institutionId,programCode,options){
  if(!valid(client))throw Error('Academic structure database client is unavailable.');
  const institution=clean(institutionId),code=clean(programCode);
  if(!institution||!code)throw Error('Institution and programme are required to load academic structure.');
  const key=institution+'|'+code.toLowerCase();
  if(!options?.refresh&&cache.has(key))return cache.get(key);
  const task=(async()=>{
   let {data:program,error}=await client.from('programs').select('id,institution_id,program_code,program_name,program_type,duration_months,structure_type,status').eq('institution_id',institution).ilike('program_code',code).maybeSingle();
   if(error)throw error;
   // Nyanchwa's older user-facing code KCHN is an alias for the canonical
   // KRCHN programme code stored in the institution's programme catalogue.
   // Institution 102 (Nyanchwa) only: legacy KCHN profile values map
   // to the canonical KRCHN programme in this institution's catalogue.
   if(!program && institution==='2b11a73a-6634-4a86-abfe-b712a4e222f9' && code.toUpperCase()==='KCHN'){
    const aliasResult=await client.from('programs')
      .select('id,institution_id,program_code,program_name,program_type,duration_months,structure_type,status')
      .eq('institution_id',institution).ilike('program_code','KRCHN').maybeSingle();
    if(aliasResult.error)throw aliasResult.error;
    program=aliasResult.data||null;
   }
   // Legacy student profiles may use an older programme code while this
   // institution's catalogue contains the canonical code.
   // Only apply this fallback when exactly one active programme exists for the tenant.
   if(!program){
    const {data:activePrograms,error:fallbackError}=await client.from('programs').select('id,institution_id,program_code,program_name,program_type,duration_months,structure_type,status').eq('institution_id',institution).eq('status','active');
    if(fallbackError)throw fallbackError;
    if((activePrograms||[]).length===1)program=activePrograms[0];
   }
   if(!program)return {type:null,singular:null,plural:null,lower:null,pluralLower:null,program:null,periods:[],institutionId:institution,programCode:code};
   // Resolve the academic-period type from the institution's active
   // programme configuration first; older programme rows may not have
   // structure_type populated even though program_config is authoritative.
   const {data:configs,error:configError}=await client.from('program_config')
    .select('program_type,program_level,period_label,total_periods,total_years,periods_per_year,academic_year_start_month,period_start_months,is_active')
    .eq('institution_id',institution);
   if(configError)throw configError;
   const programType=clean(program.program_type||program.program_level).toLowerCase();
   const configRows=(configs||[]).filter(x=>x.is_active!==false);
   const config=configRows.find(x=>clean(x.program_type||x.program_level).toLowerCase()===programType)
    || (configRows.length===1?configRows[0]:null);
   const configuredType=clean(program.structure_type||config?.period_label);
   const meta=/semester/i.test(configuredType)?labels('Semester'):/term/i.test(configuredType)?labels('Term'):/block/i.test(configuredType)?labels('Block'):{type:null,singular:null,plural:null,lower:null,pluralLower:null};
   if(!meta.type)throw Error('The institution has not configured an academic-period type for '+program.program_name+'. Set the programme structure in Academic Structure settings.');
   const {data:rows,error:periodError}=await client.from('program_blocks')
    .select('id,block_name,block_sequence,status')
    .eq('institution_id',institution).eq('program_id',program.id)
    .eq('status','active').order('block_sequence',{ascending:true});
   if(periodError)throw periodError;
   const configuredPeriods=(rows||[])
    .map(x=>({id:x.id,name:clean(x.block_name),sequence:Number(x.block_sequence)}))
    .filter(x=>x.name);
   const configuredTotal=Number(config?.total_periods);
   const periodsPerYear=Number(config?.periods_per_year);
   const periodLabel=clean(config?.period_label)||meta.singular;
   let periods=configuredPeriods;
   if(meta.type==='Semester' && Number.isInteger(periodsPerYear) && periodsPerYear>0){
    // Semester numbering is local to each academic year. total_periods remains
    // the full-programme progression count (e.g. 6 over 3 years), but every
    // selector must offer Semester 1 and Semester 2, not Semester 1–6.
    const bySequence=new Map(configuredPeriods.map(x=>[x.sequence,x]));
    periods=Array.from({length:periodsPerYear},(_,index)=>{
     // Existing program_blocks may store sequence values as either zero- or
     // one-based. Match both without changing the institution's displayed order.
     const configured=bySequence.get(index)||bySequence.get(index+1);
     return {id:configured?.id||null,name:periodLabel+' '+(index+1),sequence:index};
    });
   }else if(config && Number.isInteger(configuredTotal) && configuredTotal>0 &&
      periodLabel && configuredPeriods.length<configuredTotal){
    const bySequence=new Map(configuredPeriods.map(x=>[x.sequence,x]));
    periods=Array.from({length:configuredTotal},(_,index)=>
     bySequence.get(index)||bySequence.get(index+1)||{id:null,name:periodLabel+' '+(index+1),sequence:index}
    );
   }
   return {...meta,program,config:config||null,periods,institutionId:institution,programCode:program.program_code};
  })();
  cache.set(key,task);
  try{const result=await task;cache.set(key,result);return result;}catch(error){cache.delete(key);throw error;}
 }
 function fillSelect(select,structure,placeholder,selected){
  if(!select||!structure)return;
  const previous=selected!==undefined?String(selected):String(select.value||'');
  select.replaceChildren();const first=document.createElement('option');first.value='';first.textContent=placeholder||('Select '+structure.lower);select.append(first);
  structure.periods.forEach(p=>{const o=document.createElement('option');o.value=p.name;o.textContent=p.name;select.append(o);});
  if(previous&&[...select.options].some(o=>o.value===previous))select.value=previous;
 }
 function applyLabels(root,structure){
  if(!root||!structure)return;
  root.querySelectorAll('[data-academic-period-label]').forEach(el=>{el.textContent=el.getAttribute('data-academic-period-label')==='plural'?structure.plural:structure.singular;});
  root.querySelectorAll('[data-academic-period-placeholder]').forEach(el=>el.setAttribute('placeholder','Select '+structure.lower));
  root.querySelectorAll('[data-academic-period-all]').forEach(el=>{el.textContent='All '+structure.pluralLower;});
  root.dataset.academicStructure=structure.type;
 }
 async function resolveCurrent(client,programCode){
  let profile=global.currentUserProfile||global.app?.user||global.lecturerProfile||global.CURRENT_USER_PROFILE||null;
  if(!profile&&valid(client)){const {data:{user}}=await client.auth.getUser();if(user?.id){const {data,error}=await client.from('consolidated_user_profiles_table').select('institution_id,program,department,role').eq('user_id',user.id).maybeSingle();if(error)throw error;profile=data;}}
  if(!profile)throw Error('Signed-in profile is unavailable for academic structure lookup.');
  return resolve(client,profile.institution_id||global.CURRENT_INSTITUTION_ID||global.currentInstitutionId,programCode||profile.program||profile.department);
 }

 async function resolveCohortProgression(client,profile,structure,asOf){
  if(!valid(client))throw Error('Academic calendar database client is unavailable.');
  const institution=clean(profile?.institution_id||global.CURRENT_INSTITUTION_ID||global.currentInstitutionId);
  const program=structure?.program;
  if(!institution||!program?.id)return null;
  const {data:configs,error:configError}=await client.from('program_config').select('*').eq('institution_id',institution);
  if(configError)throw configError;
  const rows=configs||[];
  const profileType=clean(profile?.program_type||profile?.program_level||'').toLowerCase();
  const programType=clean(program?.program_type||program?.program_level||'').toLowerCase();
  const wanted=programType||profileType;
  let config=wanted?rows.find(x=>clean(x.program_type||x.program_level).toLowerCase()===wanted):null;
  if(!config&&rows.length===1)config=rows[0];
  if(!config)return null;
  const yearStart=Number(config.academic_year_start_month);
  const starts=Array.isArray(config.period_start_months)?config.period_start_months.map(Number):[];
  const total=Number(config.total_periods),perYear=Number(config.periods_per_year);
  if(!Number.isInteger(yearStart)||yearStart<1||yearStart>12||!starts.length||!Number.isInteger(total)||total<1||!Number.isInteger(perYear)||perYear<1)return null;
  const validStarts=starts.filter((m,i)=>Number.isInteger(m)&&m>=1&&m<=12&&starts.indexOf(m)===i);
  if(validStarts.length!==perYear)return null;
  const monthNumber=value=>{
   const raw=clean(value);
   if(/^\\d{1,2}$/.test(raw)){const n=Number(raw);return n>=1&&n<=12?n:null;}
   const names=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
   const index=names.indexOf(raw.slice(0,3).toLowerCase());
   return index<0?null:index+1;
  };
  let intakeYear=Number(profile?.intake_year||profile?.year_of_intake);
  let intakeMonth=monthNumber(profile?.intake_month);
  if(!Number.isInteger(intakeYear)||intakeYear<1900||intakeYear>3000)intakeYear=null;
  const {data:intakes,error:intakeError}=await client.from('program_intakes')
   .select('intake_year,intake_month,start_date,status')
   .eq('institution_id',institution).eq('program_id',program.id)
   .order('start_date',{ascending:true});
  if(intakeError)throw intakeError;
  const candidates=(intakes||[]).filter(x=>!['cancelled','inactive'].includes(String(x.status||'').toLowerCase()));
  const sameYear=intakeYear?candidates.filter(x=>Number(x.intake_year)===intakeYear):[];
  let matched=null;
  if(sameYear.length===1)matched=sameYear[0];
  else if(sameYear.length>1)matched=sameYear.find(x=>monthNumber(x.intake_month)===intakeMonth)||null;
  else if(!intakeYear){
   const active=candidates.filter(x=>String(x.status||'').toLowerCase()==='active');
   if(active.length===1)matched=active[0];
  }
  // The official programme intake record is the cohort anchor when one
  // uniquely matches the student's intake year. Student intake fields are
  // the fallback for legacy cohorts that have no configured intake record.
  if(matched){
   const startDate=matched.start_date?new Date(matched.start_date+'T00:00:00'):null;
   intakeYear=Number(matched.intake_year)||(startDate&&!Number.isNaN(startDate.getTime())?startDate.getFullYear():intakeYear);
   intakeMonth=monthNumber(matched.intake_month)||(startDate&&!Number.isNaN(startDate.getTime())?startDate.getMonth()+1:intakeMonth);
  }
  // If only the intake year is recorded, anchor the cohort to the configured academic-year start month.
  if(intakeYear&&!intakeMonth)intakeMonth=yearStart;
  if(!intakeYear||!intakeMonth)return null;
  const now=asOf instanceof Date?asOf:new Date(asOf||Date.now());
  if(Number.isNaN(now.getTime()))return null;
  const cycleStartYear=date=>date.getMonth()+1>=yearStart?date.getFullYear():date.getFullYear()-1;
  const periodFor=date=>{
   const cycle=cycleStartYear(date),month=date.getMonth()+1;
   let index=-1,latest=-1;
   validStarts.forEach((start,i)=>{
    const effectiveYear=start>=yearStart?cycle:cycle+1;
    const key=effectiveYear*12+start;
    const current=date.getFullYear()*12+month;
    if(key<=current&&key>latest){latest=key;index=i;}
   });
   if(index<0){
    const priorCycle=cycle-1;
    validStarts.forEach((start,i)=>{
     const effectiveYear=start>=yearStart?priorCycle:cycle;
     const key=effectiveYear*12+start;
     if(key<=date.getFullYear()*12+month&&key>latest){latest=key;index=i;}
    });
   }
   return {cycle,index};
  };
  const intakeDate=new Date(intakeYear,intakeMonth-1,1);
  // Forecast completion from the cohort start and configured programme duration.
  const configuredYears=Number(config.total_years);
  const durationYears=Number.isFinite(configuredYears)&&configuredYears>0?configuredYears:total/perYear;
  const completionAnchor=new Date(intakeDate);
  completionAnchor.setMonth(completionAnchor.getMonth()+Math.round(durationYears*12));
  completionAnchor.setDate(completionAnchor.getDate()-1);
  const expectedCompletionDate=[completionAnchor.getFullYear(),String(completionAnchor.getMonth()+1).padStart(2,'0'),String(completionAnchor.getDate()).padStart(2,'0')].join('-');
  const expectedGraduationYear=completionAnchor.getFullYear();
  const current=periodFor(now),started=periodFor(intakeDate);
  const elapsed=(current.cycle-started.cycle)*perYear+(current.index-started.index);
  const sequence=elapsed+1;
  if(sequence<1)return {status:'not_started',intakeYear,intakeMonth,sequence:0,totalPeriods:total,remainingPeriods:total,expectedCompletionDate,expectedGraduationYear,config};
  if(sequence>total)return {status:'completed',intakeYear,intakeMonth,sequence,totalPeriods:total,remainingPeriods:0,expectedCompletionDate,expectedGraduationYear,config};
  const academicYear=Math.floor((sequence-1)/perYear)+1;
  const periodIndex=((sequence-1)%perYear)+1;
  // The overall sequence remains continuous for progress calculations,
  // while the displayed semester number restarts within each academic year.
  const isSemester=normalizeType(structure?.type)==='Semester';
  const configuredPeriod=structure?.periods?.find(x=>Number(x.sequence)===sequence-1)||structure?.periods?.[sequence-1]||null;
  const periodName=isSemester?`${structure.singular} ${periodIndex}`:(configuredPeriod?.name||null);
  const period=isSemester?{name:periodName,sequence:sequence-1,periodIndex}:configuredPeriod;
  return {status:'in_progress',intakeYear,intakeMonth,sequence,totalPeriods:total,remainingPeriods:Math.max(0,total-sequence+1),expectedCompletionDate,expectedGraduationYear,academicYear,periodIndex,periodName,period,config};
 }

 global.CampusAcademicStructure={resolve,resolveCurrent,resolveCohortProgression,fillSelect,applyLabels,labels,clearCache(){cache.clear();}};
})(window);