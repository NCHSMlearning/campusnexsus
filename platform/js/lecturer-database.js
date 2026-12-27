// js/lecturer-database.js
/**
 * NCHSM Lecturer Database Module
 * Dedicated database operations for lecturer dashboard only
 * Does NOT interfere with student database
 */

class LecturerDatabase {
    constructor() {
        this.supabase = null;
        this.currentUserId = null;
        this.currentLecturerAssignmentId = null;
        this.currentUserProfile = null;
        this.isInitialized = false;
        this.initializationPromise = null;
        this.cachedData = {
            students: [],
            courses: [],
            units: [],
            assignments: [],
            exams: [],
            sessions: [],
            resources: [],
            messages: [],
            marks: [],
            nckMarks: []
        };
    }
    
    // Load the Supabase UMD library with a fallback CDN when the primary
    // jsDelivr request is blocked by a mobile browser, network filter or CDN edge.
    async ensureSupabaseLibrary() {
        if (window.supabase && typeof window.supabase.createClient === 'function') return window.supabase;

        const sources = [
            'https://unpkg.com/@supabase/supabase-js@2'
        ];
        for (const source of sources) {
            try {
                await new Promise((resolve, reject) => {
                    const existing = document.querySelector('script[data-cn-supabase-fallback="true"]');
                    if (existing) {
                        if (window.supabase?.createClient) return resolve();
                        existing.addEventListener('load', resolve, { once: true });
                        existing.addEventListener('error', () => reject(new Error('Fallback Supabase CDN failed')), { once: true });
                        return;
                    }
                    const script = document.createElement('script');
                    script.src = source;
                    script.async = true;
                    script.crossOrigin = 'anonymous';
                    script.dataset.cnSupabaseFallback = 'true';
                    const timer = setTimeout(() => reject(new Error('Timed out loading Supabase client library')), 12000);
                    script.onload = () => { clearTimeout(timer); resolve(); };
                    script.onerror = () => { clearTimeout(timer); reject(new Error('Could not load Supabase client library from fallback CDN')); };
                    document.head.appendChild(script);
                });
                if (window.supabase && typeof window.supabase.createClient === 'function') return window.supabase;
            } catch (error) {
                console.warn('[Lecturer Portal] Supabase fallback CDN attempt failed:', error?.message || error);
            }
        }
        throw new Error('Supabase client library could not be loaded. Check network access to jsDelivr and unpkg, then reload.');
    }

    // Initialize once. Concurrent callers share the same connection attempt.
    async initialize() {
        if (this.isInitialized && this.supabase) return this.supabase;
        if (this.initializationPromise) return this.initializationPromise;

        this.initializationPromise = (async () => {
            try {
                console.log('🚀 Initializing Lecturer Database...');
                if (!window.APP_CONFIG?.SUPABASE_URL) throw new Error('Configuration not loaded');

                // The config script may have installed a placeholder when its
                // CDN dependency failed. Reuse only a real Supabase client.
                const isRealClient = value =>
                    !!value &&
                    typeof value.from === 'function' &&
                    typeof value.auth?.getSession === 'function' &&
                    typeof value.auth?.onAuthStateChange === 'function';

                let client = [window.sb, window.supabaseClient, window.db?.supabase]
                    .find(isRealClient) || null;

                if (!client) {
                    const library = await this.ensureSupabaseLibrary();
                    client = library.createClient(
                        window.APP_CONFIG.SUPABASE_URL,
                        window.APP_CONFIG.SUPABASE_PUBLISHABLE_KEY || window.APP_CONFIG.SUPABASE_ANON_KEY,
                        {
                            auth: {
                                persistSession: true,
                                autoRefreshToken: true,
                                detectSessionInUrl: true
                            },
                            global: {
                                headers: {
                                    'x-application-name': 'campus-nexus-lecturer-portal',
                                    'x-role': 'lecturer'
                                }
                            }
                        }
                    );
                }

                this.supabase = client;
                // Replace the config.js placeholder globally so every lecturer
                // module uses the same authenticated client and session.
                window.sb = client;
                window.supabaseClient = client;
                await this.testConnection();
                this.isInitialized = true;
                console.log('✅ Lecturer Database initialized successfully');
                return this.supabase;
            } catch (error) {
                this.isInitialized = false;
                this.supabase = null;
                console.error('❌ Lecturer Database initialization failed:', error);
                throw error;
            } finally {
                this.initializationPromise = null;
            }
        })();

        return this.initializationPromise;
    }

