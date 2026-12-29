import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
function secret(){const legacy=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(legacy)return legacy;try{return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}").default||null;}catch{return null;}}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 const auth=req.headers.get("Authorization")||"",url=Deno.env.get("SUPABASE_URL")||"",key=secret();
 if(!auth.startsWith("Bearer ")||!url||!key)return reply({error:"Authentication or server configuration missing"},401);
 try{
  const admin=createClient(url,key,{auth:{persistSession:false}});
  const token=auth.slice(7),{data:au,error:ae}=await admin.auth.getUser(token);
  if(ae||!au.user)return reply({error:"Session expired. Sign in again."},401);
  const uid=au.user.id,body=await req.json(),action=String(body.action||"list");
  const {data:profile,error:pe}=await admin.from("consolidated_user_profiles_table").select("user_id,role,status,login_enabled,institution_id").eq("user_id",uid).maybeSingle();
  const role=String(profile?.role||"").toLowerCase();
  if(pe||!profile||!["lecturer","instructor","teacher","institution_admin","super_admin","superadmin"].includes(role)||!["active","approved"].includes(String(profile.status||"active").toLowerCase())||profile.login_enabled===false)return reply({error:"You are not authorized to access AI marking."},403);
  const privileged=["institution_admin","super_admin","superadmin"].includes(role);
  let lecturerAssignments:any[]|null=null;
  async function loadLecturerAssignments(){
   if(lecturerAssignments!==null)return lecturerAssignments;
   if(privileged){lecturerAssignments=[];return lecturerAssignments;}
   const [{data:membership,error:membershipError},{data:institution,error:institutionError},{data,error}]=await Promise.all([
    admin.from("institution_users").select("status").eq("institution_id",profile.institution_id).eq("user_id",uid).maybeSingle(),
    admin.from("institutions").select("status").eq("id",profile.institution_id).maybeSingle(),
    admin.from("lecturer_subject_assignments").select("lecturer_id,subject_name,subject_code,block,academic_year,program,institution_id").eq("institution_id",profile.institution_id).eq("lecturer_id",uid).limit(500)
   ]);
   if(membershipError||institutionError||error)throw new Error("Could not verify lecturer institution and unit assignments.");
   if(String(membership?.status||"").toLowerCase()!=="active"||String(institution?.status||"").toLowerCase()!=="active"){lecturerAssignments=[];return lecturerAssignments;}
   lecturerAssignments=data||[];return lecturerAssignments;
  }
  async function canManageExam(exam:any){
   if(privileged||[exam.created_by,exam.created_by_actor].some(v=>v&&String(v)===uid))return true;
   const assignments=await loadLecturerAssignments();
   const year=exam.exam_date?String(new Date(exam.exam_date).getUTCFullYear()):String(new Date().getUTCFullYear());
   const block=String(exam.block_term||exam.block||"Unassigned").trim().toLowerCase();
   const program=String(exam.target_program||exam.program_type||"").trim().toLowerCase();
   const subjects=[exam.course_name,exam.course_code,exam.exam_name,exam.title].map(v=>String(v||"").trim().toLowerCase()).filter(v=>v&&!["select course / unit","select course/unit","select course"].includes(v));
   return assignments.some((a:any)=>{
    const assignedSubjects=[a.subject_name,a.subject_code].map(v=>String(v||"").trim().toLowerCase()).filter(Boolean);
    const subjectMatch=subjects.some(s=>assignedSubjects.includes(s));
    const programMatch=!String(a.program||"").trim()||!program||String(a.program).trim().toLowerCase()===program;
    return subjectMatch&&String(a.block||"").trim().toLowerCase()===block&&String(a.academic_year||"").trim()===year&&programMatch;
   });
  }
  if(action==="candidates"){
   const {data:exams,error:examErr}=await admin.from("exams")
    .select("id,exam_name,title,created_by,created_by_actor,institution_id,intake_year,intake_month,block,block_term,target_program,program_type,course_name,course_code,exam_date,assigned_classes")
    .eq("institution_id",profile.institution_id).order("id",{ascending:false}).limit(300);
   if(examErr)return reply({error:"Could not load examinations for AI marking.",details:examErr.message},500);
   const mine=[] as any[];
   for(const exam of exams||[])if(await canManageExam(exam))mine.push(exam);
   if(!mine.length)return reply({success:true,items:[]});
   const examIds=mine.map((e:any)=>e.id);
   const [{data:attempts,error:attemptErr},{data:questions,error:questionErr}]=await Promise.all([
    admin.from("exam_attempts").select("id,exam_id,student_id,status,submitted_at,institution_id")
     .in("exam_id",examIds).eq("institution_id",profile.institution_id).order("submitted_at",{ascending:false}).limit(2000),
    admin.from("exam_questions").select("id,exam_id,question_number,question_text,question_type,marks,marking_key,marking_rubric,created_by,lecturer_id,institution_id")
     .in("exam_id",examIds).eq("institution_id",profile.institution_id)
   ]);
   if(attemptErr||questionErr)return reply({error:"Could not load submitted exam questions or attempts.",details:attemptErr?.message||questionErr?.message},500);
   const submitted=(attempts||[]).filter((a:any)=>String(a.status||"").toLowerCase()==="submitted");
   const writtenTypes=["saq","short_answer","shortanswer","laq","essay","long_answer","longanswer","written","short_answer_question","long_answer_question"];
   const qs=(questions||[]).filter((q:any)=>writtenTypes.includes(String(q.question_type||"").toLowerCase())&&
    (privileged||[q.created_by,q.lecturer_id].some(v=>v&&String(v)===uid)||
     mine.some((e:any)=>String(e.id)===String(q.exam_id))));
   if(!submitted.length||!qs.length)return reply({success:true,items:[]});
   const attemptIds=submitted.map((a:any)=>a.id),questionIds=qs.map((q:any)=>q.id);
   const [{data:answers,error:answerErr},{data:drafts,error:draftErr}]=await Promise.all([
    admin.from("exam_answers").select("exam_id,question_id,student_id,selected_answer").in("exam_id",examIds).in("question_id",questionIds),
    admin.from("exam_attempt_answer_drafts").select("attempt_id,exam_id,question_id,student_id,answer,institution_id")
     .in("attempt_id",attemptIds).in("question_id",questionIds).eq("institution_id",profile.institution_id)
   ]);
   if(answerErr||draftErr)return reply({error:"Could not load saved written answers.",details:answerErr?.message||draftErr?.message},500);
   const answerMap=new Map((answers||[]).map((a:any)=>[String(a.exam_id)+"|"+String(a.question_id)+"|"+String(a.student_id),a]));
   const draftMap=new Map((drafts||[]).map((d:any)=>[String(d.attempt_id)+"|"+String(d.question_id),d]));
   const studentIds=[...new Set(submitted.map((a:any)=>String(a.student_id)))];
   const [{data:students},{data:officialGrades,error:gradeErr},{data:aiItems,error:aiErr}]=await Promise.all([
    admin.from("consolidated_user_profiles_table").select("user_id,full_name,student_id,admission_number,intake_year,intake_month,program,block,current_block,year_of_study,current_semester").in("user_id",studentIds),
    admin.from("exam_grades").select("attempt_id,question_id,marks,score,is_subjective_graded,graded_at").in("attempt_id",attemptIds).in("question_id",questionIds).eq("institution_id",profile.institution_id),
    admin.from("ai_marking_items").select("id,attempt_id,question_id,status,suggested_marks,approved_marks").eq("institution_id",profile.institution_id).in("attempt_id",attemptIds).in("question_id",questionIds)
   ]);
   if(gradeErr||aiErr)return reply({error:"Could not load existing marking status.",details:gradeErr?.message||aiErr?.message},500);
   const studentMap=new Map((students||[]).map((p:any)=>[String(p.user_id),p]));
   const examMap=new Map(mine.map((e:any)=>[String(e.id),e]));
   const gradeMap=new Map((officialGrades||[]).map((g:any)=>[String(g.attempt_id)+"|"+String(g.question_id),g]));
   const aiMap=new Map((aiItems||[]).map((g:any)=>[String(g.attempt_id)+"|"+String(g.question_id),g]));
   const items=[];
   for(const q of qs){
    for(const a of submitted.filter((x:any)=>String(x.exam_id)===String(q.exam_id))){
     const answer:any=answerMap.get(String(q.exam_id)+"|"+String(q.id)+"|"+String(a.student_id));
     const draft:any=draftMap.get(String(a.id)+"|"+String(q.id));
     const answerText=String(answer?.selected_answer||draft?.answer||"").trim();
     const student:any=studentMap.get(String(a.student_id))||{},exam:any=examMap.get(String(q.exam_id));
     const pairKey=String(a.id)+"|"+String(q.id),official=gradeMap.get(pairKey),ai=aiMap.get(pairKey);
     const officiallyMarked=!!official&&(official.is_subjective_graded===true||official.marks!==null||official.score!==null);
     items.push({exam_id:q.exam_id,attempt_id:a.id,question_id:q.id,student_id:a.student_id,
      student:student.full_name||student.student_id||student.admission_number||"Student",
      exam:exam?.exam_name||exam?.title||("Exam "+q.exam_id),exam_intake_year:exam?.intake_year||null,exam_intake_month:exam?.intake_month||null,exam_class:exam?.block||exam?.target_program||null,exam_program:exam?.target_program||null,intake_year:student.intake_year||exam?.intake_year||null,intake_month:student.intake_month||exam?.intake_month||null,program:student.program||exam?.target_program||null,class_name:student.block||student.current_block||student.year_of_study||exam?.block||null,question_number:q.question_number,
      question:q.question_text,type:q.question_type,marks:q.marks,marking_key:q.marking_key||"",marking_rubric:q.marking_rubric||null,answer:answerText,has_answer:!!answerText.trim(),
      answer_source:answer?.selected_answer?"exam_answers":"submitted_draft",
      officially_marked:officiallyMarked,official_marks:official?.marks??official?.score??null,ai_item_id:ai?.id||null,
      official_graded_at:official?.graded_at||null,ai_status:ai?.status||null,ai_suggested_marks:ai?.suggested_marks??null,ai_approved_marks:ai?.approved_marks??null});
    }
   }
   return reply({success:true,items:items.slice(0,2000)});
  }
  if(action==="manual_batch"){
   const examId=Number(body.exam_id),attemptId=String(body.attempt_id||"");
   const entries=Array.isArray(body.items)?body.items:[];
   if(!Number.isInteger(examId)||!attemptId||!entries.length||entries.length>100)return reply({error:"Provide one submitted examination attempt and 1–100 manually marked questions."},400);
   const [{data:exam,error:examError},{data:attempt,error:attemptError}]=await Promise.all([
    admin.from("exams").select("id,created_by,created_by_actor,institution_id").eq("id",examId).maybeSingle(),
    admin.from("exam_attempts").select("id,exam_id,student_id,status,institution_id").eq("id",attemptId).eq("exam_id",examId).maybeSingle()
   ]);
   if(examError||attemptError||!exam||!attempt)return reply({error:"Examination or submitted student attempt could not be verified."},404);
   if(String(exam.institution_id)!==String(profile.institution_id)||String(attempt.institution_id)!==String(profile.institution_id))return reply({error:"Institution access mismatch."},403);
   if(!["submitted","completed","pending_review"].includes(String(attempt.status||"").toLowerCase()))return reply({error:"Only submitted attempts can be manually marked."},409);
   if(!await canManageExam(exam))return reply({error:"You are not assigned to mark this examination or unit."},403);
   const ids=entries.map((x:any)=>String(x.question_id||""));
   if(ids.some((x:string)=>!x)||new Set(ids).size!==ids.length)return reply({error:"Question IDs must be valid and unique."},400);
   const {data:questions,error:questionError}=await admin.from("exam_questions")
    .select("id,exam_id,question_type,marks,marking_key,marking_rubric,institution_id")
    .eq("exam_id",examId).eq("institution_id",profile.institution_id).in("id",ids);
   if(questionError||!questions||questions.length!==ids.length)return reply({error:"One or more questions are outside this examination or institution."},404);
   const writtenTypes=["saq","short_answer","shortanswer","laq","essay","long_answer","longanswer","written","short_answer_question","long_answer_question","text","fill_blank"];
   if(questions.some((q:any)=>!writtenTypes.includes(String(q.question_type||"").toLowerCase())))return reply({error:"Manual rubric marking here is for written responses. Objective questions retain their existing marking workflow."},400);
   const marksMap:Record<string,number>={},feedbackMap:Record<string,string>={};
   for(const entry of entries){
    const q=questions.find((x:any)=>String(x.id)===String(entry.question_id));
    const mark=Number(entry.marks),maximum=Number(q?.marks);
    if(!q||!Number.isFinite(maximum)||maximum<=0||!Number.isInteger(mark)||mark<0||mark>maximum)return reply({error:"Every manual mark must be a whole number between zero and that question's maximum."},422);
    marksMap[String(q.id)]=mark;feedbackMap[String(q.id)]=String(entry.feedback||"").slice(0,4000);
   }
   const questionIds=questions.map((q:any)=>String(q.id));
   const [{data:answers,error:answerError},{data:drafts,error:draftError},{data:existing,error:gradeError}]=await Promise.all([
    admin.from("exam_answers").select("question_id,selected_answer").eq("exam_id",examId).eq("student_id",String(attempt.student_id)).eq("institution_id",profile.institution_id).in("question_id",questionIds),
    admin.from("exam_attempt_answer_drafts").select("question_id,answer").eq("attempt_id",attemptId).eq("exam_id",examId).eq("student_id",attempt.student_id).eq("institution_id",profile.institution_id).in("question_id",questionIds),
    admin.from("exam_grades").select("question_id,marks,score,is_subjective_graded").eq("attempt_id",attemptId).eq("exam_id",examId).in("question_id",questionIds)
   ]);
   if(answerError||draftError||gradeError)return reply({error:"Could not verify saved answers and existing marks.",details:answerError?.message||draftError?.message||gradeError?.message},500);
   const answerMap=new Map((answers||[]).map((a:any)=>[String(a.question_id),String(a.selected_answer||"").trim()]));
   const draftMap=new Map((drafts||[]).map((a:any)=>[String(a.question_id),String(a.answer||"").trim()]));
   if(questionIds.some((id:string)=>!(answerMap.get(id)||draftMap.get(id))))return reply({error:"A selected question has no saved submitted answer. Refresh the queue before marking."},409);
   if((existing||[]).some((g:any)=>g.is_subjective_graded===true||g.marks!==null||g.score!==null))return reply({error:"One or more questions already have official marks. Reopen or amend them through the authorised result correction workflow before re-marking."},409);
   const anon=req.headers.get("apikey")||Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
   if(!anon)return reply({error:"Supabase anon/publishable key is not configured for authenticated marking."},503);
   const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
   const {data:gradeResult,error:gradingError}=await userClient.rpc("grade_subjective_exam_attempt",{p_student_id:attempt.student_id,p_exam_id:examId,p_attempt_id:attemptId,p_marks:marksMap,p_feedback:feedbackMap});
   if(gradingError)return reply({error:"The official grading workflow rejected the manual marks.",details:gradingError.message},403);
   const auditRows=questions.map((q:any)=>({institution_id:profile.institution_id,exam_id:examId,attempt_id:attemptId,student_id:attempt.student_id,question_id:q.id,actor_id:uid,action:"mark_saved",previous_marks:null,awarded_marks:marksMap[String(q.id)],evidence:{marking_mode:"manual",feedback:feedbackMap[String(q.id)],rubric_snapshot:q.marking_rubric||q.marking_key||null,grade_result:gradeResult}}));
   const {data:relatedAiItems,error:relatedAiError}=await admin.from("ai_marking_items")
    .select("id,job_id,question_id,suggested_marks").eq("institution_id",profile.institution_id).eq("attempt_id",attemptId).in("question_id",questionIds);
   if(relatedAiError)return reply({error:"Manual marks were saved, but existing AI review records could not be reconciled. Contact support before further changes.",details:relatedAiError.message,marks_saved:true},500);
   for(const ai of relatedAiItems||[]){
    const manualMark=marksMap[String(ai.question_id)];
    if(manualMark===undefined)continue;
    const {error:updateAiError}=await admin.from("ai_marking_items").update({status:"approved",approved_marks:manualMark,lecturer_feedback:feedbackMap[String(ai.question_id)],reviewed_by:uid,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",ai.id);
    if(updateAiError)return reply({error:"Manual marks were saved, but an AI review status could not be reconciled. Contact support before further changes.",details:updateAiError.message,marks_saved:true},500);
    await admin.from("ai_marking_audit").insert({item_id:ai.id,job_id:ai.job_id,institution_id:profile.institution_id,actor_id:uid,event_type:"lecturer_manual_mark_override",previous_value:{suggested_marks:ai.suggested_marks},new_value:{approved_marks:manualMark,feedback:feedbackMap[String(ai.question_id)],marking_mode:"manual"}});
   }
   const {error:auditError}=await admin.from("exam_marking_audit").insert(auditRows);
   if(auditError)return reply({error:"Manual marks were saved, but the audit record could not be completed. Contact support before making further changes.",details:auditError.message,marks_saved:true},500);
   return reply({success:true,status:"manually_marked",marked_count:questions.length,grade_result:gradeResult,message:"Manual marks saved through the official grading workflow. AI marking remains available separately; result approval and publication remain separate."});
  }
  async function verifyItem(item:any){
   const [{data:job},{data:exam},{data:attempt},{data:question}]=await Promise.all([
    admin.from("ai_marking_jobs").select("id,created_by,institution_id,exam_id").eq("id",item.job_id).maybeSingle(),
    admin.from("exams").select("id,created_by,created_by_actor,institution_id").eq("id",(await admin.from("ai_marking_jobs").select("exam_id").eq("id",item.job_id).maybeSingle()).data?.exam_id).maybeSingle(),
    admin.from("exam_attempts").select("id,exam_id,student_id,institution_id,status").eq("id",item.attempt_id).maybeSingle(),
    admin.from("exam_questions").select("id,exam_id,created_by,lecturer_id,institution_id").eq("id",item.question_id).maybeSingle()
   ]);
   if(!job||!exam||!attempt||!question||String(item.institution_id)!==String(profile.institution_id)||String(exam.institution_id)!==String(profile.institution_id)||String(attempt.institution_id)!==String(profile.institution_id)||String(question.institution_id)!==String(profile.institution_id))return false;
   const owns=[exam.created_by,exam.created_by_actor,question.created_by,question.lecturer_id].some(v=>v&&String(v)===uid);
   return privileged||owns||await canManageExam(exam);
  }
  if(action==="list"){
   let q=admin.from("ai_marking_items").select("id,job_id,attempt_id,question_id,institution_id,suggested_marks,maximum_marks,confidence,criterion_scores,feedback,rationale_summary,flags,status,approved_marks,lecturer_feedback,created_at").eq("institution_id",profile.institution_id).order("created_at",{ascending:false}).limit(500);
   const {data:items,error}=await q;
   if(error)return reply({error:"Could not load marking reviews."},500);
   const rows=[];
   for(const item of items||[]){
    if(!await verifyItem(item))continue;
    const [{data:attempt},{data:question},{data:job}]=await Promise.all([
     admin.from("exam_attempts").select("student_id,exam_id").eq("id",item.attempt_id).maybeSingle(),
     admin.from("exam_questions").select("question_number,question_text,question_type,marks").eq("id",item.question_id).maybeSingle(),
     admin.from("ai_marking_jobs").select("exam_id").eq("id",item.job_id).maybeSingle()
    ]);
    const [{data:exam},{data:answer},{data:student}]=await Promise.all([
     admin.from("exams").select("exam_name,title,intake_year,intake_month,block,target_program,assigned_classes").eq("id",job?.exam_id).maybeSingle(),
     admin.from("exam_answers").select("selected_answer").eq("exam_id",job?.exam_id).eq("question_id",item.question_id).eq("student_id",String(attempt?.student_id)).maybeSingle(),
     admin.from("consolidated_user_profiles_table").select("full_name,student_id,admission_number,intake_year,intake_month,program,block,current_block,year_of_study,current_semester").eq("user_id",attempt?.student_id).maybeSingle()
    ]);
    let answerText=String(answer?.selected_answer||"");
    if(!answerText.trim()){
     const {data:draft}=await admin.from("exam_attempt_answer_drafts").select("answer")
      .eq("attempt_id",item.attempt_id).eq("exam_id",job?.exam_id).eq("question_id",item.question_id)
      .eq("student_id",attempt?.student_id).eq("institution_id",profile.institution_id).maybeSingle();
     answerText=String(draft?.answer||"");
    }
    rows.push({...item,exam_id:job?.exam_id,exam_label:exam?.exam_name||exam?.title||"Examination",exam_intake_year:exam?.intake_year||null,exam_intake_month:exam?.intake_month||null,exam_class:exam?.block||exam?.target_program||null,intake_year:student?.intake_year||exam?.intake_year||null,intake_month:student?.intake_month||exam?.intake_month||null,program:student?.program||exam?.target_program||null,class_name:student?.block||student?.current_block||student?.year_of_study||exam?.block||null,question,answer:answerText,student_label:student?.full_name||student?.student_id||student?.admission_number||"Student"});
   }
   return reply({success:true,items:rows});
  }
  if(action==="approve_batch"){
   const entries=Array.isArray(body.items)?body.items:[];
   if(!entries.length||entries.length>100)return reply({error:"Provide 1–100 reviewed question marks."},400);
   const attemptIds=new Set<string>(),marksMap:Record<string,number>={},feedbackMap:Record<string,string>={},loaded:any[]=[];
   for(const entry of entries){
    const id=String(entry.item_id||"");
    const {data:item,error}=await admin.from("ai_marking_items").select("*").eq("id",id).eq("institution_id",profile.institution_id).maybeSingle();
    if(error||!item||!await verifyItem(item))return reply({error:"One or more marking items are missing or outside your access."},404);
    if(item.status==="approved")return reply({error:"A question is already approved. Reopen it before submitting a revised batch."},409);
    const mark=Number(entry.marks);
    if(!Number.isInteger(mark)||mark<0||mark>Number(item.maximum_marks))return reply({error:"A lecturer mark is outside its question maximum."},422);
    attemptIds.add(String(item.attempt_id));marksMap[item.question_id]=mark;feedbackMap[item.question_id]=String(entry.feedback||"").slice(0,4000);loaded.push(item);
   }
   if(attemptIds.size!==1)return reply({error:"A finalisation batch must contain questions from one student's examination attempt."},400);
   const attemptId=[...attemptIds][0];
   const {data:attempt,error:attemptError}=await admin.from("exam_attempts").select("student_id,exam_id,status").eq("id",attemptId).maybeSingle();
   if(attemptError||!attempt||String(attempt.status||"").toLowerCase()!=="submitted")return reply({error:"Student attempt is not available for finalisation."},409);
   const jobIds=[...new Set(loaded.map(x=>x.job_id))];
   const {data:jobs}=await admin.from("ai_marking_jobs").select("id,exam_id").in("id",jobIds);
   const examId=jobs?.[0]?.exam_id;
   if(!examId||jobs?.some((j:any)=>String(j.exam_id)!==String(examId)))return reply({error:"The selected marking items do not belong to one examination."},409);
   const anon=req.headers.get("apikey")||Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
   if(!anon)return reply({error:"Supabase anon/publishable key is not configured."},503);
   const userClient=createClient(url,anon,{global:{headers:{Authorization:auth}},auth:{persistSession:false}});
   const {data:gradeResult,error:gradeError}=await userClient.rpc("grade_subjective_exam_attempt",{p_student_id:attempt.student_id,p_exam_id:examId,p_attempt_id:attemptId,p_marks:marksMap,p_feedback:feedbackMap});
   if(gradeError)return reply({error:"Official grading workflow rejected this student's final marks.",details:gradeError.message},403);
   const now=new Date().toISOString();
   for(const item of loaded){
    const marks=marksMap[item.question_id],feedback=feedbackMap[item.question_id];
    const {error:updateError}=await admin.from("ai_marking_items").update({status:"approved",approved_marks:marks,lecturer_feedback:feedback,reviewed_by:uid,reviewed_at:now,updated_at:now}).eq("id",item.id);
    if(updateError)return reply({error:"Official marks were saved but one AI review status did not update. Contact support before retrying.",details:updateError.message},500);
    await admin.from("ai_marking_audit").insert({item_id:item.id,job_id:item.job_id,institution_id:profile.institution_id,actor_id:uid,event_type:"lecturer_batch_approved",previous_value:{suggested_marks:item.suggested_marks},new_value:{approved_marks:marks,feedback,grade_result:gradeResult}});
   }
   return reply({success:true,status:"approved",approved_count:loaded.length,grade_result:gradeResult,message:"All lecturer-reviewed question marks were saved through the official grading workflow. Result approval and release remain separate."});
  }
  const itemId=String(body.item_id||"");
  if(!itemId)return reply({error:"item_id is required"},400);
  const {data:item,error:ie}=await admin.from("ai_marking_items").select("*").eq("id",itemId).eq("institution_id",profile.institution_id).maybeSingle();
  if(ie||!item||!await verifyItem(item))return reply({error:"Marking item not found or access denied."},404);
  if(action==="reopen"){
   if(item.status!=="approved")return reply({error:"Only an approved answer can be reopened for re-marking."},409);
   const {error:reopenError}=await admin.from("ai_marking_items").update({
    status:"ready_for_review",approved_marks:null,reviewed_by:null,reviewed_at:null,updated_at:new Date().toISOString()
   }).eq("id",itemId).eq("institution_id",profile.institution_id);
   if(reopenError)return reply({error:"Could not reopen this answer for re-marking."},500);
   const {error:auditError}=await admin.from("ai_marking_audit").insert({
    item_id:itemId,job_id:item.job_id,institution_id:profile.institution_id,actor_id:uid,
    event_type:"lecturer_reopened_for_remarking",
    previous_value:{status:item.status,approved_marks:item.approved_marks,lecturer_feedback:item.lecturer_feedback},
    new_value:{status:"ready_for_review",reason:"Lecturer requested re-marking"}
   });
   if(auditError)return reply({error:"Answer was reopened, but its audit entry could not be saved. Contact support.",details:auditError.message},500);
   return reply({success:true,status:"ready_for_review",message:"Answer reopened. Review and approve the revised mark; the existing official mark remains until the revised mark is approved."});
  }
  if(item.status==="approved"&&action!=="reopen")return reply({error:"This answer is already approved. Reopen it for re-marking first."},409);
  if(action==="reject"){
   const note=String(body.note||"").slice(0,2000);
   const {error:ue}=await admin.from("ai_marking_items").update({status:"rejected",reviewed_by:uid,reviewed_at:new Date().toISOString(),lecturer_feedback:note,updated_at:new Date().toISOString()}).eq("id",itemId);
   if(ue)return reply({error:"Could not reject this suggestion."},500);
   await admin.from("ai_marking_audit").insert({item_id:itemId,job_id:item.job_id,institution_id:profile.institution_id,actor_id:uid,event_type:"lecturer_rejected",previous_value:{status:item.status,suggested_marks:item.suggested_marks},new_value:{status:"rejected",note}});
   return reply({success:true,status:"rejected"});
  }
  if(action==="approve"){
   const marks=Number(body.marks),feedback=String(body.feedback||"").slice(0,4000);
   if(!Number.isFinite(marks)||marks<0||marks>Number(item.maximum_marks)||!Number.isInteger(marks))return reply({error:"Enter a whole-number mark within the question maximum."},422);
   const {data:attempt,error:ate}=await admin.from("exam_attempts").select("student_id,exam_id,status").eq("id",item.attempt_id).maybeSingle();
   if(ate||!attempt||!["submitted","completed","pending_review"].includes(String(attempt.status||"").toLowerCase()))return reply({error:"Submitted attempt is no longer available for marking."},409);
   const {data:job}=await admin.from("ai_marking_jobs").select("exam_id").eq("id",item.job_id).maybeSingle();
   const anon=req.headers.get("apikey")||Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
   if(!anon)return reply({error:"Supabase anon/publishable key is not configured for authenticated grade approval."},503);
   const userClient=createClient(url,anon,{global:{headers:{Authorization:auth} },auth:{persistSession:false}});
   const pMarks={[item.question_id]:marks},pFeedback={[item.question_id]:feedback};
   const {data:gradeResult,error:gradeError}=await userClient.rpc("grade_subjective_exam_attempt",{p_student_id:attempt.student_id,p_exam_id:job?.exam_id,p_attempt_id:item.attempt_id,p_marks:pMarks,p_feedback:pFeedback});
   if(gradeError)return reply({error:"Official grading workflow rejected the approval.",details:gradeError.message},403);
   const {error:upError}=await admin.from("ai_marking_items").update({status:"approved",approved_marks:marks,lecturer_feedback:feedback,reviewed_by:uid,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",itemId);
   if(upError)return reply({error:"Marks were saved by the grading workflow, but AI review status did not update. Contact support before retrying.",details:upError.message},500);
   await admin.from("ai_marking_audit").insert({item_id:itemId,job_id:item.job_id,institution_id:profile.institution_id,actor_id:uid,event_type:"lecturer_approved",previous_value:{suggested_marks:item.suggested_marks},new_value:{approved_marks:marks,feedback,grade_result:gradeResult}});
   return reply({success:true,status:"approved",grade_result:gradeResult,message:"Lecturer-approved marks saved. Result release remains a separate approval action."});
  }
  return reply({error:"Unsupported action"},400);
 }catch(e){console.error("ai-marking-review",e);return reply({error:"AI marking review request failed safely."},500);}
});