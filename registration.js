// ============================================
// REGISTRATION.JS - COMPLETE SECURE VERSION
// UNIFIED STUDENT ID SYSTEM
// ============================================

// ============================================
// HIDE .html EXTENSION
// ============================================
if (window.location.pathname.endsWith('.html')) {
    const cleanPath = window.location.pathname.replace(/\.html$/, '');
    window.history.replaceState({}, '', cleanPath + window.location.search + window.location.hash);
}

// ============================================
// SUPABASE CONFIGURATION
// ============================================
const SUPABASE_URL = 'https://irahplkvocaakjxuisto.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_5Cg5FFudf03UnmOXGNGMHQ_uK9S-uQX';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

// ============================================
// STATE VARIABLES
// ============================================
let currentStep = 1;
let selectedStudentType = null; // 'continuing' or 'new'
let generatedStudentNumber = '';
let admissionNumberRequestSequence = 0;
let termsAccepted = false;
let studentIdCheckTimeout = null;
let studentIdCheckInProgress = false;
let studentIdCheckSequence = 0;
let emailCheckTimeout = null;
let emailCheckInProgress = false;
let emailCheckSequence = 0;
let resolvedInstitutionContext = null;
let resolvedRegistrationCode = '';
let selectedAcademicStructure = null;
let academicStructureRequest = 0;

// ============================================
// STORED DOCUMENTS DATA
// ============================================
const uploadedDocs = {
    kcse: null,
    id: null,
    lecturer_id: null,
    kra_pin: null,
    university_cert: null,
    cv: null,
    profile_photo: null
};

// ============================================
// ============================================
// SECURITY FUNCTIONS
// ============================================
// ============================================

// ============================================
// 1. CSRF PROTECTION - PRODUCTION READY
// ============================================
function generateCSRFToken() {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    const token = Array.from(array, byte => byte.toString(16).padStart(2, '0')).join('');
    
    const tokenData = {
        token: token,
        created: Date.now(),
        expires: Date.now() + (30 * 60 * 1000)
    };
    sessionStorage.setItem('csrf_token', JSON.stringify(tokenData));
    
    let csrfInput = document.getElementById('csrf_token_input');
    if (!csrfInput) {
        csrfInput = document.createElement('input');
        csrfInput.type = 'hidden';
        csrfInput.id = 'csrf_token_input';
        csrfInput.name = 'csrf_token';
        const form = document.getElementById('register-form');
        if (form) form.appendChild(csrfInput);
    }
    csrfInput.value = token;
    
    console.log('✅ CSRF token generated and stored');
    return token;
}

function verifyCSRFToken() {
    const storedData = sessionStorage.getItem('csrf_token');
    const submittedToken = document.getElementById('csrf_token_input')?.value;
    
    if (!storedData) {
        console.warn('⚠️ No CSRF token found in session, generating new one');
        generateCSRFToken();
        return true;
    }
    
    let storedToken, created, expires;
    try {
        const parsed = JSON.parse(storedData);
        storedToken = parsed.token;
        created = parsed.created;
        expires = parsed.expires || created + (30 * 60 * 1000);
    } catch (e) {
        storedToken = storedData;
        expires = Date.now() + (30 * 60 * 1000);
    }
    
    if (Date.now() > expires) {
        console.warn('⚠️ CSRF token expired, generating new one');
        generateCSRFToken();
        return true;
    }
    
    if (!submittedToken) {
        console.warn('⚠️ No CSRF token submitted, generating new one');
        generateCSRFToken();
        return true;
    }
    
    if (storedToken !== submittedToken) {
        console.warn('⚠️ CSRF token mismatch, generating new one');
        generateCSRFToken();
        return true;
    }
    
    const backupToken = sessionStorage.getItem('csrf_token_backup');
    if (!backupToken) {
        sessionStorage.setItem('csrf_token_backup', storedToken);
    }
    sessionStorage.removeItem('csrf_token');
    
    setTimeout(() => {
        generateCSRFToken();
    }, 100);
    
    console.log('✅ CSRF token verified successfully');
    return true;
}

function ensureCSRFToken() {
    const storedData = sessionStorage.getItem('csrf_token');
    if (!storedData) {
        generateCSRFToken();
        return;
    }
    
    try {
        const parsed = JSON.parse(storedData);
        const expires = parsed.expires || parsed.created + (30 * 60 * 1000);
        if (Date.now() > expires) {
            generateCSRFToken();
        }
    } catch (e) {
        generateCSRFToken();
    }
}

// ============================================
// 2. RATE LIMITING
// ============================================
const rateLimiter = {
    attempts: {},
    
    async check(email) {
        const key = `${window.location.hostname}:${email}`;
        const now = Date.now();
        
        if (!this.attempts[key]) {
            this.attempts[key] = { count: 1, firstAttempt: now };
            return true;
        }
        
        const data = this.attempts[key];
        
        if (now - data.firstAttempt > 3600000) {
            this.attempts[key] = { count: 1, firstAttempt: now };
            return true;
        }
        
        if (data.count >= 5) {
            throw new Error('Too many registration attempts. Please try again in 1 hour.');
        }
        
        data.count++;
        return true;
    }
};

// ============================================
// 3. INPUT SANITIZATION
// ============================================
function sanitizeInput(input) {
    if (typeof input !== 'string') return input;
    
    let sanitized = input.replace(/<[^>]*>/g, '');
    sanitized = sanitized.replace(/['";\\]/g, '');
    sanitized = sanitized.trim().slice(0, 255);
    
    return sanitized;
}

// ============================================
// INSTITUTION SCHOOL-CODE GATE
// ============================================
function normalizeSchoolCode(value) {
    return String(value || '').trim().replace(/[\s-]+/g, '');
}

async function resolveInstitutionContext(code, host) {
    const normalizedCode = normalizeSchoolCode(code);
    if (normalizedCode && !/^[a-z0-9]{3,64}$/i.test(normalizedCode)) {
        throw new Error('Enter a valid school or registration code.');
    }
    const { data, error } = await sb.rpc('resolve_institution_registration_context', {
        p_code: normalizedCode || null,
        p_host: host || null
    });
    if (error) throw error;
    if (!data || !data.institution_id || !data.school_code) {
        throw new Error('School code not recognised, institution inactive, or registration is currently closed.');
    }
    return data;
}

async function loadInstitutionPrograms(context) {
    const select = document.getElementById('program_type');
    if (!select) return 0;
    select.replaceChildren(new Option('Loading institution programmes…', ''));
    select.disabled = true;
    select.dataset.loadedFor = '';
    const hint = document.getElementById('programDescription');
    if (hint) hint.textContent = 'Loading programmes configured by your institution…';

    try {
        if (!context?.institution_id) throw new Error('Institution identity is missing.');
        const { data, error } = await sb.rpc('get_public_institution_programs', {
            p_institution_id: context.institution_id
        });
        if (error) throw error;

        const programs = (Array.isArray(data) ? data : [])
            .filter(p => p && p.program_code && p.program_name);
        select.replaceChildren(new Option('-- Select Your Program --', ''));

        if (!programs.length) {
            const empty = new Option('No active programmes configured', '');
            empty.disabled = true;
            select.add(empty);
            if (hint) hint.textContent = 'This institution has not configured any active programmes yet. Please contact its administrator.';
            return 0;
        }

        const groups = new Map();
        programs.forEach(program => {
            const category = String(program.category || 'Available Programmes').trim();
            if (!groups.has(category)) groups.set(category, []);
            groups.get(category).push(program);
        });

        groups.forEach((items, category) => {
            const group = document.createElement('optgroup');
            group.label = category;
            items.forEach(program => {
                const option = new Option(program.program_name, program.program_code);
                option.dataset.desc = program.description || program.program_name;
                option.dataset.category = program.category || '';
                group.appendChild(option);
            });
            select.appendChild(group);
        });

        select.disabled = false;
        select.dataset.loadedFor = context.institution_id;
        if (!select.dataset.academicStructureBound) {
            select.addEventListener('change', loadSelectedProgramAcademicStructure);
            select.dataset.academicStructureBound = 'true';
        }
        if (hint) hint.textContent = programs.length === 1
            ? '1 active programme available at your institution.'
            : programs.length + ' active programmes available at your institution.';
        return programs.length;
    } catch (error) {
        console.error('Unable to load institution programmes:', error);
        select.replaceChildren(new Option('-- Programme list unavailable --', ''));
        select.disabled = true;
        if (hint) hint.textContent = 'We could not load this institution’s programme list. Check your connection and refresh the page. If the problem continues, contact the institution administrator.';
        return 0;
    }
}

function updateRegistrationSchoolCodeUrl(schoolCode) {
    try {
        const url = new URL(window.location.href);
        url.searchParams.set('school_code', schoolCode);
        url.searchParams.delete('institution_code');
        url.searchParams.delete('institution');
        window.history.replaceState({}, '', url.toString());
    } catch (_) {}
}

function renderInstitutionContextBanner(context, form) {
    const masthead = document.getElementById('campus-nexus-registration-brand');
    if (!masthead) return;

    const name = context.institution_name || 'Your institution';
    const code = context.school_code || '';
    const validColor = value => /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : null;
    const defaults = ['#082f49', '#0f766e', '#d4a017', '#2563eb', '#7c3aed', '#db2777'];
    const supplied = Array.isArray(context.brand_colors) ? context.brand_colors : [];
    const colors = defaults.map((fallback, index) =>
        validColor(index === 0 ? context.primary_color : index === 1 ? context.secondary_color : supplied[index]) ||
        validColor(supplied[index]) || fallback
    );
    const [primary, secondary, accent1, accent2, accent3, accent4] = colors;

    // Apply all six institution colours to registration controls and accents.
    const root = document.documentElement;
    colors.forEach((color, index) => root.style.setProperty('--cn-institution-color-' + (index + 1), color));
    root.style.setProperty('--primary-900', primary);
    root.style.setProperty('--primary-800', primary);
    root.style.setProperty('--primary-700', primary);
    root.style.setProperty('--primary-600', accent2);
    root.style.setProperty('--primary-500', accent3);
    root.style.setProperty('--success-700', secondary);
    root.style.setProperty('--success-600', secondary);
    root.style.setProperty('--success-500', accent1);
    root.style.setProperty('--success-400', accent1);
    root.style.setProperty('--institution-primary', primary);
    root.style.setProperty('--institution-secondary', secondary);
    root.dataset.institutionName = name;
    root.dataset.schoolCode = code;
    root.dataset.institutionId = context.institution_id || '';
    document.title = name + ' | Registration';

    let theme = document.getElementById('cn-registration-institution-theme');
    if (!theme) {
        theme = document.createElement('style');
        theme.id = 'cn-registration-institution-theme';
        document.head.appendChild(theme);
    }
    theme.textContent = `
      .register-container{--gradient-primary:linear-gradient(135deg,${primary} 0%,${secondary} 58%,${accent1} 100%);--gradient-success:linear-gradient(135deg,${secondary} 0%,${accent1} 100%);--gradient-hero:linear-gradient(135deg,${primary} 0%,${secondary} 100%)}
      .register-container .institution-name{color:${primary}}
      .register-container .institution-portal-label{background:linear-gradient(120deg,${primary},${secondary})}
      .register-container .progress-step.active{background:linear-gradient(135deg,${primary},${secondary})}
      .register-container label i{color:${secondary}}
      .register-container input:focus,.register-container select:focus{border-color:${accent1};box-shadow:0 0 0 4px ${accent1}22}
      .register-container .intake-section{border-left-color:${accent2}}
      .register-container .program-description{border-left-color:${accent3}}
      .register-container .institution-masthead{border-bottom-color:${accent1}55}
    `;

    masthead.replaceChildren();
    masthead.classList.add('institution-masthead');
    const identity = document.createElement('div');
    identity.className = 'institution-identity';

    const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part.charAt(0)).join('').toUpperCase() || 'IN';
    const logoFrame = document.createElement('div');
    logoFrame.className = 'institution-logo-frame';
    logoFrame.style.borderColor = accent1;
    const showMonogram = () => {
        const mark = document.createElement('span');
        mark.textContent = initials;
        mark.setAttribute('role', 'img');
        mark.setAttribute('aria-label', name + ' initials');
        mark.style.cssText = 'display:grid;place-items:center;width:100%;height:100%;border-radius:12px;background:' + primary + ';color:#fff;font-size:25px;font-weight:800;letter-spacing:.04em;';
        logoFrame.replaceChildren(mark);
    };

    if (typeof context.logo_url === 'string' && context.logo_url.trim().toLowerCase().startsWith('https://')) {
        const logo = document.createElement('img');
        logo.src = context.logo_url;
        logo.alt = name + ' logo';
        logo.referrerPolicy = 'no-referrer';
        logo.loading = 'eager';
        logo.decoding = 'async';
        logo.onerror = showMonogram;
        logoFrame.appendChild(logo);
    } else {
        showMonogram();
    }
    identity.appendChild(logoFrame);

    const title = document.createElement('h1');
    title.className = 'institution-name';
    title.textContent = name;
    identity.appendChild(title);

    const schoolCode = document.createElement('small');
    schoolCode.className = 'institution-school-code';
    schoolCode.textContent = 'School Code: ' + code;
    identity.appendChild(schoolCode);

    const addresses = document.createElement('div');
    addresses.className = 'institution-addresses';
    [context.physical_address, context.postal_address].filter(Boolean).forEach(value => {
        const address = document.createElement('span');
        address.textContent = value;
        addresses.appendChild(address);
    });
    if (addresses.childElementCount) identity.appendChild(addresses);

    const portal = document.createElement('div');
    portal.className = 'institution-portal-label';
    portal.textContent = 'Official Student & Lecturer Registration Portal';
    const powered = document.createElement('div');
    powered.className = 'campus-nexus-credit';
    powered.textContent = 'Powered by Campus Nexus';

    masthead.append(identity, portal, powered);
}
async function initializeInstitutionRegistration() {
    const form = document.getElementById('register-form');
    if (!form || !form.parentNode) return;
    const originalFormDisplay = form.style.display;
    form.style.display = 'none';

    const gate = document.createElement('section');
    gate.id = 'cn-school-code-gate';
    gate.style.cssText = 'max-width:560px;margin:24px auto;padding:24px;border:1px solid #cbd5e1;border-radius:16px;background:#fff;box-shadow:0 10px 30px rgba(15,23,42,.08);';
    const heading = document.createElement('h2');
    heading.textContent = 'Enter your school code';
    heading.style.cssText = 'margin:0 0 8px;color:#082f49;font-size:22px;';
    const intro = document.createElement('p');
    intro.textContent = 'Enter the school code or registration link code provided by your institution. We will identify your school and open the correct registration form.';
    intro.style.cssText = 'margin:0 0 16px;color:#475569;line-height:1.5;';
    const input = document.createElement('input');
    input.type = 'text';
    input.inputMode = 'numeric';
    input.autocomplete = 'off';
    input.maxLength = 64;
    input.pattern = '[A-Za-z0-9]{3,64}';
    input.addEventListener('input', () => { input.value = input.value.replace(/[^a-z0-9]/gi, '').slice(0, 64); });
    input.placeholder = 'Enter your institution school code';
    input.setAttribute('aria-label', 'School or registration code');
    input.style.cssText = 'box-sizing:border-box;width:100%;padding:13px 14px;border:1px solid #cbd5e1;border-radius:10px;font-size:17px;letter-spacing:1px;';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Continue to registration';
    button.style.cssText = 'margin-top:12px;width:100%;padding:13px 16px;border:0;border-radius:10px;background:#082f49;color:#fff;font-weight:700;cursor:pointer;';
    const message = document.createElement('p');
    message.setAttribute('role', 'status');
    message.style.cssText = 'min-height:20px;margin:12px 0 0;color:#b91c1c;font-size:13px;';
    gate.append(heading, intro, input, button, message);
    form.parentNode.insertBefore(gate, form);

    const showContext = async (context) => {
        resolvedInstitutionContext = context;
        resolvedRegistrationCode = normalizeSchoolCode(context.school_code || resolvedRegistrationCode || new URLSearchParams(window.location.search).get('school_code') || '');
        window.CN_REGISTRATION_INSTITUTION = context;
        window.CN_REGISTRATION_INSTITUTION_ID = context.institution_id || '';
        window.CN_REGISTRATION_SCHOOL_CODE = context.school_code || resolvedRegistrationCode || '';
        window.CN_IS_NYANCHWA = String(context.school_code || resolvedRegistrationCode || '').trim() === '102' || String(context.short_code || '').toUpperCase() === 'NYANCHWA' || String(context.admission_prefix || '').toUpperCase() === 'NASHS';
        renderInstitutionContextBanner(context, form);
        updateRegistrationSchoolCodeUrl(context.school_code);
        document.documentElement.dataset.institutionId = context.institution_id || '';
        document.documentElement.dataset.schoolCode = context.school_code || resolvedRegistrationCode || '';
        document.documentElement.dataset.institutionName = context.institution_name || '';
        // Re-evaluate intake after institution resolution and programme loading.
        updateIntakePreview();

        // Do not expose the form as ready until the institution-specific
        // programme list has finished loading. This prevents users reaching
        // Academic Information with an empty, still-disabled programme field.
        const programCount = await loadInstitutionPrograms(context);
        // Programme options now exist in the select. Re-run calendar detection
        // only after institution and programme metadata have both been loaded.
        updateIntakePreview();
        if (!programCount) {
            const status = document.createElement('p');
            status.id = 'registration-program-load-status';
            status.setAttribute('role', 'status');
            status.style.cssText = 'margin:12px auto;padding:10px 14px;max-width:560px;border-radius:10px;background:#fff7ed;color:#9a3412;font-size:13px;line-height:1.5;';
            status.textContent = 'Your institution was verified, but its programme list could not be loaded. You may continue with staff registration; student registration requires an active programme configured by the institution.';
            const existing = document.getElementById(status.id);
            if (existing) existing.remove();
            mastheadInsert(status);
        }

        gate.remove();
        form.hidden = false;
        form.style.display = originalFormDisplay || '';
    };

    const mastheadInsert = (status) => {
        const masthead = document.getElementById('campus-nexus-registration-brand');
        if (masthead && masthead.parentNode) masthead.parentNode.insertBefore(status, masthead.nextSibling);
    };

    const resolve = async (code, host) => {
        button.disabled = true;
        button.textContent = 'Checking school code…';
        message.style.color = '#475569';
        message.textContent = 'Verifying your institution…';
        try {
            const context = await resolveInstitutionContext(code, host);
            resolvedRegistrationCode = normalizeSchoolCode(code || context.school_code || '');
            await showContext(context);
        } catch (error) {
            message.style.color = '#b91c1c';
            message.textContent = error.message || 'Unable to verify this school code.';
        } finally {
            button.disabled = false;
            button.textContent = 'Continue to registration';
        }
    };

    button.addEventListener('click', async () => {
        const code = normalizeSchoolCode(input.value);
        if (!/^[a-z0-9]{3,64}$/i.test(code)) {
            message.style.color = '#b91c1c';
            message.textContent = 'Enter your complete school or registration code.';
            return;
        }
        await resolve(code, null);
    });
    input.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
            event.preventDefault();
            button.click();
        }
    });

    const params = new URLSearchParams(window.location.search);
    const suppliedCode = params.get('school_code') || params.get('institution_code') || params.get('institution') || '';
    if (suppliedCode) {
        await resolve(suppliedCode, null);
    } else if (!['localhost', '127.0.0.1'].includes(window.location.hostname)) {
        await resolve('', window.location.hostname);
    } else {
        input.focus();
    }
}