    // Test connection
    async testConnection() {
        try {
            const { error } = await this.supabase.auth.getSession();
            if (error) throw error;
            console.log('🔌 Lecturer Database connection test passed');
            return true;
        } catch (error) {
            console.error('🔌 Lecturer Database connection test failed:', error.message);
            throw error;
        }
    }
    
    // ==========================================
    // AUTHENTICATION - LECTURER SPECIFIC
    // ==========================================
    
    async checkAuth() {
        try {
            console.log('🔐 Checking lecturer authentication...');
            const { data: { session }, error } = await this.supabase.auth.getSession();
            
            if (error) {
                console.error('Session error:', error);
                return false;
            }
            
            if (!session || !session.user) {
                console.warn('No active session found');
                return false;
            }
            
            this.currentUserId = session.user.id;
            console.log('✅ Lecturer authenticated:', this.currentUserId);
            // Authentication must not depend on academic unit allocation.
            // Assignment identity is resolved only by modules that need it.
            this.currentLecturerAssignmentId = null;
            await this.loadLecturerProfile();
            
            return true;
            
        } catch (error) {
            console.error('Auth check failed:', error);
            return false;
        }
    }
    
    // Load lecturer profile
    async loadLecturerProfile() {
        try {
            console.log('👤 Loading lecturer profile...');
            
            const { data: profile, error } = await this.supabase
                .from('consolidated_user_profiles_table')
                .select('*')
                .eq('user_id', this.currentUserId)
                .maybeSingle();
            
            if (error) {
                console.error('Error loading profile:', error);
                return null;
            }
            
            if (!profile) {
                console.warn('⚠️ No profile found for lecturer');
                return null;
            }
            
            // Verify lecturer role
            const primaryRole = String(profile.role || '').trim().toLowerCase();
            const additionalRoles = Array.isArray(profile.additional_roles) ? profile.additional_roles.map(role => String(role || '').trim().toLowerCase()) : [];
            const allowedRoles = ['lecturer', 'hod', 'nursing_hod', 'tvet_hod', 'admin', 'superadmin'];
            if (![primaryRole, ...additionalRoles].some(role => allowedRoles.includes(role))) {
                console.warn('❌ User is not a lecturer. Role:', profile.role);
                return null;
            }
            
            this.currentUserProfile = profile;
            console.log('✅ Lecturer profile loaded:', profile.full_name);
            console.log('📚 Program:', profile.program || profile.department);
            
            return profile;
            
        } catch (error) {
            console.error('Failed to load lecturer profile:', error);
            return null;
        }
    }
    
    // Get current user
    getCurrentUserId() {
        return this.currentUserId;
    }
    
    getCurrentUserProfile() {
        return this.currentUserProfile;
    }

    getCurrentInstitutionId() {
        return String(this.currentUserProfile?.institution_id || window.CURRENT_INSTITUTION_ID || window.currentInstitutionId || '').trim();
    }

    async ensureCurrentInstitutionContext() {
        let institutionId = this.getCurrentInstitutionId();
        if (institutionId) return institutionId;
        const userId = this.currentUserId || (await this.supabase?.auth?.getUser?.())?.data?.user?.id;
        if (!userId || !this.supabase) return '';
        this.currentUserId = userId;
        const { data, error } = await this.supabase
            .from('consolidated_user_profiles_table')
            .select('user_id, full_name, email, role, institution_id, program, department, status')
            .eq('user_id', userId)
            .maybeSingle();
        if (error) throw error;
        if (!data || !['lecturer', 'hod', 'admin', 'superadmin'].includes(String(data.role || '').toLowerCase())) return '';
        this.currentUserProfile = { ...(this.currentUserProfile || {}), ...data };
        institutionId = String(data.institution_id || '').trim();

        // Fallback through the institution's human-readable school code (e.g. 102).
        // Resolve it server-side; never use the numeric code as a UUID filter.
        if (!institutionId) {
            const schoolCode = String(
                data.school_code || data.institution_code ||
                window.CURRENT_INSTITUTION_CODE ||
                new URLSearchParams(window.location.search).get('school_code') ||
                sessionStorage.getItem('campus_nexus_school_code') || ''
            ).trim();
            if (schoolCode) {
                const { data: context, error: contextError } = await this.supabase.rpc(
                    'resolve_institution_registration_context',
                    { p_code: schoolCode, p_host: null }
                );
                if (contextError) throw contextError;
                institutionId = String(context?.institution_id || '').trim();
                if (institutionId) {
                    this.currentUserProfile = { ...this.currentUserProfile, institution_id: institutionId, institution_code: schoolCode, school_code: schoolCode };
                    window.CURRENT_INSTITUTION_CODE = schoolCode;
                }
            }
        }
        if (institutionId) {
            window.CURRENT_INSTITUTION_ID = institutionId;
            window.currentInstitutionId = institutionId;
        }
        return institutionId;
    }
    
