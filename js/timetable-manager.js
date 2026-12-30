/* ================================================================
   NCHSM STUDENT PORTAL — TIMETABLE MANAGER
   Visual/DOM contract matches #hub-timetable.
   Safe auto-initialization for dynamically injected portal sections.
   Supabase table expected: timetables
   ================================================================ */
(function () {
  'use strict';

  const state = {
    data: [],
    block: '',
    initialized: false,
    loading: false,
    boundContainer: null,
    observerStarted: false,
    retryTimer: null,
    selectedWeek: 'all',
    weeks: [],
    lastError: ''
  };

  const DAYS = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const DAY_ALIASES = {
    mon:'Monday', monday:'Monday',
    tue:'Tuesday', tues:'Tuesday', tuesday:'Tuesday',
    wed:'Wednesday', wednesday:'Wednesday',
    thu:'Thursday', thur:'Thursday', thurs:'Thursday', thursday:'Thursday',
    fri:'Friday', friday:'Friday',
    sat:'Saturday', saturday:'Saturday',
    sun:'Sunday', sunday:'Sunday'
  };

  const esc = (value) => String(value ?? '')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;')
    .replace(/'/g,'&#039;');

  const text = (v, fallback='—') => {
    const s = String(v ?? '').trim();
    return s || fallback;
  };

  const capitalize = (value) => {
    const s = String(value ?? '').trim();
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
  };
  if (typeof window.capitalize !== 'function') window.capitalize = capitalize;

  function getSupabase() {
    const candidates = [
      window.supabase,
      window.supabaseClient,
      window.db?.supabase,
      window.NCHSMLogin?.supabase,
      window.auth?.supabase
    ];
    for (const client of candidates) {
      if (client && typeof client.from === 'function') return client;
    }
    return null;
  }

  function getEl(id) { return document.getElementById(id); }

  function setText(id, value) {
    const el = getEl(id);
    if (el) el.textContent = value;
  }

  function show(id, visible) {
    const el = getEl(id);
    if (!el) return;
    el.hidden = !visible;
  }

  function normalizeDay(value) {
    const key = String(value ?? '').trim().toLowerCase();
    return DAY_ALIASES[key] || capitalize(key);
  }

  function dayIndex(day) {
    const index = DAYS.indexOf(normalizeDay(day));
    return index < 0 ? 99 : index;
  }

  function normalizeTime(value) {
    if (!value) return '';
    let s = String(value).trim().toUpperCase().replace(/\s+/g,' ');
    s = s.replace(/\./g, ':');
    return s;
  }

  function minutesFromTime(value) {
    const s = normalizeTime(value);
    if (!s) return null;
    const m = s.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (!m) return null;
    let h = Number(m[1]), min = Number(m[2]);
    const ap = (m[3] || '').toUpperCase();
    if (ap === 'PM' && h < 12) h += 12;
    if (ap === 'AM' && h === 12) h = 0;
    if (!ap && h <= 7) h += 12; // only a fallback for ambiguous short times
    return h * 60 + min;
  }

  function formatTime(value) {
    const s = normalizeTime(value);
    if (!s) return '—';
    const m = s.match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i);
    if (!m) return s;
    let h = Number(m[1]), min = Number(m[2]);
    const ap = (m[3] || '').toUpperCase();
    if (ap) return `${String(h).padStart(2,'0')}:${String(min).padStart(2,'0')} ${ap}`;
    return `${String(h).padStart(2,'0')}:${String(min).padStart(2,'0')}`;
  }

  function formatRange(start, end) {
    if (!start && !end) return '—';
    if (!end) return formatTime(start);
    return `${formatTime(start)} - ${formatTime(end)}`;
  }

  function first(obj, keys, fallback='') {
    for (const key of keys) {
      if (obj && obj[key] !== undefined && obj[key] !== null && String(obj[key]).trim() !== '') {
        return obj[key];
      }
    }
    return fallback;
  }

  function normalizeRow(row) {
    return {
      id: first(row, ['id','timetable_id'], cryptoSafeId()),
      day: normalizeDay(first(row, ['day_of_week','day','week_day','weekday','dayName'])),
      start: first(row, ['start_time','start','startTime','time_start']),
      end: first(row, ['end_time','end','endTime','time_end']),
      unitCode: first(row, ['unit_code','course_code','code','unitCode','courseCode']),
      unitName: first(row, ['unit_name','course_name','session_name','courseName','title','unit']),
      type: first(row, ['class_type','session_type','type','activity_type'], 'Lecture'),
      venue: first(row, ['venue','room','location','classroom']),
      lecturer: first(row, ['lecturer_name','lecturer','teacher_name','teacher','instructor']),
      notes: first(row, ['notes','description','remarks','comment']),
      week: first(row, ['week','teaching_week','week_number','week_no','teachingWeek'], ''),
      block: first(row, ['block','student_block','class_block'], ''),
      date: String(first(row, ['class_date','session_date'], '')).slice(0, 10)
    };
  }

  function cryptoSafeId() {
    return 'tt_' + Math.random().toString(36).slice(2) + Date.now();
  }

  function extractBlock(profile) {
    if (!profile) return '';
    return first(profile, [
      'block','student_block','current_block','class_block','academic_block',
      'block_name','currentBlock'
    ], '');
  }

  function extractAcademicYear(profile) {
    return first(profile, [
      'academic_year','academicYear','current_academic_year','year_of_study',
      'academic_session'
    ], '');
  }

  async function resolveProfile() {
    const localProfiles = [
      window.currentUserProfile,
      window.studentProfile,
      window.db?.currentUserProfile,
      window.profileModule?.userProfile,
      window.studentModule?.profile
    ];

    for (const profile of localProfiles) {
      if (profile && (extractBlock(profile) || profile.program || profile.admission_number)) {
        return profile;
      }
    }

    const client = getSupabase();
    if (!client) return null;

    try {
      const { data: authData } = await client.auth.getUser();
      const user = authData?.user;
      if (!user) return null;

      const tables = [
        'consolidated_user_profiles_table',
        'consolidated_user_profiles',
        'profiles',
        'students'
      ];

      for (const table of tables) {
        try {
          const { data, error } = await client.from(table)
            .select('*')
            .eq('user_id', user.id)
            .maybeSingle();

          if (!error && data) return data;
        } catch (_) {}
      }

      return user.user_metadata || null;
    } catch (_) {
      return null;
    }
  }

  async function resolveBlock() {
    const profile = await resolveProfile();
    let block = extractBlock(profile);

    if (!block) {
      block = first(window.currentStudent || {}, ['block','student_block','current_block'], '');
    }

    if (!block && window.localStorage) {
      const keys = ['studentProfile','currentUserProfile','student','userProfile'];
      for (const key of keys) {
        try {
          const raw = localStorage.getItem(key);
          if (!raw) continue;
          const parsed = JSON.parse(raw);
          block = extractBlock(parsed);
          if (block) break;
        } catch (_) {}
      }
    }

    return { block: String(block || '').trim(), profile };
  }

  function sortRows(rows) {
    return [...rows].sort((a,b) => {
      if (a.date && b.date && a.date !== b.date) return a.date < b.date ? -1 : 1;
      const d = dayIndex(a.day) - dayIndex(b.day);
      if (d !== 0) return d;
      return (minutesFromTime(a.start) ?? 9999) - (minutesFromTime(b.start) ?? 9999);
    });
  }

  function extractWeekNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    const m = String(value).match(/\d+/);
    return m ? Number(m[0]) : null;
  }

  function buildWeeks(rows) {
    const set = new Set();
    rows.forEach(r => {
      const n = extractWeekNumber(r.week);
      if (n) set.add(n);
    });
    return [...set].sort((a,b)=>a-b);
  }

  function filterRows(rows) {
    if (state.selectedWeek === 'all') return rows;
    const wanted = Number(state.selectedWeek);
    return rows.filter(r => extractWeekNumber(r.week) === wanted);
  }

  function dayClass(day) {
    return {
      Monday:'mon', Tuesday:'tue', Wednesday:'wed',
      Thursday:'thu', Friday:'fri', Saturday:'sat', Sunday:'sun'
    }[normalizeDay(day)] || 'mon';
  }

  function typeClass(type) {
    const s = String(type || '').toLowerCase();
    if (s.includes('tutorial')) return 'tutorial';
    if (s.includes('practical') || s.includes('lab')) return 'practical';
    if (s.includes('clinical')) return 'clinical';
    if (s.includes('exam') || s.includes('osce')) return 'exam';
    return '';
  }

  function renderWeekButtons() {
    const wrap = getEl('week-buttons');
    if (!wrap) return;

    const weeks = state.weeks;
    const total = weeks.length || inferTeachingWeeks(state.data);

    let html = `<button type="button" class="tt-week-btn ${state.selectedWeek==='all'?'active':''}" data-tt-week="all">All Weeks</button>`;

    for (const week of weeks) {
      html += `<button type="button" class="tt-week-btn ${Number(state.selectedWeek)===week?'active':''}" data-tt-week="${week}">Week ${week}</button>`;
    }

    if (!weeks.length && total > 0) {
      for (let i=1;i<=total;i++) {
        html += `<button type="button" class="tt-week-btn ${Number(state.selectedWeek)===i?'active':''}" data-tt-week="${i}">Week ${i}</button>`;
      }
    }

    wrap.innerHTML = html;

    const select = getEl('week-filter-select');
    if (select) {
      select.innerHTML = `<option value="all">All Weeks</option>` +
        Array.from({length: total},(_,i)=>`<option value="${i+1}">Week ${i+1}</option>`).join('');
      select.value = String(state.selectedWeek);
    }
  }

  function inferTeachingWeeks(rows) {
    const nums = rows.map(r=>extractWeekNumber(r.week)).filter(Boolean);
    return nums.length ? Math.max(...nums) : 0;
  }

  function renderStats() {
    const visible = filterRows(state.data);
    setText('timetable-total-count', state.data.length);
    setText('timetable-week-count', Math.max(inferTeachingWeeks(state.data), state.weeks.length));
    setText('timetable-upcoming-count', countUpcomingThisWeek(state.data));
    setText('timetable-status-short', state.data.length ? 'Published' : 'Not Published');

    const last = state.data
      .map(r => first(r, ['updated_at','updatedAt','last_updated','published_at','created_at'], ''))
      .filter(Boolean)
      .sort().pop();

    if (last) {
      const date = new Date(last);
      setText('timetable-last-updated',
        Number.isNaN(date.getTime()) ? `Last updated: ${text(last)}` :
        `Last updated: ${date.toLocaleDateString(undefined,{day:'2-digit',month:'short',year:'numeric'})}`);
    } else {
      setText('timetable-last-updated', state.data.length ? 'Schedule currently published' : 'Waiting for publication');
    }

    const profileYear = extractAcademicYear(window.currentUserProfile || window.studentProfile);
    if (profileYear) setText('timetable-academic-year', `Academic Year ${profileYear}`);
  }

  // The moment a dated class starts or ends, in Kenyan time.
  function classMoment(row, time) {
    const minutes = minutesFromTime(time) ?? 0;
    const pad = n => String(n).padStart(2, '0');
    return new Date(`${row.date}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00+03:00`);
  }

  function countUpcomingThisWeek(rows) {
    if (!rows.length) return 0;
    if (rows.some(r => r.date)) {
      const now = new Date();
      const weekEnd = new Date(now);
      weekEnd.setDate(weekEnd.getDate() + (7 - ((weekEnd.getDay() + 6) % 7)));
      weekEnd.setHours(0, 0, 0, 0);
      return rows.filter(r => r.date && classMoment(r, r.start) >= now && classMoment(r, r.start) < weekEnd).length;
    }
    const today = new Date();
    const todayIndex = (today.getDay() + 6) % 7;
    const nowMin = today.getHours()*60 + today.getMinutes();

    return rows.filter(r => {
      const d = dayIndex(r.day);
      if (d === 99) return false;
      if (d > todayIndex) return true;
      if (d < todayIndex) return false;
      const start = minutesFromTime(r.start);
      return start === null || start >= nowMin;
    }).length;
  }

  function renderNextClass(rows) {
    if (!rows.length) {
      setText('next-class-name','—');
      setText('next-class-time','—');
      setText('next-class-day','—');
      setText('next-class-venue','—');
      setText('next-class-lecturer','—');
      return;
    }

    const now = new Date();
    const todayIndex = (now.getDay()+6)%7;
    const nowMin = now.getHours()*60 + now.getMinutes();

    if (rows.some(r => r.date)) {
      const next = rows.filter(r => r.date && classMoment(r, r.end || r.start) > now)
        .sort((a, b) => classMoment(a, a.start) - classMoment(b, b.start))[0];
      setText('next-class-name', next ? [next.unitCode, next.unitName].filter(Boolean).join(' - ') || 'Scheduled class' : 'No upcoming class');
      setText('next-class-time', next ? formatRange(next.start, next.end) : '—');
      setText('next-class-day', next ? classMoment(next, next.start).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'Africa/Nairobi' }) : '—');
      setText('next-class-venue', next ? next.venue : '—');
      setText('next-class-lecturer', next ? next.lecturer : '—');
      return;
    }

    const candidates = rows.map(r => {
      const d = dayIndex(r.day);
      const start = minutesFromTime(r.start) ?? 0;
      let distance = d - todayIndex;
      if (distance < 0 || (distance === 0 && start < nowMin)) distance += 7;
      return { r, distance, start };
    }).sort((a,b)=>a.distance-b.distance || a.start-b.start);

    const next = candidates[0]?.r;
    if (!next) return;

    setText('next-class-name', [next.unitCode,next.unitName].filter(Boolean).join(' - ') || 'Scheduled class');
    setText('next-class-time', formatRange(next.start,next.end));
    setText('next-class-day', next.day);
    setText('next-class-venue', next.venue);
    setText('next-class-lecturer', next.lecturer);
  }

  // "Sat, 19 Dec", so each row says exactly which day it is.
  function dayLabel(date) {
    return new Date(`${date}T12:00:00+03:00`).toLocaleDateString('en-GB',
      { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Nairobi' });
  }

  function renderTable() {
    const container = getEl('timetable-container');
    if (!container) return;

    const rows = sortRows(filterRows(state.data));
    const weekLabel = state.selectedWeek === 'all'
      ? 'Showing classes for All Weeks'
      : `Showing classes for Week ${state.selectedWeek}`;
    const badge = state.selectedWeek === 'all'
      ? 'All Weeks'
      : `Week ${state.selectedWeek} of ${Math.max(inferTeachingWeeks(state.data),state.weeks.length) || state.selectedWeek}`;

    setText('timetable-week-label', weekLabel);
    setText('timetable-week-badge', badge);
    setText('class-count-display', `${rows.length} class${rows.length===1?'':'es'}`);

    if (!rows.length) {
      container.innerHTML = '';
      show('timetable-empty', true);
      return;
    }

    show('timetable-empty', false);

    container.innerHTML = `
      <table class="tt-table">
        <thead>
          <tr>
            <th>Day</th>
            <th>Time</th>
            <th>Unit Code</th>
            <th>Unit Name</th>
            <th>Type</th>
            <th>Venue</th>
            <th>Lecturer</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(r => `
            <tr>
              <td><span class="tt-day ${dayClass(r.day)}" style="white-space:nowrap">${esc(r.date ? dayLabel(r.date) : text(r.day))}</span></td>
              <td>${esc(formatRange(r.start,r.end))}</td>
              <td><strong>${esc(text(r.unitCode))}</strong></td>
              <td>${esc(text(r.unitName))}</td>
              <td><span class="tt-type ${typeClass(r.type)}">${esc(text(r.type,'Lecture'))}</span></td>
              <td>${esc(text(r.venue))}</td>
              <td>${esc(text(r.lecturer))}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>`;
  }

  function updateBlockUI(block) {
    setText('timetable-block-value', block || 'Block not assigned');
    const hidden = getEl('timetable-block-title');
    if (hidden) hidden.textContent = block || 'Block not assigned';
  }

  // The timetable the institution publishes (the same one the dashboard's
  // "Next class" card reads), limited to this student's cohort.
  async function fetchPublishedTimetable(client, institutionId, block, profile) {
    const [entries, programmes] = await Promise.all([
      client.from('institution_timetable_entries').select('*')
        .eq('institution_id', institutionId).eq('publication_status', 'published')
        .order('session_date', { ascending: true }).order('start_time', { ascending: true }).limit(1500),
      client.from('programs').select('id,program_code,program_name').eq('institution_id', institutionId)
    ]);
    if (entries.error) {
      console.warn('[Student timetable] Published timetable lookup failed:', entries.error.message);
      return [];
    }

    const clean = value => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
    const program = clean(profile?.program || profile?.program_code || profile?.program_name || profile?.department);
    // An entry may name the programme by its code, its full name or its record id.
    const mine = new Set([program]);
    (programmes.data || []).forEach(p => {
      const names = [p.id, p.program_code, p.program_name].map(clean);
      if (names.includes(program)) names.forEach(name => mine.add(name));
    });
    const intake = String(profile?.intake_year || profile?.admission_year || '').trim();
    const year = Number(String(profile?.year_of_study || profile?.current_year || '').match(/\d+/)?.[0] || 0);

    const cohort = (entries.data || []).filter(entry => {
      if (!entry.session_date) return false;
      if (entry.programme && program && !mine.has(clean(entry.programme))) return false;
      if (intake && entry.intake_year && String(entry.intake_year).trim() !== intake) return false;
      if (block && entry.block && clean(entry.block) !== clean(block)) return false;
      const entryYear = Number(String(entry.year_of_study || '').match(/\d+/)?.[0] || 0);
      return !(year && entryYear && entryYear !== year);
    });
    if (!cohort.length) return [];

    const day = value => new Date(`${String(value).slice(0, 10)}T12:00:00+03:00`);
    const mondayOf = value => {
      const date = day(value);
      date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
      return date;
    };
    const firstMonday = mondayOf(cohort[0].session_date);
    return cohort.map(entry => normalizeRow({
      id: entry.id,
      day_of_week: day(entry.session_date).toLocaleDateString('en-US', { weekday: 'long' }),
      session_date: entry.session_date,
      start_time: entry.start_time || '',
      end_time: entry.end_time || '',
      unit_name: entry.session_title || entry.course_name || 'Teaching session',
      session_type: entry.session_type || 'Lecture',
      venue: entry.venue || '',
      lecturer_name: entry.lecturer_name || 'Lecturer not assigned',
      week_number: Math.round((mondayOf(entry.session_date) - firstMonday) / 604800000) + 1,
      block: entry.block || block || '',
      notes: day(entry.session_date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    }));
  }

  async function fetchTimetable(block, profile) {
    const client = getSupabase();
    if (!client) throw new Error('Supabase client is not available yet.');

    const institutionId = window.CURRENT_INSTITUTION_ID || profile?.institution_id || window.currentUserProfile?.institution_id;
    if (!institutionId) throw new Error('Institution assignment is unavailable for timetable lookup.');

    const published = await fetchPublishedTimetable(client, institutionId, block, profile);
    if (published.length) return published;

    // Without a published timetable, fall back to operational sessions. The legacy
    // timetables table remains a read-only fallback while existing institutions
    // complete their timetable transition.
    const { data: sessions, error: sessionError } = await client
      .from('scheduled_sessions')
      .select('id,session_title,title,session_date,session_time,session_end_time,target_program,program_type,block_term,target_block,year_of_study,semester_in_year,semester_number,academic_year,intake_year,unit_name,unit_code,session_type,lecturer_id,location_name,approval_status,status')
      .eq('institution_id', institutionId)
      .or('approval_status.eq.approved,approval_status.is.null')
      .order('session_date', { ascending: true })
      .limit(1500);

    if (!sessionError && Array.isArray(sessions)) {
      // scheduled_sessions.lecturer_id stores the lecturer's auth user UUID.
      // Resolve names in one tenant-scoped lookup (lecturers.user_id), rather
      // than displaying a staff ID or issuing one request per timetable row.
      const lecturerUserIds = [...new Set(sessions.map(s => s.lecturer_id).filter(Boolean))];
      let lecturerNames = new Map();
      if (lecturerUserIds.length) {
        const { data: lecturerRows, error: lecturerLookupError } = await client
          .from('lecturers')
          .select('user_id,full_name')
          .eq('institution_id', institutionId)
          .in('user_id', lecturerUserIds);
        if (lecturerLookupError) {
          console.warn('[Student timetable] Lecturer-name lookup failed:', lecturerLookupError.message);
        } else {
          lecturerNames = new Map((lecturerRows || []).map(row => [String(row.user_id), row.full_name]));
        }

        // Some legacy session records point to auth users whose lecturer
        // directory row is absent. Resolve their tenant profile as a safe
        // fallback so the timetable still shows the stored person's name.
        const unresolvedIds = lecturerUserIds.filter(id => !lecturerNames.has(String(id)));
        if (unresolvedIds.length) {
          const { data: profileRows, error: profileLookupError } = await client
            .from('consolidated_user_profiles_table')
            .select('user_id,full_name')
            .eq('institution_id', institutionId)
            .in('user_id', unresolvedIds);
          if (profileLookupError) {
            console.warn('[Student timetable] Lecturer profile fallback failed:', profileLookupError.message);
          } else {
            (profileRows || []).forEach(row => {
              if (row.full_name) lecturerNames.set(String(row.user_id), row.full_name);
            });
          }
        }
      }
      const clean = value => String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]/g, '');
      const program = String(profile?.program || profile?.program_code || profile?.program_name || profile?.department || '').trim();
      const intake = String(profile?.intake_year || profile?.year_of_intake || profile?.intake || '').match(/\d{4}/)?.[0] || '';
      const studyYear = Number(profile?.year_of_study || profile?.current_year || 0);
      const periodValue = profile?.semester_in_year || profile?.current_period_in_year || profile?.term_in_year || '';
      const periodNumber = Number(String(periodValue).match(/\d+/)?.[0] || 0);
      const profileBlock = String(profile?.block || profile?.current_block || '').trim();
      const cohortSessions = program && intake && studyYear ? sessions.filter(session => {
        if (String(session.status || '').toLowerCase() === 'cancelled') return false;
        const sessionProgram = [session.program_type, session.target_program].filter(Boolean).map(clean);
        if (program && !sessionProgram.includes(clean(program))) return false;
        if (!session.intake_year || String(session.intake_year) !== intake) return false;
        // Lecturer-created sessions may predate the newer year/semester metadata.
        // Enforce those dimensions only when the session actually stores them;
        // always retain programme + intake + block isolation.
        if (studyYear && session.year_of_study && Number(session.year_of_study) !== studyYear) return false;
        if (periodNumber && session.semester_in_year && Number(session.semester_in_year) !== periodNumber) return false;
        const sessionBlock = String(session.block_term || session.target_block || '').trim();
        if (profileBlock && sessionBlock && clean(sessionBlock) !== clean(profileBlock)) return false;
        return !!session.session_date;
      }) : [];

      if (cohortSessions.length) {
        const validDates = cohortSessions.map(s => new Date(s.session_date)).filter(d => !Number.isNaN(d.getTime())).sort((a,b) => a-b);
        const firstDate = validDates[0] || new Date();
        const firstMonday = new Date(firstDate);
        firstMonday.setDate(firstMonday.getDate() - ((firstMonday.getDay() + 6) % 7));
        return cohortSessions.map(session => {
          const date = new Date(session.session_date);
          const monday = new Date(date);
          monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
          const week = Math.max(1, Math.floor((monday - firstMonday) / 604800000) + 1);
          return {
            id: session.id,
            day_of_week: date.toLocaleDateString('en-US', { weekday: 'long' }),
            start_time: session.session_time || '',
            end_time: session.session_end_time || '',
            unit_code: session.unit_code || '',
            unit_name: session.unit_name || session.session_title || session.title || 'Teaching session',
            session_type: session.session_type || 'Lecture',
            venue: session.location_name || '',
            lecturer_name: lecturerNames.get(String(session.lecturer_id || '')) || 'Lecturer not assigned',
            week_number: week,
            block: session.block_term || session.target_block || block || '',
            notes: [date.toLocaleDateString('en-KE'), session.academic_year || ''].filter(Boolean).join(' · ')
          };
        }).map(normalizeRow);
      }
    } else if (sessionError) {
      console.warn('[Student timetable] Operational timetable lookup unavailable; checking legacy published timetable.', sessionError.message);
    }

    let query = client.from('timetables').select('*').eq('institution_id', institutionId);
    if (block) query = query.eq('block', block);
    const { data, error } = await query;
    if (error) throw error;
    return (data || []).map(normalizeRow);
  }

  async function initStudentTimetable(force=false) {
    const container = getEl('timetable-container');
    if (!container) return false;

    if (state.loading) return false;
    if (state.initialized && state.boundContainer === container && !force) return true;

    state.loading = true;
    state.lastError = '';
    state.boundContainer = container;
    show('timetable-loading', true);
    show('timetable-error', false);
    show('timetable-empty', false);

    const btn = getEl('timetable-refresh-btn');
    if (btn) btn.classList.add('is-loading');

    try {
      const resolved = await resolveBlock();
      state.block = resolved.block;
      updateBlockUI(state.block);

      if (!state.block) {
        state.data = [];
        state.weeks = [];
        state.selectedWeek = 'all';
        renderWeekButtons();
        renderStats();
        renderNextClass([]);
        renderTable();
        throw new Error('Student block could not be resolved from the current profile.');
      }

      const rows = await fetchTimetable(state.block, resolved.profile);
      state.data = sortRows(rows);
      state.weeks = buildWeeks(state.data);

      // A previous failed initialization can hide the table container.
      // Always restore visibility once Supabase has returned successfully.
      show('timetable-container', true);

      if (state.selectedWeek !== 'all' && !state.weeks.includes(Number(state.selectedWeek))) {
        state.selectedWeek = 'all';
      }

      renderWeekButtons();
      renderStats();
      renderNextClass(state.data);
      renderTable();

      // Keep the timetable panel available even when no rows are published yet.
      show('timetable-container', true);

      state.initialized = true;
      return true;
    } catch (error) {
      state.lastError = error?.message || String(error);
      console.error('[Timetable] Initialization error:', error);
      state.data = [];
      renderStats();
      renderNextClass([]);
      renderWeekButtons();

      const err = getEl('timetable-error-text');
      if (err) err.textContent = state.lastError;

      show('timetable-container', false);
      show('timetable-empty', false);
      show('timetable-error', true);
      return false;
    } finally {
      state.loading = false;
      show('timetable-loading', false);
      if (btn) btn.classList.remove('is-loading');
    }
  }

  function refreshStudentTimetable() {
    state.initialized = false;
    return initStudentTimetable(true);
  }

  function handleWeekChange(value) {
    state.selectedWeek = value === 'all' ? 'all' : Number(value);
    renderWeekButtons();
    renderStats();
    renderTable();
  }

  function isTimetableTarget(el) {
    if (!el) return false;
    return !!el.closest(
      '[data-tab="timetable"],[data-tab="calendar"],[data-section="timetable"],' +
      '[data-target="timetable"],[data-target="#hub-timetable"],' +
      '#hub-timetable-tab,.timetable-tab,.calendar-tab'
    );
  }

  function sectionExists() {
    return !!document.getElementById('timetable-container');
  }

  function scheduleRetry() {
    if (state.retryTimer) return;
    state.retryTimer = setTimeout(() => {
      state.retryTimer = null;
      if (sectionExists()) initStudentTimetable(false);
    }, 300);
  }

  function startObserver() {
    if (state.observerStarted || !document.body) return;
    state.observerStarted = true;

    const observer = new MutationObserver(() => {
      const current = getEl('timetable-container');
      if (current && current !== state.boundContainer) {
        state.initialized = false;
        state.boundContainer = null;
        scheduleRetry();
      }
    });

    observer.observe(document.body,{childList:true,subtree:true});
  }

  document.addEventListener('click', function (event) {
    const weekBtn = event.target.closest?.('[data-tt-week]');
    if (weekBtn) {
      event.preventDefault();
      handleWeekChange(weekBtn.dataset.ttWeek || 'all');
      return;
    }

    const refresh = event.target.closest?.('#timetable-refresh-btn');
    if (refresh) {
      event.preventDefault();
      refreshStudentTimetable();
      return;
    }

    const full = event.target.closest?.('#view-full-schedule-btn');
    if (full) {
      const container = getEl('hub-timetable');
      if (container) container.scrollIntoView({behavior:'smooth',block:'start'});
      return;
    }

    if (isTimetableTarget(event.target)) scheduleRetry();
  });

  document.addEventListener('change', function (event) {
    if (event.target?.id === 'week-filter-select') {
      handleWeekChange(event.target.value);
    }
  });

  function boot() {
    startObserver();
    if (sectionExists()) {
      initStudentTimetable(false);
    } else {
      scheduleRetry();
    }
  }

  window.addEventListener('DOMContentLoaded', boot, {once:true});
  window.addEventListener('load', boot, {once:true});
  document.addEventListener('appReady', boot);
  document.addEventListener('portalReady', boot);
  document.addEventListener('studentPortalReady', boot);

  window.initStudentTimetable = initStudentTimetable;
  // The published classes, for the Calendar page.
  window.getPublishedClasses = async () => {
    const client = getSupabase();
    const { block, profile } = await resolveBlock();
    const institutionId = window.CURRENT_INSTITUTION_ID || profile?.institution_id || window.currentUserProfile?.institution_id;
    return client && institutionId ? fetchPublishedTimetable(client, institutionId, block, profile) : [];
  };
  window.refreshStudentTimetable = refreshStudentTimetable;
  window.forceRefreshTimetable = refreshStudentTimetable;
  window.getStudentTimetableData = () => [...state.data];
  window.getCurrentStudentBlock = () => state.block;
  window.renderStudentTimetable = renderTable;
  window.getStudentTimetableStatus = () => ({
    initialized:state.initialized,
    loading:state.loading,
    block:state.block,
    count:state.data.length,
    selectedWeek:state.selectedWeek,
    error:state.lastError
  });

  // Immediate attempt for scripts loaded after the portal HTML.
  if (document.readyState !== 'loading') {
    setTimeout(boot, 0);
  }
})();