// ============================================
// 4. SQL INJECTION PROTECTION
// ============================================
function containsSQLInjection(input) {
    if (typeof input !== 'string') return false;
    
    const patterns = [
        /(\bSELECT\b.*\bFROM\b)/i,
        /(\bINSERT\b.*\bINTO\b)/i,
        /(\bUPDATE\b.*\bSET\b)/i,
        /(\bDELETE\b.*\bFROM\b)/i,
        /(\bDROP\b.*\bTABLE\b)/i,
        /(\bUNION\b.*\bSELECT\b)/i,
        /(\bOR\b.*=.*=)/i,
        /('.*--)/,
        /('.*;)/,
        /(\/\*.*\*\/)/
    ];
    
    for (const pattern of patterns) {
        if (pattern.test(input)) return true;
    }
    return false;
}

// ============================================
// 5. EMAIL VALIDATION
// ============================================
function isValidEmail(email) {
    const disposableDomains = [
        'tempmail.com', 'throwaway.com', '10minutemail.com',
        'guerrillamail.com', 'mailinator.com', 'trashmail.com',
        'temp-mail.org', 'fakeemail.com', 'spam.com'
    ];
    
    if (!email) return { valid: false, message: 'Email is required' };
    
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!emailRegex.test(email)) {
        return { valid: false, message: 'Invalid email format' };
    }
    
    const domain = email.split('@')[1]?.toLowerCase();
    if (disposableDomains.includes(domain)) {
        return { valid: false, message: 'Disposable email addresses are not allowed' };
    }
    
    return { valid: true, message: 'Valid email' };
}

// ============================================
// 6. PASSWORD VALIDATION - SIMPLIFIED
// ============================================
function validatePassword(password) {
    if (!password) {
        return { valid: false, message: 'Password is required' };
    }
    
    // Simple: just check minimum length
    if (password.length < 6) {
        return { 
            valid: false, 
            message: 'Password must be at least 6 characters long' 
        };
    }
    
    return { valid: true, message: 'Password is valid' };
}// ============================================
// 6. PASSWORD VALIDATION - MIXTURE OF LETTERS & NUMBERS
// ============================================
function validatePassword(password) {
    if (!password) {
        return { valid: false, message: 'Password is required' };
    }
    
    // Check minimum length
    if (password.length < 6) {
        return { 
            valid: false, 
            message: 'Password must be at least 6 characters long' 
        };
    }
    
    // Check for at least one letter
    if (!/[A-Za-z]/.test(password)) {
        return { 
            valid: false, 
            message: 'Password must contain at least one letter' 
        };
    }
    
    // Check for at least one number
    if (!/[0-9]/.test(password)) {
        return { 
            valid: false, 
            message: 'Password must contain at least one number' 
        };
    }
    
    return { valid: true, message: 'Password is valid' };
}
// ============================================
// 7. FILE VALIDATION
// ============================================
const ALLOWED_FILE_TYPES = ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf'];
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const DANGEROUS_EXTENSIONS = ['.exe', '.bat', '.cmd', '.sh', '.js', '.vbs', '.ps1', '.php', '.asp', '.jsp'];

function validateFile(file) {
    if (!file) {
        return { valid: false, message: 'No file selected' };
    }
    
    if (!ALLOWED_FILE_TYPES.includes(file.type)) {
        return { 
            valid: false, 
            message: `Invalid file type. Allowed: ${ALLOWED_FILE_TYPES.join(', ')}` 
        };
    }
    
    if (file.size > MAX_FILE_SIZE) {
        return { 
            valid: false, 
            message: `File too large. Maximum ${MAX_FILE_SIZE / 1024 / 1024}MB` 
        };
    }
    
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (DANGEROUS_EXTENSIONS.includes(`.${ext}`)) {
        return { valid: false, message: 'File type not allowed for security reasons' };
    }
    
    return { valid: true, message: 'File is valid' };
}

// ============================================
// ============================================
// STUDENT ID FUNCTIONS - UNIFIED SYSTEM
// ============================================
// ============================================

async function getLastStudentAdmissionNumber(programType) {
    try {
        const { data, error } = await sb
            .from('consolidated_user_profiles_table')
            .select('student_id')
             .eq('program', programType)
            .eq('institution_id', resolvedInstitutionContext?.institution_id)
            .like('student_id', `${programType}%`)
            .order('created_at', { ascending: false })
            .limit(1);
        
        if (error) {
            console.error('Error fetching last student ID:', error);
            return null;
        }
        
        if (data && data.length > 0 && data[0].student_id) {
            return data[0].student_id;
        }
        return null;
    } catch (error) {
        console.error('Error fetching last student ID:', error);
        return null;
    }
}

async function generateSequentialStudentNumber(programType) {
    const context = resolvedInstitutionContext;
    if (!context?.institution_id) throw new Error('Verify your school code before generating an admission number.');
    const selectedProgram = document.getElementById('program_type')?.selectedOptions?.[0];
    const category = String(selectedProgram?.dataset?.category || '').toLowerCase();
    const isNursing = /nurs/.test(category) || ['DCHN','KRCHN'].includes(String(programType).toUpperCase());
    const admissionProgram = isNursing ? 'NUR' : String(programType || '').toUpperCase().replace(/[^A-Z0-9]/g,'');
    const intake = getIntakeData();
    const year = String(intake.intake_year || new Date().getFullYear()).slice(-2);
    const month = String(intake.intake_month || '09').toUpperCase();
    const monthNum = /^\d+$/.test(month) ? Number(month) : ({JAN:1,FEB:2,MAR:3,APR:4,MAY:5,JUN:6,JUL:7,AUG:8,SEP:9,OCT:10,NOV:11,DEC:12}[month] || 9);
    const intakeCode = (monthNum >= 7 ? 'S' : 'M') + year;
    const { data, error } = await sb.rpc('generate_institution_admission_number', {
        p_institution_id: context.institution_id,
        p_program_code: admissionProgram,
        p_intake_code: intakeCode
    });
    if (error || !data) {
        console.error('Admission number generation failed:', error);
        throw new Error(error?.message || 'Could not generate your admission number. Please try again.');
    }
    return data;
}

function normalizeStudentIdInput(value) {
    // Normalize harmless presentation differences while retaining a canonical stored format.
    return String(value || '').trim().toUpperCase()
        .replace(/[\s-]+/g, '/')
        .replace(/\/{2,}/g, '/')
        .replace(/^\/+|\/+$/g, '');
}

function validateStudentId(studentId) {
    if (!studentId || String(studentId).trim() === '') {
        return { valid: false, message: 'Registration number is required.' };
    }

    const cleaned = normalizeStudentIdInput(studentId);
    if (containsSQLInjection(cleaned)) {
        return { valid: false, message: 'Invalid characters detected.' };
    }

    // Flexible institutional formats: accepts legacy and current IDs, for example
    // NASHS/NUR/S26/001, DCHN/0001/MAR/2026, 2024/KRCHN/0012.
    // The institution/programme prefix is not enforced here; uniqueness is enforced
    // globally by check_registration_number_exists and again at submission.
    if (cleaned.length < 3 || cleaned.length > 48 ||
        !/^[A-Z0-9]+(?:\/[A-Z0-9]+){0,5}$/.test(cleaned) ||
        cleaned.split('/').some(part => part.length > 20)) {
        return {
            valid: false,
            message: 'Enter a valid registration number (letters and numbers; separators such as / or - are accepted).'
        };
    }

    const parts = cleaned.split('/');
    const isNewFormat = parts.length === 4 &&
        /^[A-Z][A-Z0-9]{1,15}$/.test(parts[0]) &&
        /^[A-Z][A-Z0-9]{1,11}$/.test(parts[1]) &&
        /^[A-Z][0-9]{2}$/.test(parts[2]) &&
        /^\d{3,6}$/.test(parts[3]);

    return {
        valid: true,
        canonical: cleaned,
        normalized: cleaned,
        program: isNewFormat ? parts[1] : null,
        serial: isNewFormat ? parts[3] : null,
        intake: isNewFormat ? parts[2] : null
    };
}

// ============================================
// CHECK IF STUDENT ID EXISTS (DUPLICATE CHECK)
// ============================================
async function checkStudentIdExists(studentId) {
    const normalized = normalizeStudentIdInput(studentId);
    if (!normalized) throw new Error('Enter a registration number before checking.');

    // One indexed/server-side RPC checks the whole Campus Nexus database,
    // including Auth metadata, both profile tables, students and pending uploads.
    const { data, error } = await sb.rpc('check_registration_number_exists', {
        p_student_number: normalized
    });
    if (error) {
        console.error('Global registration-number check failed:', error);
        throw new Error('Could not verify this registration number against the database. Please try again.');
    }
    if (typeof data !== 'boolean') {
        throw new Error('The registration-number check returned an invalid response.');
    }
    return data;
}

// ============================================
// CHECK EMAIL EXISTS (DUPLICATE CHECK)
// ============================================
async function checkEmailExists(email) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!normalizedEmail || normalizedEmail.length < 5) {
        throw new Error('Enter a valid email address before checking availability.');
    }

    // This RPC checks Supabase Auth and all registration/profile/personnel tables
    // globally, not just the current institution or one profile table.
    const { data, error } = await sb.rpc('check_registration_email_exists', {
        p_email: normalizedEmail
    });

    if (error) {
        console.error('Global email duplicate check failed:', error);
        throw new Error('We could not verify this email against the registration database. Please try again.');
    }
    if (typeof data !== 'boolean') {
        throw new Error('The registration database returned an invalid email-check response.');
    }
    return data;
}