    // ==========================================
    // LECTURER-SPECIFIC DATA OPERATIONS
    // ==========================================
    
    // Get students by program
    async getStudents(program) {
        if (this.cachedData.students.length > 0) return this.cachedData.students;
        try {
            const lecturerId = this.currentLecturerAssignmentId;
            if (!lecturerId) return [];
            const assignments = await this.getAssignedUnits(lecturerId);
            const norm = value => String(value || '').trim().toLowerCase();
            const targetProgram = String(program || this.currentUserProfile?.program || '').trim();
            const units = (assignments || []).filter(row => !targetProgram || norm(row.program) === norm(targetProgram));
            if (!units.length) return [];
            const registrations = [];
            for (let from = 0; ; from += 1000) {
                const { data, error } = await this.supabase.from('student_unit_registrations')
                    .select('student_id, unit_code, unit_name, block, program, status, institution_id')
                    .eq('institution_id', this.getCurrentInstitutionId()).ilike('program', targetProgram).in('status', ['approved', 'completed'])
                    .range(from, from + 999);
                if (error) throw error;
                registrations.push(...(data || []));
                if (!data || data.length < 1000) break;
            }
            const ids = [...new Set(registrations.filter(reg => units.some(unit =>
                norm(unit.block) === norm(reg.block) &&
                ((norm(unit.subject_code) && norm(unit.subject_code) === norm(reg.unit_code)) || norm(unit.subject_name) === norm(reg.unit_name))
            )).map(reg => String(reg.student_id || '').trim()).filter(Boolean))];
            const students = [];
            for (let i = 0; i < ids.length; i += 500) {
                const { data, error } = await this.supabase.from('consolidated_user_profiles_table')
                    .select('*').eq('role', 'student').eq('institution_id', this.getCurrentInstitutionId()).in('user_id', ids.slice(i, i + 500));
                if (error) throw error;
                students.push(...(data || []));
            }
            this.cachedData.students = students.sort((a,b)=>String(a.full_name||'').localeCompare(String(b.full_name||'')));
            return this.cachedData.students;
        } catch (error) { console.error('Failed to get assigned students:', error); return []; }
    }
    // Get units assigned to lecturer (from lecturer_subject_assignments)
    async getAssignedUnits(lecturerId = null) {
        if (this.cachedData.assignments.length > 0) {
            return this.cachedData.assignments;
        }
        
        try {
            const resolvedId = !lecturerId || String(lecturerId) === String(this.currentUserId)
                ? this.currentLecturerAssignmentId : String(lecturerId);
            if (!resolvedId) return [];
            const { data, error } = await this.supabase
                .from('lecturer_subject_assignments')
                .select('*')
                .eq('lecturer_id', resolvedId)
                .eq('institution_id', this.getCurrentInstitutionId())
                .order('academic_year', { ascending: false });
            
            if (error) throw error;
            
            this.cachedData.assignments = data || [];
            return this.cachedData.assignments;
            
        } catch (error) {
            console.error('Failed to get assigned units:', error);
            return [];
        }
    }
    
    // Get units catalog
    async getUnitsCatalog(program = null) {
        if (this.cachedData.units.length > 0) {
            return this.cachedData.units;
        }
        
        try {
            let query = this.supabase
                .from('units_catalog')
                .select('*')
                .eq('status', 'active')
                .order('unit_code', { ascending: true });
            
            if (program) {
                query = query.eq('program', program);
            }
            
            const { data, error } = await query;
            
            if (error) throw error;
            
            this.cachedData.units = data || [];
            return this.cachedData.units;
            
        } catch (error) {
            console.error('Failed to get units catalog:', error);
            return [];
        }
    }
    
