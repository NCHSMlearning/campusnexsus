// js/lecturer-sessions.js - COMPLETE WITH TVET + INTAKE YEAR + OCCURRENCE-SAFE ATTENDANCE + GEO COORDINATES
/**
 * NCHSM Lecturer Sessions Module
 * Uses scheduled_sessions table with correct column names
 * ✅ Includes session open/close for student attendance sign-in
 * ✅ STRICT UNIT ASSIGNMENT FILTERING - Same as Resources and Marks
 * ✅ Supports both Nursing (KRCHN) and TVET programs
 * ✅ intake_year taken from lecturer's dropdown selection
 * ✅ lecturer_id populated for proper joins
 * ✅ editSession() — lecturer can edit date/time/location
 * ✅ Each attendance occurrence uses its own scheduled_sessions UUID
 * ✅ Sessions with attendance cannot be reopened/reused
 * ✅ Editing date/time after attendance creates a fresh session UUID
 * ✅ NEW: CAMPUS_LOCATIONS map — auto-populates target lat/lng/radius
 * ✅ NEW: Location-aware target coordinates on create AND edit
 */

const LecturerSessions = {
    sessions: [],
    lecturerAssignmentId: null,
    lecturerUuid: null,
    assignedUnits: [],
    isProcessing: false,
    isTVET: false,
    currentProgram: 'KRCHN',

    // ============================================
    // CAMPUS LOCATIONS — target coordinates for geofencing
    // Add more halls here as you collect their coordinates.
    // Lookup is case-insensitive + substring + "LH6" alias.
    // ============================================
    CAMPUS_LOCATIONS: {
        'lecture hall 6':   { lat: -0.261366, lng: 36.011125, radius: 100 },
        // 'lecture hall 1': { lat: 0, lng: 0, radius: 50 },
        // 'lecture hall 2': { lat: 0, lng: 0, radius: 50 },
        // 'lecture hall 3': { lat: 0, lng: 0, radius: 50 },
        // 'lecture hall 4': { lat: 0, lng: 0, radius: 50 },
        // 'lecture hall 5': { lat: 0, lng: 0, radius: 50 },
        // 'skills lab':     { lat: 0, lng: 0, radius: 60 },
        // 'clinical room 1':{ lat: 0, lng: 0, radius: 75 },
    },

    // Resolve a free-text location name to coordinates.
    // Returns { lat, lng, radius } or null.
    // Venues the institution admin saved for this school.
    venues: [],

    async loadVenues() {
        const institutionId = window.lecturerDB?.getCurrentUserProfile?.()?.institution_id;
        const supabase = window.lecturerDB?.supabase;
        if (!institutionId || !supabase) return;
        const { data, error } = await supabase
            .from('institution_venues')
            .select('venue_name,latitude,longitude,geofence_radius')
            .eq('institution_id', institutionId)
            .eq('is_active', true);
        if (error) { console.warn('Could not load venues:', error.message); return; }
        this.venues = (data || [])
            .filter(v => v.latitude != null && v.longitude != null)
            .map(v => ({ name: String(v.venue_name || '').trim(), lat: Number(v.latitude), lng: Number(v.longitude), radius: Number(v.geofence_radius) || 100 }));
        const list = document.getElementById('campusLocationsList');
        if (list && this.venues.length) {
            list.replaceChildren(...this.venues.map(v => Object.assign(document.createElement('option'), { value: v.name })));
        }
    },

    // Exact name first, then a partial name that fits only one venue.
    findVenue(locationName) {
        const key = String(locationName || '').trim().toLowerCase();
        if (!key) return null;
        const exact = this.venues.find(v => v.name.toLowerCase() === key);
        if (exact) return exact;
        const partial = this.venues.filter(v => {
            const name = v.name.toLowerCase();
            return name && (name.includes(key) || key.includes(name));
        });
        return partial.length === 1 ? partial[0] : null;
    },

    // Target columns for a location that matches a saved venue, otherwise nothing.
    venueTarget(locationName) {
        const venue = this.findVenue(locationName);
        return venue ? { target_latitude: venue.lat, target_longitude: venue.lng, target_radius: venue.radius } : {};
    },

    // True when a session has no coordinates, or carries the built-in
    // Lecture Hall 6 point under some other room's name.
    hasStaleTarget(session) {
        if (!session.target_latitude || !session.target_longitude) return true;
        const hall = this.CAMPUS_LOCATIONS['lecture hall 6'];
        return Math.abs(session.target_latitude - hall.lat) < 1e-5
            && Math.abs(session.target_longitude - hall.lng) < 1e-5
            && !/(lecture hall|\blh)[\s-]*6\b/i.test(session.location_name || '');
    },

    // Admin venues, then places the lecturer has already used.
    savedLocations() {
        const list = this.venues.slice();
        const seen = new Set(list.map(v => v.name.toLowerCase()));
        [...(this.sessions || [])]
            .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
            .forEach(s => {
                const name = String(s.location_name || '').trim();
                if (!name || seen.has(name.toLowerCase()) || this.hasStaleTarget(s)) return;
                seen.add(name.toLowerCase());
                list.push({ name, lat: Number(s.target_latitude), lng: Number(s.target_longitude), radius: Number(s.target_radius) || 100 });
            });
        return list;
    },

    setupAddPicker(force) {
        const input = document.getElementById('sessionLocation');
        if (!input || !window.LecturerVenuePicker) return;
        // Do not wipe a choice the lecturer is in the middle of making.
        if (!force && window.LecturerVenuePicker.get(input.id)?.touched()) return;
        const hint = document.getElementById('locationGeoHint');
        if (hint) hint.style.display = 'none';
        window.LecturerVenuePicker.attach(input, this.savedLocations());
    },

    resolveLocationCoordinates(locationName) {
        if (!locationName) return null;
        const key = String(locationName).trim().toLowerCase();
        if (!key) return null;

        // A school with saved venues must never borrow another campus's coordinates.
        if (this.venues.length) return this.findVenue(key);

        if (this.CAMPUS_LOCATIONS[key]) return this.CAMPUS_LOCATIONS[key];

        for (const [name, coords] of Object.entries(this.CAMPUS_LOCATIONS)) {
            if (key.includes(name) || name.includes(key)) return coords;
        }

        const lhMatch = key.match(/\blh[\s\-]?(\d+)\b/);
        if (lhMatch) {
            const alias = `lecture hall ${lhMatch[1]}`;
            if (this.CAMPUS_LOCATIONS[alias]) return this.CAMPUS_LOCATIONS[alias];
        }

        return null;
    },

    // ============================================
    // PROGRAM TYPE DETECTION
    // ============================================
    getProgramType() {
        return window.CURRENT_PROGRAM_TYPE || 'KRCHN';
    },

    isTVETProgram() {
        return this.getProgramType() === 'TVET';
    },

    getBlockDisplay(blockValue) {
        if (!blockValue) return 'N/A';

        const structureType = this.academicStructure?.type;
        if (structureType) {
            if (structureType === 'Block' && this.getProgramType() === 'TVET') {
                const match = blockValue.match(/^Y(\d)T(\d)$/);
                if (match) return `Year ${parseInt(match[1])} ${['','First','Second','Third'][parseInt(match[2])] || match[2]} Term`;
            }
            if (new RegExp('^' + structureType + '\\s', 'i').test(blockValue)) return blockValue;
            if (blockValue === 'Introductory' || blockValue === 'Final') return blockValue + ' ' + structureType;
            return structureType + ' ' + blockValue;
        }
        const programType = this.getProgramType();
        if (programType === 'TVET') {
            const match = blockValue.match(/^Y(\d)T(\d)$/);
            if (match) {
                const year = parseInt(match[1]);
                const term = parseInt(match[2]);
                const termNames = ['', 'First', 'Second', 'Third'];
                return `Year ${year} ${termNames[term] || term} Term`;
            }
            if (blockValue.includes('Term')) return blockValue;
            if (blockValue === 'Introductory') return '🌟 Introductory Term';
            return blockValue;
        } else {
            if (blockValue.startsWith('Block ')) return blockValue;
            if (blockValue === 'Introductory') return '🌟 Introductory Block';
            if (blockValue === 'Final') return '🏆 Final Block';
            return `Block ${blockValue}`;
        }
    },

    getBlockShortName(blockValue) {
        if (!blockValue) return 'N/A';
        const programType = this.getProgramType();
        if (programType === 'TVET') {
            return blockValue;
        } else {
            if (blockValue.startsWith('Block ')) return blockValue;
            if (blockValue === 'Introductory') return 'Introductory';
            if (blockValue === 'Final') return 'Final';
            return `Block ${blockValue}`;
        }
    },

    getProgramTypeLabel() {
        return this.isTVETProgram() ? '🔧 TVET' : '🎓 Nursing';
    },

    getProgramEmoji() {
        return this.isTVETProgram() ? '🔧' : '🎓';
    },

    // ============================================================
    // SESSION DATE SAFETY
    // A scheduled session is tied to its scheduled date.
    // OPEN/CLOSE/REOPEN never creates a new session ID.
    // ============================================================
    getLocalDateString(date = new Date()) {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    },

    getSessionDateString(session) {
        if (!session?.session_date) return '';
        return String(session.session_date).slice(0, 10);
    },

    async getSessionAttendanceCount(sessionId) {
        const supabase = window.lecturerDB?.supabase;
        if (!supabase || !sessionId) return 0;
        const { count, error } = await supabase
            .from('geo_attendance_logs')
            .select('id', { count: 'exact', head: true })
            .eq('session_id', sessionId)
            .neq('role', 'lecturer');
        if (error) throw error;
        return Number(count || 0);
    },

    async getSessionAttendanceIds(sessionId) {
        const supabase = window.lecturerDB?.supabase;
        if (!supabase || !sessionId) return [];
        const { data, error } = await supabase
            .from('geo_attendance_logs')
            .select('id,user_id,student_id,registration_number,attendance_status,check_in_time,is_verified')
            .eq('session_id', sessionId)
            .neq('role', 'lecturer')
            .order('check_in_time', { ascending: false });
        if (error) throw error;
        return data || [];
    },

    chooseEffectiveAttendanceRows(logs) {
        const map = new Map();
        const rank = (row) => {
            const status = String(row?.attendance_status || '').toLowerCase();
            const present = status === 'present' || status === 'verified' || row?.is_verified === true;
            const absent = status === 'absent';
            return (present ? 3 : (absent ? 1 : 2));
        };
        for (const row of (logs || [])) {
            const key = String(row.user_id || row.student_id || row.registration_number || row.id || '').trim();
            if (!key) continue;
            const old = map.get(key);
            if (!old ||
                rank(row) > rank(old) ||
                (rank(row) === rank(old) &&
                 new Date(row.check_in_time || 0) > new Date(old.check_in_time || 0))) {
                map.set(key, row);
            }
        }
        return [...map.values()];
    },

    // ============================================
    // INITIALIZATION
    // ============================================
    async init() {
        console.log('📅 Initializing Lecturer Sessions...');
        this.currentProgram = this.getProgramType();
        this.isTVET = this.isTVETProgram();
        console.log(`📚 Program Type: ${this.getProgramTypeLabel()}`);
        console.log(`📍 Known campus locations: ${Object.keys(this.CAMPUS_LOCATIONS).length}`);

        await this.resolveLecturerId();
        await this.loadAssignedUnits();
        await this.loadSessions();
        this.startCheckInRefresh();
        this.populateSessionForm();
        this.setupEventListeners();
        this.updateStats();
        console.log('✅ Lecturer Sessions initialized');
    },

    // ============================================
    // RESOLVE THE CORRECT LECTURER ID
    // ============================================
    async resolveLecturerId() {
        try {
            const supabase = window.lecturerDB?.supabase;
            if (!supabase) throw new Error('Supabase client is unavailable.');
            const { data: authData, error: authError } = await supabase.auth.getUser();
            if (authError) throw authError;
            const authId = authData?.user?.id;
            if (!authId) throw new Error('Authenticated lecturer session is unavailable.');
            const { data: identity, error } = await supabase.rpc('current_lecturer_staff_assignment_identity');
            if (error) throw error;
            if (!identity?.id || String(identity.id) !== String(authId) || !identity.assignment_id) throw new Error('Your lecturer account has no unique assignment mapping. Ask the institution administrator to reconcile your lecturer assignments.');
            const profile = window.lecturerDB?.getCurrentUserProfile?.() || {};
            this.lecturerUuid = authId;
            this.lecturerAssignmentId = String(identity.assignment_id);
            this.currentProgram = String(window.CURRENT_PROGRAM || profile.program || identity.program || 'KRCHN').trim();
            this.isTVET = this.currentProgram.toUpperCase() !== 'KRCHN';
            return this.lecturerAssignmentId;
        } catch (error) {
            console.error('[Lecturer Sessions] Secure lecturer identity resolution failed:', error);
            this.lecturerAssignmentId = null;
            this.lecturerUuid = null;
            return null;
        }
    },

    // ============================================
    // LOAD ASSIGNED UNITS
    // ============================================
    async loadAssignedUnits() {
        try {
            const supabase = window.lecturerDB?.supabase;
            if (!supabase) throw new Error('Supabase client is unavailable.');
            const lecturerId = String(this.lecturerAssignmentId || await this.resolveLecturerId() || '');
            if (!lecturerId) throw new Error('Authenticated lecturer assignment identity is unavailable.');
            const profile = window.lecturerDB?.getCurrentUserProfile?.() || {};
            const program = String(this.currentProgram || profile.program || window.CURRENT_PROGRAM || 'KRCHN').trim();
            try {
                if (window.CampusAcademicStructure && profile.institution_id) {
                    this.academicStructure = await window.CampusAcademicStructure.resolve(supabase, profile.institution_id, program);
                }
            } catch (structureError) {
                console.warn('[Lecturer Sessions] Institution academic structure lookup failed:', structureError.message);
                this.academicStructure = null;
            }
            const { data, error } = await supabase.from('lecturer_subject_assignments')
                .select('subject_name, subject_code, block, program, academic_year, lecturer_id')
                .eq('lecturer_id', lecturerId);
            if (error) throw error;
            const norm = value => String(value || '').trim().toLowerCase();
            this.assignedUnits = (data || []).filter(unit => norm(unit.program) === norm(program));
            this.populateUnitDropdowns();
            this.populateBlockDropdown();
            console.log('[Lecturer Sessions] Assigned units loaded:', this.assignedUnits.length, 'for', program);
        } catch (error) {
            console.error('[Lecturer Sessions] Failed to load assigned units:', error);
            this.assignedUnits = [];
            this.populateUnitDropdowns();
            this.populateBlockDropdown();
        }
    },

    // ============================================
    // POPULATE UNIT DROPDOWNS
    // ============================================
    populateUnitDropdowns() {
        const unitSelect = document.getElementById('sessionUnit');
        if (!unitSelect) return;

        const units = this.assignedUnits;
        const typeLabel = this.getProgramTypeLabel();

        if (units && units.length > 0) {
            unitSelect.innerHTML = '<option value="">-- Select Unit --</option>' +
                units.map(u => {
                    const blockDisplay = this.getBlockDisplay(u.block);
                    return `<option value="${u.subject_name}" data-block="${u.block || ''}" data-year="${u.academic_year || ''}">
                        ${u.subject_code ? u.subject_code + ' - ' : ''}${u.subject_name} 
                        (${blockDisplay})
                        ${this.isTVET ? ' 🔧' : ''}
                    </option>`;
                }).join('');
            console.log(`📚 Populated ${units.length} assigned units (${typeLabel})`);
        } else {
            unitSelect.innerHTML = '<option value="">-- No units assigned --</option>';
            console.warn('⚠️ No assigned units to populate');
        }
    },

    // ============================================
    // POPULATE BLOCK DROPDOWN
    // ============================================
    populateBlockDropdown() {
        const blockSelect = document.getElementById('sessionBlockTerm');
        if (!blockSelect) return;

        const blocks = [...new Set(this.assignedUnits.map(u => u.block).filter(Boolean))];

        if (blocks.length > 0) {
            blockSelect.innerHTML = '<option value="">-- Select Block --</option>' +
                blocks.map(b => {
                    const displayName = this.getBlockDisplay(b);
                    return `<option value="${b}">${displayName}</option>`;
                }).join('');
            console.log(`📚 Populated ${blocks.length} blocks`);
        } else {
            blockSelect.innerHTML = '<option value="">-- No blocks assigned --</option>';
        }

        const label = document.getElementById('blockFilterLabel');
        if (label) {
            const blockType = this.academicStructure?.singular || (this.isTVET ? 'Term' : 'Block');
            label.innerHTML = `<i class="fas fa-layer-group" style="color: #4C1D95; width: 18px;"></i> ${blockType}`;
        }
    },

    // ============================================
    // LOAD SESSIONS
    // ============================================
    async loadSessions() {
        try {
            const profile = window.lecturerDB?.getCurrentUserProfile();
            const userId = this.lecturerUuid || profile?.user_id;

            if (!userId) {
                console.warn('No user ID found');
                return;
            }

            const supabase = window.lecturerDB?.supabase;
            if (!supabase) return;

            await this.loadVenues();

            const { data: sessions, error } = await supabase
                .from('scheduled_sessions')
                .select('*')
                .or(`created_by.eq.${userId},lecturer_id.eq.${userId}`)
                .order('created_at', { ascending: false, nullsFirst: false });

            if (error) {
                console.error('Error loading sessions:', error);
                return;
            }

            this.sessions = sessions || [];
            this.setupAddPicker();
            await this.renderSessions();
            this.updateStats();

            console.log(`✅ Loaded ${this.sessions.length} sessions - ${this.getProgramTypeLabel()}`);

        } catch (error) {
            console.error('Failed to load sessions:', error);
            if (window.LecturerUI) {
                window.LecturerUI.showNotification('Failed to load sessions: ' + error.message, 'error');
            }
        }
    },

    // ============================================
    // RENDER SESSIONS
    // ============================================
    async renderSessions() {
        const tbody = document.getElementById('sessionsTable');
        if (!tbody) return;

        const sessions = this.sessions;
        const typeLabel = this.getProgramTypeLabel();

        if (!sessions || sessions.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" style="padding: 50px 20px; text-align: center; color: #94a3b8;">
                        <i class="fas fa-calendar-plus" style="font-size: 48px; display: block; margin-bottom: 15px; color: #e2e8f0;"></i>
                        <h3 style="color: #475569; margin: 0 0 8px 0;">No Sessions Scheduled</h3>
                        <p style="margin: 0; font-size: 16px;">Schedule your first session using the form above. (${typeLabel})</p>
                    </td>
                </tr>
            `;
            return;
        }

        const attendeeCounts = await this.fetchAttendeeCounts(sessions.map(s => s.id)) || {};

        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const statusBadges = {
            'pending': '<span style="background: #fef3c7; color: #92400e; padding: 4px 12px; border-radius: 12px; font-size: 13.5px; font-weight: 500;">⏳ Pending</span>',
            'approved': '<span style="background: #d1fae5; color: #065f46; padding: 4px 12px; border-radius: 12px; font-size: 13.5px; font-weight: 500;">✅ Approved</span>',
            'rejected': '<span style="background: #fee2e2; color: #991b1b; padding: 4px 12px; border-radius: 12px; font-size: 13.5px; font-weight: 500;">❌ Rejected</span>',
            'completed': '<span style="background: #dbeafe; color: #1e40af; padding: 4px 12px; border-radius: 12px; font-size: 13.5px; font-weight: 500;">📌 Completed</span>',
            'active': '<span style="background: #10b981; color: #065f46; padding: 4px 12px; border-radius: 12px; font-size: 13.5px; font-weight: 500;">🟢 Active</span>',
            'closed': '<span style="background: #6b7280; color: #1e293b; padding: 4px 12px; border-radius: 12px; font-size: 13.5px; font-weight: 500;">🔒 Closed</span>',
            'scheduled': '<span style="background: #dbeafe; color: #1e40af; padding: 4px 12px; border-radius: 12px; font-size: 13.5px; font-weight: 500;">📅 Scheduled</span>'
        };

        const sessionTypeLabels = {
            'Class': '📚 Class',
            'Clinical': '🏥 Clinical',
            'Lab': '🔬 Lab',
            'Tutorial': '📝 Tutorial',
            'Exam': '📝 Exam'
        };

        tbody.innerHTML = sessions.map(session => {
            const sessionDate = session.session_date ? new Date(session.session_date) : null;
            const isToday = sessionDate && sessionDate.toDateString() === today.toDateString();
            const isPast = sessionDate && sessionDate < today;
            const isActive = session.status === 'active' || session.is_active === true;

            const dateTime = session.session_date
                ? (this.formatDate(session.session_date)) + (session.session_time ? ' ' + session.session_time : '')
                : 'N/A';

            const status = session.approval_status || 'scheduled';
            const statusBadge = statusBadges[status] || statusBadges.scheduled;

            const sessionType = session.session_type || 'Class';
            const sessionTypeLabel = sessionTypeLabels[sessionType] || sessionType;

            const unitDisplay = session.unit_name || session.course_name || 'N/A';
            const blockDisplay = session.block_display || (session.block_term ? this.getBlockDisplay(session.block_term) : 'N/A');

            const rowStyle = isActive ? 'background: #d1fae5;' : (isToday ? 'background: #dbeafe;' : '');
            const rowClass = isPast && !isActive ? 'opacity: 0.7;' : '';

            // ✅ NEW: geo badge — shows whether session has target coordinates
            const hasGeo = session.target_latitude && session.target_longitude && session.target_radius;
            const geoBadge = hasGeo
                ? `<span title="Geo-target: ${Number(session.target_latitude).toFixed(5)}, ${Number(session.target_longitude).toFixed(5)} (±${session.target_radius}m)" style="font-size:12.5px;background:#d1fae5;color:#065f46;padding:1px 6px;border-radius:8px;margin-left:6px;">📍 geo</span>`
                : `<span title="No target coordinates — students will not be able to check in" style="font-size:12.5px;background:#fef3c7;color:#92400e;padding:1px 6px;border-radius:8px;margin-left:6px;">⚠ no geo</span>`;

            const attendeeCount = attendeeCounts[session.id] || 0;
            const attendeeBadge = this.attendeeBadge(attendeeCount);

            let sessionControls = '';
            if (isActive) {
                sessionControls += `
                    <button type="button" onclick="LecturerSessions.closeSession('${session.id}')" aria-label="Close session" title="Close attendance session" style="background:linear-gradient(135deg,#dc2626,#ef4444);color:white;border:none;padding:8px 13px;border-radius:10px;cursor:pointer;font-size:13px;font-weight:700;display:inline-flex;align-items:center;gap:6px;min-height:36px;box-shadow:0 3px 8px rgba(239,68,68,.2);">
                        <i class="fas fa-stop-circle"></i> Close Session
                    </button>
                `;
            } else if (!['cancelled', 'rejected', 'completed'].includes(String(session.status || '').toLowerCase())) {
                // Always expose lifecycle control; openSession enforces the scheduled date.
                sessionControls += `
                    <button type="button" onclick="LecturerSessions.openSession('${session.id}')" aria-label="Open session" title="Open attendance session" style="background:linear-gradient(135deg,#059669,#10b981);color:white;border:none;padding:8px 13px;border-radius:10px;cursor:pointer;font-size:13px;font-weight:700;display:inline-flex;align-items:center;gap:6px;min-height:36px;box-shadow:0 3px 8px rgba(16,185,129,.2);">
                        <i class="fas fa-play-circle"></i> Open Session
                    </button>
                `;
            }

            const titleDisplay = session.session_title || session.title || 'N/A';
            const isTVET = this.isTVET;

            return `
                <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.2s; ${rowStyle} ${rowClass}" 
                    onmouseover="this.style.background='${isActive ? '#bfdbfe' : (isToday ? '#bfdbfe' : '#f8fafc')}'" 
                    onmouseout="this.style.background='${isActive ? '#d1fae5' : (isToday ? '#dbeafe' : 'transparent')}'">
                    <td style="padding: 14px 18px; font-weight: 600; color: #1e293b;">
                        ${this.escapeHtml(titleDisplay)}
                        ${isTVET ? ' <span style="font-size: 12.5px; background: #8b5cf6; color: white; padding: 2px 8px; border-radius: 10px;">TVET</span>' : ''}
                        ${isActive ? '<span style="font-size: 13px; background: #10b981; color: white; padding: 2px 8px; border-radius: 10px; margin-left: 8px;">🟢 OPEN</span>' : ''}
                        ${isToday && !isActive ? '<span style="font-size: 13px; background: #4C1D95; color: white; padding: 2px 8px; border-radius: 10px; margin-left: 8px;">TODAY</span>' : ''}
                        ${isPast && !isActive ? '<span style="font-size: 13px; color: #94a3b8; margin-left: 8px;">(Past)</span>' : ''}
                        ${geoBadge}
                        <div style="margin-top: 4px;">${statusBadge}</div>
                    </td>
                    <td style="padding: 14px 18px; color: #475569;">
                        ${dateTime}
                    </td>
                    <td style="padding: 14px 18px; color: #475569;">
                        ${sessionTypeLabel}
                    </td>
                    <td style="padding: 14px 18px; color: #475569; font-weight: 500;">
                        ${this.escapeHtml(unitDisplay)}
                        ${session.block_term ? `<div style="font-size: 13px; color: #94a3b8;">${blockDisplay}</div>` : ''}
                    </td>
                    <td style="padding: 14px 18px; color: #475569;">
                        ${this.escapeHtml(session.target_program || 'N/A')}
                        <div style="font-size: 13px; color: #94a3b8;">${blockDisplay} • Intake ${session.intake_year || 'N/A'}</div>
                    </td>
                    <td style="padding: 14px 18px; text-align: center;">
                        <span data-checkin-count="${session.id}">${attendeeBadge}</span>
                    </td>
                    <td style="padding: 14px 18px; text-align: center;">
                        <button onclick="LecturerSessions.viewAttendees('${session.id}')" 
                                style="background: #4C1D95; color: white; border: none; padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 13.5px; display: inline-flex; align-items: center; gap: 3px;"
                                onmouseover="this.style.background='#5b21b6'" onmouseout="this.style.background='#4C1D95'">
                            <i class="fas fa-users"></i> View
                        </button>
                    </td>
                    <td style="padding: 14px 18px; text-align: center;">
                        <div style="display: flex; gap: 4px; justify-content: center; flex-wrap: wrap;">
                            <button onclick="LecturerSessions.editSession('${session.id}')" 
                                    style="background: #6366f1; color: white; border: none; padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 13.5px; display: inline-flex; align-items: center; gap: 3px;"
                                    onmouseover="this.style.background='#4f46e5'" onmouseout="this.style.background='#6366f1'"
                                    title="Edit date / time / location">
                                <i class="fas fa-edit"></i> Edit
                            </button>
                            <button onclick="LecturerSessions.generateAttendanceLink('${session.id}')" 
                                    style="background: #2563eb; color: white; border: none; padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 13.5px; display: inline-flex; align-items: center; gap: 3px;"
                                    onmouseover="this.style.background='#1d4ed8'" onmouseout="this.style.background='#2563eb'">
                                <i class="fas fa-link"></i> Link
                            </button>
                            ${(status === 'pending' || status === 'scheduled') ? `
                                <button onclick="LecturerSessions.cancelSession('${session.id}')" 
                                        style="background: #fee2e2; color: #dc2626; border: none; padding: 6px 10px; border-radius: 6px; cursor: pointer; font-size: 13.5px; display: inline-flex; align-items: center; gap: 3px;"
                                        onmouseover="this.style.background='#fecaca'" onmouseout="this.style.background='#fee2e2'">
                                    <i class="fas fa-times"></i>
                                </button>
                            ` : ''}
                            ${sessionControls}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        const countDisplay = document.getElementById('sessionCountDisplay');
        if (countDisplay) countDisplay.textContent = sessions.length;
    },

    // ============================================
    // GENERATE ATTENDANCE LINK
    // ============================================
    generateAttendanceLink(sessionId) {
        const session = this.sessions.find(s => s.id === sessionId);
        if (!session) {
            window.showNotification('Session not found.', 'error');
            return;
        }

        const link = `${window.location.origin}/student/attendance?session=${encodeURIComponent(sessionId)}`;

        navigator.clipboard?.writeText(link).then(() => {
            window.showNotification('✅ Attendance link copied to clipboard!', 'success');
        }).catch(() => {
            prompt('Copy this link:', link);
        });
    },

    // ============================================
    // EDIT SESSION — update date / time / location + coords
    // ============================================
    async editSession(sessionId) {
        const session = this.sessions.find(s => s.id === sessionId);
        if (!session) {
            window.showNotification('Session not found.', 'error');
            return;
        }

        const profile = window.lecturerDB?.getCurrentUserProfile();
        if (session.created_by !== this.lecturerUuid && session.created_by !== profile?.user_id) {
            window.showNotification('You can only edit your own sessions.', 'warning');
            return;
        }

        const currentDate = session.session_date ? session.session_date.split('T')[0] : '';
        const currentTime = (session.session_time || '09:00').substring(0, 5);
        const currentLocation = session.location_name || '';
        const title = session.session_title || session.title || 'Session';
        const unit = session.unit_name || '';
        const blockDisplay = session.block_display || session.block_term || '';
        const sessionType = session.session_type || 'Class';

        const existing = document.getElementById('editSessionModal');
        if (existing) existing.remove();

        const modal = document.createElement('div');
        modal.id = 'editSessionModal';
        modal.innerHTML = `
            <div style="position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(15,23,42,0.55);backdrop-filter:blur(6px);z-index:999998;display:flex;align-items:center;justify-content:center;padding:16px;animation:fadeInBackdrop 0.25s ease;">
                <div style="background:#fff;border-radius:20px;max-width:520px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,0.35);animation:slideUpModal 0.35s cubic-bezier(0.34,1.56,0.64,1);overflow:hidden;max-height:92vh;display:flex;flex-direction:column;">

                    <div style="background:linear-gradient(135deg,#4f46e5,#7c3aed);padding:20px 24px;color:#fff;">
                        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
                            <div style="flex:1;min-width:0;">
                                <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
                                    <i class="fas fa-edit" style="font-size:16px;opacity:0.9;"></i>
                                    <span style="font-size:13.5px;text-transform:uppercase;letter-spacing:0.5px;opacity:0.85;font-weight:600;">Edit Session</span>
                                </div>
                                <h2 style="margin:0;font-size:18px;font-weight:700;line-height:1.3;word-break:break-word;">${this.escapeHtml(title)}</h2>
                                ${unit ? `<div style="font-size:14.5px;opacity:0.85;margin-top:4px;word-break:break-word;">${this.escapeHtml(unit)}${blockDisplay ? ' · ' + this.escapeHtml(blockDisplay) : ''}</div>` : ''}
                            </div>
                            <button type="button" onclick="window._closeEditSessionModal()" style="background:rgba(255,255,255,0.2);border:none;color:#fff;width:32px;height:32px;border-radius:50%;cursor:pointer;font-size:16px;display:flex;align-items:center;justify-content:center;flex-shrink:0;" aria-label="Close">
                                <i class="fas fa-times"></i>
                            </button>
                        </div>
                    </div>

                    <div style="padding:22px 24px;overflow-y:auto;flex:1;">

                        <div style="display:flex;gap:8px;margin-bottom:18px;flex-wrap:wrap;">
                            <span style="background:#eef2ff;color:#4f46e5;padding:4px 12px;border-radius:12px;font-size:13.5px;font-weight:600;">${this.escapeHtml(sessionType)}</span>
                            ${blockDisplay ? `<span style="background:#f3e8ff;color:#7c3aed;padding:4px 12px;border-radius:12px;font-size:13.5px;font-weight:600;">${this.escapeHtml(blockDisplay)}</span>` : ''}
                            ${session.intake_year ? `<span style="background:#ecfdf5;color:#059669;padding:4px 12px;border-radius:12px;font-size:13.5px;font-weight:600;">Intake ${this.escapeHtml(String(session.intake_year))}</span>` : ''}
                        </div>

                        <label style="display:block;font-size:14.5px;font-weight:600;color:#475569;margin-bottom:6px;">
                            <i class="fas fa-calendar-day" style="color:#4f46e5;margin-right:6px;"></i>Session Date <span style="color:#ef4444;">*</span>
                        </label>
                        <input id="editSessionDate" type="date" value="${currentDate}" required
                               style="width:100%;padding:12px 14px;border:2px solid #e2e8f0;border-radius:10px;font-size:16px;color:#0f172a;outline:none;transition:border 0.2s;margin-bottom:16px;box-sizing:border-box;font-family:inherit;"
                               onfocus="this.style.borderColor='#4f46e5'" onblur="this.style.borderColor='#e2e8f0'" />

                        <label style="display:block;font-size:14.5px;font-weight:600;color:#475569;margin-bottom:6px;">
                            <i class="fas fa-clock" style="color:#4f46e5;margin-right:6px;"></i>Session Time <span style="color:#ef4444;">*</span>
                        </label>
                        <input id="editSessionTime" type="time" value="${currentTime}" required
                               style="width:100%;padding:12px 14px;border:2px solid #e2e8f0;border-radius:10px;font-size:16px;color:#0f172a;outline:none;transition:border 0.2s;margin-bottom:16px;box-sizing:border-box;font-family:inherit;"
                               onfocus="this.style.borderColor='#4f46e5'" onblur="this.style.borderColor='#e2e8f0'" />

                        <label style="display:block;font-size:14.5px;font-weight:600;color:#475569;margin-bottom:6px;">
                            <i class="fas fa-map-marker-alt" style="color:#4f46e5;margin-right:6px;"></i>Location <span style="color:#94a3b8;font-weight:400;">(optional)</span>
                        </label>
                        <input id="editSessionLocation" type="text" value="${this.escapeHtml(currentLocation)}" placeholder="e.g. Lecture Hall 6, Skills Lab"
                               style="width:100%;padding:12px 14px;border:2px solid #e2e8f0;border-radius:10px;font-size:16px;color:#0f172a;outline:none;transition:border 0.2s;box-sizing:border-box;font-family:inherit;"
                               onfocus="this.style.borderColor='#4f46e5'" onblur="this.style.borderColor='#e2e8f0'" />

                        <div style="display:flex;gap:8px;align-items:flex-start;background:#eff6ff;border-radius:10px;padding:10px 12px;margin-top:16px;">
                            <i class="fas fa-info-circle" style="color:#3b82f6;font-size:15px;margin-top:2px;"></i>
                            <div style="font-size:14.5px;color:#1e40af;line-height:1.5;">
                                You may change the date and time at any point. Changing the date reschedules this same session (the session ID remains unchanged), so it can be opened on the new date. Changing the location updates the geo-target coordinates automatically.
                            </div>
                        </div>

                        <div id="editSessionError" style="display:none;background:#fee2e2;color:#991b1b;padding:10px 12px;border-radius:10px;font-size:14.5px;margin-top:12px;"></div>

                    </div>

                    <div style="padding:16px 24px;border-top:1px solid #f1f5f9;display:flex;gap:10px;background:#fafafa;">
                        <button type="button" onclick="window._closeEditSessionModal()"
                                style="flex:1;padding:12px 18px;border:2px solid #e2e8f0;background:#fff;color:#64748b;border-radius:10px;font-size:16px;font-weight:600;cursor:pointer;transition:all 0.15s;font-family:inherit;"
                                onmouseover="this.style.background='#f8fafc'" onmouseout="this.style.background='#fff'">
                            Cancel
                        </button>
                        <button type="button" id="editSessionSaveBtn"
                                style="flex:2;padding:12px 18px;border:none;background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#fff;border-radius:10px;font-size:16px;font-weight:600;cursor:pointer;transition:all 0.15s;display:flex;align-items:center;justify-content:center;gap:8px;font-family:inherit;box-shadow:0 4px 12px rgba(79,70,229,0.3);"
                                onmouseover="this.style.transform='translateY(-1px)';this.style.boxShadow='0 6px 16px rgba(79,70,229,0.4)'"
                                onmouseout="this.style.transform='none';this.style.boxShadow='0 4px 12px rgba(79,70,229,0.3)'">
                            <i class="fas fa-save"></i> Save Changes
                        </button>
                    </div>

                </div>
            </div>
        `;

        document.body.appendChild(modal);
        window.LecturerVenuePicker?.attach(document.getElementById('editSessionLocation'), this.savedLocations(),
            this.hasStaleTarget(session) ? null : { lat: session.target_latitude, lng: session.target_longitude, radius: session.target_radius });

        setTimeout(() => {
            const dateInput = document.getElementById('editSessionDate');
            if (dateInput) dateInput.focus();
        }, 100);

        window._closeEditSessionModal = () => {
            const el = document.getElementById('editSessionModal');
            if (el) {
                el.style.animation = 'fadeInBackdrop 0.2s ease reverse';
                setTimeout(() => el.remove(), 200);
            }
            delete window._closeEditSessionModal;
            delete window._saveEditSession;
        };

        window._saveEditSession = async () => {
            const dateEl = document.getElementById('editSessionDate');
            const timeEl = document.getElementById('editSessionTime');
            const locEl = document.getElementById('editSessionLocation');
            const errorEl = document.getElementById('editSessionError');
            const saveBtn = document.getElementById('editSessionSaveBtn');

            const newDate = (dateEl?.value || '').trim();
            const newTime = (timeEl?.value || '').trim();
            const newLocation = (locEl?.value || '').trim();

            const showError = (msg) => {
                if (errorEl) {
                    errorEl.textContent = msg;
                    errorEl.style.display = 'block';
                }
            };
            if (errorEl) errorEl.style.display = 'none';

            if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
                showError('Please pick a valid date.');
                return;
            }
            if (!/^\d{2}:\d{2}$/.test(newTime)) {
                showError('Please pick a valid time.');
                return;
            }

            if (saveBtn) {
                saveBtn.disabled = true;
                saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Saving...';
                saveBtn.style.opacity = '0.7';
            }

            try {
                const supabase = window.lecturerDB?.supabase;
                if (!supabase) throw new Error('Database not available');

                // RESCHEDULING / OCCURRENCE SAFETY
                // A session ID represents one actual attendance occurrence.
                // If attendance already exists and the date/time is changed, preserve
                // the old occurrence and create a fresh scheduled_sessions row/ID for
                // the new occurrence. If no attendance exists, safely update the same row.
                const oldDate = this.getSessionDateString(session);
                const oldTime = String(session.session_time || '').substring(0, 5);
                const dateChanged = newDate !== oldDate;
                const timeChanged = newTime !== oldTime;

                let attendanceExists = false;
                if (dateChanged || timeChanged) {
                    const { data: existingAttendance, error: attendanceCheckError } = await supabase
                        .from('geo_attendance_logs')
                        .select('id')
                        .eq('session_id', sessionId)
                        .neq('role', 'lecturer')
                        .limit(1);

                    if (attendanceCheckError) throw attendanceCheckError;
                    attendanceExists = Array.isArray(existingAttendance) && existingAttendance.length > 0;
                }

                const updateData = {
                    session_date: newDate,
                    session_time: newTime + ':00',
                    updated_at: new Date().toISOString()
                };

                // Location change → also refresh target coordinates.
                if (newLocation && newLocation !== currentLocation) {
                    updateData.location_name = newLocation;

                    const locationCoords = this.resolveLocationCoordinates(newLocation);
                    console.log('📍 Location changed →', newLocation, '→', locationCoords);

                    if (locationCoords) {
                        updateData.target_latitude  = locationCoords.lat;
                        updateData.target_longitude = locationCoords.lng;
                        updateData.target_radius    = locationCoords.radius;
                    } else {
                        updateData.target_latitude  = null;
                        updateData.target_longitude = null;
                        updateData.target_radius    = 100;
                    }
                }

                // Sessions saved earlier can carry wrong coordinates; the venue wins.
                if (updateData.location_name || this.hasStaleTarget(session)) {
                    Object.assign(updateData, this.venueTarget(updateData.location_name || session.location_name));
                }
                // A spot or distance the lecturer just chose overrides the above.
                const editPicker = window.LecturerVenuePicker?.get('editSessionLocation');
                const chosen = editPicker?.touched() ? editPicker.value() : null;
                if (chosen) {
                    updateData.target_latitude = chosen.lat;
                    updateData.target_longitude = chosen.lng;
                    updateData.target_radius = chosen.radius;
                }

                const ownerId = this.lecturerUuid || profile?.user_id;

                if (attendanceExists && (dateChanged || timeChanged)) {
                    // Preserve the old session + its attendance history.
                    // Clone the scheduled session without the old primary key and
                    // reset attendance lifecycle fields so the new occurrence starts clean.
                    const newSession = { ...session, ...updateData };

                    delete newSession.id;
                    delete newSession.created_at;
                    delete newSession.opened_at;
                    delete newSession.closed_at;
                    delete newSession.updated_at;

                    newSession.status = 'scheduled';
                    newSession.is_active = false;
                    newSession.opened_by = null;
                    newSession.closed_at = null;

                    // Keep the current lecturer as owner.
                    newSession.created_by = ownerId;

                    const { data: createdSession, error: createError } = await supabase
                        .from('scheduled_sessions')
                        .insert(newSession)
                        .select('*')
                        .single();

                    if (createError) throw createError;

                    window.showNotification(
                        `✅ New class occurrence created for ${newDate} at ${newTime}. Previous attendance was preserved.`,
                        'success'
                    );
                    console.log('📅 Rescheduled occurrence:', {
                        old_session_id: sessionId,
                        new_session_id: createdSession?.id,
                        old_date: oldDate,
                        new_date: newDate
                    });
                } else {
                    const { data: updatedSession, error } = await supabase
                        .from('scheduled_sessions')
                        .update(updateData)
                        .eq('id', sessionId)
                        .eq('created_by', ownerId)
                        .select('id')
                        .maybeSingle();

                    if (error) throw error;
                    if (!updatedSession?.id) {
                        throw new Error('No attendance session was updated. Verify that this session belongs to your lecturer account and that your institution permits session updates.');
                    }

                    window.showNotification(
                        dateChanged
                            ? `✅ Session rescheduled to ${newDate} at ${newTime}.`
                            : `✅ Session updated to ${newDate} at ${newTime}.`,
                        'success'
                    );
                }
                window._closeEditSessionModal();
                await this.loadSessions();

            } catch (err) {
                console.error('Error editing session:', err);
                showError('Failed to save: ' + err.message);
                if (saveBtn) {
                    saveBtn.disabled = false;
                    saveBtn.innerHTML = '<i class="fas fa-save"></i> Save Changes';
                    saveBtn.style.opacity = '1';
                }
            }
        };

        const saveBtn = document.getElementById('editSessionSaveBtn');
        if (saveBtn) {
            saveBtn.addEventListener('click', () => window._saveEditSession());
        }

        const keyHandler = (e) => {
            if (e.key === 'Escape') {
                window._closeEditSessionModal();
                document.removeEventListener('keydown', keyHandler);
            } else if (e.key === 'Enter' && !e.shiftKey) {
                const tag = document.activeElement?.tagName?.toLowerCase();
                if (tag !== 'textarea') {
                    e.preventDefault();
                    window._saveEditSession();
                }
            }
        };
        document.addEventListener('keydown', keyHandler);

        const observer = new MutationObserver(() => {
            if (!document.getElementById('editSessionModal')) {
                document.removeEventListener('keydown', keyHandler);
                observer.disconnect();
            }
        });
        observer.observe(document.body, { childList: true });

        modal.addEventListener('click', (e) => {
            if (e.target === modal.firstElementChild) {
                window._closeEditSessionModal();
            }
        });
    },

    // ============================================
    // OPEN SESSION
    // ============================================
    async openSession(sessionId) {
        if (this.isProcessing) return;
        this.isProcessing = true;

        const session = this.sessions.find(s => s.id === sessionId);
        if (!session) {
            window.showNotification('Session not found.', 'error');
            this.isProcessing = false;
            return;
        }

        const profile = window.lecturerDB?.getCurrentUserProfile();
        const lecturerId = this.lecturerUuid || profile?.user_id;

        if (session.created_by !== lecturerId) {
            window.showNotification('You can only manage your own sessions.', 'warning');
            this.isProcessing = false;
            return;
        }

        const sessionDate = this.getSessionDateString(session);
        const today = this.getLocalDateString();

        // A student must never check into a future/past calendar date.
        // The lecturer must open the session on its scheduled date.
        if (sessionDate !== today) {
            window.showNotification(
                sessionDate > today
                    ? `This session is scheduled for ${this.formatDate(sessionDate)}. It can be opened on that date.`
                    : `This session is dated ${this.formatDate(sessionDate)}. Create a new session for today instead.`,
                'warning',
                5000
            );
            this.isProcessing = false;
            return;
        }

        if (session.status === 'active' || session.is_active === true) {
            window.showNotification('This session is already open.', 'info');
            this.isProcessing = false;
            return;
        }

        // 🔓 REOPEN/OPEN THE SAME ATTENDANCE OCCURRENCE
        // Attendance history does NOT prevent reopening this exact session.
        // The session UUID represents the occurrence, so reopening updates the
        // SAME scheduled_sessions row and keeps the SAME session_id on all
        // existing attendance records.
        //
        // Creating a NEW occurrence is handled separately by editSession():
        // when date/time is changed after attendance exists, the old row is
        // preserved and a new scheduled_sessions row (new UUID) is created.
        // Therefore, do NOT block openSession() merely because history exists.

        if (!confirm(`Open "${session.session_title || session.title}" for student attendance?`)) {
            this.isProcessing = false;
            return;
        }

        try {
            const supabase = window.lecturerDB?.supabase;
            if (!supabase) throw new Error('Database connection not available');

            // This row has no previous attendance, so it is safe to open.
            // Keep the same UUID for this single occurrence and clear any stale
            // lifecycle timestamp from an earlier failed/open-close attempt.
            const { data: openedSession, error } = await supabase
                .from('scheduled_sessions')
                .update({
                    status: 'active',
                    is_active: true,
                    opened_at: new Date().toISOString(),
                    closed_at: null,
                    opened_by: profile?.full_name || lecturerId,
                    ...(this.hasStaleTarget(session) ? this.venueTarget(session.location_name) : {})
                })
                .eq('id', sessionId)
                .eq('created_by', lecturerId)
                .select('id')
                .maybeSingle();

            if (error) throw error;
            if (!openedSession?.id) throw new Error('The attendance session was not updated. Confirm that you own this session and have permission to open it.');

            window.showNotification('✅ Session opened! Students can now sign in.', 'success');
            await this.loadSessions();

        } catch (error) {
            console.error('Error opening session:', error);
            window.showNotification('Failed to open session: ' + error.message, 'error');
        } finally {
            this.isProcessing = false;
        }
    },
    // ============================================
    // CLOSE SESSION
    // ============================================
    async closeSession(sessionId) {
        if (this.isProcessing) return;
        this.isProcessing = true;

        const session = this.sessions.find(s => s.id === sessionId);
        if (!session) {
            window.showNotification('Session not found.', 'error');
            this.isProcessing = false;
            return;
        }

        const profile = window.lecturerDB?.getCurrentUserProfile();
        if (session.created_by !== this.lecturerUuid && session.created_by !== profile?.user_id) {
            window.showNotification('You can only manage your own sessions.', 'warning');
            this.isProcessing = false;
            return;
        }

        if (!confirm(`Close "${session.session_title || session.title}" and stop attendance?`)) {
            this.isProcessing = false;
            return;
        }

        try {
            const supabase = window.lecturerDB?.supabase;
            if (!supabase) throw new Error('Database connection not available');

            if (window.LecturerAttendance?.reconcileSessionAttendance) {
                try {
                    const register = await window.LecturerAttendance.reconcileSessionAttendance(sessionId, true);
                    console.log('📋 Final attendance register:', register.summary);
                } catch (attendanceError) {
                    console.error('❌ Attendance finalization failed:', attendanceError);
                    window.showNotification(
                        'Session was not closed because attendance could not be finalized: ' + attendanceError.message,
                        'error'
                    );
                    this.isProcessing = false;
                    return;
                }
            }

            const { data: closedSession, error } = await supabase
                .from('scheduled_sessions')
                .update({
                    status: 'closed',
                    is_active: false,
                    closed_at: new Date().toISOString()
                })
                .eq('id', sessionId)
                // Use the actual owner UUID from the row after validating it above.
                // This also supports profiles where lecturerUuid is not initialized.
                .eq('created_by', session.created_by)
                .select('id')
                .maybeSingle();

            if (error) throw error;
            if (!closedSession?.id) throw new Error('The attendance session was not closed. Confirm ownership and institutional permissions.');

            window.showNotification('✅ Session closed. Full class attendance finalized.', 'success');
            await this.loadSessions();

        } catch (error) {
            console.error('Error closing session:', error);
            window.showNotification('Failed to close session: ' + error.message, 'error');
        } finally {
            this.isProcessing = false;
        }
    },

    // ============================================
    // CHECK-IN COUNTS
    // ============================================
    // A check-in is a student record with a time. Absences typed in by hand are
    // not check-ins. Closing a session keeps the records, so the count stays.
    async fetchAttendeeCounts(ids) {
        const supabase = window.lecturerDB?.supabase;
        if (!supabase || !ids.length) return null;
        try {
            const { data, error } = await supabase
                .from('geo_attendance_logs')
                .select('session_id,user_id,student_id,registration_number,check_in_time,attendance_status,is_manual_entry')
                .in('session_id', ids)
                // neq alone would also drop rows whose role is NULL.
                .or('role.is.null,role.neq.lecturer');
            if (error) throw error;
            const students = {};
            (data || []).forEach(r => {
                const key = r.user_id || r.student_id || r.registration_number;
                const manualAbsence = r.is_manual_entry && String(r.attendance_status || '').toLowerCase() === 'absent';
                if (!r.session_id || !key || !r.check_in_time || manualAbsence) return;
                (students[r.session_id] ||= new Set()).add(String(key));
            });
            return Object.fromEntries(Object.entries(students).map(([id, set]) => [id, set.size]));
        } catch (e) {
            console.warn('⚠️ Could not fetch attendee counts:', e);
            return null;
        }
    },

    attendeeBadge(count) {
        return count
            ? `<span style="background:#d1fae5;color:#065f46;padding:4px 12px;border-radius:12px;font-size:13.5px;font-weight:600;"><i class="fas fa-users"></i> ${count} checked in</span>`
            : '<span style="background:#f1f5f9;color:#64748b;padding:4px 12px;border-radius:12px;font-size:13.5px;font-weight:500;">0 checked in</span>';
    },

    // Update the counts while the table is on screen, without redrawing it.
    startCheckInRefresh() {
        if (this.checkInTimer) return;
        this.checkInTimer = setInterval(async () => {
            if (document.hidden) return;
            const cells = [...document.querySelectorAll('[data-checkin-count]')]
                .filter(cell => cell.getClientRects().length);
            const counts = await this.fetchAttendeeCounts(cells.map(cell => cell.dataset.checkinCount));
            if (!counts) return;
            cells.forEach(cell => { cell.innerHTML = this.attendeeBadge(counts[cell.dataset.checkinCount] || 0); });
        }, 15000);
    },

    // Fill one round slot. Clicking the picture shows it larger.
    fillPhotoSlot(slot, url) {
        const img = new Image();
        img.alt = '';
        img.style.cssText = 'width:100%;height:100%;object-fit:cover;cursor:zoom-in;';
        img.onload = () => slot.replaceChildren(img);
        img.onclick = () => {
            const large = document.createElement('div');
            large.style.cssText = 'position:fixed;inset:0;z-index:1000001;display:flex;align-items:center;justify-content:center;background:rgba(15,23,42,.8);cursor:zoom-out;';
            const copy = new Image();
            copy.alt = slot.title;
            copy.src = url;
            copy.style.cssText = 'max-width:90vw;max-height:80vh;width:340px;object-fit:contain;border-radius:16px;';
            large.append(copy);
            large.onclick = () => large.remove();
            document.body.appendChild(large);
        };
        img.src = url;
    },

    async showCheckInPictures(container) {
        const storage = window.lecturerDB?.supabase?.storage;
        if (!storage) return;
        const slots = [...container.querySelectorAll('[data-checkin-photo]')].filter(slot => slot.dataset.checkinPhoto);
        await Promise.all(slots.map(async slot => {
            const { data } = await storage.from('attendance-faces').createSignedUrl(slot.dataset.checkinPhoto, 600);
            if (data?.signedUrl) this.fillPhotoSlot(slot, data.signedUrl);
        }));
    },

    // Profile photos for the attendee list. A photo the viewer may not read is
    // skipped, and the initials stay in its place.
    async showAttendeePhotos(container) {
        const supabase = window.lecturerDB?.supabase;
        const slots = [...container.querySelectorAll('[data-photo-user]')].filter(slot => slot.dataset.photoUser);
        if (!supabase || !slots.length) return;
        try {
            const { data, error } = await supabase.from('consolidated_user_profiles_table')
                .select('user_id,profile_photo_url,passport_url')
                .in('user_id', slots.map(slot => slot.dataset.photoUser));
            if (error) throw error;
            const profiles = new Map((data || []).map(row => [String(row.user_id), row]));
            await Promise.all(slots.map(async slot => {
                const url = await this.resolvePhotoUrl(profiles.get(slot.dataset.photoUser));
                if (!url) return;
                this.fillPhotoSlot(slot, url);
            }));
        } catch (e) {
            console.warn('⚠️ Could not load attendee photos:', e);
        }
    },

    async resolvePhotoUrl(profile) {
        const value = String(profile?.profile_photo_url || profile?.passport_url || '').trim();
        if (!value) return null;
        let bucket = profile.profile_photo_url ? 'user-documents' : 'passports';
        let path = value;
        const stored = value.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+?)(?:\?.*)?$/);
        if (stored) {
            bucket = decodeURIComponent(stored[1]);
            path = decodeURIComponent(stored[2]);
        } else if (/^https?:\/\//i.test(value)) {
            return value;
        } else if (/^(user-documents|passports)\//.test(value)) {
            bucket = value.split('/')[0];
            path = value.slice(bucket.length + 1);
        } else if (/^(profiles|documents)\//.test(value)) {
            bucket = 'user-documents';
        } else if (profile.profile_photo_url) {
            path = `profiles/${profile.user_id}/${value}`;
        }
        const { data } = await window.lecturerDB.supabase.storage.from(bucket).createSignedUrl(path, 600);
        return data?.signedUrl || null;
    },

    // ============================================
    // VIEW ATTENDEES
    // ============================================
    async viewAttendees(sessionId) {
        const session = (this.sessions || []).find(s => String(s.id) === String(sessionId));
        if (!session) { window.showNotification('Session not found.', 'error'); return; }
        const profile = window.lecturerDB?.getCurrentUserProfile();
        const currentUserId = this.lecturerUuid || profile?.user_id;
        if (session.created_by && String(session.created_by) !== String(currentUserId)) {
            window.showNotification('You can only view attendees for your own sessions.', 'warning'); return;
        }

        try {
            if (!window.lecturerDB?.supabase) throw new Error('Database connection not available');
            let register = null;
            if (window.LecturerAttendance?.getSessionAttendanceRegister) {
                register = await window.LecturerAttendance.getSessionAttendanceRegister(session, false);
            }
            if (!register?.rows) {
                const { data, error } = await window.lecturerDB.supabase.from('geo_attendance_logs')
                    .select('*').eq('session_id', sessionId).order('check_in_time', { ascending: false });
                if (error) throw error;
                const logs = this.chooseEffectiveAttendanceRows((data || []).filter(a => a.role !== 'lecturer'));
                register = { rows: logs.map(log => ({student:{name:log.student_name,student_id:log.registration_number || log.student_id},log,status:log.attendance_status || 'Pending'})),
                    summary:{total:logs.length,present:logs.filter(a=>['present','verified'].includes(String(a.attendance_status||'').toLowerCase())).length,absent:logs.filter(a=>String(a.attendance_status||'').toLowerCase()==='absent').length,pending:logs.filter(a=>String(a.attendance_status||'').toLowerCase()==='pending').length} };
            }

            const rows = [...(register.rows || [])], summary = { ...(register.summary || {}) };
            // Show anyone who checked in but is not on this unit's roster, so the
            // list never has fewer people than the checked-in count.
            const listed = new Set(rows.flatMap(row => [row.student?.user_id, row.student?.student_id, row.log?.user_id, row.log?.student_id]).filter(Boolean).map(String));
            (register.logs || []).forEach(log => {
                const keys = [log.user_id, log.student_id, log.registration_number].filter(Boolean).map(String);
                if (!keys.length || keys.some(key => listed.has(key))) return;
                keys.forEach(key => listed.add(key));
                rows.push({ student: { user_id: log.user_id, name: log.student_name, student_id: log.registration_number || log.student_id }, log, status: log.attendance_status || 'Pending' });
            });
            const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
            const dateLabel = session.session_date ? new Date(session.session_date).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'Africa/Nairobi'}) : 'Date not set';
            const statusStyle = status => { const key=String(status||'').toLowerCase(); return key==='present'?'background:#dcfce7;color:#166534':(['absent','not checked in'].includes(key)?'background:#fee2e2;color:#991b1b':'background:#fef3c7;color:#92400e'); };
            document.getElementById('sessionAttendeesModal')?.remove();
            const modal=document.createElement('div'); modal.id='sessionAttendeesModal';
            modal.innerHTML=`
                <div data-attendees-backdrop style="position:fixed;inset:0;z-index:1000000;background:rgba(15,23,42,.68);backdrop-filter:blur(5px);display:flex;align-items:center;justify-content:center;padding:18px;">
                  <section role="dialog" aria-modal="true" aria-labelledby="sessionAttendeesTitle" style="background:#fff;width:min(960px,100%);max-height:92vh;border-radius:20px;box-shadow:0 24px 80px rgba(0,0,0,.28);display:flex;flex-direction:column;overflow:hidden;">
                    <header style="padding:22px 26px;background:linear-gradient(120deg,#102a43,#145b68);color:white;display:flex;justify-content:space-between;gap:16px;align-items:flex-start;">
                      <div><div style="font-size:13.5px;letter-spacing:1.4px;text-transform:uppercase;opacity:.78;font-weight:700;">Session attendance</div><h2 id="sessionAttendeesTitle" style="font-size:22px;margin:6px 0 4px;">${esc(session.session_title||session.unit_name||session.title||'Class session')}</h2><div style="font-size:15px;opacity:.88;">${esc(session.unit_name||'')} · ${esc(session.target_program||session.program||'')} · ${esc(session.target_block||session.block||'')} · ${dateLabel}</div></div>
                      <button type="button" data-close-attendees aria-label="Close" style="border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.13);color:#fff;width:36px;height:36px;border-radius:11px;font-size:20px;cursor:pointer;">&times;</button>
                    </header>
                    <div style="padding:18px 24px 12px;overflow:auto;">
                      <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:18px;">
                        <div style="padding:14px;border:1px solid #e2e8f0;border-radius:13px;background:#f8fafc;"><div style="font-size:13.5px;color:#64748b;">Total roster</div><strong style="font-size:25px;">${Number(summary.total||rows.length)}</strong></div>
                        <div style="padding:14px;border:1px solid #bbf7d0;border-radius:13px;background:#f0fdf4;"><div style="font-size:13.5px;color:#166534;">Present</div><strong style="font-size:25px;color:#166534;">${Number(summary.present||0)}</strong></div>
                        <div style="padding:14px;border:1px solid #fecaca;border-radius:13px;background:#fef2f2;"><div style="font-size:13.5px;color:#991b1b;">Absent</div><strong style="font-size:25px;color:#991b1b;">${Number(summary.absent||0)}</strong></div>
                        <div style="padding:14px;border:1px solid #fde68a;border-radius:13px;background:#fffbeb;"><div style="font-size:13.5px;color:#92400e;">Pending review</div><strong style="font-size:25px;color:#92400e;">${Number(summary.pending||0)}</strong></div>
                      </div>
                      <div style="display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:12px;"><strong style="font-size:16px;">Student register <span style="font-size:14.5px;font-weight:500;color:#64748b;">(${rows.length} students)</span></strong><input id="sessionAttendeesSearch" type="search" placeholder="Search name or admission number…" style="width:min(320px,100%);padding:10px 13px;border:1px solid #cbd5e1;border-radius:10px;font:inherit;"></div>
                      <div style="overflow:auto;border:1px solid #e2e8f0;border-radius:12px;"><table style="width:100%;border-collapse:collapse;min-width:620px;font-size:15px;"><thead style="background:#f8fafc;"><tr><th style="padding:12px;text-align:left;width:64px;">Check-in</th><th style="padding:12px;text-align:left;width:64px;">Profile</th><th style="padding:12px;text-align:left;"># / Student</th><th style="padding:12px;text-align:left;">Admission No.</th><th style="padding:12px;text-align:left;">Time</th><th style="padding:12px;text-align:left;">Distance</th><th style="padding:12px;text-align:left;">Status</th></tr></thead><tbody>${rows.map((row,index)=>{const student=row.student||{},log=row.log||{},name=student.name||log.student_name||'Unknown student',reg=student.registration_number||student.student_id||log.registration_number||log.student_id||'—',time=log.check_in_time?new Date(log.check_in_time).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Nairobi'}):'—',distance=log.distance_meters!==null&&log.distance_meters!==undefined?Math.round(Number(log.distance_meters))+' m':'—',status=row.status||'Not Checked In';return `<tr data-attendee-row data-search="${esc(name+' '+reg).toLowerCase()}" style="border-top:1px solid #eef2f7;"><td style="padding:8px 12px;"><span data-checkin-photo="${esc(log.face_photo_path||'')}" title="${log.face_photo_path?'Picture taken at check-in':'No check-in picture'}" style="display:flex;width:42px;height:42px;border-radius:50%;overflow:hidden;background:#e2e8f0;color:#94a3b8;align-items:center;justify-content:center;">—</span></td><td style="padding:8px 12px;"><span data-photo-user="${esc(student.user_id||log.user_id||'')}" title="Profile photo" style="display:flex;width:42px;height:42px;border-radius:50%;overflow:hidden;background:#e2e8f0;color:#475569;align-items:center;justify-content:center;font-weight:700;font-size:13.5px;">${esc(name.split(/\s+/).slice(0,2).map(part=>part[0]||'').join('').toUpperCase())}</span></td><td style="padding:12px;"><strong>${index+1}. ${esc(name)}</strong></td><td style="padding:12px;color:#64748b;">${esc(reg)}</td><td style="padding:12px;">${time}</td><td style="padding:12px;">${esc(distance)}</td><td style="padding:12px;"><span style="display:inline-flex;padding:5px 9px;border-radius:999px;font-size:13.5px;font-weight:700;${statusStyle(status)};">${esc(status)}</span>${log.is_verified===false&&String(status).toLowerCase()==='present'?'<div style="font-size:13px;color:#a16207;margin-top:4px;">GPS verification pending</div>':''}</td></tr>`;}).join('')}</tbody></table></div>
                    </div>
                    <footer style="padding:14px 24px;border-top:1px solid #e2e8f0;display:flex;justify-content:space-between;align-items:center;gap:12px;background:#f8fafc;"><span style="font-size:13.5px;color:#64748b;">Read-only attendance overview.</span><button type="button" data-close-attendees style="padding:10px 18px;background:#123b50;color:#fff;border:0;border-radius:10px;font-weight:700;cursor:pointer;">Close</button></footer>
                  </section>
                </div>`;
            document.body.appendChild(modal);
            this.showAttendeePhotos(modal);
            this.showCheckInPictures(modal);
            const close=()=>{modal.remove();document.removeEventListener('keydown',onKey);};
            const onKey=event=>{if(event.key==='Escape')close();};
            modal.querySelectorAll('[data-close-attendees]').forEach(button=>button.addEventListener('click',close));
            modal.querySelector('[data-attendees-backdrop]')?.addEventListener('click',event=>{if(event.target===event.currentTarget)close();});
            modal.querySelector('#sessionAttendeesSearch')?.addEventListener('input',event=>{const query=event.target.value.trim().toLowerCase();modal.querySelectorAll('[data-attendee-row]').forEach(row=>{row.style.display=row.dataset.search.includes(query)?'':'none';});});
            document.addEventListener('keydown',onKey);
        } catch(error) {
            console.error('Error viewing attendees:',error);
            window.showNotification('Failed to load attendees: '+error.message,'error');
        }
    },
    // ============================================
    // OPEN TODAY'S SESSION
    // ============================================
    async openTodaySession() {
        if (this.isProcessing) return;
        this.isProcessing = true;

        try {
            const supabase = window.lecturerDB?.supabase;
            if (!supabase) throw new Error('Database connection not available');

            const profile = window.lecturerDB?.getCurrentUserProfile();
            const program = this.currentProgram || profile?.program || profile?.department || 'KRCHN';
            const lecturerId = this.lecturerUuid || profile?.user_id;
            const today = this.getLocalDateString();

            const { data: sessions, error } = await supabase
                .from('scheduled_sessions')
                .select('*')
                .eq('target_program', program)
                .eq('created_by', lecturerId)
                .eq('session_date', today)
                .in('status', ['scheduled', 'closed'])
                .order('session_time', { ascending: true })
                .limit(1);

            if (error) throw error;

            if (!sessions || sessions.length === 0) {
                window.showNotification('No new attendance session available for today. Create a NEW session first.', 'info');
                this.isProcessing = false;
                return;
            }

            // Never reopen a row that already contains attendance.
            // Each attendance occurrence must have its own scheduled_sessions UUID.
            let session = null;

            for (const candidate of sessions) {
                const { count, error: attendanceCheckError } = await supabase
                    .from('geo_attendance_logs')
                    .select('id', { count: 'exact', head: true })
                    .eq('session_id', candidate.id)
                    .neq('role', 'lecturer');

                if (attendanceCheckError) throw attendanceCheckError;

                if (Number(count || 0) === 0) {
                    session = candidate;
                    break;
                }
            }

            if (!session) {
                window.showNotification(
                    '🔒 All available sessions for today already have attendance history. Create a NEW session for the next attendance occurrence.',
                    'warning',
                    6000
                );
                this.isProcessing = false;
                return;
            }

            // Open only a clean session occurrence. Its UUID remains unique to this occurrence.
            const { data: openedSession, error: updateError } = await supabase
                .from('scheduled_sessions')
                .update({
                    status: 'active',
                    is_active: true,
                    opened_at: new Date().toISOString(),
                    closed_at: null,
                    opened_by: profile?.full_name || lecturerId,
                    ...(this.hasStaleTarget(session) ? this.venueTarget(session.location_name) : {})
                })
                .eq('id', session.id)
                .eq('created_by', lecturerId)
                .select('id')
                .maybeSingle();

            if (updateError) throw updateError;
            if (!openedSession?.id) throw new Error('The attendance session was not opened. Confirm that you own this session and have permission to open it.');

            window.showNotification(`✅ Session "${session.session_title}" opened! Students can now sign in.`, 'success');
            await this.loadSessions();

        } catch (error) {
            console.error('Error opening today\'s session:', error);
            window.showNotification('Failed to open session: ' + error.message, 'error');
        } finally {
            this.isProcessing = false;
        }
    },
    // ============================================
    // CLOSE ALL SESSIONS
    // ============================================
    async closeAllSessions() {
        if (this.isProcessing) return;
        this.isProcessing = true;

        try {
            const supabase = window.lecturerDB?.supabase;
            if (!supabase) throw new Error('Database connection not available');

            const profile = window.lecturerDB?.getCurrentUserProfile();
            const lecturerId = this.lecturerUuid || profile?.user_id;

            if (!confirm('Close all your active sessions and finalize attendance?')) {
                this.isProcessing = false;
                return;
            }

            const { data: activeSessions, error: fetchError } = await supabase
                .from('scheduled_sessions')
                .select('id,session_title,title,status,is_active')
                .eq('created_by', lecturerId)
                .eq('status', 'active');

            if (fetchError) throw fetchError;

            // Finalize each session before closing it.
            for (const session of (activeSessions || [])) {
                if (window.LecturerAttendance?.reconcileSessionAttendance) {
                    await window.LecturerAttendance.reconcileSessionAttendance(session.id, true);
                }
            }

            const { data: closedSessions, error } = await supabase
                .from('scheduled_sessions')
                .update({
                    status: 'closed',
                    is_active: false,
                    closed_at: new Date().toISOString()
                })
                .eq('created_by', lecturerId)
                .eq('status', 'active')
                .select('id');

            if (error) throw error;
            if (!closedSessions?.length) {
                window.showNotification('No active attendance sessions were found to close.', 'info');
                this.isProcessing = false;
                return;
            }

            window.showNotification('✅ All your sessions closed and attendance finalized.', 'success');
            await this.loadSessions();

        } catch (error) {
            console.error('Error closing all sessions:', error);
            window.showNotification('Failed to close sessions: ' + error.message, 'error');
        } finally {
            this.isProcessing = false;
        }
    },
    // ============================================
    // CANCEL SESSION
    // ============================================
    async cancelSession(sessionId) {
        if (this.isProcessing) return;
        this.isProcessing = true;

        const session = this.sessions.find(s => s.id === sessionId);
        if (!session) {
            window.showNotification('Session not found.', 'error');
            this.isProcessing = false;
            return;
        }

        const profile = window.lecturerDB?.getCurrentUserProfile();
        if (session.created_by !== this.lecturerUuid && session.created_by !== profile?.user_id) {
            window.showNotification('You can only cancel your own sessions.', 'warning');
            this.isProcessing = false;
            return;
        }

        if (session.approval_status === 'approved') {
            window.showNotification('Approved sessions cannot be cancelled.', 'warning');
            this.isProcessing = false;
            return;
        }

        if (!confirm(`Cancel session "${session.session_title || session.title}"?`)) {
            this.isProcessing = false;
            return;
        }

        try {
            const supabase = window.lecturerDB?.supabase;
            if (!supabase) throw new Error('Database connection not available');

            const { error } = await supabase
                .from('scheduled_sessions')
                .delete()
                .eq('id', sessionId)
                .eq('created_by', this.lecturerUuid);

            if (error) throw error;

            window.showNotification('✅ Session cancelled!', 'success');
            await this.loadSessions();

        } catch (error) {
            console.error('Error cancelling session:', error);
            window.showNotification('Failed to cancel session: ' + error.message, 'error');
        } finally {
            this.isProcessing = false;
        }
    },

    // ============================================
    // POPULATE SESSION FORM
    // ============================================
    populateSessionForm() {
        const profile = window.lecturerDB?.getCurrentUserProfile();
        const program = this.currentProgram || profile?.program || profile?.department;
        const typeLabel = this.getProgramTypeLabel();
        const emoji = this.getProgramEmoji();

        const programSelect = document.getElementById('sessionProgram');
        if (programSelect && program) {
            programSelect.innerHTML = `<option value="${program}">${program} (${typeLabel})</option>`;
        }

        const blocks = [...new Set(this.assignedUnits.map(u => u.block).filter(Boolean))];
        const blockSelect = document.getElementById('sessionBlockTerm');
        if (blockSelect) {
            if (blocks.length > 0) {
                blockSelect.innerHTML = '<option value="">-- Select Block --</option>' +
                    blocks.map(b => {
                        const displayName = this.getBlockDisplay(b);
                        return `<option value="${b}">${displayName}</option>`;
                    }).join('');
            } else {
                blockSelect.innerHTML = '<option value="">-- No blocks assigned --</option>';
            }
        }

        const blockLabel = document.getElementById('sessionBlockLabel');
        if (blockLabel) {
            blockLabel.innerHTML = `<i class="fas fa-layer-group" style="color: #4C1D95; width: 18px;"></i> ${this.academicStructure?.singular || (this.isTVET ? 'Term' : 'Block')} *`;
        }

        this.populateUnitDropdowns();

        const typeSelect = document.getElementById('sessionType');
        if (typeSelect) {
            typeSelect.innerHTML = `
                <option value="Class">📚 Class</option>
                <option value="Clinical">🏥 Clinical</option>
                <option value="Lab">🔬 Lab</option>
                <option value="Tutorial">📝 Tutorial</option>
                <option value="Exam">📝 Exam</option>
            `;
        }

        const dateInput = document.getElementById('sessionDate');
        if (dateInput) {
            const tomorrow = new Date();
            tomorrow.setDate(tomorrow.getDate() + 1);
            dateInput.value = tomorrow.toISOString().split('T')[0];
        }

        const timeInput = document.getElementById('sessionTime');
        if (timeInput) {
            timeInput.value = '09:00';
        }

        const formSubtitle = document.querySelector('#addSessionForm .form-subtitle');
        if (formSubtitle) {
            formSubtitle.textContent = `${emoji} ${typeLabel} - Schedule sessions for your assigned units`;
        }
    },

    // ============================================
    // SETUP EVENT LISTENERS
    // ============================================
    setupEventListeners() {
        const form = document.getElementById('addSessionForm');
        if (form) {
            const newForm = form.cloneNode(true);
            form.parentNode.replaceChild(newForm, form);

            newForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.handleAddSession(e);
            });
            // The copy has no working picker; give the new fields one.
            this.setupAddPicker(true);
        }

        const blockSelect = document.getElementById('sessionBlockTerm');
        if (blockSelect) {
            blockSelect.addEventListener('change', () => {
                const block = blockSelect.value;
                const unitSelect = document.getElementById('sessionUnit');
                if (unitSelect) {
                    const filtered = this.assignedUnits.filter(u => u.block === block || !block);
                    if (filtered.length > 0) {
                        unitSelect.innerHTML = '<option value="">-- Select Unit --</option>' +
                            filtered.map(u => {
                                const blockDisplay = this.getBlockDisplay(u.block);
                                return `<option value="${u.subject_name}" data-year="${u.academic_year || ''}">${u.subject_code ? u.subject_code + ' - ' : ''}${u.subject_name} (${blockDisplay})</option>`;
                            }).join('');
                    } else {
                        unitSelect.innerHTML = '<option value="">-- No units in this block --</option>';
                    }
                }
            });
        }

    },

    // ============================================
    // HANDLE ADD SESSION — WITH COORDINATE POPULATION
    // ============================================
    async handleAddSession(e) {
        if (this.isProcessing) return;
        this.isProcessing = true;

        if (e && typeof e.preventDefault === 'function') {
            e.preventDefault();
        }

        const btn = document.querySelector('#addSessionForm button[type="submit"]');
        const originalText = btn?.innerHTML || 'Schedule Session';

        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Scheduling...';
        }

        const formData = {
            title: document.getElementById('sessionTopic')?.value?.trim(),
            date: document.getElementById('sessionDate')?.value,
            time: document.getElementById('sessionTime')?.value,
            program: document.getElementById('sessionProgram')?.value,
            block: document.getElementById('sessionBlockTerm')?.value,
            unit: document.getElementById('sessionUnit')?.value,
            type: document.getElementById('sessionType')?.value || 'Class',
            location: document.getElementById('sessionLocation')?.value || 'Lecture Hall',
            capacity: document.getElementById('sessionCapacity')?.value || 0,
            intakeYear: document.getElementById('sessionIntakeYear')?.value
        };

        if (!formData.title || !formData.date || !formData.program || !formData.block || !formData.unit || !formData.intakeYear) {
            window.showNotification('Please fill all required fields including Intake Year.', 'error');
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = originalText;
            }
            this.isProcessing = false;
            return;
        }

        try {
            const profile = window.lecturerDB?.getCurrentUserProfile();
            const lecturerUuid = this.lecturerUuid || profile?.user_id;
            const supabase = window.lecturerDB?.supabase;
            const typeLabel = this.getProgramTypeLabel();

            if (!supabase) {
                throw new Error('Database connection not available');
            }

            const intakeYear = formData.intakeYear;
            const institutionId = String(
                await window.lecturerDB?.ensureCurrentInstitutionContext?.() ||
                profile?.institution_id || window.CURRENT_INSTITUTION_ID || window.currentInstitutionId || ''
            ).trim();
            if (!institutionId) throw new Error('Your institution could not be verified. Session was not saved.');
            console.log('🎓 Using intake_year from form dropdown:', intakeYear);

            const matchedUnit = this.assignedUnits.find(
                u => u.subject_name === formData.unit && u.block === formData.block
            );
            console.log('🎓 Matched assignment:', matchedUnit);

            const blockDisplay = this.getBlockDisplay(formData.block);

            // ✅ Resolve target coordinates from location name
            const picker = window.LecturerVenuePicker?.get('sessionLocation');
            const locationCoords = picker?.value() || this.resolveLocationCoordinates(formData.location);
            console.log('📍 Location resolved:', formData.location, '→', locationCoords);

            if (!locationCoords) {
                console.warn('⚠️ No known coordinates for location:', formData.location);
            }

            const sessionData = {
                session_title: formData.title,
                title: formData.title,
                session_date: formData.date,
                session_time: formData.time || '09:00:00',
                target_program: formData.program,
                program_type: formData.program,
                // Store the block in both the legacy field and the explicit
                // attendance targeting field. This prevents future sessions
                // from losing the class/block context.
                block_term: formData.block,
                target_block: formData.block,
                block_display: blockDisplay,
                session_type: formData.type,
                location_name: formData.location || 'Lecture Hall',

                // ✅ NEW: geo target
                target_latitude:  locationCoords ? locationCoords.lat    : null,
                target_longitude: locationCoords ? locationCoords.lng    : null,
                target_radius:    locationCoords ? locationCoords.radius : 100,

                created_by: lecturerUuid,
                lecturer_id: this.lecturerUuid || lecturerUuid,
                institution_id: institutionId,
                // Lecturer-created sessions are immediately confirmed; no admin approval workflow.
                approval_status: 'approved',
                status: 'scheduled',
                is_active: false,
                capacity: parseInt(formData.capacity) || 0,
                intake_year: intakeYear,
                unit_name: formData.unit,
                unit_code: matchedUnit?.subject_code || null,
                lecturer_name: profile?.full_name || profile?.name || profile?.display_name || profile?.staff_name || null,
                is_tvet: this.isTVET,
                program_type_label: typeLabel,
                created_at: new Date().toISOString()
            };

            console.log(`📤 Scheduling ${typeLabel} session:`, sessionData);

            const { data: result, error } = await supabase
                .from('scheduled_sessions')
                .insert([sessionData])
                .select();

            if (error) {
                console.error('DB Error:', error);
                throw new Error('Failed to schedule session: ' + error.message);
            }

            if (locationCoords) {
                window.showNotification(`✅ ${typeLabel} session scheduled with geo-target 📍`, 'success');
            } else {
                window.showNotification(`⚠️ ${typeLabel} session scheduled (no geo-target for "${formData.location}")`, 'warning', 5000);
            }

            const form = document.getElementById('addSessionForm');
            if (form) form.reset();
            this.setupAddPicker(true);
            this.populateSessionForm();
            await this.loadSessions();

        } catch (error) {
            console.error('Error scheduling session:', error);
            window.showNotification('Failed to schedule session: ' + error.message, 'error');
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = originalText;
            }
            this.isProcessing = false;
        }
    },

    // ============================================
    // UPDATE STATS
    // ============================================
    updateStats() {
        const sessions = this.sessions;
        const total = sessions.length;
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const typeLabel = this.getProgramTypeLabel();
        const emoji = this.getProgramEmoji();

        const active = sessions.filter(s => s.status === 'active' || s.is_active === true).length;
        const upcoming = sessions.filter(s => {
            const date = s.session_date ? new Date(s.session_date) : null;
            return date && date >= today && s.approval_status !== 'rejected' && s.status !== 'closed';
        }).length;

        const todaySessions = sessions.filter(s => {
            const date = s.session_date ? new Date(s.session_date) : null;
            return date && date.toDateString() === today.toDateString() && s.approval_status !== 'rejected';
        }).length;

        const past = sessions.filter(s => {
            const date = s.session_date ? new Date(s.session_date) : null;
            return date && date < today;
        }).length;

        const totalEl = document.getElementById('totalSessionsStat');
        if (totalEl) totalEl.textContent = total;

        const activeEl = document.getElementById('activeSessionsStat');
        if (activeEl) activeEl.textContent = active;

        const todayEl = document.getElementById('todaySessionsStat');
        if (todayEl) todayEl.textContent = todaySessions;

        const upcomingEl = document.getElementById('upcomingSessionsStat');
        if (upcomingEl) upcomingEl.textContent = upcoming;

        const openTodayButton = document.getElementById('openTodaysSessionBtn');
        if (openTodayButton) {
            openTodayButton.disabled = todaySessions === 0;
            openTodayButton.title = todaySessions === 0 ? 'No session is scheduled for today. Use Open Session on a listed session when its date arrives.' : 'Open today’s scheduled attendance session';
            openTodayButton.style.opacity = todaySessions === 0 ? '0.55' : '1';
            openTodayButton.style.cursor = todaySessions === 0 ? 'not-allowed' : 'pointer';
        }

        const badge = document.getElementById('sessionsCount');
        if (badge) badge.textContent = upcoming;

        const activeBadge = document.getElementById('activeSessionsBadge');
        if (activeBadge) activeBadge.textContent = active;

        const countDisplay = document.getElementById('sessionCountDisplay');
        if (countDisplay) countDisplay.textContent = sessions.length;

        const titleEl = document.querySelector('#sessions-content h3');
        if (titleEl) {
            titleEl.textContent = `${emoji} My Sessions (${typeLabel})`;
        }
    },

    // ============================================
    // EXPORT SESSIONS
    // ============================================
    exportSessions() {
        const sessions = this.sessions;
        if (sessions.length === 0) {
            window.showNotification('No sessions to export.', 'warning');
            return;
        }

        const typeLabel = this.getProgramTypeLabel();

        const headers = ['Topic', 'Date', 'Time', 'Type', 'Program', 'Block', 'Intake Year', 'Unit', 'Block Display', 'Location', 'Geo Target', 'Status', 'Approval', 'Program Type'];
        const rows = sessions.map(s => {
            const blockDisplay = s.block_display || (s.block_term ? this.getBlockDisplay(s.block_term) : 'N/A');
            const geo = s.target_latitude && s.target_longitude
                ? `${Number(s.target_latitude).toFixed(5)},${Number(s.target_longitude).toFixed(5)} (±${s.target_radius}m)`
                : 'none';
            return [
                s.session_title || s.title || 'N/A',
                s.session_date || 'N/A',
                s.session_time || 'N/A',
                s.session_type || 'Class',
                s.target_program || 'N/A',
                s.block_term || 'N/A',
                s.intake_year || 'N/A',
                s.unit_name || 'N/A',
                blockDisplay,
                s.location_name || 'N/A',
                geo,
                s.status || 'scheduled',
                s.approval_status || 'pending',
                typeLabel
            ];
        });

        const csv = [headers, ...rows].map(row => row.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `sessions_${typeLabel}_${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        window.showNotification(`✅ ${typeLabel} sessions exported successfully!`, 'success');
    },

    // ============================================
    // UTILITY FUNCTIONS
    // ============================================
    formatDate(dateString) {
        if (!dateString) return 'N/A';
        try {
            const date = new Date(dateString);
            return date.toLocaleDateString('en-GB', {
                day: 'numeric',
                month: 'short',
                year: 'numeric'
            });
        } catch {
            return dateString;
        }
    },

    escapeHtml(text) {
        if (!text) return '';
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    },

    // ============================================
    // REFRESH
    // ============================================
    async refresh() {
        await this.resolveLecturerId();
        await this.loadAssignedUnits();
        await this.loadSessions();
        this.populateSessionForm();
        this.updateStats();
        window.showNotification('Sessions refreshed!', 'success');
    }
};

// ============================================
// GLOBAL FUNCTIONS
// ============================================
function scheduleSession(e) {
    if (e) e.preventDefault();
    LecturerSessions.handleAddSession(e);
}

function generateAttendanceLink(id) {
    LecturerSessions.generateAttendanceLink(id);
}

function openSession(id) {
    LecturerSessions.openSession(id);
}

function closeSession(id) {
    LecturerSessions.closeSession(id);
}

function editSession(id) {
    LecturerSessions.editSession(id);
}

function viewAttendees(id) {
    LecturerSessions.viewAttendees(id);
}

function openTodaySession() {
    LecturerSessions.openTodaySession();
}

function closeAllSessions() {
    LecturerSessions.closeAllSessions();
}

function exportSessions() {
    LecturerSessions.exportSessions();
}

// ============================================
// INITIALIZE ON DOM READY
// ============================================
document.addEventListener('DOMContentLoaded', function() {
    setTimeout(() => LecturerSessions.init(), 700);
});

// Make globally accessible
window.LecturerSessions = LecturerSessions;
window.scheduleSession = scheduleSession;
window.generateAttendanceLink = generateAttendanceLink;
window.openSession = openSession;
window.closeSession = closeSession;
window.editSession = editSession;
window.viewAttendees = viewAttendees;
window.openTodaySession = openTodaySession;
window.closeAllSessions = closeAllSessions;
window.exportSessions = exportSessions;

console.log('✅ LecturerSessions module loaded - Complete with TVET + GEO support');
console.log('🔒 Lecturers can only see and manage their own sessions');
console.log('📚 Unit filtering matches Resources and Marks modules');
console.log('📊 TVET Support: Enabled (Year X Term Y format)');
console.log('🎓 Intake Year: Selected by lecturer from dropdown');
console.log('🔗 lecturer_id: Populated for proper joins');
console.log('✏️ Edit Session: Enabled (date / time / location / coords)');
console.log('📍 Geo-Targets: Auto-populated from CAMPUS_LOCATIONS map');
