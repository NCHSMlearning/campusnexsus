set local lock_timeout = '5s';

-- The exam page needs to notice when staff ask it for a camera picture. Only the student's own requests.
create policy student_read_own_snapshot_requests on public.exam_proctoring_logs
  for select to authenticated
  using (event_type = 'snapshot_requested' and student_id = (select auth.uid())::text);