    // Get courses by program (from program_courses or courses table)
    async getCourses(program) {
        if (this.cachedData.courses.length > 0) {
            return this.cachedData.courses;
        }
        
        try {
            // Try program_courses first
            const { data, error } = await this.supabase
                .from('program_courses')
                .select('*')
                .eq('program', program)
                .eq('status', 'active')
                .order('course_name', { ascending: true });
            
            if (error) {
                // Fallback to courses table
                const { data: coursesData, error: coursesError } = await this.supabase
                    .from('courses')
                    .select('*')
                    .eq('target_program', program)
                    .eq('status', 'Active')
                    .order('course_name', { ascending: true });
                
                if (coursesError) throw coursesError;
                
                this.cachedData.courses = coursesData || [];
                return this.cachedData.courses;
            }
            
            this.cachedData.courses = data || [];
            return this.cachedData.courses;
            
        } catch (error) {
            console.error('Failed to get courses:', error);
            return [];
        }
    }
    
    // Get exams by program (from cats_exams or exams table)
    async getExams(program) {
        if (this.cachedData.exams.length > 0) {
            return this.cachedData.exams;
        }
        
        try {
            // Try cats_exams first
            const { data, error } = await this.supabase
                .from('cats_exams')
                .select('*')
                .eq('program', program)
                .order('exam_date', { ascending: false });
            
            if (error) {
                // Fallback to exams table
                const { data: examsData, error: examsError } = await this.supabase
                    .from('exams')
                    .select('*, course:course_id(course_name, unit_code)')
                    .eq('target_program', program)
                    .order('exam_date', { ascending: false });
                
                if (examsError) throw examsError;
                
                this.cachedData.exams = examsData || [];
                return this.cachedData.exams;
            }
            
            this.cachedData.exams = data || [];
            return this.cachedData.exams;
            
        } catch (error) {
            console.error('Failed to get exams:', error);
            return [];
        }
    }
    
    // Get sessions by lecturer (from scheduled_sessions)
    async getSessions(lecturerId, program = null) {
        if (this.cachedData.sessions.length > 0) {
            return this.cachedData.sessions;
        }
        
        try {
            let query = this.supabase
                .from('scheduled_sessions')
                .select('*')
                .eq('institution_id', this.getCurrentInstitutionId())
                .eq('lecturer_id', lecturerId)
                .order('session_date', { ascending: true });
            
            if (program) {
                query = query.eq('target_program', program);
            }
            
            const { data, error } = await query;
            
            if (error) throw error;
            
            this.cachedData.sessions = data || [];
            return this.cachedData.sessions;
            
        } catch (error) {
            console.error('Failed to get sessions:', error);
            return [];
        }
    }
    
    // Get attendance logs for program (from geo_attendance_logs)
    async getAttendance(program, date = null) {
        try {
            let query = this.supabase
                .from('geo_attendance_logs')
                .select(`
                    *,
                    student:student_id (
                        full_name,
                        student_id,
                        program,
                        block,
                        intake_year
                    )
                `)
                .eq('institution_id', this.getCurrentInstitutionId())
                .eq('program', program);
            
            if (date) {
                const dateStr = date.toISOString().split('T')[0];
                query = query
                    .gte('check_in_time', `${dateStr}T00:00:00.000Z`)
                    .lte('check_in_time', `${dateStr}T23:59:59.999Z`);
            }
            
            const { data, error } = await query
                .order('check_in_time', { ascending: false })
                .limit(100);
            
            if (error) throw error;
            
            return data || [];
            
        } catch (error) {
            console.error('Failed to get attendance:', error);
            return [];
        }
    }
    
    // Get resources by program (from resources table)
    async getResources(program) {
        if (this.cachedData.resources.length > 0) {
            return this.cachedData.resources;
        }
        
        try {
            const { data, error } = await this.supabase
                .from('resources')
                .select('*')
                .eq('institution_id', this.getCurrentInstitutionId())
                .eq('target_program', program)
                .eq('status', 'published')
                .order('created_at', { ascending: false });
            
            if (error) throw error;
            
            this.cachedData.resources = data || [];
            return this.cachedData.resources;
            
        } catch (error) {
            console.error('Failed to get resources:', error);
            return [];
        }
    }
    
