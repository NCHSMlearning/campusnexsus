/* Campus Nexus — Lecturer My Timetable
 * Read-only view of the institution's approved scheduled_sessions.
 * Tenant + authenticated lecturer identity are mandatory.
 */
(function () {
  'use strict';

  const ROOT_ID = 'lecturer-timetable-content';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[ch]));
  const dateValue = value => value ? new Date(value) : null;
  const formatDate = value => {
    const d = dateValue(value);
    return d && !Number.isNaN(d.getTime()) ? d.toLocaleDateString('en-KE', {
      timeZone:'Africa/Nairobi',weekday:'short',day:'numeric',month:'short',year:'numeric'
    }) : 'Date to be confirmed';
  };
  const formatTime = value => {
    if (!value) return 'Time to be confirmed';
    const parts = String(value).split(':');
    if (parts.length < 2) return esc(value);
    const d = new Date();
    d.setHours(Number(parts[0]), Number(parts[1]), 0, 0);
    return d.toLocaleTimeString('en-KE',{hour:'2-digit',minute:'2-digit',hour12:true,timeZone:'Africa/Nairobi'});
  };

  const Timetable = {
    rows: [],
    loading: false,
    async load() {
      const root = document.getElementById(ROOT_ID);
      if (!root || this.loading) return;
      const db = window.lecturerDB;
      const profile = db?.getCurrentUserProfile?.();
      const client = db?.supabase;
      const userId = String(profile?.user_id || profile?.id || '').trim();
      const institutionId = String(profile?.institution_id || '').trim();
      const staffId = String(profile?.staff_id || '').trim();
      const lecturerName = String(profile?.full_name || profile?.name || profile?.display_name || '').trim();

      if (!client?.from || !userId || !institutionId) {
        root.querySelector('[data-timetable-state]').innerHTML =
          '<div class="lt-empty"><strong>Timetable unavailable</strong><p>Your authenticated lecturer identity or institution could not be verified. Please sign in again or contact your institution administrator.</p></div>';
        return;
      }

      this.loading = true;
      const state = root.querySelector('[data-timetable-state]');
      if (state) state.innerHTML = '<div class="lt-loading"><i class="fas fa-spinner fa-spin"></i> Loading your published timetable…</div>';
      try {
        const assignmentResult = await client.from('lecturer_subject_assignments')
          .select('subject_name,subject_code,program,block')
          .eq('institution_id', institutionId)
          .eq('lecturer_id', userId);
        if (assignmentResult.error) throw assignmentResult.error;
        const assignments = Array.isArray(assignmentResult.data) ? assignmentResult.data : [];
        if (!assignments.length) {
          this.rows = [];
          this.render();
          return;
        }

        const norm = value => String(value || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const ownName = norm(lecturerName);
        const scheduledIdentity = ['lecturer_id.eq.' + userId];
        if (staffId) scheduledIdentity.push('lecturer_staff_id.eq.' + staffId.replace(/[(),]/g, ''));

        // Current scheduling records are stored in scheduled_sessions, while
        // institution timetable publishing also writes institution_timetable_entries.
        // Read both tenant-scoped sources and normalise them for one view.
        const [scheduledResult, institutionResult] = await Promise.all([
          client.from('scheduled_sessions')
            .select('id,title,session_title,session_date,session_time,session_end_time,unit_name,unit_code,course_name,target_program,target_block,block_term,program_type,lecturer_id,lecturer_staff_id,location_name,session_type,approval_status,status,is_active,institution_id')
            .eq('institution_id', institutionId)
            .eq('approval_status', 'approved')
            .eq('is_active', true)
            .or(scheduledIdentity.join(','))
            .order('session_date', { ascending: true }),
          client.from('institution_timetable_entries')
            .select('id,session_title,session_date,start_time,end_time,programme,block,course_name,lecturer_name,venue,session_type,publication_status,institution_id')
            .eq('institution_id', institutionId)
            .eq('publication_status', 'published')
            .order('session_date', { ascending: true })
        ]);
        if (scheduledResult.error && institutionResult.error) throw scheduledResult.error;
        const scheduledRows = scheduledResult.error ? [] : (scheduledResult.data || []);
        const institutionRows = institutionResult.error ? [] : (institutionResult.data || []);

        const scheduled = scheduledRows.map(row => ({...row, __source:'scheduled_sessions'}));
        const institutional = institutionRows.map(row => ({
          ...row,
          title: row.session_title,
          session_time: row.start_time,
          session_end_time: row.end_time,
          unit_name: row.course_name || row.session_title,
          target_program: row.programme,
          target_block: row.block,
          location_name: row.venue,
          __source:'institution_timetable_entries'
        }));
        const allRows = [...scheduled, ...institutional];

        this.rows = allRows.filter(session => assignments.some(assignment => {
          const assignedBlock = norm(assignment.block);
          const sessionBlock = norm(session.target_block || session.block_term || session.block);
          const assignedCode = norm(assignment.subject_code);
          const assignedName = norm(assignment.subject_name);
          const sessionCode = norm(session.unit_code);
          const sessionName = norm(session.unit_name || session.course_name || session.session_title);
          const unitMatches = (assignedCode && sessionCode && assignedCode === sessionCode) ||
            (assignedName && sessionName && (assignedName === sessionName || assignedName.includes(sessionName) || sessionName.includes(assignedName)));
          const blockMatches = !assignedBlock || !sessionBlock || assignedBlock === sessionBlock;
          const rawProgram = String(session.target_program || session.program_type || '').trim();
          const isUuidProgram = /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(rawProgram);
          const programMatches = !assignment.program || !rawProgram || isUuidProgram ||
            norm(assignment.program) === norm(rawProgram);
          const sessionLecturer = norm(session.lecturer_name || '');
          const lecturerMatches = session.__source === 'scheduled_sessions'
            ? String(session.lecturer_id || '') === userId ||
              (!!staffId && String(session.lecturer_staff_id || '') === staffId)
            : (!!ownName && !!sessionLecturer && ownName === sessionLecturer);
          return unitMatches && blockMatches && programMatches && lecturerMatches;
        }));
        // Avoid duplicate display if a session was copied into both timetable sources.
        const seen = new Set();
        this.rows = this.rows.filter(row => {
          const key = [row.session_date, row.session_time || row.start_time, norm(row.unit_name || row.course_name || row.title), norm(row.target_block || row.block)].join('|');
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        this.render();
      } catch (error) {
        console.error('[Lecturer Timetable] Could not load published sessions:', error);
        if (state) state.innerHTML = '<div class="lt-empty"><strong>Could not load your timetable</strong><p>Please refresh. If the problem continues, ask your administrator to check timetable access.</p></div>';
      } finally {
        this.loading = false;
      }
    },

    render() {
      const root = document.getElementById(ROOT_ID);
      if (!root) return;
      const today = new Date();
      today.setHours(0,0,0,0);
      const weekEnd = new Date(today);
      weekEnd.setDate(weekEnd.getDate() + 7);
      const mode = root.querySelector('#ltTimetableRange')?.value || 'all';
      const search = String(root.querySelector('#ltTimetableSearch')?.value || '').trim().toLowerCase();
      const filtered = this.rows.filter(row => {
        const d = dateValue(row.session_date);
        if (mode === 'week' && (!d || d < today || d >= weekEnd)) return false;
        if (mode === 'upcoming' && (!d || d < today)) return false;
        const haystack = [row.title,row.session_title,row.unit_name,row.unit_code,row.course_name,row.target_program,row.target_block,row.block_term,row.location_name,row.session_type].join(' ').toLowerCase();
        return !search || haystack.includes(search);
      });
      const upcoming = this.rows.filter(row => {
        const d = dateValue(row.session_date);
        return d && d >= today;
      }).length;
      const todayCount = this.rows.filter(row => {
        const d = dateValue(row.session_date);
        return d && d.toDateString() === today.toDateString();
      }).length;
      const count = root.querySelector('#ltTimetableCount');
      const todayEl = root.querySelector('#ltTimetableToday');
      const upcomingEl = root.querySelector('#ltTimetableUpcoming');
      if (count) count.textContent = String(filtered.length);
      if (todayEl) todayEl.textContent = String(todayCount);
      if (upcomingEl) upcomingEl.textContent = String(upcoming);

      const state = root.querySelector('[data-timetable-state]');
      if (!state) return;
      if (!filtered.length) {
        state.innerHTML = '<div class="lt-empty"><i class="fas fa-calendar-check"></i><strong>No published sessions found</strong><p>Your approved timetable sessions will appear here once your institution publishes them.</p></div>';
        return;
      }
      const sorted = filtered.slice().sort((a,b) => {
        const ad = String(a.session_date || '');
        const bd = String(b.session_date || '');
        return ad.localeCompare(bd) || String(a.session_time || '').localeCompare(String(b.session_time || ''));
      });
      state.innerHTML = '<div class="lt-table-wrap"><table class="lt-table"><thead><tr><th>Date</th><th>Time</th><th>Unit / Session</th><th>Class</th><th>Venue</th><th>Type</th></tr></thead><tbody>' +
        sorted.map(row => {
          const unit = row.unit_name || row.course_name || row.session_title || row.title || 'Teaching session';
          const klass = [row.target_program || row.program_type, row.target_block || row.block_term].filter(Boolean).join(' · ') || 'Class not specified';
          const time = [formatTime(row.session_time), row.session_end_time ? formatTime(String(row.session_end_time).includes('T') ? new Date(row.session_end_time).toLocaleTimeString('en-GB',{hour12:false}) : row.session_end_time) : ''].filter(Boolean).join(' – ');
          return '<tr><td><strong>' + esc(formatDate(row.session_date)) + '</strong></td><td>' + esc(time) + '</td><td><strong>' + esc(unit) + '</strong><small>' + esc(row.unit_code || row.session_title || '') + '</small></td><td>' + esc(klass) + '</td><td>' + esc(row.location_name || 'To be confirmed') + '</td><td>' + esc(row.session_type || 'Class') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    },

    init() {
      const root = document.getElementById(ROOT_ID);
      if (!root || root.dataset.initialized === 'true') return;
      root.dataset.initialized = 'true';
      root.querySelector('#ltTimetableRefresh')?.addEventListener('click', () => this.load());
      root.querySelector('#ltTimetableRange')?.addEventListener('change', () => this.render());
      root.querySelector('#ltTimetableSearch')?.addEventListener('input', () => this.render());
      document.querySelectorAll('#mainNav a[data-tab="lecturer-timetable"]').forEach(link => {
        link.addEventListener('click', () => this.load());
      });
      this.load();
    }
  };

  window.LecturerTimetable = Timetable;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => Timetable.init(), { once: true });
  } else {
    Timetable.init();
  }
})();
