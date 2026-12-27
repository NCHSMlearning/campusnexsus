import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

function getSecretKey(): string | null {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    return keys.default || null;
  } catch { return null; }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = getSecretKey();
  const authHeader = req.headers.get("Authorization") || "";
  if (!supabaseUrl || !serviceKey || !authHeader.startsWith("Bearer ")) return reply({ error: "Server configuration or authentication is missing." }, 503);

  try {
    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
    const token = authHeader.slice(7);
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return reply({ error: "Your session is invalid or expired." }, 401);
    const userId = authData.user.id;

    const body = await req.json();
    const examId = Number(body.exam_id);
    const attemptId = String(body.attempt_id || "");
    const questionIds = [...new Set((Array.isArray(body.question_ids) ? body.question_ids : [body.question_id]).map((v:any)=>String(v||"")).filter(Boolean))];
    if (!Number.isInteger(examId) || !attemptId || !questionIds.length || questionIds.length > 10) return reply({ error: "Provide an exam, submitted attempt and 1–10 written question IDs per batch." }, 400);

    const { data: profile, error: profileError } = await admin.from("consolidated_user_profiles_table")
      .select("user_id,role,status,login_enabled,institution_id").eq("user_id", userId).maybeSingle();
    if (profileError || !profile || !["lecturer", "institution_admin", "super_admin", "superadmin"].includes(String(profile.role || "").toLowerCase())) return reply({ error: "Only authorized academic staff can request AI marking." }, 403);
    if (profile.status && !["active", "approved"].includes(String(profile.status).toLowerCase())) return reply({ error: "Your account is not active." }, 403);
    if (profile.login_enabled === false) return reply({ error: "Your account access is disabled." }, 403);

    const [{ data: exam, error: examError }, { data: questions, error: questionError }, { data: attempt, error: attemptError }] = await Promise.all([
      admin.from("exams").select("id,title,exam_name,created_by,created_by_actor,institution_id,course_name,course_code,exam_date,block_term,block,target_program,program_type").eq("id", examId).maybeSingle(),
      admin.from("exam_questions").select("id,exam_id,question_text,question_type,marks,marking_key,marking_rubric,created_by,lecturer_id,institution_id,question_number").in("id", questionIds).eq("exam_id", examId),
      admin.from("exam_attempts").select("id,exam_id,student_id,status,institution_id").eq("id", attemptId).eq("exam_id", examId).maybeSingle()
    ]);
    if (examError || questionError || attemptError || !exam || !attempt || !questions || questions.length !== questionIds.length) return reply({ error: "The exam, selected questions or submitted attempt could not be verified." }, 404);
    if (String(profile.institution_id) !== String(exam.institution_id) || String(profile.institution_id) !== String(attempt.institution_id) || questions.some((q:any)=>String(q.institution_id)!==String(profile.institution_id))) return reply({ error: "Institution access mismatch." }, 403);
    const role = String(profile.role).toLowerCase();
    const isPrivileged = ["institution_admin", "super_admin", "superadmin"].includes(role);
    const ownsExam = [exam.created_by, exam.created_by_actor].some(v => v != null && String(v) === userId);
    let assignedToExam = false;
    if (!isPrivileged && !ownsExam) {
      const [{ data: assignments, error: assignmentError }, { data: membership, error: membershipError }, { data: institution, error: institutionError }] = await Promise.all([
        admin.from("lecturer_subject_assignments").select("lecturer_id,subject_name,subject_code,block,academic_year,program,institution_id").eq("institution_id", profile.institution_id).eq("lecturer_id", userId).limit(500),
        admin.from("institution_users").select("status").eq("institution_id", profile.institution_id).eq("user_id", userId).maybeSingle(),
        admin.from("institutions").select("status").eq("id", profile.institution_id).maybeSingle()
      ]);
      if (assignmentError || membershipError || institutionError) return reply({ error: "Could not verify your assigned unit and institutional access before AI marking." }, 500);
      if (String(membership?.status || "").toLowerCase() !== "active" || String(institution?.status || "").toLowerCase() !== "active") return reply({ error: "Your institutional lecturer access is not active." }, 403);
      const year = exam.exam_date ? String(new Date(exam.exam_date).getUTCFullYear()) : String(new Date().getUTCFullYear());
      const block = String(exam.block_term || exam.block || "Unassigned").trim().toLowerCase();
      const program = String(exam.target_program || exam.program_type || "").trim().toLowerCase();
      const subjects = [exam.course_name, exam.course_code, exam.exam_name, exam.title].map(v => String(v || "").trim().toLowerCase()).filter(v => v && !["select course / unit", "select course/unit", "select course"].includes(v));
      assignedToExam = (assignments || []).some((a: any) => {
        const assignedSubjects = [a.subject_name, a.subject_code].map(v => String(v || "").trim().toLowerCase()).filter(Boolean);
        const subjectMatch = subjects.some(s => assignedSubjects.includes(s));
        const programMatch = !String(a.program || "").trim() || !program || String(a.program).trim().toLowerCase() === program;
        return subjectMatch && String(a.block || "").trim().toLowerCase() === block && String(a.academic_year || "").trim() === year && programMatch;
      });
    }
    if (!isPrivileged && !ownsExam && !assignedToExam) return reply({ error: "You are not assigned to mark this examination or unit." }, 403);
    if (String(attempt.status || "").toLowerCase() !== "submitted") return reply({ error: "Only submitted attempts can be AI-marked." }, 409);
    const writtenTypes = ["saq","short_answer","shortanswer","laq","essay","long_answer","longanswer","written","short_answer_question","long_answer_question"];
    if (questions.some((q:any)=>!writtenTypes.includes(String(q.question_type||"").toLowerCase()))) return reply({ error: "Every selected question must be a written SAQ/LAQ question. MCQ marking is unchanged." }, 400);

    const { data: answers, error: answerError } = await admin.from("exam_answers")
      .select("question_id,selected_answer").eq("exam_id",examId).eq("student_id",String(attempt.student_id)).in("question_id",questionIds);
    if (answerError) return reply({ error: "Could not load submitted answers.", details: answerError.message }, 500);
    const { data: drafts, error: draftError } = await admin.from("exam_attempt_answer_drafts")
      .select("question_id,answer").eq("attempt_id",attemptId).eq("exam_id",examId).eq("student_id",attempt.student_id)
      .eq("institution_id",profile.institution_id).in("question_id",questionIds);
    if (draftError) return reply({ error: "Could not load saved submitted responses.", details: draftError.message }, 500);
    const answerMap = new Map((answers||[]).map((a:any)=>[String(a.question_id),String(a.selected_answer||"").trim()]));
    const draftMap = new Map((drafts||[]).map((a:any)=>[String(a.question_id),String(a.answer||"").trim()]));
    const work = questions.map((q:any)=>{
      const answer = answerMap.get(String(q.id)) || draftMap.get(String(q.id)) || "";
      const rubric = q.marking_rubric || q.marking_key || "No lecturer rubric supplied. Assess only against the question and state assumptions; flag for lecturer review.";
      return {id:String(q.id),number:q.question_number,question:String(q.question_text||"").slice(0,5000),type:q.question_type,max_marks:Number(q.marks),rubric:typeof rubric==="string"?rubric:JSON.stringify(rubric),answer:answer.slice(0,9000)};
    });
    if (work.some((q:any)=>!q.answer)) return reply({ error: "One or more selected questions have no saved submitted answer. Refresh the student batch and retry only unanswered items." }, 404);
    if (work.some((q:any)=>!Number.isFinite(q.max_marks)||q.max_marks<=0)) return reply({ error: "A selected question has an invalid maximum mark." }, 422);

    // Idempotency guard: never spend AI tokens regenerating a suggestion for
    // the same submitted answer/rubric, and never regenerate official grades.
    const rubricVersion = "gemini-nursing-rubric-v2-batch";
    for (const q of work) {
      const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(q.answer + q.rubric)));
      q.answer_hash = Array.from(bytes).map(b => b.toString(16).padStart(2, "0")).join("");
      q.item_rubric_version = rubricVersion + "-" + q.answer_hash.slice(0, 12);
    }
    const [{ data: existingItems, error: existingError }, { data: officialGrades, error: officialError }] = await Promise.all([
      admin.from("ai_marking_items").select("id,question_id,answer_hash,rubric_version,status")
        .eq("institution_id", profile.institution_id).eq("attempt_id", attemptId).in("question_id", questionIds),
      admin.from("exam_grades").select("question_id,marks,score,is_subjective_graded")
        .eq("institution_id", profile.institution_id).eq("attempt_id", attemptId).in("question_id", questionIds)
    ]);
    if (existingError || officialError) return reply({ error: "Could not verify existing marks before AI retry.", details: existingError?.message || officialError?.message }, 500);
    const existingKeys = new Set((existingItems || []).map((x:any) => String(x.question_id) + "|" + String(x.rubric_version)));
    const officialIds = new Set((officialGrades || []).filter((g:any) => g.is_subjective_graded === true || g.marks !== null || g.score !== null).map((g:any) => String(g.question_id)));
    const eligibleWork = work.filter((q:any) => !officialIds.has(q.id) && !existingKeys.has(q.id + "|" + q.item_rubric_version));
    const skippedExisting = work.length - eligibleWork.length;
    if (!eligibleWork.length) return reply({
      success: true, processed_items: 0, skipped_existing: skippedExisting, total_items: work.length,
      message: "All selected questions already have saved AI suggestions or official marks. Nothing was regenerated."
    });

    const prompt = `You assist a qualified nursing/health-sciences lecturer. Assess each student's answer independently against its own question and lecturer rubric. Never mix answers or criteria between questions. Award partial credit only for demonstrated correct content; do not use keyword matching alone. For clinical answers, flag unsafe, harmful, or omitted essential interventions for mandatory human review. You do not make final academic decisions. Return ONLY JSON: {"items":[{"question_id":"exact supplied id","suggested_marks":number,"confidence":number 0..1,"criterion_scores":[{"criterion":"...","marks_awarded":number,"max_marks":number,"comment":"..."}],"feedback":"...","rationale_summary":"...","flags":["..."]}]}. Include exactly one item for every question ID. suggested_marks must be 0..maximum. Be conservative with confidence; flag incomplete rubrics.\nBATCH:\n${JSON.stringify(eligibleWork)}`;
    // Build the Gemini request payload once so both providers receive the same valid request.
    const requestBody = JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.2 }
    });
    // APInex is preferred when its server-side key is configured.
    // Only the question, answer and rubric are sent; no student name or ID is included.
    const apinexKey = Deno.env.get("APINEX_API_KEY");
    const apinexModel = Deno.env.get("APINEX_MODEL") || "free/deepseek-v4.1-flash";
    let raw: string | null = null;
    let model = "apinex:" + apinexModel;
    let apinexFailure = "";
    if (apinexKey) {
      try {
        const response = await fetch("https://api.apinex.bond/v1/chat/completions", {
          method: "POST",
          headers: { "Authorization": "Bearer " + apinexKey, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: apinexModel,
            messages: [
              { role: "system", content: "You are a careful nursing and health-sciences marking assistant. Return only valid JSON matching the requested schema. Do not make final academic decisions." },
              { role: "user", content: prompt }
            ],
            temperature: 0.2,
            response_format: { type: "json_object" }
          }),
          signal: AbortSignal.timeout(12000)
        });
        const text = await response.text();
        let data: any = {};
        try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
        if (response.ok) {
          const content = data?.choices?.[0]?.message?.content;
          if (typeof content === "string" && content.trim()) raw = content;
          else apinexFailure = "APInex returned no completion content.";
        } else {
          apinexFailure = "APInex HTTP " + response.status + ": " + String(data?.error?.message || data?.message || "Gateway request failed").slice(0, 500);
        }
      } catch (e) {
        apinexFailure = String((e as Error)?.message || e).slice(0, 500);
      }
      if (!raw) console.warn("APInex unavailable; using direct Gemini fallback.", apinexFailure);
    }

    // Direct Gemini is used only when APInex is unavailable or not configured.
    if (!raw) {
      if (!geminiKey) return reply({ error: apinexKey ? "APInex did not return a usable marking response and GEMINI_API_KEY is not configured for fallback." : "No AI provider is configured. Add APINEX_API_KEY or GEMINI_API_KEY to Supabase Function Secrets.", details: apinexFailure || "APInex API key is missing.", retryable: false }, 503);
      const models = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
      let geminiResponse: Response | null = null;
      let geminiData: any = null;
      let lastProviderMessage = "The AI provider is temporarily unavailable.";
      const modelAttempts: string[] = [];
      for (const candidateModel of models) {
        const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/" + candidateModel + ":generateContent";
        for (let attemptNo = 0; attemptNo < 2; attemptNo++) {
          modelAttempts.push(candidateModel + (attemptNo ? " (retry)" : ""));
          try {
            const response = await fetch(endpoint, {
              method: "POST",
              headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
              body: requestBody,
              signal: AbortSignal.timeout(10000)
            });
            const responseText = await response.text();
            let responseData: any = {};
            try { responseData = responseText ? JSON.parse(responseText) : {}; }
            catch { responseData = { error: { message: responseText.slice(0, 1000) } }; }
            geminiResponse = response;
            geminiData = responseData;
            if (response.ok) break;
            lastProviderMessage = String(responseData?.error?.message || "Gemini provider error").slice(0, 1000);
            if (![408, 429, 500, 502, 503, 504].includes(response.status) || attemptNo === 1) break;
            await new Promise(resolve => setTimeout(resolve, 650));
          } catch (e) {
            geminiResponse = null;
            lastProviderMessage = String((e as Error)?.message || e).slice(0, 500);
            if (attemptNo === 1) break;
            await new Promise(resolve => setTimeout(resolve, 650));
          }
        }
        if (geminiResponse?.ok) {
          model = "gemini:" + candidateModel;
          break;
        }
        if (geminiResponse && ![408, 429, 500, 502, 503, 504].includes(geminiResponse.status)) break;
      }
      if (!geminiResponse?.ok) {
        const status = geminiResponse?.status || 503;
        const retryable = [408, 429, 500, 502, 503, 504].includes(status) || !geminiResponse;
        return reply({
          error: retryable ? "AI marking providers are temporarily busy. No marks were changed. Retry this batch shortly." : "Gemini request failed.",
          provider_status: status, attempted_models: modelAttempts, retryable,
          details: apinexFailure ? apinexFailure + " | " + lastProviderMessage : lastProviderMessage
        }, retryable ? 503 : 502);
      }
      raw = geminiData?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") || null;
      if (!raw) return reply({ error: "Gemini returned no batch marking result." }, 502);
    }
    let parsed: any;
    try { parsed = JSON.parse(raw); }
    catch { return reply({ error: "AI gateway returned invalid batch marking data." }, 502); }
    if(!Array.isArray(parsed.items))return reply({error:"Gemini batch response did not contain question results."},502);
    const resultMap=new Map(parsed.items.map((r:any)=>[String(r.question_id),r]));
    if(eligibleWork.some((q:any)=>!resultMap.has(q.id)))return reply({error:"Gemini omitted one or more questions. No partial batch was saved; retry this batch."},502);
    const jobResult=await admin.from("ai_marking_jobs").insert({institution_id:profile.institution_id,exam_id:examId,created_by:userId,status:"ready_for_review",model:model,rubric_version:rubricVersion,total_items:eligibleWork.length,processed_items:eligibleWork.length,flagged_items:0}).select("id").single();
    if(jobResult.error||!jobResult.data)return reply({error:"Could not create AI marking batch.",details:jobResult.error?.message},500);
    const job=jobResult.data, rows:any[]=[];
    for(const q of eligibleWork){
      const r:any=resultMap.get(q.id),marks=Number(r.suggested_marks),confidence=Number(r.confidence);
      if(!Number.isFinite(marks)||marks<0||marks>q.max_marks||!Number.isFinite(confidence)||confidence<0||confidence>1||!Array.isArray(r.criterion_scores)||!Array.isArray(r.flags))return reply({error:"A question result failed score/schema validation. No official marks were changed."},502);
      const answer=q.answer;
      const answerHash=q.answer_hash;
      rows.push({job_id:job.id,institution_id:profile.institution_id,attempt_id:attemptId,question_id:q.id,answer_hash:answerHash,rubric_version:q.item_rubric_version,suggested_marks:marks,maximum_marks:q.max_marks,confidence,criterion_scores:r.criterion_scores,feedback:String(r.feedback||"").slice(0,4000),rationale_summary:String(r.rationale_summary||"").slice(0,4000),flags:r.flags,status:r.flags.length?"needs_attention":"ready_for_review",approved_marks:null,reviewed_by:null,reviewed_at:null});
    }
    const {data:saved,error:saveError}=await admin.from("ai_marking_items").upsert(rows,{onConflict:"attempt_id,question_id,answer_hash,rubric_version"}).select("id,question_id,status,suggested_marks");
    if(saveError||!saved)return reply({error:"AI suggestions were generated but could not be saved.",details:saveError?.message},500);
    const flagged=rows.filter(r=>r.flags.length).length;
    await admin.from("ai_marking_jobs").update({flagged_items:flagged}).eq("id",job.id);
    await admin.from("ai_marking_audit").insert(saved.map((item:any)=>({item_id:item.id,job_id:job.id,institution_id:profile.institution_id,actor_id:userId,event_type:"ai_batch_suggestion_created",new_value:{suggested_marks:item.suggested_marks,status:item.status,model:model,batch_size:work.length}})));
    return reply({success:true,job_id:job.id,processed_items:saved.length,skipped_existing:skippedExisting,total_items:work.length,flagged_items:flagged,items:saved,message:"Batch AI suggestions saved. Lecturer review and approval are required; no official grade or result was changed."});

  } catch (error) {
    console.error("ai-mark-exam-attempt failed", error);
    return reply({ error: "AI marking could not be completed safely." }, 500);
  }
});