    // Get messages sent by lecturer (from messages table)
    async getMessages(lecturerId) {
        if (this.cachedData.messages.length > 0) {
            return this.cachedData.messages;
        }
        
        try {
            const { data, error } = await this.supabase
                .from('messages')
                .select('*')
                .eq('sender_id', lecturerId)
                .order('created_at', { ascending: false });
            
            if (error) throw error;
            
            this.cachedData.messages = data || [];
            return this.cachedData.messages;
            
        } catch (error) {
            console.error('Failed to get messages:', error);
            return [];
        }
    }
    
    // Get marks for a block/subject (from student_marks)
    async getMarks(block, subject) {
        try {
            const { data, error } = await this.supabase
                .from('student_marks')
                .select('*')
                .eq('institution_id', this.getCurrentInstitutionId())
                .eq('block', block)
                .eq('subject_name', subject);
            
            if (error) throw error;
            
            return data || [];
            
        } catch (error) {
            console.error('Failed to get marks:', error);
            return [];
        }
    }
    
    // Get NCK marks for a block (from nck_marks)
    async getNCKMarks(block, sheet) {
        try {
            const { data, error } = await this.supabase
                .from('nck_marks')
                .select('*')
                .eq('institution_id', this.getCurrentInstitutionId())
                .eq('block', block)
                .eq('subject_name', sheet);
            
            if (error) throw error;
            
            return data || [];
            
        } catch (error) {
            console.error('Failed to get NCK marks:', error);
            return [];
        }
    }
    
    // Get students for a specific unit (from student_unit_registrations)
    async getStudentsByUnit(unitId) {
        try {
            const { data, error } = await this.supabase
                .from('student_unit_registrations')
                .select(`
                    *,
                    student:student_id (
                        full_name,
                        student_id,
                        email,
                        phone,
                        program,
                        intake_year
                    )
                `)
                .eq('unit_id', unitId)
                .eq('status', 'active');
            
            if (error) throw error;
            
            return data || [];
            
        } catch (error) {
            console.error('Failed to get students by unit:', error);
            return [];
        }
    }
    
    // ==========================================
    // LECTURER ACTIONS - INSERT/UPDATE/DELETE
    // ==========================================
    
    // Create a session
    async createSession(data) {
        try {
            const { data: result, error } = await this.supabase
                .from('scheduled_sessions')
                .insert({
                    session_title: data.title,
                    session_date: data.date,
                    session_time: data.time,
                    target_program: data.program,
                    block_term: data.block,
                    course_id: data.course,
                    lecturer_id: this.currentUserId,
                    lecturer_name: this.currentUserProfile?.full_name || 'Lecturer',
                    approval_status: 'pending',
                    created_at: new Date().toISOString()
                })
                .select();
            
            if (error) throw error;
            
            this.clearCache('sessions');
            return { success: true, data: result };
            
        } catch (error) {
            console.error('Failed to create session:', error);
            return { success: false, error: error.message };
        }
    }
    
    // Create an exam
    async createExam(data) {
        try {
            const { data: result, error } = await this.supabase
                .from('cats_exams')
                .insert({
                    exam_title: data.title,
                    exam_date: data.date,
                    start_time: data.startTime || null,
                    exam_type: data.type,
                    online_link: data.link || null,
                    duration_minutes: parseInt(data.duration),
                    program: data.program,
                    course_id: data.course || null,
                    intake_year: data.intake,
                    block_term: data.block,
                    status: data.status,
                    created_by: this.currentUserId,
                    created_at: new Date().toISOString()
                })
                .select();
            
            if (error) {
                // Fallback to exams table
                const { data: fallbackResult, error: fallbackError } = await this.supabase
                    .from('exams')
                    .insert({
                        exam_name: data.title,
                        exam_date: data.date,
                        exam_start_time: data.startTime || null,
                        exam_type: data.type,
                        online_link: data.link || null,
                        duration_minutes: parseInt(data.duration),
                        target_program: data.program,
                        course_id: data.course || null,
                        intake_year: data.intake,
                        block_term: data.block,
                        status: data.status,
                        created_by: this.currentUserId,
                        created_at: new Date().toISOString()
                    })
                    .select();
                
                if (fallbackError) throw fallbackError;
                
                this.clearCache('exams');
                return { success: true, data: fallbackResult };
            }
            
            this.clearCache('exams');
            return { success: true, data: result };
            
        } catch (error) {
            console.error('Failed to create exam:', error);
            return { success: false, error: error.message };
        }
    }
    