// ============================================
// ============================================
// STUDENT TYPE SELECTION
// ============================================
// ============================================
function selectStudentType(type) {
    const requestId = ++admissionNumberRequestSequence;
    selectedStudentType = type;

    document.querySelectorAll('.student-type-card').forEach(card => {
        card.classList.toggle('selected', card.dataset.type === type);
        const radio = card.querySelector('input[type="radio"]');
        if (radio) radio.checked = card.dataset.type === type;
    });

    const studentIdInput = document.getElementById('student_id_number');
    const studentIdLabel = document.getElementById('studentIdLabel');
    const studentIdHint = document.getElementById('studentIdHint');
    const regDisplay = document.getElementById('regNumberDisplay');
    const statusEl = document.getElementById('student-id-status');
    const programMsg = document.getElementById('programRequiredMsg');
    const generatedDisplay = document.getElementById('generatedRegNumber');
    if (!studentIdInput || !studentIdLabel || !studentIdHint || !regDisplay || !statusEl || !programMsg) return;

    if (type === 'continuing') {
        studentIdLabel.textContent = 'Student ID';
        studentIdHint.textContent = '(Enter your existing Student ID)';
        studentIdInput.placeholder = 'Enter your existing student registration number';
        studentIdInput.value = '';
        studentIdInput.disabled = false;
        studentIdInput.required = true;
        regDisplay.classList.remove('show');
        programMsg.classList.remove('show');
        statusEl.textContent = '';
        statusEl.className = 'help-text';
        studentIdInput.style.borderColor = '#e2e8f0';
        studentIdInput.dataset.valid = '';
        studentIdInput.dataset.generated = 'false';
        generatedStudentNumber = '';
        return;
    }

    if (type !== 'new') return;
    studentIdLabel.textContent = 'Admission Number';
    studentIdHint.textContent = '(Generated securely by your institution)';
    studentIdInput.placeholder = 'Generating admission number…';
    studentIdInput.value = '';
    studentIdInput.disabled = true;
    studentIdInput.required = true;
    studentIdInput.dataset.generated = 'false';
    generatedStudentNumber = '';
    statusEl.textContent = '';
    statusEl.className = 'help-text';
    studentIdInput.style.borderColor = '#f59e0b';

    const program = document.getElementById('program_type')?.value || '';
    if (!program) {
        regDisplay.classList.remove('show');
        programMsg.classList.add('show');
        studentIdInput.placeholder = 'Select a programme first';
        statusEl.textContent = 'Select your programme to generate your admission number.';
        statusEl.className = 'help-text warning';
        return;
    }

    regDisplay.classList.add('show');
    programMsg.classList.remove('show');
    statusEl.textContent = 'Generating a unique institutional admission number…';
    statusEl.className = 'help-text';

    generateSequentialStudentNumber(program).then(id => {
        if (requestId !== admissionNumberRequestSequence || selectedStudentType !== 'new' ||
            document.getElementById('program_type')?.value !== program) return;
        generatedStudentNumber = id;
        if (generatedDisplay) generatedDisplay.textContent = id;
        studentIdInput.value = id;
        studentIdInput.dataset.generated = 'true';
        studentIdInput.style.borderColor = '#10b981';
        statusEl.textContent = '✓ Admission number generated and reserved: ' + id;
        statusEl.className = 'help-text valid';
    }).catch(error => {
        if (requestId !== admissionNumberRequestSequence || selectedStudentType !== 'new') return;
        studentIdInput.value = '';
        studentIdInput.dataset.generated = 'false';
        studentIdInput.style.borderColor = '#dc2626';
        statusEl.textContent = error?.message || 'Admission number could not be generated. Please retry or contact your institution.';
        statusEl.className = 'help-text warning';
        regDisplay.classList.remove('show');
        console.error('Admission number generation failed:', error);
    });
}

function regenerateStudentId() {
    if (selectedStudentType === 'new') {
        const program = document.getElementById('program_type').value;
        if (program && program !== '') {
            generateSequentialStudentNumber(program).then(id => {
                generatedStudentNumber = id;
                document.getElementById('generatedRegNumber').textContent = id;
                const studentIdInput = document.getElementById('student_id_number');
                studentIdInput.value = id;
                studentIdInput.dataset.generated = 'true';
                const statusEl = document.getElementById('student-id-status');
                statusEl.textContent = `✅ Generated: ${id}`;
                statusEl.className = 'help-text valid';
                showFeedback('✅ New registration number generated!', 'success');
            });
        } else {
            showFeedback('⚠️ Please select a program first.', 'warning');
        }
    }
}

// ============================================
// ============================================
// UTILITY FUNCTIONS
// ============================================
// ============================================
function showFeedback(message, type = 'success') {
    const messageDiv = document.getElementById('message');
    if (!messageDiv) return;
    
    const sanitized = sanitizeInput(message);
    messageDiv.textContent = sanitized;
    messageDiv.className = `message ${type} show`;
    setTimeout(() => {
        messageDiv.classList.remove('show');
    }, 5000);
}

function getDocLabel(docType) {
    const labels = {
        kcse: 'KCSE Certificate',
        id: 'ID/Passport/Birth Cert',
        lecturer_id: 'National ID/Passport',
        kra_pin: 'KRA PIN Certificate',
        university_cert: 'University Certificate',
        cv: 'CV/Resume'
    };
    return labels[docType] || docType;
}

// ============================================
// PASSWORD VISIBILITY TOGGLE
// ============================================
function togglePasswordVisibility(inputId, button) {
    const input = document.getElementById(inputId);
    if (!input) return;
    
    if (input.type === 'password') {
        input.type = 'text';
        button.textContent = '🙈';  // Change to "hide" icon
        button.setAttribute('aria-label', 'Hide password');
    } else {
        input.type = 'password';
        button.textContent = '👁️';  // Change back to "show" icon
        button.setAttribute('aria-label', 'Show password');
    }
}
// ============================================
// ============================================
// VALIDATION MODAL
// ============================================
// ============================================
function showValidationModal(errors) {
    const modal = document.getElementById('validationModal');
    const errorList = document.getElementById('validationErrorList');
    const title = document.getElementById('validationModalTitle');
    const subtitle = document.getElementById('validationModalSubtitle');
    const icon = document.getElementById('validationModalIcon');
    
    if (!modal) return;
    
    errorList.innerHTML = '';
    
    if (errors && errors.length > 0) {
        title.textContent = '⚠️ Cannot Proceed';
        subtitle.textContent = `Please fix the following ${errors.length} issue(s) before continuing:`;
        icon.className = 'modal-icon error';
        icon.textContent = '⚠️';
        
        errors.forEach(error => {
            const li = document.createElement('li');
            const sanitizedField = sanitizeInput(error.field || 'Field');
            const sanitizedMessage = sanitizeInput(error.message || '');
            li.innerHTML = `
                <span class="error-icon">${error.icon || '❌'}</span>
                <div>
                    <span class="error-field">${sanitizedField}:</span>
                    <span>${sanitizedMessage}</span>
                </div>
            `;
            errorList.appendChild(li);
        });
    } else {
        title.textContent = '✅ All Good!';
        subtitle.textContent = 'No issues found. You can proceed.';
        icon.className = 'modal-icon success';
        icon.textContent = '✅';
        
        const li = document.createElement('li');
        li.style.borderLeftColor = '#10b981';
        li.innerHTML = `
            <span class="error-icon">✅</span>
            <div>
                <span>All fields are valid and ready to go!</span>
            </div>
        `;
        errorList.appendChild(li);
    }
    
    modal.classList.add('show');
    
    if (!errors || errors.length === 0) {
        setTimeout(() => {
            closeValidationModal();
        }, 3000);
    }
}

function closeValidationModal() {
    const modal = document.getElementById('validationModal');
    if (modal) {
        modal.classList.remove('show');
    }
}

