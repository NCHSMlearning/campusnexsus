-- A head of department may approve an exam they created themselves.
do $migration$
declare
  body text;
  block text;
begin
  body := replace(pg_get_functiondef('exam_security.enforce_exam_approval_workflow'::regproc), chr(13), '');
  block := substring(body from '\s*IF NEW\.approval_status = ''approved'' AND OLD\.approval_status IS DISTINCT FROM NEW\.approval_status\s+AND auth\.uid\(\) IN \(OLD\.created_by, OLD\.created_by_actor\) AND private\.is_hod_without_admin\(OLD\.institution_id\) THEN\s+RAISE EXCEPTION [^\n]*\n\s*END IF;');
  if block is null then raise exception 'Expected rule not found'; end if;
  execute replace(body, block, '');
end
$migration$;