    // Upload a resource (from resources table)
    async uploadResource(file, data) {
        try {
            const filePath = `${data.program}/${data.intake}/${data.block}/${file.name}`;
            
            // Upload to storage
            const { error: uploadError } = await this.supabase.storage
                .from('resources')
                .upload(filePath, file, { cacheControl: '3600', upsert: true });
            
            if (uploadError) throw uploadError;
            
            // Get public URL
            const { data: urlData } = this.supabase.storage
                .from('resources')
                .getPublicUrl(filePath);
            
            // Insert into database
            const { data: result, error: insertError } = await this.supabase
                .from('resources')
                .insert({
                    title: data.title,
                    description: data.description || '',
                    file_name: file.name,
                    file_path: filePath,
                    file_url: urlData.publicUrl,
                    file_size: file.size,
                    file_type: file.type || file.name.split('.').pop(),
                    program: data.program,
                    target_program: data.program,
                    intake: data.intake,
                    block: data.block,
                    block_term: data.block,
                    category: data.category || 'General',
                    created_by: this.currentUserId,
                    uploaded_by: this.currentUserId,
                    uploaded_by_name: this.currentUserProfile?.full_name || 'Lecturer',
                    status: 'published',
                    approval_status: 'approved',
                    published_at: new Date().toISOString(),
                    created_at: new Date().toISOString()
                })
                .select();
            
            if (insertError) throw insertError;
            
            this.clearCache('resources');
            return { success: true, data: result };
            
        } catch (error) {
            console.error('Failed to upload resource:', error);
            return { success: false, error: error.message };
        }
    }
    
    // Send a message (from messages table)
    async sendMessage(data) {
        try {
            const { data: result, error } = await this.supabase
                .from('messages')
                .insert({
                    sender_id: this.currentUserId,
                    sender_role: 'lecturer',
                    sender_name: this.currentUserProfile?.full_name || 'Lecturer',
                    topic: data.subject,
                    body: data.message,
                    message: data.message,
                    recipient_role: 'student',
                    target_program: this.currentUserProfile?.program,
                    target_group: data.target === 'all-students' ? 'all-students' : 'specific-user',
                    receiver_id: data.target === 'all-students' ? null : data.target,
                    approval_status: 'sent',
                    status: 'sent',
                    created_at: new Date().toISOString(),
                    inserted_at: new Date().toISOString()
                })
                .select();
            
            if (error) throw error;
            
            this.clearCache('messages');
            return { success: true, data: result };
            
        } catch (error) {
            console.error('Failed to send message:', error);
            return { success: false, error: error.message };
        }
    }
    
    // Save internal marks (from student_marks)
    async saveMarks(markData) {
        try {
            const { error } = await this.supabase
                .from('student_marks')
                .upsert(markData, { onConflict: 'admission_number,subject_name,block' });
            
            if (error) throw error;
            
            this.clearCache('marks');
            return { success: true };
            
        } catch (error) {
            console.error('Failed to save marks:', error);
            return { success: false, error: error.message };
        }
    }
    
