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
    view: 'week',
    anchorDate: new Date(),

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
        this.subscribeLive(client, institutionId, userId);
      } catch (error) {
        console.error('[Lecturer Timetable] Could not load published sessions:', error);
        if (state) state.innerHTML = '<div class="lt-empty"><strong>Could not load your timetable</strong><p>Please refresh. If the problem continues, ask your administrator to check timetable access.</p></div>';
      } finally {
        this.loading = false;
      }
    },

    liveChannel: null,
    subscribeLive(client, institutionId, userId) {
      if (this.liveChannel || !client?.channel) return;
      this.liveChannel = client.channel('lecturer-timetable-live-' + institutionId + '-' + userId)
        .on('postgres_changes', {event:'*',schema:'public',table:'scheduled_sessions',filter:'institution_id=eq.'+institutionId}, () => this.load())
        .on('postgres_changes', {event:'*',schema:'public',table:'institution_timetable_entries',filter:'institution_id=eq.'+institutionId}, () => this.load())
        .on('postgres_changes', {event:'*',schema:'public',table:'lecturer_subject_assignments',filter:'institution_id=eq.'+institutionId}, () => { client.removeChannel(this.liveChannel); this.liveChannel=null; this.load(); })
        .subscribe();
    },

    render() {
      const root = document.getElementById(ROOT_ID);
      if (!root) return;
      const mode = root.querySelector('#ltTimetableRange')?.value || 'all';
      const search = String(root.querySelector('#ltTimetableSearch')?.value || '').trim().toLowerCase();
      const filtered = this.rows.filter(row => {
        const haystack = [row.title,row.session_title,row.unit_name,row.unit_code,row.course_name,row.target_program,row.target_block,row.block_term,row.location_name,row.session_type].join(' ').toLowerCase();
        return !search || haystack.includes(search);
      });
      const today = new Date();
      const localDay = d => new Date(d.getFullYear(),d.getMonth(),d.getDate());
      const startOfWeek = d => { const x=localDay(d); x.setDate(x.getDate()-((x.getDay()+6)%7)); return x; };
      const dayKey = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
      const parseDay = value => {
        if (!value) return null;
        const raw = String(value).trim();
        const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (m) return new Date(Number(m[1]), Number(m[2])-1, Number(m[3]));
        const parsed = new Date(raw);
        return Number.isNaN(parsed.getTime()) ? null : new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
      };
      const toMinutes = value => { const m=String(value||'').match(/(\\d{1,2}):(\\d{2})/); return m ? (+m[1]*60 + +m[2]) : 8*60; };
      const title = row => row.unit_name || row.course_name || row.session_title || row.title || 'Teaching session';
      const weekStart = startOfWeek(this.anchorDate);
      const monthStart = new Date(this.anchorDate.getFullYear(),this.anchorDate.getMonth(),1);
      const monthGridStart = startOfWeek(monthStart);
      const todayCount = this.rows.filter(row => {const d=parseDay(row.session_date);return d&&dayKey(d)===dayKey(today);}).length;
      const upcomingCount = this.rows.filter(row => {const d=parseDay(row.session_date);return d&&dayKey(d)>=dayKey(today);}).length;
      const count = root.querySelector('#ltTimetableCount');
      const todayEl = root.querySelector('#ltTimetableToday');
      const upcomingEl = root.querySelector('#ltTimetableUpcoming');
      if (count) count.textContent = String(filtered.length);
      if (todayEl) todayEl.textContent = String(todayCount);
      if (upcomingEl) upcomingEl.textContent = String(upcomingCount);
      const state = root.querySelector('[data-timetable-state]');
      if (!state) return;
      if (!filtered.length) {
        state.innerHTML = '<div class="lt-empty"><i class="fas fa-calendar-check"></i><strong>No published sessions found</strong><p>Your approved timetable sessions will appear here once your institution publishes them.</p></div>';
        return;
      }
      const dateLabel = d => d.toLocaleDateString('en-KE',{weekday:'short',day:'numeric',month:'short'});
      const eventsFor = d => filtered.filter(row => {const x=parseDay(row.session_date);return x&&dayKey(x)===dayKey(d);});
      const eventHtml = row => {
        const start=row.session_time||row.start_time||'08:00';
        const end=row.session_end_time||row.end_time||'';
        const block=[row.target_program||row.programme||row.program_type,row.target_block||row.block_term||row.block].filter(Boolean).join(' · ');
        return '<div class="lt-event" title="'+esc(title(row))+'"><strong>'+esc(formatTime(start))+'</strong><b>'+esc(title(row))+'</b><span>'+esc([row.unit_code,block].filter(Boolean).join(' · '))+'</span><small><i class="fas fa-location-dot"></i> '+esc(row.location_name||row.venue||'Venue TBA')+'</small></div>';
      };
      const toolbarTitle = root.querySelector('#ltCalendarTitle');
      if (toolbarTitle) toolbarTitle.textContent = this.view==='month'
        ? this.anchorDate.toLocaleDateString('en-KE',{month:'long',year:'numeric'})
        : this.view==='day'
          ? this.anchorDate.toLocaleDateString('en-KE',{weekday:'long',day:'numeric',month:'long',year:'numeric'})
          : dateLabel(weekStart)+' – '+dateLabel(new Date(weekStart.getFullYear(),weekStart.getMonth(),weekStart.getDate()+6));
      const activeButtons = root.querySelectorAll('[data-lt-view]');
      activeButtons.forEach(btn => {btn.classList.toggle('active',btn.dataset.ltView===this.view);btn.setAttribute('aria-pressed',String(btn.dataset.ltView===this.view));});
      if (this.view==='month') {
        const cells=[];
        for(let i=0;i<42;i++){
          const d=new Date(monthGridStart);d.setDate(d.getDate()+i);
          const inMonth=d.getMonth()===this.anchorDate.getMonth();
          cells.push('<div class="lt-month-day'+(inMonth?'':' muted')+(dayKey(d)===dayKey(today)?' today':'')+'"><div class="lt-month-date">'+d.getDate()+'</div>'+eventsFor(d).map(eventHtml).join('')+'</div>');
        }
        state.innerHTML='<div class="lt-month-grid"><div class="lt-weekday">Mon</div><div class="lt-weekday">Tue</div><div class="lt-weekday">Wed</div><div class="lt-weekday">Thu</div><div class="lt-weekday">Fri</div><div class="lt-weekday">Sat</div><div class="lt-weekday">Sun</div>'+cells.join('')+'</div>';
      } else {
        const days=this.view==='day'?[localDay(this.anchorDate)]:Array.from({length:7},(_,i)=>{const d=new Date(weekStart);d.setDate(d.getDate()+i);return d;});
        const hours=Array.from({length:14},(_,i)=>i+7);
        state.innerHTML='<div class="lt-week-grid" style="--lt-days:'+days.length+'"><div class="lt-time-head"></div>'+days.map(d=>'<div class="lt-day-head'+(dayKey(d)===dayKey(today)?' today':'')+'"><b>'+d.toLocaleDateString('en-KE',{weekday:'short'})+'</b><strong>'+d.getDate()+'</strong></div>').join('')+
          hours.map(hour=>'<div class="lt-hour">'+String(hour).padStart(2,'0')+':00</div>'+days.map(d=>'<div class="lt-hour-cell"></div>').join('')).join('')+'</div>';
        const grid=state.querySelector('.lt-week-grid');
        days.forEach((d,index)=>{
          eventsFor(d).forEach(row=>{
            const start=toMinutes(row.session_time||row.start_time);
            const end=row.session_end_time||row.end_time;
            const duration=end?Math.max(30,toMinutes(end)-start):60;
            const top=((start-7*60)/60)*64+42;
            const height=Math.max(38,(duration/60)*64-4);
            const card=document.createElement('div');
            card.className='lt-week-event';
            card.style.top=Math.max(42,top)+'px';
            card.style.height=height+'px';
            card.style.left='calc(58px + (100% - 58px) / '+days.length+' * '+index+')';
            card.style.width='calc((100% - 58px) / '+days.length+' - 4px)';
            card.innerHTML=eventHtml(row);
            grid.appendChild(card);
          });
        });
      }
      if(mode==='week' && this.view==='week'){} // Keep range selector compatible with existing links.
    },
    init() {
      const root = document.getElementById(ROOT_ID);
      if (!root || root.dataset.initialized === 'true') return;
      root.dataset.initialized = 'true';
      root.querySelector('#ltTimetableRefresh')?.addEventListener('click', () => this.load());
      root.querySelector('#ltTimetableRange')?.addEventListener('change', () => this.render());
      root.querySelector('#ltTimetableSearch')?.addEventListener('input', () => this.render());
      root.querySelectorAll('[data-lt-view]').forEach(btn => btn.addEventListener('click', () => { this.view=btn.dataset.ltView; this.render(); }));
      root.querySelector('#ltCalendarPrev')?.addEventListener('click', () => { const step=this.view==='month'?'month':this.view==='day'?'day':'week'; this.anchorDate=new Date(this.anchorDate); this.anchorDate.setDate(this.anchorDate.getDate()+(step==='month'?-30:step==='day'?-1:-7)); this.render(); });
      root.querySelector('#ltCalendarNext')?.addEventListener('click', () => { const step=this.view==='month'?'month':this.view==='day'?'day':'week'; this.anchorDate=new Date(this.anchorDate); this.anchorDate.setDate(this.anchorDate.getDate()+(step==='month'?30:step==='day'?1:7)); this.render(); });
      root.querySelector('#ltCalendarToday')?.addEventListener('click', () => { this.anchorDate=new Date(); this.render(); });
      document.querySelectorAll('#mainNav a[data-tab="lecturer-timetable"]').forEach(link => {
        link.addEventListener('click', () => this.load());
      });
      const startWhenReady = () => {
        const profile = window.lecturerDB?.getCurrentUserProfile?.();
        if (profile?.user_id && profile?.institution_id) { this.load(); return true; }
        return false;
      };
      if (!startWhenReady()) {
        let attempts = 0;
        const retry = window.setInterval(() => {
          attempts += 1;
          if (startWhenReady() || attempts >= 30) window.clearInterval(retry);
        }, 500);
        window.addEventListener('appReady', startWhenReady, {once:true});
        document.addEventListener('visibilitychange', () => { if (!document.hidden) startWhenReady(); });
      }
      window.addEventListener('focus', () => { if (!document.hidden) this.load(); });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) this.load(); });
    }
  };

  window.LecturerTimetable = Timetable;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => Timetable.init(), { once: true });
  } else {
    Timetable.init();
  }
})();