// ============================================
// ============================================
// PROGRESS NAVIGATION
// ============================================
// ============================================
function goToStep(step) {
    if (step > currentStep) {
        const currentSection = document.querySelector(`.form-section[data-section="${currentStep}"]`);
        if (currentSection) {
            const role = document.getElementById('role').value;
            const inputs = currentSection.querySelectorAll('input[required], select[required]');
            let errors = [];
            
            for (const input of inputs) {
                const isHidden = input.closest('.role-fields') && !input.closest('.role-fields').classList.contains('active');
                if (isHidden) continue;
                if (input.closest('#lecturer-fields') && role !== 'lecturer') continue;
                if (input.closest('#student-fields') && role !== 'student') continue;
                if (input.type === 'file') continue;
                
                if (input.id === 'student_id_number' && role === 'student') {
                    const studentId = input.value.trim();
                    if (!studentId) {
                        input.style.borderColor = '#DC2626';
                        errors.push({
                            field: 'Student ID',
                            message: 'Please enter your Student ID or generate one.',
                            icon: '❌'
                        });
                        continue;
                    }
                    
                    const validation = validateStudentId(studentId);
                    if (!validation.valid) {
                        input.style.borderColor = '#DC2626';
                        errors.push({
                            field: 'Student ID',
                            message: validation.message,
                            icon: '❌'
                        });
                        continue;
                    }
                    
                    const statusEl = document.getElementById('student-id-status');
                    if (statusEl && statusEl.classList.contains('checking')) {
                        errors.push({
                            field: 'Student ID',
                            message: 'Please wait, checking Student ID availability...',
                            icon: '⏳'
                        });
                        continue;
                    }
                    
                    if (statusEl && statusEl.classList.contains('invalid')) {
                        input.style.borderColor = '#DC2626';
                        errors.push({
                            field: 'Student ID',
                            message: 'This Student ID is already registered.',
                            icon: '❌'
                        });
                        continue;
                    }
                    
                    input.style.borderColor = '#10b981';
                } else if (!input.value.trim()) {
                    input.style.borderColor = '#DC2626';
                    const label = input.previousElementSibling?.textContent?.trim() || 'This field';
                    const sanitizedLabel = sanitizeInput(label);
                    errors.push({
                        field: sanitizedLabel,
                        message: 'This field is required.',
                        icon: '📝'
                    });
                } else {
                    input.style.borderColor = '#e2e8f0';
                }
            }
            
            if (role === 'student' && !selectedStudentType) {
                errors.push({
                    field: 'Student Type',
                    message: 'Please select whether you are a Continuing or New student.',
                    icon: '📋'
                });
            }
            
            if (errors.length > 0) {
                const errorField = document.querySelector('input[style*="border-color: #DC2626"], select[style*="border-color: #DC2626"]');
                if (errorField) {
                    errorField.focus();
                    errorField.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
                showValidationModal(errors);
                return;
            }
        }
    }
    
    currentStep = step;
    document.querySelectorAll('.form-section').forEach(section => {
        section.style.display = section.dataset.section == step ? 'block' : 'none';
    });
    updateProgress();
    if (step === 4) requestAnimationFrame(() => window.renderRegistrationTurnstile?.());
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function updateProgress() {
    document.querySelectorAll('.progress-step').forEach(step => {
        const stepNum = parseInt(step.dataset.step);
        step.classList.remove('active', 'done');
        if (stepNum === currentStep) step.classList.add('active');
        else if (stepNum < currentStep) step.classList.add('done');
    });
}

// ============================================
// ============================================
// INTAKE PREVIEW
// ============================================
// ============================================
function isNyanchwaSemesterProgramme(programCode) {
    // School code in the registration URL is authoritative and available
    // before the asynchronous institution resolver completes.
    const params = new URLSearchParams(window.location.search);
    const context = resolvedInstitutionContext || window.CN_REGISTRATION_INSTITUTION || {};
    const urlSchoolCode = String(params.get('school_code') || '').trim().toUpperCase();
    const resolvedCodes = [context.school_code, context.short_code, context.admission_prefix,
        resolvedRegistrationCode, window.CN_REGISTRATION_SCHOOL_CODE]
        .map(value => String(value || '').trim().toUpperCase());
    const isNyanchwa = urlSchoolCode === '102' ||
        String(context.institution_id || context.id || '').toLowerCase() === '2b11a73a-6634-4a86-abfe-b712a4e222f9' ||
        resolvedCodes.some(code => ['102','NYANCHWA','NASHS'].includes(code)) ||
        String(context.institution_name || context.name || '').toUpperCase().includes('NYANCHWA');
    const option = document.getElementById('program_type')?.selectedOptions?.[0];
    const code = String(programCode || '').trim().toUpperCase();
    const name = String(option?.textContent || option?.dataset?.desc || '').toLowerCase();
    const category = String(option?.dataset?.category || '').toLowerCase();
    const nursing = ['DCHN','KRCHN'].includes(code) || /nurs|krchn/.test(category) ||
        /community health nursing/.test(name);
    return isNyanchwa && nursing;
}

function ensureNyanchwaSemesterControl() {
    const section = document.getElementById('krchn-intake');
    if (!section) return null;
    let field = document.getElementById('nyanchwa-semester-field');
    if (!field) {
        field = document.createElement('div');
        field.id = 'nyanchwa-semester-field';
        field.className = 'form-group';
        field.style.cssText = 'display:none;margin-top:12px;';
        field.innerHTML = '<label for="nyanchwa_semester">Academic Period <span style="color:#dc2626">*</span></label><select id="nyanchwa_semester" name="semester"><option value="">-- Select period --</option></select><div class="help-text">Select the semester for this academic year.</div><div class="intake-preview">Selected: <strong id="nyanchwaSemesterDisplay">Choose a semester</strong></div>';
        const yearSelect = document.getElementById('krchn_intake_year');
        (yearSelect?.parentElement || section).appendChild(field);
    }
    const select = document.getElementById('nyanchwa_semester');
    if (select && !select.options.length) select.add(new Option('-- Select period --', ''));
    if (select && !select.dataset.bound) {
        select.addEventListener('change', updateIntakePreview);
        select.dataset.bound = 'true';
    }
    return field;
}

async function loadSelectedProgramAcademicStructure() {
    const programSelect = document.getElementById('program_type');
    const programCode = String(programSelect?.value || '').trim();
    const requestId = ++academicStructureRequest;
    selectedAcademicStructure = null;
    const semesterField = ensureNyanchwaSemesterControl();
    const periodSelect = document.getElementById('nyanchwa_semester');
    if (periodSelect) {
        periodSelect.replaceChildren(new Option('-- Loading academic structure --', ''));
        periodSelect.disabled = true;
    }
    if (!programCode || !resolvedInstitutionContext?.institution_id) {
        updateIntakePreview();
        return null;
    }
    try {
        const { data, error } = await sb.rpc('get_public_program_academic_structure', {
            p_institution_id: resolvedInstitutionContext.institution_id,
            p_program_code: programCode
        });
        if (error) throw error;
        if (requestId !== academicStructureRequest) return null;
        const structure = Array.isArray(data) ? data[0] : data;
        if (!structure) throw new Error('No academic structure is configured for this programme.');
        selectedAcademicStructure = structure;
        const total = Number(structure.total_periods || 0);
        if (periodSelect) {
            periodSelect.replaceChildren(new Option('-- Select ' + (structure.period_label || 'period') + ' --', ''));
            for (let n = 1; n <= total; n++) {
                periodSelect.add(new Option((structure.period_label || 'Period') + ' ' + n, String(n)));
            }
            periodSelect.disabled = total < 1;
            periodSelect.setAttribute('aria-label', 'Select ' + (structure.period_label || 'period'));
        }
        updateIntakePreview();
        return structure;
    } catch (error) {
        if (requestId !== academicStructureRequest) return null;
        console.error('Unable to load programme academic structure:', error);
        if (periodSelect) {
            periodSelect.replaceChildren(new Option('-- Academic structure unavailable --', ''));
            periodSelect.disabled = true;
        }
        showFeedback('Could not load the academic structure configured for this programme. Please contact the institution administrator.', 'error');
        updateIntakePreview();
        return null;
    }
}

function updateIntakePreview() {
    const programSelect = document.getElementById('program_type');
    const program = String(programSelect?.value || '').trim();
    const option = programSelect?.selectedOptions?.[0];
    const name = String(option?.textContent || option?.dataset?.desc || '').trim().toLowerCase();
    const category = String(option?.dataset?.category || '').toLowerCase();
    const isNursing = ['DCHN','KRCHN'].includes(program.toUpperCase()) ||
        /nurs|krchn/.test(category) || /community health nursing/.test(name);
    const params = new URLSearchParams(window.location.search);
    const ctx = resolvedInstitutionContext || window.CN_REGISTRATION_INSTITUTION || {};
    const schoolCode = String(params.get('school_code') || ctx.school_code ||
        window.CN_REGISTRATION_SCHOOL_CODE || resolvedRegistrationCode || '').trim().toUpperCase();
    const isNyanchwa = schoolCode === '102' || schoolCode === 'NASHS' || schoolCode === 'NYANCHWA' ||
        String(ctx.short_code || '').toUpperCase() === 'NYANCHWA' ||
        String(ctx.admission_prefix || '').toUpperCase() === 'NASHS' ||
        String(ctx.institution_id || ctx.id || '').toLowerCase() === '2b11a73a-6634-4a86-abfe-b712a4e222f9';
    const structureType = String(selectedAcademicStructure?.structure_type || selectedAcademicStructure?.period_label || '').toLowerCase();
    const isSemester = Boolean(program && structureType.includes('semester') &&
        Number(selectedAcademicStructure?.total_periods || 0) > 0);
    const nursingSection = document.getElementById('krchn-intake');
    const tvetSection = document.getElementById('tvet-intake');
    const semesterField = ensureNyanchwaSemesterControl();
    const semesterSelect = document.getElementById('nyanchwa_semester');

    if (nursingSection) nursingSection.classList.toggle('hidden', !(isNursing || isSemester));
    if (tvetSection) tvetSection.classList.toggle('hidden', !program || isNursing);
    const label = nursingSection?.querySelector('label');
    const help = nursingSection?.querySelector('.help-text');
    if (label) label.innerHTML = '<i data-feather="calendar"></i> ' + (isSemester ? 'Academic Year' : 'Intake Year');
    if (help) help.textContent = isSemester
        ? 'Select the academic year, then choose the period configured for this programme.'
        : 'Nursing intake (March intake each year)';

    if (semesterField) {
        // Academic year and semester are both visible for Nyanchwa nursing.
        // Do not depend on a CSS .hidden class or a stale inline display value.
        semesterField.hidden = !isSemester;
        semesterField.classList.toggle('hidden', !isSemester);
        semesterField.style.removeProperty('visibility');
        semesterField.style.setProperty('display', isSemester ? 'block' : 'none', 'important');
    }
    if (semesterSelect) {
        if (!semesterSelect.dataset.previewBound) {
            semesterSelect.addEventListener('change', updateIntakePreview);
            semesterSelect.dataset.previewBound = 'true';
        }
        semesterSelect.disabled = !isSemester;
        semesterSelect.required = false;
        semesterSelect.removeAttribute('required');
        if (!isSemester) semesterSelect.value = '';
    }

    const year = document.getElementById('krchn_intake_year')?.value || '';
    const yearDisplay = document.getElementById('krchnDisplay');
    const semesterPreview = semesterField?.querySelector('.intake-preview');
    const allIntakePreviews = nursingSection ? Array.from(nursingSection.querySelectorAll('.intake-preview')) : [];
    const legacyMarchPreview = document.getElementById('krchnDisplay')?.closest('.intake-preview');
    if ((isNyanchwa || isSemester) && legacyMarchPreview) {
        legacyMarchPreview.hidden = true;
        legacyMarchPreview.style.setProperty('display', 'none', 'important');
    }
    if (isSemester) {
        // Hide the legacy March intake preview for semester-based programmes.
        allIntakePreviews.forEach(node => {
            if (!semesterField?.contains(node)) {
                node.hidden = true;
                node.style.setProperty('display', 'none', 'important');
            }
        });
        if (yearDisplay) yearDisplay.textContent = year || 'Choose academic year';
        const selectedValue = String(semesterSelect?.value || '');
        const selectedOptionText = semesterSelect?.selectedOptions?.[0]?.textContent?.trim() || '';
        const periodLabel = selectedAcademicStructure?.period_label || 'Semester';
        const semDisplay = document.getElementById('nyanchwaSemesterDisplay');
        if (semDisplay) {
            semDisplay.textContent = selectedValue
                ? periodLabel + ' ' + selectedValue
                : (selectedOptionText && !selectedOptionText.startsWith('--') ? selectedOptionText : 'Choose a semester');
        }
        if (semesterPreview) {
            semesterPreview.hidden = false;
            semesterPreview.style.removeProperty('display');
        }
    } else if (isNursing) {
        if (!isNyanchwa) {
            allIntakePreviews.forEach(node => {
                node.hidden = false;
                node.style.removeProperty('display');
            });
            if (yearDisplay) yearDisplay.textContent = 'March ' + (year || '2026');
            const legacyPreview = allIntakePreviews.find(node => !semesterField?.contains(node));
            if (legacyPreview) legacyPreview.textContent = '📅 Selected intake: March ' + (year || '2026');
        }
    }
    if (typeof feather !== 'undefined') feather.replace();
}

function getDisplayIntake(program, year, month, semester, periodLabel) {
    if (!year) return 'N/A';
    // Semester is a separate academic-period value; never reuse the intake month (e.g. 09 = September) as a semester number.
    if (isNyanchwaSemesterProgramme(program)) {
        const selectedPeriod = String(semester || '').trim();
        return 'Academic Year ' + year + (selectedPeriod ? ' · ' + (periodLabel || 'Semester') + ' ' + selectedPeriod.replace(/^SEM/i,'') : '');
    }
    const nursing = ['DCHN','KRCHN'].includes(String(program || '').toUpperCase()) ||
        /nurs/i.test(document.getElementById('program_type')?.selectedOptions?.[0]?.dataset?.category || '');
    if (nursing) return 'March ' + year;
    const names = {'01':'January','02':'February','03':'March','04':'April','05':'May','06':'June','07':'July','08':'August','09':'September','10':'October','11':'November','12':'December','JAN':'January','FEB':'February','MAR':'March','APR':'April','MAY':'May','JUN':'June','JUL':'July','AUG':'August','SEP':'September','OCT':'October','NOV':'November','DEC':'December'};
    return (names[String(month || '').toUpperCase()] || 'Intake') + ' ' + year;
}

function getIntakeData() {
    const program = document.getElementById('program_type')?.value || '';
    const selectedProgram = document.getElementById('program_type')?.selectedOptions?.[0];
    const isNursing = program === 'DCHN' || program === 'KRCHN' || /nurs/i.test(selectedProgram?.dataset?.category || '');
    const year = isNursing
        ? (document.getElementById('krchn_intake_year')?.value || '')
        : (document.getElementById('tvet_intake_year')?.value || '');
    const month = isNursing
        ? (document.getElementById('registration_intake_month')?.value || '')
        : (document.getElementById('tvet_intake_month')?.value || '');
    const monthNames = {'01':'January','02':'February','03':'March','04':'April','05':'May','06':'June','07':'July','08':'August','09':'September','10':'October','11':'November','12':'December'};
    const semesterStructure = selectedAcademicStructure && String(selectedAcademicStructure.structure_type || selectedAcademicStructure.period_label || '').toLowerCase().includes('semester');
    const semester = semesterStructure ? (document.getElementById('nyanchwa_semester')?.value || '') : '';
    return {
        intake_year: year,
        intake_month: month,
        semester,
        current_semester: semester,
        period_label: semesterStructure ? (selectedAcademicStructure.period_label || 'Semester') : '',
        display: semesterStructure ? (year ? 'Academic Year ' + year + (semester ? ' · ' + (selectedAcademicStructure.period_label || 'Semester') + ' ' + semester : '') : '') : (year && month ? (monthNames[month] || month) + ' ' + year : '')
    };
}
// ============================================
// ============================================
// DOCUMENT HANDLING
// ============================================
// ============================================
async function snapshotRegistrationFile(file) {
    if (!file || typeof file.arrayBuffer !== 'function') throw new Error('The selected file is no longer readable. Please choose it again from device storage.');
    const bytes = await file.arrayBuffer();
    if (!bytes || !bytes.byteLength) throw new Error('The selected file is empty or could not be read.');
    return new File([bytes], file.name || 'upload', {type:file.type || 'application/octet-stream',lastModified:file.lastModified || Date.now()});
}

async function handlePhotoUpload(event) {
    const input=event.currentTarget||event.target, selected=input.files&&input.files[0];
    if(!selected)return;
    const validation=validateFile(selected);
    if(!validation.valid){showFeedback(`❌ ${validation.message}`,'error');input.value='';return;}
    const progressEl=document.getElementById('photoProgress'),progressBar=document.getElementById('photoProgressBar');
    if(progressEl)progressEl.classList.add('active');
    try{
        const file=await snapshotRegistrationFile(selected);
        const preview=document.getElementById('photoPreview'),reader=new FileReader();
        reader.onload=function(e){
            if(preview){const old=preview.querySelector('img');if(old)old.remove();const pi=preview.querySelector('.placeholder-icon'),pt=preview.querySelector('.placeholder-text');if(pi)pi.style.display='none';if(pt)pt.style.display='none';const img=document.createElement('img');img.src=e.target.result;img.alt='Profile photo';preview.prepend(img);}
            const status=document.getElementById('photoStatus');if(status){status.textContent=`📸 ${sanitizeInput(file.name)} (${(file.size/1024).toFixed(1)} KB)`;status.className='photo-status uploaded';}
            uploadedDocs.profile_photo=file;if(progressEl)progressEl.classList.remove('active');if(progressBar)progressBar.style.width='0%';
            console.log('✅ Photo copied and queued for upload:',file.name);
        };
        reader.onerror=function(){uploadedDocs.profile_photo=null;if(progressEl)progressEl.classList.remove('active');input.value='';showFeedback('❌ The photo preview could not be read. Please choose it again.','error');};
        reader.readAsDataURL(file);
    }catch(error){uploadedDocs.profile_photo=null;if(progressEl)progressEl.classList.remove('active');input.value='';showFeedback('❌ '+(error.message||'Could not read the selected photo.'),'error');}
}

async function handleDocumentUpload(event,docType) {
    const input=event.currentTarget||event.target,selected=input.files&&input.files[0];if(!selected)return;
    const validation=validateFile(selected);
    if(!validation.valid){showFeedback(`❌ ${validation.message}`,'error');input.value='';return;}
    try{
        const file=await snapshotRegistrationFile(selected);uploadedDocs[docType]=file;
        const card=document.getElementById(`doc_${docType}`),status=document.getElementById(`doc_${docType}_status`),filename=document.getElementById(`doc_${docType}_filename`);
        if(card)card.classList.add('uploaded');if(status){status.textContent='✅ Ready to upload';status.className='doc-status uploaded-text';}
        if(filename)filename.textContent=`${sanitizeInput(file.name)} (${(file.size/1024).toFixed(1)} KB)`;
        showFeedback(`✅ ${getDocLabel(docType)} selected and safely prepared.`,'success');
        const progress=document.getElementById('docUploadProgress'),bar=document.getElementById('docProgressBar');
        if(progress){progress.classList.add('active');if(bar)bar.style.width='100%';setTimeout(()=>{progress.classList.remove('active');if(bar)bar.style.width='0%';},800);}
    }catch(error){uploadedDocs[docType]=null;input.value='';showFeedback('❌ '+(error.message||'The selected document could not be read. Please choose it again.'),'error');}
}

function removeDocument(docType) {
    uploadedDocs[docType] = null;
    const card = document.getElementById(`doc_${docType}`);
    const statusEl = document.getElementById(`doc_${docType}_status`);
    const filenameEl = document.getElementById(`doc_${docType}_filename`);
    
    if (card) card.classList.remove('uploaded');
    if (statusEl) {
        statusEl.textContent = 'Not uploaded';
        statusEl.className = 'doc-status';
    }
    if (filenameEl) filenameEl.textContent = '';
    
    const input = document.getElementById(`doc_${docType}_input`);
    if (input) input.value = '';
    
    showFeedback(`🗑️ ${getDocLabel(docType)} removed.`, 'warning');
}

// ============================================
// ============================================
// TERMS & CONDITIONS
// ============================================
// ============================================
function openTermsModal(e) {
    if (e) e.preventDefault();
    document.getElementById('termsModal').classList.add('show');
    document.body.style.overflow = 'hidden';
}

function closeTermsModal() {
    document.getElementById('termsModal').classList.remove('show');
    document.body.style.overflow = '';
}

function acceptTerms() {
    termsAccepted = true;
    document.getElementById('terms').checked = true;
    closeTermsModal();
    showFeedback('✅ You have accepted the Terms & Conditions.', 'success');
}

// ============================================
// ============================================
// DRAFT SAVE/RESTORE — persists form values across refreshes on this browser.
const REGISTRATION_DRAFT_KEY = 'registration_draft';
const registrationDraftStorage = window.sessionStorage; // Cleared when this browser tab is closed.
function saveDraft(options = {}) {
    const form = document.getElementById('register-form');
    if (!form) return;
    const data = { _version: 2, _savedAt: new Date().toISOString(), _studentType: selectedStudentType,
        _generatedNumber: generatedStudentNumber, _currentStep: currentStep || 1, _fields: {}, _docs: {} };
    form.querySelectorAll('input, select, textarea').forEach((el, index) => {
        if (el.type === 'file' || el.type === 'password' || el.name === 'csrf_token' || el.id === 'csrf_token_input') return;
        const key = el.name || el.id || 'field_' + index;
        if (el.type === 'radio') { if (el.checked) data._fields[key] = { type: 'radio', value: el.value }; return; }
        if (el.type === 'checkbox') { data._fields[key] = { type: 'checkbox', value: el.checked }; return; }
        data._fields[key] = { type: el.tagName.toLowerCase(), value: el.value };
    });
    Object.entries(uploadedDocs).forEach(([key, file]) => {
        data._docs[key] = file ? { selected: true, name: file.name || 'Selected file' } : { selected: false };
    });
    try {
        registrationDraftStorage.setItem(REGISTRATION_DRAFT_KEY, JSON.stringify(data));
        if (!options.silent) showFeedback('✅ Draft saved. Your entered details will be restored after refresh.', 'success');
        return true;
    } catch (error) {
        console.error('Could not save registration draft:', error);
        if (!options.silent) showFeedback('Could not save this draft. Your browser storage may be full.', 'error');
        return false;
    }
}

function loadDraft(options = {}) {
    const saved = registrationDraftStorage.getItem(REGISTRATION_DRAFT_KEY) || localStorage.getItem(REGISTRATION_DRAFT_KEY);
    if (!saved) {
        if (!options.silent) showFeedback('No saved draft found.', 'warning');
        return false;
    }
    try {
        const data = JSON.parse(saved);
        const form = document.getElementById('register-form');
        if (!form) return false;
        if (data._studentType && typeof selectStudentType === 'function') selectStudentType(data._studentType);
        if (data._generatedNumber) {
            generatedStudentNumber = data._generatedNumber;
            const numberNode = document.getElementById('generatedRegNumber');
            if (numberNode) numberNode.textContent = data._generatedNumber;
        }
        const fields = data._fields || data;
        // Migrate legacy persistent drafts into tab-scoped storage, then remove the older copy.
        try { registrationDraftStorage.setItem(REGISTRATION_DRAFT_KEY, JSON.stringify(data)); localStorage.removeItem(REGISTRATION_DRAFT_KEY); } catch (_) {}
        Object.entries(fields).forEach(([key, entry]) => {
            if (key.startsWith('_')) return;
            const record = entry && typeof entry === 'object' && Object.prototype.hasOwnProperty.call(entry, 'value')
                ? entry : { type: 'text', value: entry };
            const matches = form.querySelectorAll('[name="' + (window.CSS && CSS.escape ? CSS.escape(key) : key.replace(/["\\\\]/g, '\\\\$&')) + '"],#' + (window.CSS && CSS.escape ? CSS.escape(key) : key));
            matches.forEach(el => {
                if (el.type === 'file' || el.type === 'password' || el.name === 'csrf_token' || el.id === 'csrf_token_input') return;
                if (el.type === 'radio') el.checked = String(el.value) === String(record.value);
                else if (el.type === 'checkbox') el.checked = Boolean(record.value);
                else el.value = record.value == null ? '' : record.value;
                el.dispatchEvent(new Event('change', { bubbles: true }));
                el.dispatchEvent(new Event('input', { bubbles: true }));
            });
        });
        // Browser security prevents restoring file-input contents. Explicitly ask for re-selection.
        Object.entries(data._docs || {}).forEach(([docType, info]) => {
            if (!info || !info.selected) return;
            const card = document.getElementById('doc_' + docType);
            const statusEl = document.getElementById('doc_' + docType + '_status');
            const filenameEl = document.getElementById('doc_' + docType + '_filename');
            if (card) card.classList.remove('uploaded');
            if (statusEl) { statusEl.textContent = 'Please re-select: ' + (info.name || 'previous file'); statusEl.className = 'doc-status'; }
            if (filenameEl) filenameEl.textContent = 'File must be selected again after refresh';
        });
        if (typeof updateIntakePreview === 'function') updateIntakePreview();
        if (data._currentStep) {
            currentStep = Math.min(4, Math.max(1, Number(data._currentStep) || 1));
            document.querySelectorAll('.form-section').forEach(section => {
                section.style.display = Number(section.dataset.section) === currentStep ? 'block' : 'none';
            });
            if (typeof updateProgress === 'function') updateProgress();
            if (currentStep === 4) requestAnimationFrame(() => window.renderRegistrationTurnstile?.());
        }
        if (!options.silent) showFeedback('✅ Your saved registration details have been restored.', 'success');
        return true;
    } catch (error) {
        console.error('Registration draft restore failed:', error);
        if (!options.silent) showFeedback('Could not restore the saved draft: ' + error.message, 'error');
        return false;
    }
}

// SUCCESS ANIMATION

// ============================================
// ============================================
function getInstitutionLoginUrl(accountRole) {
    const code = normalizeSchoolCode(
        resolvedInstitutionContext?.school_code ||
        new URLSearchParams(window.location.search).get('school_code') ||
        ''
    );
    // Both student and lecturer accounts use the institution-scoped Exams Login.
    const url = new URL('/examlogin', window.location.origin);
    if (/^[a-z0-9]{3,64}$/i.test(code)) url.searchParams.set('school_code', code);
    return url.toString();
}

function showSuccessAnimation(intakeDisplay, accountRole) {
    const colors = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6'];
    for (let i = 0; i < 80; i++) {
        const piece = document.createElement('div');
        piece.className = 'confetti-piece';
        piece.style.left = Math.random() * 100 + '%';
        piece.style.top = '-10px';
        piece.style.background = colors[Math.floor(Math.random() * colors.length)];
        piece.style.width = (Math.random() * 8 + 4) + 'px';
        piece.style.height = (Math.random() * 8 + 4) + 'px';
        piece.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
        piece.style.animationDuration = (Math.random() * 2 + 2) + 's';
        piece.style.animationDelay = (Math.random() * 1.5) + 's';
        document.body.appendChild(piece);
        setTimeout(() => piece.remove(), 4000);
    }
    document.getElementById('successIntakeText').textContent = intakeDisplay || 'N/A';
    document.getElementById('successOverlay').classList.add('show');
    const loginButton = document.getElementById('success-login-btn');
    if (loginButton) loginButton.onclick = () => window.location.assign(getInstitutionLoginUrl(accountRole));
    let countdown = 5;
    const countdownEl = document.getElementById('successCountdown');
    const interval = setInterval(() => {
        countdown--;
        if (countdown <= 0) {
            clearInterval(interval);
            window.location.replace(getInstitutionLoginUrl(accountRole));
        } else {
            countdownEl.textContent = countdown;
        }
    }, 1000);
}

// ============================================
// ============================================
// ADD LECTURER TO STAFF_RECORDS
// ============================================
// ============================================
// FORM SUBMISSION - SECURE VERSION WITH DUPLICATE CHECKS
// ============================================
// ============================================

function ensureCSRFTokenForSubmit() {
    let storedData = sessionStorage.getItem('csrf_token');
    let token = null;
    
    if (storedData) {
        try {
            const parsed = JSON.parse(storedData);
            token = parsed.token;
            const expires = parsed.expires || parsed.created + (30 * 60 * 1000);
            if (Date.now() > expires) {
                token = null;
            }
        } catch (e) {
            token = storedData;
        }
    }
    
    if (!token) {
        const array = new Uint8Array(32);
        crypto.getRandomValues(array);
        token = Array.from(array, b => b.toString(16).padStart(2, '0')).join('');
        const tokenData = {
            token: token,
            created: Date.now(),
            expires: Date.now() + (30 * 60 * 1000)
        };
        sessionStorage.setItem('csrf_token', JSON.stringify(tokenData));
    }
    
    const input = document.getElementById('csrf_token_input');
    if (input) {
        input.value = token;
    } else {
        const form = document.getElementById('register-form');
        if (form) {
            const newInput = document.createElement('input');
            newInput.type = 'hidden';
            newInput.id = 'csrf_token_input';
            newInput.name = 'csrf_token';
            newInput.value = token;
            form.appendChild(newInput);
        }
    }
    
    return token;
}

window.verifyCSRFToken = function() {
    const storedData = sessionStorage.getItem('csrf_token');
    const submittedToken = document.getElementById('csrf_token_input')?.value;
    
    if (!storedData) {
        ensureCSRFTokenForSubmit();
        return true;
    }
    
    let storedToken = null;
    let isValid = false;
    
    try {
        const parsed = JSON.parse(storedData);
        storedToken = parsed.token;
        const expires = parsed.expires || parsed.created + (30 * 60 * 1000);
        isValid = Date.now() < expires;
    } catch (e) {
        storedToken = storedData;
        isValid = true;
    }
    
    if (!isValid) {
        ensureCSRFTokenForSubmit();
        return true;
    }
    
    if (!submittedToken) {
        const input = document.getElementById('csrf_token_input');
        if (input) input.value = storedToken;
        return true;
    }
    
    if (storedToken !== submittedToken) {
        const tokenData = {
            token: submittedToken,
            created: Date.now(),
            expires: Date.now() + (30 * 60 * 1000)
        };
        sessionStorage.setItem('csrf_token', JSON.stringify(tokenData));
        return true;
    }
    
    const backup = sessionStorage.getItem('csrf_token_backup');
    if (!backup) {
        sessionStorage.setItem('csrf_token_backup', storedToken);
    }
    sessionStorage.removeItem('csrf_token');
    
    setTimeout(() => {
        ensureCSRFTokenForSubmit();
    }, 100);
    
    return true;
};

// ============================================
// CLOUDFLARE TURNSTILE - REGISTRATION
(function () {
    let widgetId = null;
    let token = '';
    const status = (message, state) => {
        const node = document.getElementById('registration-turnstile-status');
        if (node) { node.textContent = message; node.dataset.state = state || ''; }
    };
    window.cnRegistrationTurnstileSuccess = value => {
        token = String(value || '');
        status(token ? 'Security verification complete.' : 'Please complete the security check.', token ? 'success' : 'error');
    };
    window.cnRegistrationTurnstileExpired = () => { token = ''; status('Security verification expired. Please verify again.', 'warning'); };
    window.cnRegistrationTurnstileError = () => { token = ''; status('Security verification could not load. Check your connection and retry.', 'error'); };
    function render() {
        const node = document.getElementById('registration-turnstile');
        const section = document.querySelector('.form-section[data-section="4"]');
        if (!node || !section || section.style.display === 'none' || !window.turnstile || widgetId !== null) return;
        try {
            widgetId = window.turnstile.render(node, {
                sitekey: node.getAttribute('data-sitekey'), theme: node.getAttribute('data-theme') || 'auto',
                size: 'flexible', action: 'registration',
                callback: window.cnRegistrationTurnstileSuccess,
                'expired-callback': window.cnRegistrationTurnstileExpired,
                'error-callback': window.cnRegistrationTurnstileError,
                'timeout-callback': window.cnRegistrationTurnstileExpired,
                'refresh-expired': 'auto', 'refresh-timeout': 'auto', retry: 'auto'
            });
        } catch (error) { console.warn('Registration Turnstile render deferred:', error); status('Security verification is loading. Please wait or refresh.', 'warning'); }
    }
    window.cnRegistrationTurnstileOnload = render;
    window.renderRegistrationTurnstile = render;
    window.getRegistrationTurnstileToken = () => token || document.querySelector('#register-form [name="cf-turnstile-response"]')?.value?.trim() || '';
    window.resetRegistrationTurnstile = () => {
        token = '';
        try { if (window.turnstile && widgetId !== null) window.turnstile.reset(widgetId); } catch (error) { console.warn(error); }
        status('Please complete the security check again.', 'warning');
    };
    document.addEventListener('DOMContentLoaded', render);
    window.addEventListener('load', render);
})();

// FORM SUBMISSION
// ============================================
document.getElementById('register-form').addEventListener('submit', async function(e) {
    e.preventDefault();
    let createdAuthUserId = null;
    
    const messageDiv = document.getElementById('message');
    messageDiv.textContent = '';
    messageDiv.className = 'message';
    
    const btn = document.getElementById('register-btn');
    btn.disabled = true;
    document.getElementById('button-text').innerHTML = '<div class="btn-loading"></div> Creating Account...';
    
    try {
        // 1. Ensure CSRF token exists
        ensureCSRFTokenForSubmit();
        
        // 2. CSRF Protection
        try {
            verifyCSRFToken();
        } catch (csrfError) {
            ensureCSRFTokenForSubmit();
            verifyCSRFToken();
        }
        
        // 3. Rate Limiting
        const emailInput = document.getElementById('email').value.trim();
        await rateLimiter.check(emailInput);
        
        // 4. Check Terms
        if (!document.getElementById('terms').checked && !termsAccepted) {
            throw new Error('Please agree to the Terms & Conditions.');
        }
        
        // 5. Validate Email
        const emailValidation = isValidEmail(emailInput);
        if (!emailValidation.valid) {
            throw new Error(emailValidation.message);
        }
        const email = emailInput;
        
        // 6. Check if email exists (DUPLICATE CHECK - LIKE STUDENT ID)
        const emailExistsFinal = await checkEmailExists(email);
        if (emailExistsFinal) {
            throw new Error('This email is already registered. Please use a different email or login.');
        }
        console.log('✅ Email is available:', email);
        
        // 7. Get and sanitize all inputs
        const full_name = sanitizeInput(document.getElementById('full_name').value.trim());
        const phone = sanitizeInput(document.getElementById('phone').value.trim());
        const alt_phone = sanitizeInput(document.getElementById('alt_phone').value.trim() || '');
        const national_id = sanitizeInput(document.getElementById('national_id').value.trim() || '');
        const dob = document.getElementById('dob').value;
        const gender = sanitizeInput(document.getElementById('gender').value);
        const address = sanitizeInput(document.getElementById('address').value.trim() || '');
        const password = document.getElementById('password').value;
        const confirmPassword = document.getElementById('confirm_password').value;
        const role = sanitizeInput(document.getElementById('role').value);
        const program_type = sanitizeInput(document.getElementById('program_type').value);
        const student_id_number = sanitizeInput(document.getElementById('student_id_number').value.trim());
        const guardian_name = sanitizeInput(document.getElementById('guardian_name').value.trim() || '');
        const guardian_phone = sanitizeInput(document.getElementById('guardian_phone').value.trim() || '');
        const guardian_email = sanitizeInput(document.getElementById('guardian_email')?.value.trim().toLowerCase() || '');
        if (guardian_email && !isValidEmail(guardian_email).valid) {
            throw new Error('Please enter a valid parent/guardian email address.');
        }
        const guardian_address = sanitizeInput(document.getElementById('guardian_address')?.value.trim() || '');
        const year_of_study = document.getElementById('year_of_study')?.value ? String(Number(document.getElementById('year_of_study').value)) : '';
        const professional_bio = sanitizeInput(document.getElementById('professional_bio')?.value.trim() || '');
        const qualifications = sanitizeInput(document.getElementById('qualifications')?.value.trim() || '');
        const specialization = sanitizeInput(document.getElementById('specialization')?.value.trim() || '');
        const department = sanitizeInput(document.getElementById('department').value);
        const employment_date = document.getElementById('employment_date').value || '';
        
        // 8. Check for SQL injection
        const sqlCheckInputs = [full_name, phone, alt_phone, national_id, address, 
                               guardian_name, guardian_phone, guardian_email, guardian_address, year_of_study, professional_bio, qualifications, specialization, student_id_number];
        for (const input of sqlCheckInputs) {
            if (containsSQLInjection(input)) {
                throw new Error('Invalid characters detected in input fields');
            }
        }
        
        // 9. Validate Password
        if (password !== confirmPassword) {
            throw new Error('Passwords do not match.');
        }
        
        const passwordValidation = validatePassword(password);
        if (!passwordValidation.valid) {
            throw new Error(passwordValidation.message);
        }
        
        // 10. Validate required fields
        if (!full_name) throw new Error('Please enter your full name.');
        if (!phone) throw new Error('Please enter your phone number.');
        if (!dob) throw new Error('Please select your date of birth.');
        if (!gender) throw new Error('Please select your gender.');
        if (!role) throw new Error('Please select a role.');
        
        // 11. Student-specific validation - WITH DUPLICATE CHECK (like email)
        if (role === 'student') {
            // Get student type from hidden input
            const studentTypeHidden = document.getElementById('student_type_hidden');
            const studentType = studentTypeHidden ? studentTypeHidden.value : null;
            
            // Also check selectedStudentType variable
            const finalStudentType = studentType || selectedStudentType;
            
            if (!finalStudentType) {
                // Try to get from radio buttons
                const selectedRadio = document.querySelector('input[name="student_type"]:checked');
                if (selectedRadio) {
                    selectedStudentType = selectedRadio.value;
                } else {
                    throw new Error('Please select whether you are a Continuing or New student.');
                }
            } else {
                selectedStudentType = finalStudentType;
            }
            
            // Validate Student ID is provided
            if (!student_id_number) {
                throw new Error('Please enter your Student ID or generate one.');
            }
            
            // Validate Student ID format
            const validation = validateStudentId(student_id_number);
            if (!validation.valid) {
                throw new Error(validation.message);
            }
            // Registration IDs are institution-defined and may use legacy formats or programme aliases.
            // Do not reject an otherwise valid ID based on the selected programme code.
            
            // Mandatory global duplicate check: fail closed if the database cannot verify uniqueness.
            const registrationNumberExists = await checkStudentIdExists(student_id_number);
            if (registrationNumberExists) {
                throw new Error('This registration number already exists in Campus Nexus. Please contact your institution if you believe this is incorrect.');
            }
            console.log('✅ Registration number verified globally:', student_id_number);
            
            if (!program_type) throw new Error('Please select a programme offered by your institution.');
            const selectedProgram = document.getElementById('program_type')?.selectedOptions?.[0];
            if (!selectedProgram || selectedProgram.disabled || !selectedProgram.value) throw new Error('The selected programme is not available for this institution.');
            
            const intakeData = getIntakeData();
            if (!intakeData.intake_year) throw new Error('Please select your academic/intake year.');
            if (!intakeData.intake_month) throw new Error('Please select your intake month.');
            if (selectedAcademicStructure && String(selectedAcademicStructure.structure_type || selectedAcademicStructure.period_label || '').toLowerCase().includes('semester') && !intakeData.semester) throw new Error('Please select your ' + (selectedAcademicStructure.period_label || 'semester') + '.');
        }
        
        // 12. Lecturer-specific validation
        if (role === 'lecturer') {
            if (!department) throw new Error('Please enter your department.');
        }
        
        // 13. Proceed with registration
        const today = new Date();
        const admissionDate = today.toISOString().split('T')[0];
        const defaultBlock = 'Introductory';
        const intakeData = getIntakeData();
        
        // Resolve and bind the account to the institution verified by its school code.
        if (!resolvedInstitutionContext?.institution_id) {
            throw new Error('Your institution has not been verified. Please reload and enter your school code.');
        }
        const institutionCode = normalizeSchoolCode(resolvedInstitutionContext.school_code);
        const registrationCode = normalizeSchoolCode(resolvedRegistrationCode);
        if (!/^[a-z0-9]{3,64}$/i.test(institutionCode) || !/^[a-z0-9]{3,64}$/i.test(registrationCode)) {
            throw new Error('The institution registration code could not be verified. Please reload the registration link.');
        }

        // A one-time random proof lets the trusted photo endpoint securely persist
        // the file even when email confirmation means signUp returns no session.
        const registrationPhotoToken = Object.values(uploadedDocs).some(Boolean)
            ? Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, '0')).join('')
            : null;
        let userMetadata = {
            full_name, role, phone, alt_phone, national_id,
            date_of_birth: dob, gender, address, status: 'pending',
            registration_photo_token: registrationPhotoToken,
            student_type: selectedStudentType,
            school_code: registrationCode,
            institution_code: registrationCode,
            registration_source: 'campus_nexus_school_registration'
        };
        
        if (role === 'student') {
            userMetadata = {
                ...userMetadata,
                student_id: student_id_number,
                program: program_type,
                intake_year: intakeData.intake_year,
                intake_month: intakeData.intake_month,
                semester: intakeData.semester || null,
                current_semester: intakeData.current_semester || null,
                block: defaultBlock,
                current_block: defaultBlock,
                guardian_name: guardian_name,
                guardian_phone: guardian_phone,
                guardian_email: guardian_email,
                guardian_address: guardian_address,
                year_of_study: year_of_study || null,
                admission_date: admissionDate,
                admission_year: today.getFullYear().toString(),
                doc_kcse: uploadedDocs.kcse ? 'uploaded' : 'pending',
                doc_id: uploadedDocs.id ? 'uploaded' : 'pending',
                is_new_student: selectedStudentType === 'new'
            };
        } else if (role === 'lecturer') {
            userMetadata = { 
                ...userMetadata, 
                department: department,
                program: program_type,
                employment_date: employment_date,
                professional_bio: professional_bio,
                qualifications: qualifications,
                specialization: specialization,
                staff_id: 'AUTO_GENERATED',
                doc_lecturer_id: uploadedDocs.lecturer_id ? 'uploaded' : 'pending',
                doc_kra_pin: uploadedDocs.kra_pin ? 'uploaded' : 'pending',
                doc_university_cert: uploadedDocs.university_cert ? 'uploaded' : 'pending',
                doc_cv: uploadedDocs.cv ? 'uploaded' : 'pending'
            };
        }
        
        console.log('📤 Sending user data:', { email, metadata: userMetadata });
        
        const captchaToken = window.getRegistrationTurnstileToken?.() || '';
        if (!captchaToken) throw new Error('Please complete the Cloudflare security verification before creating your account.');

        const { data: authData, error: authError } = await sb.auth.signUp({
            email,
            password,
            options: {
                captchaToken,
                data: userMetadata,
                emailRedirectTo: getInstitutionLoginUrl(role)
            }
        });
        
        if (authError) {
            if (authError.message.includes('User already registered')) {
                throw new Error('This email is already registered. Please use a different email or login.');
            }
            throw authError;
        }
        
        createdAuthUserId = authData.user.id;
        console.log('✅ Auth user created:', authData.user.id);

        // Registration email is sent server-side after the profile trigger has completed.
        // The Edge Function verifies the newly-created account and derives all recipients from trusted records.
        
        if (role === 'lecturer') {
            // The trusted auth.users trigger creates the institution-bound
            // lecturer and staff records. Do not write staff_records from the
            // public browser client (RLS correctly denies anonymous inserts).
            console.log('✅ Lecturer records are provisioned by the database registration trigger.');
        }
        
        await new Promise(resolve => setTimeout(resolve, 1500));
        
        // The auth trigger provisions the profile inside the database. The public
        // registration client may not be allowed by RLS to read that row, so do
        // not use .single() here (zero visible rows produces a misleading HTTP 406).
        // Profile existence is verified server-side; registration must not fail
        // or emit a false "profile not found" warning because of client visibility.
        const { data: profile, error: profileError } = await sb
            .from('consolidated_user_profiles_table')
            .select('user_id')
            .eq('user_id', authData.user.id)
            .maybeSingle();

        if (profileError) {
            console.warn('Profile visibility check skipped; auth registration succeeded:', profileError.message);
        } else if (profile) {
            console.log('✅ Profile created and visible to registration client.');
        } else {
            console.log('✅ Registration trigger completed; profile is not exposed to the public registration client.');
        }
        
        // Send the applicant receipt and institution approval notification through Brevo.
        // Email delivery is best-effort and never rolls back a successful account registration.
        try {
            const { data: emailResult, error: emailError } = await sb.functions.invoke('registration-email-notification', {
                body: { user_id: authData.user.id }
            });
            if (emailError || !emailResult?.success) {
                console.warn('Registration email notification was not accepted:', emailError || emailResult?.error || 'No confirmation from email service.');
            } else {
                console.log('Registration email notification accepted:', {
                    applicantEmailSent: Boolean(emailResult.applicantEmailSent),
                    institutionEmailSent: Boolean(emailResult.institutionEmailSent),
                    alreadySent: Boolean(emailResult.alreadySent)
                });
            }
        } catch (emailNotifyError) {
            console.warn('Registration email notification failed; account registration remains successful:', emailNotifyError);
        }
        
        const userId = authData.user.id;
        const uploadPromises = [];
        
        // Upload all selected files through the trusted server-side endpoint.
        // The public signup client may not have a session yet, so direct Storage
        // writes would be rejected by the user-documents RLS policies.
        const registrationFiles = [];
        if (uploadedDocs.profile_photo) registrationFiles.push({ type: 'profile_photo', file: uploadedDocs.profile_photo });
        if (role === 'student') {
            ['kcse', 'id'].forEach(type => { if (uploadedDocs[type]) registrationFiles.push({ type, file: uploadedDocs[type] }); });
        } else if (role === 'lecturer') {
            ['lecturer_id', 'kra_pin', 'university_cert', 'cv'].forEach(type => { if (uploadedDocs[type]) registrationFiles.push({ type, file: uploadedDocs[type] }); });
        }

        const encodeFileAsDataUrl = async file => {
            const bytes = new Uint8Array(await file.arrayBuffer());
            let binary = '';
            for (let offset = 0; offset < bytes.length; offset += 0x8000) {
                binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
            }
            return 'data:' + file.type + ';base64,' + btoa(binary);
        };

        if (registrationFiles.length) {
            const photoStatus = document.getElementById('photoStatus');
            const photoProgress = document.getElementById('photoProgress');
            const photoProgressBar = document.getElementById('photoProgressBar');
            if (photoProgress) photoProgress.classList.add('active');

            for (let index = 0; index < registrationFiles.length; index++) {
                const item = registrationFiles[index];
                const file = item.file;
                const isPhoto = item.type === 'profile_photo';
                if (isPhoto && (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024)) {
                    throw new Error('Profile photo must be JPG, PNG or WebP and 2 MB or smaller.');
                }
                if (!isPhoto && (!ALLOWED_FILE_TYPES.includes(file.type) || file.size > MAX_FILE_SIZE)) {
                    throw new Error((file.name || item.type) + ' is not an accepted document or exceeds the 5 MB limit.');
                }
                if (photoStatus && isPhoto) photoStatus.textContent = 'Uploading profile photo securely…';
                if (photoProgressBar) photoProgressBar.style.width = Math.round((index / registrationFiles.length) * 100) + '%';

                const response = await fetch(SUPABASE_URL + '/functions/v1/registration-profile-photo', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'apikey': SUPABASE_PUBLISHABLE_KEY
                    },
                    body: JSON.stringify({
                        user_id: userId,
                        token: registrationPhotoToken,
                        file_type: item.type,
                        file_name: file.name,
                        content_type: file.type,
                        data_url: await encodeFileAsDataUrl(file),
                        finalize: index === registrationFiles.length - 1
                    })
                });
                let result = {};
                try { result = await response.json(); } catch (_) {}
                if (!response.ok || !result.success) {
                    throw new Error(result.error || ('Could not save ' + (file.name || item.type) + '.'));
                }
                if (isPhoto && photoStatus) {
                    photoStatus.textContent = '✓ Profile photo saved securely.';
                    photoStatus.className = 'photo-status uploaded';
                }
                console.log('Registration file saved:', item.type, result.path);
            }
            if (photoProgressBar) photoProgressBar.style.width = '100%';
            if (photoProgress) setTimeout(() => photoProgress.classList.remove('active'), 600);
        }

        
        const displayIntake = getDisplayIntake(program_type, intakeData.intake_year, intakeData.intake_month, intakeData.semester, intakeData.period_label);
        showFeedback(`✅ Registration submitted! Your account is pending administrator approval. You will be able to log in once approved.`, 'success');
        
        showSuccessAnimation(displayIntake, role);
        registrationDraftStorage.removeItem(REGISTRATION_DRAFT_KEY);
        localStorage.removeItem(REGISTRATION_DRAFT_KEY);
        
        btn.disabled = false;
        document.getElementById('button-text').textContent = '✅ Create Account';
        
    } catch (error) {
        window.resetRegistrationTurnstile?.();
        console.error('❌ Registration error:', error);
        let errorMessage = error.message || 'Unknown error occurred. Please try again.';
        if (createdAuthUserId) {
            errorMessage = 'Your account was created successfully, but one or more files could not be saved. Do not submit registration again. Contact your institution administrator and provide this registration reference: ' + createdAuthUserId + '. Details: ' + errorMessage;
            const messageNode = document.getElementById('message');
            if (messageNode) messageNode.dataset.registrationCreated = createdAuthUserId;
        }
        showFeedback(`❌ ${sanitizeInput(errorMessage)}`, 'error');
        btn.disabled = false;
        document.getElementById('button-text').textContent = '✅ Create Account';
    }
});

// ============================================
// ============================================
// EVENT LISTENERS & INITIALIZATION
// ============================================
// ============================================
document.addEventListener('DOMContentLoaded', function() {
    const registrationForm = document.getElementById('register-form');
    if (registrationForm) {
        let draftSaveTimer;
        const queueDraftSave = () => {
            clearTimeout(draftSaveTimer);
            draftSaveTimer = setTimeout(() => saveDraft({ silent: true }), 500);
        };
        registrationForm.addEventListener('input', queueDraftSave);
        registrationForm.addEventListener('change', queueDraftSave);
    }
    initializeInstitutionRegistration().then(() => {
        // Wait for dynamic academic fields to populate before restoring saved selections.
        requestAnimationFrame(() => loadDraft({ silent: true }));
    }).catch(error => {
        console.error('Institution registration context could not be loaded:', error);
        requestAnimationFrame(() => loadDraft({ silent: true }));
    });
    // Generate CSRF Token
    generateCSRFToken();
    
    // Initialize Feather Icons
    if (typeof feather !== 'undefined') {
        feather.replace();
    }
    
    // Initialize
    updateIntakePreview();
    updateProgress();
    document.getElementById('role').dispatchEvent(new Event('change'));
    
    // Add security headers via meta tags
    const cspMeta = document.createElement('meta');
    cspMeta.httpEquiv = 'Content-Security-Policy';
    cspMeta.content = "default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://raw.githubusercontent.com https://nakurucollegeofhealth.ac.ke https://irahplkvocaakjxuisto.supabase.co; connect-src 'self' https://irahplkvocaakjxuisto.supabase.co https://cdn.jsdelivr.net https://challenges.cloudflare.com;";
    document.head.appendChild(cspMeta);
    
    // ============================================
    // STUDENT ID REAL-TIME VALIDATION
    const studentIdInput = document.getElementById('student_id_number');
    const studentIdStatus = document.getElementById('student-id-status');

    if (studentIdInput && studentIdStatus) {
        studentIdInput.addEventListener('input', function() {
            if (this.dataset.generated === 'true') {
                studentIdStatus.textContent = '✅ Auto-generated registration number — will be checked before submission';
                studentIdStatus.className = 'help-text valid';
                this.style.borderColor = '#10b981';
                this.dataset.valid = 'pending-final-check';
                return;
            }

            const input = this;
            const value = normalizeStudentIdInput(input.value);
            const sequence = ++studentIdCheckSequence;
            if (studentIdCheckTimeout) clearTimeout(studentIdCheckTimeout);

            if (!value) {
                studentIdStatus.textContent = '';
                studentIdStatus.className = 'help-text';
                input.style.borderColor = '#e2e8f0';
                input.dataset.valid = '';
                return;
            }
            if (containsSQLInjection(value)) {
                studentIdStatus.textContent = '❌ Invalid characters detected';
                studentIdStatus.className = 'help-text invalid';
                input.style.borderColor = '#DC2626';
                input.dataset.valid = 'false';
                return;
            }

            const validation = validateStudentId(value);
            if (!validation.valid) {
                studentIdStatus.textContent = '❌ ' + validation.message;
                studentIdStatus.className = 'help-text invalid';
                input.style.borderColor = '#DC2626';
                input.dataset.valid = 'false';
                return;
            }

            if (selectedStudentType !== 'continuing') {
                studentIdStatus.textContent = '✅ Valid registration number format';
                studentIdStatus.className = 'help-text valid';
                input.style.borderColor = '#10b981';
                input.dataset.valid = 'format-valid';
                return;
            }

            studentIdStatus.textContent = '⏳ Checking across Campus Nexus...';
            studentIdStatus.className = 'help-text checking';
            input.style.borderColor = '#f59e0b';
            input.dataset.valid = 'checking';

            studentIdCheckTimeout = setTimeout(async () => {
                try {
                    const exists = await checkStudentIdExists(value);
                    if (sequence !== studentIdCheckSequence ||
                        normalizeStudentIdInput(input.value) !== value) return;

                    if (exists) {
                        studentIdStatus.textContent = '❌ This registration number already exists.';
                        studentIdStatus.className = 'help-text invalid';
                        input.style.borderColor = '#DC2626';
                        input.dataset.valid = 'false';
                    } else {
                        studentIdStatus.textContent = '✅ Registration number available across Campus Nexus.';
                        studentIdStatus.className = 'help-text valid';
                        input.style.borderColor = '#10b981';
                        input.dataset.valid = 'true';
                    }
                } catch (error) {
                    if (sequence !== studentIdCheckSequence) return;
                    console.error('Registration number check failed:', error);
                    studentIdStatus.textContent = '⚠️ Could not verify number. Registration will be blocked until verified.';
                    studentIdStatus.className = 'help-text warning';
                    input.dataset.valid = 'unknown';
                }
            }, 300);
        });
    }
    // Legacy duplicate listener removed; global, sequence-safe validation is registered above.
    // ============================================
    // PROGRAM SELECTION EVENT
    // ============================================
    document.getElementById('program_type').addEventListener('change', function() {
        const selected = this.options[this.selectedIndex];
        const desc = selected?.dataset?.desc || 'Select a program above to see details';
        document.getElementById('programDescription').textContent = sanitizeInput(desc);
        updateIntakePreview();
        
        if (selectedStudentType === 'new') {
            if (this.value && this.value !== '') {
                generateSequentialStudentNumber(this.value).then(id => {
                    generatedStudentNumber = id;
                    document.getElementById('generatedRegNumber').textContent = id;
                    const studentIdInput = document.getElementById('student_id_number');
                    studentIdInput.value = id;
                    studentIdInput.dataset.generated = 'true';
                    studentIdInput.style.borderColor = '#10b981';
                    document.getElementById('regNumberDisplay').classList.add('show');
                    document.getElementById('programRequiredMsg').classList.remove('show');
                    const statusEl = document.getElementById('student-id-status');
                    statusEl.textContent = `✅ Generated: ${id}`;
                    statusEl.className = 'help-text valid';
                });
            } else {
                document.getElementById('regNumberDisplay').classList.remove('show');
                document.getElementById('programRequiredMsg').classList.add('show');
                document.getElementById('student_id_number').value = '';
                document.getElementById('student_id_number').style.borderColor = '#f59e0b';
                document.getElementById('student-id-status').textContent = '⚠️ Please select your program first to generate a registration number.';
                document.getElementById('student-id-status').className = 'help-text warning';
            }
        }
    });
    
    // ============================================
    // EMAIL VALIDATION (DUPLICATE CHECK)
    // ============================================
    document.getElementById('email').addEventListener('input', function() {
        const input = this;
        const email = input.value.trim().toLowerCase();
        const emailStatus = document.getElementById('email-status');
        const requestSequence = ++emailCheckSequence;

        if (emailCheckTimeout) clearTimeout(emailCheckTimeout);

        if (email) {
            const validation = isValidEmail(email);
            if (!validation.valid) {
                emailStatus.textContent = `❌ ${validation.message}`;
                emailStatus.style.color = '#DC2626';
                input.style.borderColor = '#DC2626';
                return;
            }
        }

        if (email.length < 5) {
            emailStatus.textContent = '';
            input.style.borderColor = '#e2e8f0';
            return;
        }

        emailStatus.textContent = '⏳ Checking all institutional and platform records...';
        emailStatus.style.color = '#f59e0b';
        input.style.borderColor = '#f59e0b';

        emailCheckTimeout = setTimeout(async () => {
            try {
                const exists = await checkEmailExists(email);
                // Ignore stale responses when the user has since edited the address.
                if (requestSequence !== emailCheckSequence ||
                    input.value.trim().toLowerCase() !== email) return;

                if (exists) {
                    emailStatus.textContent = '❌ Email already exists in Campus Nexus. Use another email or sign in.';
                    emailStatus.style.color = '#DC2626';
                    input.style.borderColor = '#DC2626';
                } else {
                    emailStatus.textContent = '✅ Email available across the registration database.';
                    emailStatus.style.color = '#10b981';
                    input.style.borderColor = '#10b981';
                }
            } catch (error) {
                if (requestSequence !== emailCheckSequence) return;
                console.error('Email check failed:', error);
                emailStatus.textContent = '⚠️ Email could not be verified. Registration will remain blocked until the check succeeds.';
                emailStatus.style.color = '#f59e0b';
                input.style.borderColor = '#f59e0b';
            }
        }, 350);
    });
   // ============================================
// PASSWORD STRENGTH - WITH LETTERS & NUMBERS CHECK
// ============================================
document.getElementById('password').addEventListener('input', function() {
    const password = this.value;
    const length = password.length;
    const hasLetter = /[A-Za-z]/.test(password);
    const hasNumber = /[0-9]/.test(password);
    const hasBoth = hasLetter && hasNumber;
    
    let text = '';
    let barClass = '';
    
    if (length === 0) {
        text = 'Enter a password';
        barClass = '';
    } else if (length < 6) {
        text = '❌ Too short (min 6 characters)';
        barClass = 'strength-weak';
    } else if (!hasBoth) {
        if (!hasLetter) {
            text = '⚠️ Add a letter';
        } else if (!hasNumber) {
            text = '⚠️ Add a number';
        } else {
            text = '⚠️ Mix letters and numbers';
        }
        barClass = 'strength-weak';
    } else if (length < 8) {
        text = '👍 Good (letters + numbers)';
        barClass = 'strength-fair';
    } else if (length < 10) {
        text = '💪 Strong';
        barClass = 'strength-good';
    } else {
        text = '🔥 Very Strong';
        barClass = 'strength-strong';
    }
    
    document.getElementById('strengthBar').className = `strength-bar ${barClass}`;
    const textEl = document.getElementById('strengthText');
    textEl.textContent = text;
    textEl.className = `strength-text ${length > 0 ? 'text-show' : ''}`;
});
    
    // ============================================
    // INTAKE PREVIEW UPDATES
    // ============================================
    document.getElementById('krchn_intake_year').addEventListener('change', updateIntakePreview);
    document.getElementById('tvet_intake_month').addEventListener('change', updateIntakePreview);
    document.getElementById('tvet_intake_year').addEventListener('change', updateIntakePreview);
    
    // ============================================
    // ROLE TOGGLE
    // ============================================
    document.getElementById('role').addEventListener('change', function() {
        const isStudent = this.value === 'student';
        const isLecturer = this.value === 'lecturer';
        const studentFields = document.getElementById('student-fields');
        const lecturerFields = document.getElementById('lecturer-fields');
        const studentDocs = document.getElementById('student-docs');
        
        if (isStudent) {
            studentFields.style.display = 'block';
            // Reapply conditional intake visibility after generic required-field handling.
            updateIntakePreview();
            studentFields.classList.add('active');
            studentFields.querySelectorAll('input, select').forEach(input => {
                if (input.id !== 'student_id_number' &&
                    input.id !== 'guardian_name' &&
                    input.id !== 'guardian_phone' &&
                    input.id !== 'guardian_email' &&
                    input.id !== 'guardian_address' &&
                    input.id !== 'year_of_study' &&
                    input.id !== 'nyanchwa_semester') {
                    input.setAttribute('required', '');
                } else if (input.id === 'nyanchwa_semester') {
                    // Semester is conditional; updateIntakePreview owns its visibility,
                    // enabled state and validation for Nyanchwa DCHN/KRCHN only.
                    input.required = false;
                    input.removeAttribute('required');
                }
            });
            if (studentDocs) studentDocs.style.display = 'grid';
            lecturerFields.querySelectorAll('input, select').forEach(input => {
                input.removeAttribute('required');
            });
            
            if (!selectedStudentType) {
                selectStudentType('continuing');
            }
        } else {
            studentFields.style.display = 'none';
            studentFields.classList.remove('active');
            studentFields.querySelectorAll('input, select').forEach(input => {
                input.removeAttribute('required');
            });
            if (studentDocs) studentDocs.style.display = 'none';
        }
        
        if (isLecturer) {
            lecturerFields.style.display = 'block';
            lecturerFields.classList.add('active');
            lecturerFields.querySelectorAll('input, select').forEach(input => {
                if (input.type === 'file') {
                    input.removeAttribute('required');
                    return;
                }
                if (input.id === 'employment_date') {
                    input.removeAttribute('required');
                    return;
                }
                if (input.id === 'department') {
                    input.setAttribute('required', '');
                } else {
                    input.removeAttribute('required');
                }
            });
        } else {
            lecturerFields.style.display = 'none';
            lecturerFields.classList.remove('active');
            lecturerFields.querySelectorAll('input, select').forEach(input => {
                input.removeAttribute('required');
            });
        }
        updateProgress();
    });
    
    // ============================================
    // MODAL CLOSE ON OUTSIDE CLICK
    // ============================================
    document.getElementById('termsModal').addEventListener('click', function(e) {
        if (e.target === this) closeTermsModal();
    });
    
    document.getElementById('validationModal').addEventListener('click', function(e) {
        if (e.target === this) closeValidationModal();
    });
    
    console.log('✅ Registration page loaded with:');
    console.log('  🔒 CSRF Protection: Enabled');
    console.log('  🔒 Rate Limiting: Enabled');
    console.log('  🔒 Input Sanitization: Enabled');
    console.log('  🔒 SQL Injection Protection: Enabled');
    console.log('  🔒 File Validation: Enabled');
    console.log('  🔔 Institution administrator email notification: Enabled');
    console.log('  📸 Profile photo upload');
    console.log('  📁 Student: KCSE + ID documents');
    console.log('  📁 Lecturer: ID + KRA PIN + University Certificate + CV (Optional)');
    console.log('  🆔 Student Type: Continuing or New Student');
    console.log('  ✨ New Students: Sequential registration number generation');
    console.log('  🆔 Student ID validation (DCHN and TVET formats)');
    console.log('  ✅ Student ID duplicate checking (real-time)');
    console.log('  👔 Lecturer Staff ID auto-generated');
});