    // Save NCK marks (from nck_marks)
    async saveNCKMarks(markData) {
        try {
            const institutionId = markData?.institution_id || this.getCurrentInstitutionId();
            if (!institutionId) throw new Error('Institution context is required to save NCK marks.');
            if (!markData?.academic_year || !markData?.block || !markData?.subject_name) {
                throw new Error('NCK upsert requires academic year, block and assessment sheet.');
            }
            const scopedMarkData = { ...markData, institution_id: institutionId, program: markData.program || 'KRCHN' };
            if (scopedMarkData.subject_name === 'ASSESSMENT') scopedMarkData.subject_name = 'ASSESSMENT_CASE';
            if (!Array.isArray(scopedMarkData.score_presence)) scopedMarkData.score_presence = Object.keys(scopedMarkData.scores || {});
            let studentId = String(scopedMarkData.student_id || '').trim();
            if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(studentId)) {
                const admission = String(scopedMarkData.admission_number || '').trim();
                if (!admission) throw new Error('A valid student user UUID or admission number is required.');
                const { data, error: profileError } = await this.supabase
                    .from('consolidated_user_profiles_table')
                    .select('user_id')
                    .eq('institution_id', institutionId)
                    .eq('admission_number', admission)
                    .eq('program', scopedMarkData.program)
                    .limit(2);
                if (profileError) throw profileError;
                const ids = (data || []).map(row => String(row.user_id || '')).filter(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id));
                if (ids.length !== 1) throw new Error('Student UUID could not be uniquely resolved from the institution profile.');
                studentId = ids[0];
            }
            scopedMarkData.student_id = studentId;
            const { error } = await this.supabase
                .from('nck_marks')
                .upsert(scopedMarkData, { onConflict: 'institution_id,student_id,academic_year,block,subject_name' });
            if (error) throw error;
            this.clearCache('nckMarks');
            return { success: true };
        } catch (error) {
            console.error('Failed to save NCK marks:', error);
            return { success: false, error: error.message };
        }
    }
    
    // Update profile
    async updateProfile(updates) {
        try {
            const { error } = await this.supabase
                .from('consolidated_user_profiles_table')
                .update(updates)
                .eq('user_id', this.currentUserId);
            
            if (error) throw error;
            
            // Update local profile
            if (this.currentUserProfile) {
                this.currentUserProfile = { ...this.currentUserProfile, ...updates };
            }
            
            return { success: true };
            
        } catch (error) {
            console.error('Failed to update profile:', error);
            return { success: false, error: error.message };
        }
    }
    
    // Upload passport photo
    async uploadPassportPhoto(file) {
        try {
            const fileExt = file.name.split('.').pop();
            const fileName = `avatar-${this.currentUserId}-${Date.now()}.${fileExt}`;
            const filePath = `avatars/${fileName}`;
            
            const { error: uploadError } = await this.supabase.storage
                .from('avatars')
                .upload(filePath, file, { upsert: true });
            
            if (uploadError) throw uploadError;
            
            const { data: urlData } = this.supabase.storage
                .from('avatars')
                .getPublicUrl(filePath);
            
            // Update profile
            const { error: updateError } = await this.supabase
                .from('consolidated_user_profiles_table')
                .update({ avatar_url: urlData.publicUrl })
                .eq('user_id', this.currentUserId);
            
            if (updateError) throw updateError;
            
            if (this.currentUserProfile) {
                this.currentUserProfile.avatar_url = urlData.publicUrl;
            }
            
            return { success: true, filePath: urlData.publicUrl };
            
        } catch (error) {
            console.error('Failed to upload photo:', error);
            return { success: false, error: error.message };
        }
    }
    
    // ==========================================
    // CACHE MANAGEMENT
    // ==========================================
    
    clearCache(type = null) {
        if (type) {
            if (this.cachedData[type] !== undefined) {
                this.cachedData[type] = [];
            }
        } else {
            Object.keys(this.cachedData).forEach(key => {
                this.cachedData[key] = [];
            });
        }
        console.log('🧹 Lecturer cache cleared');
    }
    
    // ==========================================
    // LOGOUT - LECTURER SPECIFIC
    // ==========================================
    
    async logout() {
        try {
            // Clear cache
            this.clearCache();
            
            // Sign out
            if (window.CampusNexusSecureLogout) await window.CampusNexusSecureLogout(this.supabase);
            else await this.supabase.auth.signOut();
            
            // Clear local data
            this.currentUserId = null;
            this.currentUserProfile = null;
            this.isInitialized = false;
            
            // Redirect to login
            window.location.href = 'login.html';
            
        } catch (error) {
            console.error('Logout error:', error);
            window.location.href = 'login.html';
        }
    }
}

// ============================================
// CREATE GLOBAL INSTANCE
// ============================================

const lecturerDB = new LecturerDatabase();

// Expose globally
window.lecturerDB = lecturerDB;

console.log('✅ Lecturer Database module loaded');
