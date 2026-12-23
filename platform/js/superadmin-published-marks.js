/* Centralised audit bridge for Super Admin marks views and exports. */
(function(){
  if(window.NCHSMMarksAudit)return;
  window.NCHSMMarksAudit=async function(action,details,status){
    try{
      const db=window.sb||window.supabaseClient||window.NCHSMLogin?.supabase;
      if(!db?.rpc)return false;
      const d=details||{};
      const {error}=await db.rpc('log_marks_security_event',{
        p_action:action,p_target_table:'student_marks',
        p_target_id:d.target_id||null,
        p_description:d.description||action,
        p_status:status||'success',
        p_details:{...d,page_path:location.pathname,device_info:/Mobile|Android|iPhone/i.test(navigator.userAgent)?'Mobile':'Desktop'}
      });
      if(error){console.warn('[Marks audit] Event was not recorded:',error.message);return false;}
      return true;
    }catch(e){console.warn('[Marks audit] Event failed:',e);return false;}
  };
})();
// ============================================================
// PUBLISHED MARKS - SMART VERSION (30 per page)
// TVET & KRCHN Nursing with Retake Support
// NO AUTO-PUBLISH - All actions require admin confirmation
// FULLY UPDATED WITH ACADEMIC YEAR (2023-2030)
// ============================================================

console.log('📊 Published Marks module loading...');
console.log('⭐ Retake/Supplementary Support: ENABLED (per unit)');
console.log('🔒 NO AUTO-PUBLISH - All actions require confirmation');
console.log('📅 Academic Years: 2023 - 2030');

// ============================================================
// STATE
// ============================================================

const PUBLISHED_STATE = {
    marks: [],
    filtered: [],
    currentPage: 1,
    perPage: 30,  // 30 students per page
    user: null,
    userProgram: 'all',
    isLoading: false,
    currentProgramFilter: 'all',
    unitProgramCache: {},
    retakeData: [],
    retakeMap: {},
    selectedStudents: new Set(),
    filters: {
        academicYear: '2025',
        block: 'all',
        program: 'all',
        status: 'all',
        search: ''
    },
    publishHistory: []
};

// ============================================================
// UTILITY FUNCTIONS
// ============================================================

function getProgramDisplayName(programCode) {
    const map = {
        'KRCHN': 'KRCHN Nursing',
        'DPOTT': 'Diploma in Perioperative Theatre Technology',
        'DCH': 'Diploma in Community Health',
        'DHRIT': 'Diploma in Health Records and IT',
        'DSL': 'Diploma in Science Lab',
        'DSW': 'Diploma in Social Work & Community Development',
        'DCJS': 'Diploma in Criminal Justice',
        'DHSS': 'Diploma in Health Support Services',
        'DICT': 'Diploma in ICT',
        'DME': 'Diploma in Medical Engineering',
        'CPOTT': 'Certificate in Perioperative Theatre Technology',
        'CCH': 'Certificate in Community Health',
        'CHRIT': 'Certificate in Health Records and IT',
        'CPC': 'Certificate in Patient Care',
        'CSL': 'Certificate in Science Lab',
        'CSW': 'Certificate in Social Work & Community Development',
        'CCJS': 'Certificate in Criminal Justice',
        'CAG': 'Certificate in Agriculture',
        'CHSS': 'Certificate in Health Support Services',
        'CICT': 'Certificate in ICT',
        'ACH': 'Artisan in Community Health',
        'AAG': 'Artisan in Agriculture',
        'ASW': 'Artisan in Social Work & Community Development',
        'CCA': 'Certificate in Computer Applications',
        'PTE': 'TVET/CDACC (PTE)'
    };
    return map[programCode] || programCode || 'Unknown Program';
}

function getProgramType(programCode) {
    if (!programCode) return 'KRCHN';
    var code = String(programCode).toUpperCase().trim();
    if (code === 'KRCHN') return 'KRCHN';
    return 'TVET';
}

function escapeHtml(str) {
    if (!str) return '';
    var div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}

function getGradeColor(grade) {
    var colors = {
        'A': '#10b981',
        'B': '#3b82f6',
        'C': '#f59e0b',
        'D': '#f97316',
        'F': '#ef4444',
        'FAIL': '#ef4444'
    };
    return colors[grade] || '#6b7280';
}

// Resolve GPA points consistently with the published grade and official program scale.
// Stored points can be stale or zero even when a valid grade has been published.
function getEffectiveMarksPoints(mark) {
    if (!mark) return 0;
    var program = mark.program || mark.program_code || '';
    var grade = String(mark.published_grade || mark.final_grade || mark.grade || mark.letter_grade || '').trim().toUpperCase();
    var scoreValue = mark.final_score !== null && mark.final_score !== undefined && mark.final_score !== ''
        ? Number(mark.final_score) : null;

    if (grade && grade !== 'PENDING') return calculatePoints(grade, program);
    if (scoreValue !== null && Number.isFinite(scoreValue) && scoreValue > 0) {
        return calculatePoints(calculateGrade(scoreValue, program), program);
    }

    var stored = Number(mark.points);
    return Number.isFinite(stored) && stored > 0 ? stored : 0;
}

function getStatusColor(status) {
    var colors = {
        'EXCELLENT': '#10b981',
        'GOOD': '#3b82f6',
        'SATISFACTORY': '#f59e0b',
        'FAIL': '#ef4444',
        'PENDING': '#94a3b8',
        'DISTINCTION': '#10b981',
        'CREDIT': '#3b82f6',
        'PASS': '#f59e0b'
    };
    return colors[status] || '#94a3b8';
}

function getCurrentDateTime() {
    return new Date().toLocaleString('en-KE', {timeZone: 'Africa/Nairobi'});
}

function formatDate(dateStr) {
    if (!dateStr) return 'Never';
    try {
        var d = new Date(dateStr);
        return d.toLocaleString('en-KE', {timeZone: 'Africa/Nairobi'});
    } catch(e) {
        return dateStr;
    }
}

// ============================================================
// TVET GRADING
// ============================================================

function calculateTVETGrade(score) {
    if (score === null || score === undefined || score === 0) return 'FAIL';
    if (score >= 75) return 'A';
    if (score >= 65) return 'B';
    if (score >= 50) return 'C';
    return 'FAIL';
}

function calculateTVETPoints(grade) {
    if (!grade) return 0;
    var points = {
        'A': 4.0,
        'B': 3.0,
        'C': 2.0,
        'FAIL': 0.0
    };
    return points[grade] || 0;
}

function getTVETComment(score) {
    if (score === null || score === undefined || score === 0) return 'FAIL';
    if (score >= 75) return 'EXCELLENT';
    if (score >= 65) return 'GOOD';
    if (score >= 50) return 'SATISFACTORY';
    return 'FAIL';
}

function getTVETStatus(score) {
    if (score === null || score === undefined || score === 0) return 'FAIL';
    if (score >= 75) return 'EXCELLENT';
    if (score >= 65) return 'GOOD';
    if (score >= 50) return 'SATISFACTORY';
    return 'FAIL';
}

// ============================================================
// NURSING GRADING - FIXED (NO + or -)
// ============================================================

function calculateNursingGrade(score) {
    if (score === null || score === undefined || score === 0) return 'D';
    if (score >= 75) return 'A';
    if (score >= 65) return 'B';
    if (score >= 60) return 'C';
    return 'D';
}

function calculateNursingPoints(grade) {
    if (!grade) return 0;
    var points = {
        'A': 4.0,
        'B': 3.0,
        'C': 2.0,
        'D': 0.0
    };
    return points[grade] || 0;
}

function getNursingStatus(score) {
    if (score === null || score === undefined || score === 0) return 'PENDING';
    if (score >= 75) return 'DISTINCTION';
    if (score >= 65) return 'CREDIT';
    if (score >= 60) return 'PASS';
    return 'FAIL';
}

// ============================================================
// MAIN GRADING FUNCTIONS
// ============================================================

function calculateGrade(score, program) {
    if (score === null || score === undefined || score === 0) {
        return isTVETProgram(program) ? 'FAIL' : 'D';
    }
    var isTVET = getProgramType(program) === 'TVET';
    if (isTVET) {
        if (score >= 75) return 'A';
        if (score >= 65) return 'B';
        if (score >= 50) return 'C';
        return 'FAIL';
    } else {
        if (score >= 75) return 'A';
        if (score >= 65) return 'B';
        if (score >= 60) return 'C';
        return 'D';
    }
}

function calculatePoints(grade, program) {
    if (!grade) return 0;
    var isTVET = getProgramType(program) === 'TVET';
    if (isTVET) {
        return calculateTVETPoints(grade);
    }
    return calculateNursingPoints(grade);
}

function getGradingStatus(score, program) {
    var isTVET = getProgramType(program) === 'TVET';
    if (isTVET) {
        return getTVETStatus(score);
    }
    return getNursingStatus(score);
}

function getGradeComment(score, program) {
    var isTVET = getProgramType(program) === 'TVET';
    if (isTVET) {
        return getTVETComment(score);
    }
    return getNursingStatus(score);
}

function calculateGPA(marks) {
    if (!Array.isArray(marks) || marks.length === 0) return 0;

    // Prevent pending or unapproved results from contributing to published GPA.
    var eligibleMarks = marks.filter(function(mark) {
        return mark && mark.published === true &&
            String(mark.approval_status || '').trim().toLowerCase() === 'approved';
    });

    var totalWeightedPoints = 0;
    var totalCredits = 0;

    eligibleMarks.forEach(function(mark) {
        // Recalculate from effective result instead of trusting stale zero/wrong points.
        var passedRetake = /^(pass|passed|competent)$/i.test(String(mark.retake_status || '').trim()) &&
            mark.retake_score !== null && mark.retake_score !== undefined && mark.retake_score !== '';
        var rawScore = passedRetake ? mark.retake_score : mark.final_score;
        if (rawScore === null || rawScore === undefined || rawScore === '') {
            rawScore = mark.final_total !== undefined ? mark.final_total :
                (mark.total_score !== undefined ? mark.total_score : mark.total);
        }
        var score = Number(rawScore);
        if (!Number.isFinite(score) || typeof calculateOfficialGrade !== 'function') return;
        var gradeInfo = calculateOfficialGrade(score, mark.program_code || mark.program);
        var rawPoints = gradeInfo ? gradeInfo.points : null;

        var points = Number(rawPoints);
        // A value of zero is valid and must count as a failed unit.
        if (!Number.isFinite(points)) return;
        var rawCredits = Number(mark.credits || mark.credit_hours || mark.creditHours);
        var credits = Number.isFinite(rawCredits) && rawCredits > 0 ? rawCredits : 3;
        totalWeightedPoints += points * credits;
        totalCredits += credits;
    });

    return totalCredits > 0 ? totalWeightedPoints / totalCredits : 0;
}

function isTVETProgram(program) {
    return getProgramType(program) === 'TVET';
}

// ============================================================
// ACADEMIC YEAR FUNCTIONS
// ============================================================

function onAcademicYearChange() {
    var academicYear = document.getElementById('pm_academic_year')?.value || '2025';
    console.log('📅 Academic Year changed to:', academicYear);
    
    // Update display
    var displayEls = ['pm_academic_year_display', 'pm_academic_year_display2', 'pm_academic_year_display3'];
    displayEls.forEach(function(id) {
        var el = document.getElementById(id);
        if (el) el.textContent = academicYear === 'all' ? 'All' : academicYear;
    });
    
    PUBLISHED_STATE.filters.academicYear = academicYear;
    
    // Update block filter based on academic year
    populateBlockFilterByAcademicYear(academicYear);
    
    // Apply filters
    filterPublishedMarks();
}

// ============================================================
// FIX: populateBlockFilterByAcademicYear - TVET Terms & KRCHN Blocks
// ============================================================

function populateBlockFilterByAcademicYear(academicYear) {
    var blockFilter = document.getElementById('pm_block_filter');
    if (!blockFilter) return;
    
    var allMarks = PUBLISHED_STATE.marks || [];
    var programFilter = PUBLISHED_STATE.currentProgramFilter || 'all';
    
    // ✅ Filter marks by program type if needed
    var filteredMarks = allMarks;
    if (programFilter === 'KRCHN') {
        filteredMarks = allMarks.filter(function(m) { return m.program === 'KRCHN'; });
    } else if (programFilter === 'TVET') {
        filteredMarks = allMarks.filter(function(m) { return m.program !== 'KRCHN'; });
    }
    
    // ✅ Also filter by academic year if not 'all'
    if (academicYear && academicYear !== 'all') {
        filteredMarks = filteredMarks.filter(function(m) { 
            return m.academic_year === academicYear; 
        });
    }
    
    // Get unique blocks from filtered marks
    var uniqueBlocks = [];
    var blockSet = {};
    
    filteredMarks.forEach(function(m) {
        if (m.block && !blockSet[m.block]) {
            blockSet[m.block] = true;
            uniqueBlocks.push(m.block);
        }
    });
    
    // ✅ Add default blocks based on program type
    var isTVET = programFilter === 'TVET';
    var defaultBlocks = [];
    
    if (isTVET) {
        // TVET Terms
        defaultBlocks = [
            'Term 1', 'Year 1 Term 1',
            'Term 2', 'Year 1 Term 2',
            'Term 3', 'Year 1 Term 3',
            'Term 4', 'Year 2 Term 1',
            'Term 5', 'Year 2 Term 2',
            'Term 6', 'Year 2 Term 3'
        ];
    } else if (programFilter === 'KRCHN') {
        // KRCHN Blocks
        defaultBlocks = [
            'Introductory',
            'Block 1',
            'Block 2',
            'Block 3',
            'Block 4',
            'Block 5',
            'Block 6',
            'Final'
        ];
    } else {
        // All programs - show both
        defaultBlocks = [
            'Introductory',
            'Block 1', 'Block 2', 'Block 3', 'Block 4', 'Block 5', 'Block 6', 'Final',
            'Term 1', 'Term 2', 'Term 3', 'Term 4', 'Term 5', 'Term 6'
        ];
    }
    
    // Add default blocks if they don't exist
    defaultBlocks.forEach(function(block) {
        if (!blockSet[block]) {
            blockSet[block] = true;
            // Don't add empty blocks for filtered view
            if (programFilter !== 'all') {
                // Only add if we have marks or if it's a common block
                var hasMarks = allMarks.some(function(m) { return m.block === block; });
                if (hasMarks) {
                    uniqueBlocks.push(block);
                }
            } else {
                uniqueBlocks.push(block);
            }
        }
    });
    
    // Sort blocks logically
    uniqueBlocks.sort(function(a, b) {
        // Introductory first
        if (a === 'Introductory') return -1;
        if (b === 'Introductory') return 1;
        
        // Block X order
        var aBlockNum = parseInt(a.replace('Block ', ''));
        var bBlockNum = parseInt(b.replace('Block ', ''));
        if (!isNaN(aBlockNum) && !isNaN(bBlockNum)) return aBlockNum - bBlockNum;
        
        // Term X order
        var aTermNum = parseInt(a.replace('Term ', ''));
        var bTermNum = parseInt(b.replace('Term ', ''));
        if (!isNaN(aTermNum) && !isNaN(bTermNum)) return aTermNum - bTermNum;
        
        // Year X Term X order
        if (a.includes('Year') && b.includes('Year')) return a.localeCompare(b);
        
        return a.localeCompare(b);
    });
    
    // Rebuild dropdown
    var currentValue = blockFilter.value;
    blockFilter.innerHTML = '<option value="all">📦 All ' + (programFilter === 'KRCHN' ? 'Blocks' : programFilter === 'TVET' ? 'Terms' : 'Blocks/Terms') + '</option>';
    
    uniqueBlocks.forEach(function(block) {
        var option = document.createElement('option');
        option.value = block;
        // Count marks in this block
        var count = filteredMarks.filter(function(m) { return m.block === block; }).length;
        var totalCount = allMarks.filter(function(m) { return m.block === block; }).length;
        var label = block;
        if (count > 0) {
            label += ' (' + count + ' marks' + (count !== totalCount ? '/' + totalCount : '') + ')';
        }
        option.textContent = label;
        blockFilter.appendChild(option);
    });
    
    // Preserve current selection if it still exists
    var exists = false;
    for (var i = 0; i < blockFilter.options.length; i++) {
        if (blockFilter.options[i].value === currentValue) {
            exists = true;
            break;
        }
    }
    if (exists) {
        blockFilter.value = currentValue;
    }
    
    // Update block display
    var blockDisplay = document.getElementById('pm_block_display');
    if (blockDisplay) {
        blockDisplay.textContent = blockFilter.value === 'all' ? 'All' : blockFilter.value;
    }
    
    console.log('📊 Block filter populated with ' + uniqueBlocks.length + ' blocks/terms');
    console.log('📋 Program filter:', programFilter);
    console.log('📋 Blocks:', uniqueBlocks);
}
// ============================================================
// FILTER BY PROGRAM TYPE
// ============================================================

function filterPublishedByProgram(programType) {
    console.log('📊 Filtering by program:', programType);
    
    var btns = document.querySelectorAll('.program-filter-btn');
    for (var i = 0; i < btns.length; i++) {
        var btn = btns[i];
        btn.classList.remove('active');
        btn.style.background = '#e5e7eb';
        btn.style.color = '#475569';
    }
    
    var activeBtn = document.getElementById('pm_filter_' + programType);
    if (activeBtn) {
        activeBtn.classList.add('active');
        activeBtn.style.background = '#4C1D95';
        activeBtn.style.color = 'white';
    }
    
    var labels = {
        'all': 'All Programs',
        'KRCHN': '🎓 KRCHN Nursing',
        'TVET': '🔧 TVET Programs'
    };
    var labelEl = document.getElementById('pm_current_filter_label');
    if (labelEl) labelEl.textContent = labels[programType] || 'All Programs';
    
    PUBLISHED_STATE.currentProgramFilter = programType;
    
    var programFilter = document.getElementById('pm_program_filter');
    if (programFilter) {
        programFilter.value = programType === 'all' ? 'all' : programType;
    }
    
    updateGradingScaleDisplay();
    filterPublishedMarks();
}

// ============================================================
// UPDATE GRADING SCALE DISPLAY
// ============================================================

function updateGradingScaleDisplay() {
    var programType = PUBLISHED_STATE.currentProgramFilter;
    var tvetScale = document.getElementById('pm_tvet_scale');
    var nursingScale = document.getElementById('pm_nursing_scale');
    
    if (tvetScale) tvetScale.style.display = (programType === 'all' || programType === 'TVET') ? 'inline-flex' : 'none';
    if (nursingScale) nursingScale.style.display = (programType === 'all' || programType === 'KRCHN') ? 'inline-flex' : 'none';
}

// ============================================================
// RESET FILTERS
// ============================================================

function resetFilters() {
    console.log('🔄 Resetting filters...');
    
    // 1. Reset Academic Year to default (2025)
    var academicYear = document.getElementById('pm_academic_year');
    if (academicYear) academicYear.value = '2025';
    
    // 2. Reset Program filter
    var programFilter = document.getElementById('pm_program_filter');
    if (programFilter) programFilter.value = 'all';
    
    // 3. Reset Block filter
    var blockFilter = document.getElementById('pm_block_filter');
    if (blockFilter) blockFilter.value = 'all';
    
    // 4. Reset Status filter
    var statusFilter = document.getElementById('pm_status_filter');
    if (statusFilter) statusFilter.value = 'all';
    
    // 5. Reset Search
    var searchInput = document.getElementById('pm_search');
    if (searchInput) searchInput.value = '';
    
    // 6. Reset Program Quick Filter
    filterPublishedByProgram('all');
    
    // 7. Reset selected students
    PUBLISHED_STATE.selectedStudents = new Set();
    updateSelectedCount();
    
    // 8. Reset current page to 1
    PUBLISHED_STATE.currentPage = 1;
    
    // 9. Clear saved filter state
    try {
        localStorage.removeItem('pm_filter_state');
    } catch(e) {}
    
    // 10. Apply filters and reload
    onAcademicYearChange();
    filterPublishedMarks();
    
    if (typeof window.showNotification === 'function') {
        window.showNotification('🔄 Filters reset to default', 'info');
    }
    
    console.log('✅ Filters reset!');
}

// ============================================================
// FILTER PUBLISHED MARKS
// ============================================================

function filterPublishedMarks() {
    var academicYear = document.getElementById('pm_academic_year')?.value || 'all';
    var blockFilter = document.getElementById('pm_block_filter')?.value || 'all';
    var programFilter = document.getElementById('pm_program_filter')?.value || 'all';
    var statusFilter = document.getElementById('pm_status_filter')?.value || 'all';
    var searchTerm = document.getElementById('pm_search')?.value?.toLowerCase() || '';
    
    var filtered = PUBLISHED_STATE.marks.slice();
    
    // Apply program filter from quick buttons
    if (PUBLISHED_STATE.currentProgramFilter === 'KRCHN') {
        filtered = filtered.filter(function(m) { return m.program === 'KRCHN'; });
    } else if (PUBLISHED_STATE.currentProgramFilter === 'TVET') {
        filtered = filtered.filter(function(m) { return m.program !== 'KRCHN'; });
    }
    
    // Academic Year filter
    if (academicYear !== 'all') {
        filtered = filtered.filter(function(m) { 
            return m.academic_year === academicYear; 
        });
    }
    
    // Block filter
    if (blockFilter !== 'all') {
        filtered = filtered.filter(function(m) { 
            return m.block === blockFilter; 
        });
    }
    
    // Program filter (from dropdown)
    if (programFilter !== 'all' && PUBLISHED_STATE.currentProgramFilter === 'all') {
        filtered = filtered.filter(function(m) { 
            return m.program === programFilter; 
        });
    }
    
    // Publishing workspace shows approved marks only; draft, pending, and
    // rejected records must be reviewed in the approval workflow first.
    filtered = filtered.filter(function(m) { return m.approval_status === 'approved'; });

    if (statusFilter === 'published') {
        filtered = filtered.filter(function(m) { return m.published === true; });
    } else if (statusFilter === 'draft') {
        filtered = filtered.filter(function(m) { return m.published !== true; });
    }
    
    // Search
    if (searchTerm) {
        filtered = filtered.filter(function(m) {
            return (m.student_name || '').toLowerCase().includes(searchTerm) ||
                (m.admission_number || '').toLowerCase().includes(searchTerm) ||
                (m.subject_name || '').toLowerCase().includes(searchTerm);
        });
    }
    
    PUBLISHED_STATE.filtered = filtered;
    PUBLISHED_STATE.currentPage = 1;
    
    renderPublishedMarks();
    updateProgramCounts(filtered);
    updateGradingScaleDisplay();
    updatePaginationInfo();
}

// ============================================================
// LOAD RETAKE DATA WITH AUTO-UNPUBLISH
// ============================================================

async function loadPublishedRetakeData() {
    try {
        const { data, error } = await window.sb
            .from('student_retakes')
            .select('*')
            .order('attempt_number', { ascending: true }).order('created_at', { ascending: true });
        
        if (error) throw error;
        
        PUBLISHED_STATE.retakeData = data || [];
        
        const retakeMap = {};
        data?.forEach(retake => {
            const key = retake.admission_number;
            if (!retakeMap[key]) retakeMap[key] = [];
            retakeMap[key].push(retake);
        });
        
        PUBLISHED_STATE.retakeMap = retakeMap;
        console.log(`📊 Loaded ${data?.length || 0} retake records for published marks`);
        
        // IMPORTANT: Retakes are read/display data only.
        // Do NOT modify student_marks while loading this module.
        // Publishing/unpublishing must happen only after explicit admin action.
        
        return retakeMap;
        
    } catch (error) {
        console.error('Error loading retake data:', error);
        return {};
    }
}

async function checkAndUnpublishMarksWithRetakes(retakes) {
    // READ-ONLY by design.
    // Retakes must not silently change publication state during page load.
    // This function is retained for backward compatibility with older calls.
    if (!Array.isArray(retakes) || retakes.length === 0) return 0;

    console.log(
        'ℹ️ Retake check completed in read-only mode (' +
        retakes.length +
        ' retake record(s)); no student_marks rows were modified.'
    );

    return 0;
}

// ============================================================
// GET RETAKE INFO PER UNIT
// ============================================================

function getStudentRetakeInfo(admissionNumber, subjectName) {
    var retakes = PUBLISHED_STATE.retakeMap[admissionNumber] || [];
    
    if (subjectName) {
        retakes = retakes.filter(function(r) {
            return r.subject_name === subjectName;
        });
    }
    
    if (retakes.length === 0) return null;
    
    var lastRetake = retakes[retakes.length - 1];
    return {
        count: retakes.length,
        score: lastRetake?.total_score ?? null,
        status: lastRetake?.status || null,
        grade: lastRetake?.grade || null,
        history: retakes
    };
}

function getRetakeBadgeHtml(admissionNumber, subjectName) {
    var info = getStudentRetakeInfo(admissionNumber, subjectName);
    if (!info) return '';
    
    var isPassing = info.status === 'PASS';
    var color = isPassing ? '#059669' : '#dc2626';
    var icon = isPassing ? '✅' : '❌';
    
    return `<span style="display: inline-block; margin-left: 6px; background: #f59e0b; color: white; font-size: 8px; padding: 1px 8px; border-radius: 10px; font-weight: 700;">
        ⭐ R${info.count}
    </span>
    ${info.score !== null ? `<span style="display: inline-block; margin-left: 4px; font-size: 8px; color: ${color}; font-weight: 600;">${icon} ${info.score}%</span>` : ''}`;
}

function getRetakeHistoryHtml(admissionNumber, subjectName) {
    var info = getStudentRetakeInfo(admissionNumber, subjectName);
    if (!info || info.history.length === 0) return '';
    
    var html = '<div style="font-size: 9px; color: #64748b; margin-top: 2px;">';
    html += '<span style="font-weight: 600;">🔄 Retake History:</span>';
    info.history.forEach(function(r, i) {
        var isPass = r.status === 'PASS';
        html += `<span style="margin-left: 6px; color: ${isPass ? '#059669' : '#dc2626'};">`;
        html += `#${r.attempt_number}: ${r.exam_score}% ${isPass ? '✅' : '❌'}`;
        html += `</span>`;
    });
    html += '</div>';
    return html;
}

// ============================================================
// GET UNIT PROGRAM FROM CATALOG
// ============================================================

async function getUnitProgram(subjectName) {
    if (PUBLISHED_STATE.unitProgramCache[subjectName]) {
        return PUBLISHED_STATE.unitProgramCache[subjectName];
    }
    
    try {
        var result = await window.sb
            .from('units_catalog')
            .select('program')
            .eq('unit_name', subjectName)
            .maybeSingle();
        
        if (!result.error && result.data) {
            PUBLISHED_STATE.unitProgramCache[subjectName] = result.data.program || 'KRCHN';
            return result.data.program || 'KRCHN';
        }
    } catch (e) {
        console.warn('Error fetching unit program:', e);
    }
    
    return 'KRCHN';
}

async function cacheUnitPrograms(marks) {
    var subjects = [];
    var subjectSet = {};
    
    for (var i = 0; i < marks.length; i++) {
        var m = marks[i];
        if (m.subject_name && !subjectSet[m.subject_name]) {
            subjectSet[m.subject_name] = true;
            subjects.push(m.subject_name);
        }
    }
    
    for (var j = 0; j < subjects.length; j++) {
        if (!PUBLISHED_STATE.unitProgramCache[subjects[j]]) {
            await getUnitProgram(subjects[j]);
        }
    }
}

// ============================================================
// GET CURRENT USER
// ============================================================

async function getCurrentUser() {
    try {
        var stored = sessionStorage.getItem('user') || localStorage.getItem('user');
        if (stored) {
            var user = JSON.parse(stored);
            if (user) return user;
        }
        if (window.currentUser) return window.currentUser;
        if (window.currentUserProfile) return window.currentUserProfile;
        return { id: 'superadmin', name: 'Super Admin', role: 'superadmin', program: 'all' };
    } catch (e) {
        console.error('Error getting user:', e);
        return { id: 'superadmin', name: 'Super Admin', role: 'superadmin', program: 'all' };
    }
}
// ============================================================
// LOAD PUBLISHED MARKS - WITH PAGINATION (FIXED)
// ============================================================

async function loadPublishedMarks() {
    // Prevent overlapping loads. A second caller simply waits for the
    // existing request instead of resetting state and starting another fetch.
    if (PUBLISHED_STATE.isLoading) {
        console.warn('⏳ Published Marks is already loading; ignoring duplicate request.');
        return;
    }
    
    // ✅ OPTIMIZATION: If data already loaded, just filter and render
    if (PUBLISHED_STATE.marks.length > 0) {
        console.log('📊 Data already loaded (' + PUBLISHED_STATE.marks.length + ' marks), filtering in-memory...');
        filterPublishedMarks();
        return;
    }
    
    try {
        PUBLISHED_STATE.isLoading = true;
        
        var container = document.getElementById('publishedMarksContainer');
        if (container) {
            container.innerHTML = `
                <div style="text-align: center; padding: 60px 20px;">
                    <div style="display: inline-block; width: 40px; height: 40px; border: 4px solid #e5e7eb; border-top: 4px solid #4C1D95; border-radius: 50%; animation: spin 0.8s linear infinite; margin-bottom: 16px;"></div>
                    <p style="color: #64748b;">Loading published marks...</p>
                </div>
                <style>
                    @keyframes spin {
                        0% { transform: rotate(0deg); }
                        100% { transform: rotate(360deg); }
                    }
                </style>
            `;
        }
        
        var user = await getCurrentUser();
        PUBLISHED_STATE.user = user;
        
        await loadPublishedRetakeData();
        
        var allMarks = [];
        
        try {
            // ✅ FIX: Use pagination to load ALL data
            console.log('📥 Loading all marks with pagination...');
            
            let page = 0;
            const pageSize = 100;
            let hasMore = true;
            let totalLoaded = 0;
            
            while (hasMore) {
                const from = page * pageSize;
                const to = from + pageSize - 1;
                
                console.log(`📥 Fetching batch ${page + 1} (${from}-${to})...`);
                
                // This workspace only displays approved results. Filter at the
                // database instead of downloading drafts and rejected rows.
                // The composite index keeps this paginated feed bounded as marks grow.
                const result = await window.sb
                    .from('student_marks')
                    .select('*')
                    .eq('approval_status', 'approved')
                    .order('created_at', { ascending: false })
                    .order('id', { ascending: false })
                    .range(from, to);
                
                if (result.error) {
                    console.error('❌ Database error on batch:', result.error);
                    break;
                }
                
                if (result.data && result.data.length > 0) {
                    allMarks = allMarks.concat(result.data);
                    totalLoaded += result.data.length;
                    console.log(`✅ Loaded ${result.data.length} marks (total: ${totalLoaded})`);
                }
                
                // Check if we have all data
                if (!result.data || result.data.length < pageSize) {
                    hasMore = false;
                }
                page++;
                
                // Safety limit to prevent infinite loops
                if (page > 50) {
                    console.warn('⚠️ Reached safety limit of 50 pages');
                    hasMore = false;
                }
            }
            
            console.log('📊 Total marks loaded:', allMarks.length);
            
        } catch (e) {
            console.error('❌ Error fetching marks:', e);
            allMarks = [];
        }
        
        // Resolve complete student identity from profiles, not UUIDs stored on marks.
        const admissionKeys = [...new Set(allMarks.map(m => String(m.admission_number || '').trim()).filter(Boolean))];
        const studentUuidKeys = [...new Set(allMarks.map(m => String(m.student_id || '').trim()).filter(v => v && v.includes('-')))];
        const profileAliases = {};
        const profileRows = [];
        for (let i = 0; i < admissionKeys.length; i += 100) {
            const batch = admissionKeys.slice(i, i + 100);
            const { data, error } = await window.sb
                .from('consolidated_user_profiles_table')
                .select('user_id, student_id, admission_number, full_name, program')
                .or('admission_number.in.(' + batch.join(',') + '),student_id.in.(' + batch.join(',') + ')');
            if (error) console.warn('Student profile lookup by admission failed:', error.message);
            if (data) profileRows.push(...data);
        }
        for (let i = 0; i < studentUuidKeys.length; i += 100) {
            const batch = studentUuidKeys.slice(i, i + 100);
            const { data, error } = await window.sb
                .from('consolidated_user_profiles_table')
                .select('user_id, student_id, admission_number, full_name, program')
                .or('user_id.in.(' + batch.join(',') + '),student_id.in.(' + batch.join(',') + ')');
            if (error) console.warn('Student profile lookup by UUID failed:', error.message);
            if (data) profileRows.push(...data);
        }
        profileRows.forEach(profile => {
            const details = {
                name: String(profile.full_name || '').trim(),
                admission: String(profile.admission_number || '').trim(),
                program: String(profile.program || '').trim(),
                phone: ''
            };
            [profile.user_id, profile.student_id, profile.admission_number].forEach(key => {
                if (key !== null && key !== undefined && String(key).trim()) profileAliases[String(key).trim()] = details;
            });
        });

        await cacheUnitPrograms(allMarks);
        
        var processedMarks = [];
        for (var i = 0; i < allMarks.length; i++) {
            var mark = allMarks[i];
            var profile = profileAliases[String(mark.admission_number || '').trim()]
                || profileAliases[String(mark.student_id || '').trim()] || {};
            var resolvedAdmission = String(mark.admission_number || profile.admission || '').trim();
            var resolvedName = String(profile.name || mark.student_name || '').trim() || 'Student profile not found';
            var program = String(profile.program || mark.program || PUBLISHED_STATE.unitProgramCache[mark.subject_name] || 'KRCHN');
            
            var retakeInfo = getStudentRetakeInfo(mark.admission_number, mark.subject_name);
            var hasRetake = retakeInfo !== null && retakeInfo.count > 0;
            var finalScore = hasRetake && retakeInfo.score !== null ? retakeInfo.score : mark.final_score;
            var grade = calculateGrade(finalScore, program);
            var points = calculatePoints(grade, program);
            var status = getGradingStatus(finalScore, program);
            var comment = getGradeComment(finalScore, program);
            
            processedMarks.push({
                id: mark.id,
                student_id: mark.student_id || null,
                admission_number: resolvedAdmission,
                student_name: resolvedName,
                student_phone: profile.phone || '',
                subject_name: mark.subject_name,
                block: mark.block,
                cat1_score: mark.cat1_score,
                cat2_score: mark.cat2_score,
                exam_score: mark.exam_score,
                final_score: finalScore,
                original_score: mark.final_score,
                grade: grade,
                points: points,
                published: mark.published === true,
                approval_status: String(mark.approval_status || 'draft').toLowerCase(),
                published_at: mark.published_at,
                academic_year: mark.academic_year,
                created_at: mark.created_at,
                updated_at: mark.updated_at,
                program: program,
                status: status,
                comment: comment,
                hasRetake: hasRetake,
                retakeCount: retakeInfo?.count || 0,
                retakeScore: retakeInfo?.score || null,
                retakeStatus: retakeInfo?.status || null,
                retakeGrade: retakeInfo?.grade || null,
                retakeHistory: retakeInfo?.history || []
            });
        }
        
        // ✅ Normalize block names for DISPLAY/FILTERING ONLY.
        // Never write normalized values back to student_marks during loading.
        let normalizedCount = 0;
        processedMarks.forEach(m => {
            if (m.block === 'BLOCK_2') {
                m.block = 'Block 2';
                normalizedCount++;
            }
        });
        if (normalizedCount > 0) {
            console.log(`✅ Normalized ${normalizedCount} marks from BLOCK_2 to Block 2`);
        }
        
        // ✅ Store ALL marks (not filtered)
        PUBLISHED_STATE.marks = processedMarks;
        if (window.NCHSMMarksAudit) await window.NCHSMMarksAudit('MARKS_VIEWED',{description:'Viewed published marks register',record_count:processedMarks.length,filters:{program:document.getElementById('pm_program_filter')?.value||'all',block:document.getElementById('pm_block_filter')?.value||'all'}});
        PUBLISHED_STATE.userProgram = user?.program || 'all';
        
        console.log('📊 Final loaded count:', PUBLISHED_STATE.marks.length);
        
        // Log block distribution
        const blockCounts = {};
        PUBLISHED_STATE.marks.forEach(m => {
            blockCounts[m.block] = (blockCounts[m.block] || 0) + 1;
        });
        console.log('📦 Blocks loaded:', blockCounts);
        
        updateUserInfo(user);
        populateFilters(processedMarks);
        populateStudentFilter(processedMarks);
        updateLastRefreshTime();
        loadPublishHistory();
        
        // ✅ Apply filters and render (this will filter in-memory)
        filterPublishedMarks();
        
        PUBLISHED_STATE.isLoading = false;
        
        console.log('✅ Published Marks loaded and filtered!');
        
    } catch (error) {
        console.error('Error loading published marks:', error);
        PUBLISHED_STATE.marks = [];
        PUBLISHED_STATE.filtered = [];
        renderPublishedMarks();
        updateStats([]);
        updateBadge([]);
        updateProgramCounts([]);
        PUBLISHED_STATE.isLoading = false;
        console.error('📌 Published Marks load failed. No automatic database updates were attempted.');
    }
}
// ============================================================
// UPDATE LAST REFRESH TIME
// ============================================================

function updateLastRefreshTime() {
    var el = document.getElementById('pm_last_refresh');
    if (el) {
        el.textContent = getCurrentDateTime();
    }
}

// ============================================================
// POPULATE STUDENT FILTER
// ============================================================

function populateStudentFilter(marks) {
    var filter = document.getElementById('pm_student_filter');
    if (!filter) return;
    
    var currentValue = filter.value;
    var students = {};
    
    for (var i = 0; i < marks.length; i++) {
        var m = marks[i];
        var key = m.admission_number || m.student_name || 'Unknown';
        if (!students[key]) {
            students[key] = {
                name: m.student_name || 'Unknown',
                admission: m.admission_number || 'N/A',
                program: m.program || 'N/A',
                hasRetake: m.hasRetake || false,
                retakeCount: m.retakeCount || 0
            };
        }
    }
    
    var studentKeys = Object.keys(students).sort();
    filter.innerHTML = '<option value="all">All Students</option>';
    
    for (var j = 0; j < studentKeys.length; j++) {
        var key = studentKeys[j];
        var s = students[key];
        var option = document.createElement('option');
        option.value = key;
        var retakeBadge = s.hasRetake ? ' ⭐' : '';
        option.textContent = s.name + ' (' + s.admission + ') - ' + getProgramDisplayName(s.program) + retakeBadge;
        filter.appendChild(option);
    }
    
    if (currentValue && studentKeys.indexOf(currentValue) !== -1) {
        filter.value = currentValue;
    }
}

// ============================================================
// UPDATE USER INFO
// ============================================================

function updateUserInfo(user) {
    var programBadge = document.getElementById('pm_user_program_badge');
    if (programBadge) {
        programBadge.textContent = '🎓 KRCHN Nursing & 🔧 TVET Programs';
    }
    
    var userNameEl = document.getElementById('pm_user_name');
    if (userNameEl) {
        userNameEl.textContent = user?.full_name || user?.name || 'Super Admin';
    }
}

// ============================================================
// UPDATE PROGRAM COUNTS
// ============================================================

function updateProgramCounts(marks) {
    var krchnCount = 0;
    var tvetCount = 0;
    var publishedCount = 0;
    var draftCount = 0;
    var retakeCount = 0;
    
    for (var i = 0; i < marks.length; i++) {
        var m = marks[i];
        if (m.program === 'KRCHN') krchnCount++;
        else tvetCount++;
        if (m.published === true) publishedCount++;
        else draftCount++;
        if (m.hasRetake) retakeCount++;
    }
    
    var krchnEl = document.getElementById('pm_krchn_count');
    var tvetEl = document.getElementById('pm_tvet_count');
    var publishedEl = document.getElementById('pm_published_count');
    var draftEl = document.getElementById('pm_unpublished_count');
    var retakeEl = document.getElementById('pm_retake_count');
    
    if (krchnEl) krchnEl.textContent = krchnCount;
    if (tvetEl) tvetEl.textContent = tvetCount;
    if (publishedEl) publishedEl.textContent = publishedCount;
    if (draftEl) draftEl.textContent = draftCount;
    if (retakeEl) retakeEl.textContent = retakeCount;
}

// ============================================================
// POPULATE FILTERS
// ============================================================

function populateFilters(marks) {
    // Subject filter
    var subjectFilter = document.getElementById('pm_subject_filter');
    if (subjectFilter) {
        var currentValue = subjectFilter.value;
        var uniqueSubjects = [];
        var subjectSet = {};
        
        for (var i = 0; i < marks.length; i++) {
            var m = marks[i];
            if (m.subject_name && !subjectSet[m.subject_name]) {
                subjectSet[m.subject_name] = true;
                uniqueSubjects.push(m.subject_name);
            }
        }
        
        uniqueSubjects.sort();
        subjectFilter.innerHTML = '<option value="all">All Units</option>';
        
        for (var j = 0; j < uniqueSubjects.length; j++) {
            var subject = uniqueSubjects[j];
            var option = document.createElement('option');
            option.value = subject;
            option.textContent = subject;
            subjectFilter.appendChild(option);
        }
        
        if (currentValue && uniqueSubjects.indexOf(currentValue) !== -1) {
            subjectFilter.value = currentValue;
        }
    }
    
    // Block filter - based on academic year
    var academicYear = document.getElementById('pm_academic_year')?.value || 'all';
    populateBlockFilterByAcademicYear(academicYear);
    
    // Student filter
    populateStudentFilter(marks);
}

// ============================================================
// RENDER PUBLISHED MARKS - FIXED (Group ALL Marks First)
// ============================================================

function renderPublishedMarks() {
    var container = document.getElementById('publishedMarksContainer');
    if (!container) return;
    
    var marks = PUBLISHED_STATE.filtered;
    var currentPage = PUBLISHED_STATE.currentPage;
    var perPage = PUBLISHED_STATE.perPage;
    
    // ✅ STEP 1: Group ALL marks by student FIRST (not just current page)
    var allStudentMap = {};
    for (var i = 0; i < marks.length; i++) {
        var mark = marks[i];
        var key = mark.admission_number || mark.student_name || 'Unknown';
        if (!allStudentMap[key]) {
            allStudentMap[key] = [];
        }
        allStudentMap[key].push(mark);
    }
    
    var studentKeys = Object.keys(allStudentMap);
    var totalStudents = studentKeys.length;
    
    // ✅ STEP 2: Paginate STUDENTS (not marks)
    var totalPages = Math.max(1, Math.ceil(totalStudents / perPage));
    if (currentPage < 1) currentPage = 1;
    if (currentPage > totalPages) currentPage = totalPages;
    PUBLISHED_STATE.currentPage = currentPage;
    
    var startIndex = (currentPage - 1) * perPage;
    var endIndex = Math.min(startIndex + perPage, totalStudents);
    var pageStudentKeys = studentKeys.slice(startIndex, endIndex);
    
    // ✅ STEP 3: Update pagination info (STUDENT count, not marks count)
    document.getElementById('pm_page_start').textContent = totalStudents > 0 ? startIndex + 1 : 0;
    document.getElementById('pm_page_end').textContent = endIndex;
    document.getElementById('pm_total_items').textContent = totalStudents;
    document.getElementById('pm_page_info').textContent = 'Page ' + currentPage + ' of ' + totalPages;
    
    document.getElementById('pm_prev_btn').disabled = currentPage <= 1;
    document.getElementById('pm_next_btn').disabled = currentPage >= totalPages;
    
    if (studentKeys.length === 0) {
        var emptyHtml = '<div style="text-align: center; padding: 60px 20px;">';
        emptyHtml += '<i class="fas fa-share-alt" style="font-size: 48px; color: #94a3b8; margin-bottom: 16px; display: block;"></i>';
        emptyHtml += '<h3 style="color: #1e293b;">' + (marks.length > 0 ? 'No marks match the current filter' : 'No marks found') + '</h3>';
        emptyHtml += '<p style="color: #94a3b8;">' + (marks.length > 0 ? 'Try adjusting your filters' : 'Marks will appear here once entered and saved') + '</p>';
        if (marks.length === 0) {
            emptyHtml += '<button onclick="loadPublishedMarks()" style="margin-top: 12px; padding: 8px 20px; background: #4C1D95; color: white; border: none; border-radius: 6px; cursor: pointer;">';
            emptyHtml += '<i class="fas fa-sync-alt"></i> Refresh';
            emptyHtml += '</button>';
        }
        emptyHtml += '</div>';
        container.innerHTML = emptyHtml;
        document.getElementById('pm_filter_count').textContent = '0';
        updatePaginationInfo();
        return;
    }
    
    // Update total students stat
    var totalStudentsEl = document.getElementById('pm_total_students');
    if (totalStudentsEl) totalStudentsEl.textContent = totalStudents;
    
    var html = 
        '<div style="margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 6px; padding: 0 4px;">' +
            '<div style="display: flex; gap: 12px; flex-wrap: wrap; font-size: 11px; color: #64748b;">' +
                '<span><i class="fas fa-users"></i> <strong>' + totalStudents + '</strong> students</span>' +
                '<span><i class="fas fa-file-alt"></i> <strong>' + marks.length + '</strong> marks</span>' +
                '<span><i class="fas fa-user-graduate"></i> Showing <strong>' + pageStudentKeys.length + '</strong> students</span>' +
            '</div>' +
            '<span style="font-size: 10px; color: #94a3b8;">' +
                '<i class="fas fa-clock"></i> ' + getCurrentDateTime() +
            '</span>' +
        '</div>' +
        '<div style="overflow-x: auto;">' +
            '<table style="width: 100%; border-collapse: collapse; font-size: 12px;">' +
                '<thead style="background: #0A3D62; color: white;">' +
                    '<tr>' +
                        '<th style="padding: 6px 10px; text-align: left; width: 30px;"><input type="checkbox" id="pm_select_all" onchange="toggleSelectAll()"></th>' +
                        '<th style="padding: 6px 10px; text-align: left;">#</th>' +
                        '<th style="padding: 6px 10px; text-align: left;">Student</th>' +
                        '<th style="padding: 6px 10px; text-align: left;">Admission</th>' +
                        '<th style="padding: 6px 10px; text-align: left;">Program</th>' +
                        '<th style="padding: 6px 10px; text-align: center;">Units</th>' +
                        '<th style="padding: 6px 10px; text-align: center;">Avg Score</th>' +
                        '<th style="padding: 6px 10px; text-align: center;">GPA</th>' +
                        '<th style="padding: 6px 10px; text-align: center;">Published</th>' +
                        '<th style="padding: 6px 10px; text-align: center;">Action</th>' +
                    '</tr>' +
                '</thead>' +
                '<tbody>';
    
    var index = 0;
    var allChecked = true;
    
    // ✅ Loop through students on this page (each has ALL their marks)
    for (var s = 0; s < pageStudentKeys.length; s++) {
        var key = pageStudentKeys[s];
        var studentMarks = allStudentMap[key];
        var firstMark = studentMarks[0];
        var studentName = firstMark.student_name || 'Unknown';
        var admissionNumber = firstMark.admission_number || '-';
        var program = firstMark.program || 'N/A';
        var isTVET = getProgramType(program) === 'TVET';
        var programIcon = isTVET ? '🔧' : '🎓';
        var threshold = isTVET ? 50 : 60;
        
        var studentHasRetake = studentMarks.some(function(m) { return m.hasRetake; });
        var studentRetakeBadge = studentHasRetake ? '<span style="display: inline-block; margin-left: 4px; background: #f59e0b; color: white; font-size: 7px; padding: 1px 6px; border-radius: 8px; font-weight: 700;">⭐</span>' : '';
        
        // ✅ All units count is correct (all marks for this student)
        var totalUnits = studentMarks.length;
        var passedUnits = 0;
        var failedUnits = 0;
        var pendingUnits = 0;
        var totalScore = 0;
        var allPublished = true;
        var totalPoints = 0;
        var allDraft = true;
        
        for (var m = 0; m < studentMarks.length; m++) {
            var sm = studentMarks[m];
            totalScore = totalScore + (sm.final_score || 0);
            totalPoints = totalPoints + getEffectiveMarksPoints(sm);
            if (sm.final_score >= threshold) passedUnits++;
            else if (sm.final_score > 0 && sm.final_score < threshold) failedUnits++;
            else pendingUnits++;
            if (sm.published !== true) allPublished = false;
            if (sm.published === true) allDraft = false;
        }
        
        var avgScore = totalUnits > 0 ? (totalScore / totalUnits) : 0;
        var publishStatus = allPublished ? '✅ All Published' : (allDraft ? '📝 All Draft' : '📝 Mixed');
        var publishColor = allPublished ? '#10b981' : (allDraft ? '#94a3b8' : '#f59e0b');
        var gpa = totalUnits > 0 ? (totalPoints / totalUnits) : 0;
        var isSelected = PUBLISHED_STATE.selectedStudents.has(admissionNumber);
        if (!isSelected) allChecked = false;
        
        index++;
        var displayIndex = startIndex + index;
        
        html += 
            '<tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.2s; background: ' + (index % 2 === 0 ? '#fafafa' : 'transparent') + ';" ' +
                'onmouseover="this.style.background=\'#f8fafc\'" ' +
                'onmouseout="this.style.background=\'' + (index % 2 === 0 ? '#fafafa' : 'transparent') + '\'">' +
                '<td style="padding: 6px 10px; text-align: center;">' +
                    '<input type="checkbox" class="pm-student-checkbox" data-admission="' + escapeHtml(admissionNumber) + '" ' + (isSelected ? 'checked' : '') + ' onchange="toggleStudentSelection(this)">' +
                '</td>' +
                '<td style="padding: 6px 10px; text-align: center; color: #94a3b8;">' + displayIndex + '</td>' +
                '<td style="padding: 6px 10px; font-weight: 500;">' + escapeHtml(studentName) + studentRetakeBadge + '</td>' +
                '<td style="padding: 6px 10px; font-size: 11px; color: #64748b;">' + escapeHtml(admissionNumber) + '</td>' +
                '<td style="padding: 6px 10px;">' +
                    '<span style="background: ' + (isTVET ? '#fef3c7' : '#dbeafe') + '; padding: 2px 8px; border-radius: 10px; font-size: 10px;">' +
                        programIcon + ' ' + escapeHtml(program) +
                    '</span>' +
                '</td>' +
                '<td style="padding: 6px 10px; text-align: center; font-size: 11px;">' +
                    '<span style="color: #10b981;">' + passedUnits + '</span> / ' +
                    '<span style="color: #dc2626;">' + failedUnits + '</span> / ' +
                    '<span style="color: #94a3b8;">' + pendingUnits + '</span>' +
                    (studentHasRetake ? '<span style="font-size: 7px; color: #f59e0b; display: block;">⭐ Retake unit(s)</span>' : '') +
                    '<span style="font-size: 7px; color: #94a3b8; display: block;">P/F/P</span>' +
                '</td>' +
                '<td style="padding: 6px 10px; text-align: center; font-weight: 600; color: ' + (avgScore >= threshold ? '#10b981' : '#dc2626') + ';">' + avgScore.toFixed(1) + '%</td>' +
                '<td style="padding: 6px 10px; text-align: center; font-weight: 600; color: #6d28d9;">' + gpa.toFixed(2) + '</td>' +
                '<td style="padding: 6px 10px; text-align: center;">' +
                    '<span style="color: ' + publishColor + '; font-weight: 600; font-size: 10px;">' + publishStatus + '</span>' +
                '</td>' +
                '<td style="padding: 6px 10px; text-align: center; white-space: nowrap;">';
        
        if (allPublished) {
            html += '<button onclick="unpublishStudentAllMarks(\'' + escapeHtml(admissionNumber) + '\')" ' +
                'style="background: #dc2626; color: white; border: none; padding: 3px 10px; border-radius: 4px; cursor: pointer; font-size: 10px; transition: all 0.2s;" ' +
                'onmouseover="this.style.background=\'#b91c1c\'" ' +
                'onmouseout="this.style.background=\'#dc2626\'">' +
                '<i class="fas fa-lock"></i> Unpublish' +
                '</button>';
        } else {
            html += '<button onclick="publishStudentAllMarks(\'' + escapeHtml(admissionNumber) + '\')" ' +
                'style="background: #10b981; color: white; border: none; padding: 3px 10px; border-radius: 4px; cursor: pointer; font-size: 10px; transition: all 0.2s;" ' +
                'onmouseover="this.style.background=\'#059669\'" ' +
                'onmouseout="this.style.background=\'#10b981\'">' +
                '<i class="fas fa-share-alt"></i> Publish' +
                '</button>';
        }
        
        html +=
                    '<button onclick="viewStudentMarks(\'' + escapeHtml(admissionNumber) + '\')" ' +
                        'style="background: #4C1D95; color: white; border: none; padding: 3px 8px; border-radius: 4px; cursor: pointer; font-size: 10px; margin-top: 2px; transition: all 0.2s;" ' +
                        'onmouseover="this.style.background=\'#3b0f6e\'" ' +
                        'onmouseout="this.style.background=\'#4C1D95\'">' +
                        '<i class="fas fa-eye"></i> View' +
                    '</button>' +
                '</td>' +
            '</tr>';
    }
    
    html += 
                '</tbody>' +
            '</table>' +
        '</div>';
    
    container.innerHTML = html;
    document.getElementById('pm_filter_count').textContent = marks.length;
    updatePaginationInfo();
    updateSelectedCount();
    
    // Update select all checkbox
    var selectAll = document.getElementById('pm_select_all');
    if (selectAll) {
        var checkboxes = document.querySelectorAll('.pm-student-checkbox');
        var checked = document.querySelectorAll('.pm-student-checkbox:checked');
        selectAll.checked = checkboxes.length > 0 && checkboxes.length === checked.length;
        selectAll.indeterminate = checkboxes.length > 0 && checked.length > 0 && checkboxes.length !== checked.length;
    }
}

// ============================================================
// SELECTION FUNCTIONS
// ============================================================

function toggleSelectAll() {
    var selectAll = document.getElementById('pm_select_all');
    var checkboxes = document.querySelectorAll('.pm-student-checkbox');
    var isChecked = selectAll?.checked || false;
    
    checkboxes.forEach(function(cb) {
        cb.checked = isChecked;
        toggleStudentSelection(cb);
    });
}
// ============================================================
// TOGGLE STUDENT SELECTION - FIXED
// ============================================================

function toggleStudentSelection(checkbox) {
    // ✅ FIX: Handle undefined checkbox
    if (!checkbox) {
        console.warn('⚠️ toggleStudentSelection: checkbox is undefined');
        // Try to get from event
        var target = window.event?.target || document.activeElement;
        if (target && target.tagName === 'INPUT') {
            checkbox = target;
        } else {
            return;
        }
    }
    
    // ✅ Get admission from dataset or value
    var admission = checkbox.dataset?.admission || checkbox.value;
    
    // ✅ If still no admission, try to find from the row
    if (!admission) {
        var row = checkbox.closest('tr');
        if (row) {
            var cells = row.querySelectorAll('td');
            if (cells.length > 2) {
                // Try to get from the second cell (student name) or third (admission)
                var admissionCell = cells[1]?.textContent?.trim() || 
                                   cells[2]?.textContent?.trim() || 
                                   '';
                // Check if it looks like an admission number
                if (admissionCell && (admissionCell.includes('/') || admissionCell.length > 5)) {
                    admission = admissionCell;
                }
            }
        }
    }
    
    // ✅ If still no admission, log error and return
    if (!admission) {
        console.warn('⚠️ toggleStudentSelection: Cannot find admission for checkbox:', checkbox);
        return;
    }
    
    // ✅ Initialize PUBLISHED_STATE.selectedStudents if needed
    if (!PUBLISHED_STATE.selectedStudents) {
        PUBLISHED_STATE.selectedStudents = new Set();
    }
    
    // ✅ Toggle selection
    var admissionStr = String(admission);
    if (checkbox.checked) {
        PUBLISHED_STATE.selectedStudents.add(admissionStr);
        console.log('✅ Selected:', admissionStr);
    } else {
        PUBLISHED_STATE.selectedStudents.delete(admissionStr);
        console.log('❌ Deselected:', admissionStr);
    }
    
    // ✅ Update UI
    if (typeof updateSelectedCount === 'function') {
        updateSelectedCount();
    }
}

// Make sure it's globally accessible
window.toggleStudentSelection = toggleStudentSelection;

console.log('✅ toggleStudentSelection fixed!');
function selectAllStudents() {
    document.querySelectorAll('.pm-student-checkbox').forEach(function(cb) {
        cb.checked = true;
        PUBLISHED_STATE.selectedStudents.add(cb.dataset.admission);
    });
    updateSelectedCount();
}

function deselectAllStudents() {
    document.querySelectorAll('.pm-student-checkbox').forEach(function(cb) {
        cb.checked = false;
        PUBLISHED_STATE.selectedStudents.delete(cb.dataset.admission);
    });
    updateSelectedCount();
}

function selectPublishedStudents() {
    var marks = PUBLISHED_STATE.filtered;
    var publishedAdmissions = {};
    marks.forEach(function(m) {
        if (m.published === true) {
            publishedAdmissions[m.admission_number] = true;
        }
    });
    
    document.querySelectorAll('.pm-student-checkbox').forEach(function(cb) {
        var admission = cb.dataset.admission;
        if (publishedAdmissions[admission]) {
            cb.checked = true;
            PUBLISHED_STATE.selectedStudents.add(admission);
        } else {
            cb.checked = false;
            PUBLISHED_STATE.selectedStudents.delete(admission);
        }
    });
    updateSelectedCount();
}

function selectDraftStudents() {
    var marks = PUBLISHED_STATE.filtered;
    var draftAdmissions = {};
    marks.forEach(function(m) {
        if (m.published !== true) {
            draftAdmissions[m.admission_number] = true;
        }
    });
    
    document.querySelectorAll('.pm-student-checkbox').forEach(function(cb) {
        var admission = cb.dataset.admission;
        if (draftAdmissions[admission]) {
            cb.checked = true;
            PUBLISHED_STATE.selectedStudents.add(admission);
        } else {
            cb.checked = false;
            PUBLISHED_STATE.selectedStudents.delete(admission);
        }
    });
    updateSelectedCount();
}

function updateSelectedCount() {
    var count = PUBLISHED_STATE.selectedStudents.size;
    var el = document.getElementById('pm_selected_count');
    if (el) el.textContent = count;
    
    var publishBtn = document.getElementById('batchPublishBtn');
    var unpublishBtn = document.getElementById('batchUnpublishBtn');
    
    if (publishBtn) {
        publishBtn.style.display = count > 0 ? 'inline-block' : 'none';
    }
    if (unpublishBtn) {
        unpublishBtn.style.display = count > 0 ? 'inline-block' : 'none';
    }
}

// ============================================================
// PAGINATION FUNCTIONS
// ============================================================

function goToPage(direction) {
    var totalItems = PUBLISHED_STATE.filtered.length;
    var totalPages = Math.ceil(totalItems / PUBLISHED_STATE.perPage);
    var currentPage = PUBLISHED_STATE.currentPage;
    
    if (direction === 'prev' && currentPage > 1) {
        PUBLISHED_STATE.currentPage--;
    } else if (direction === 'next' && currentPage < totalPages) {
        PUBLISHED_STATE.currentPage++;
    } else if (typeof direction === 'number') {
        PUBLISHED_STATE.currentPage = Math.max(1, Math.min(direction, totalPages));
    }
    
    renderPublishedMarks();
    updatePaginationInfo();
}

function updatePaginationInfo() {
    var totalItems = PUBLISHED_STATE.filtered.length;
    var totalPages = Math.max(1, Math.ceil(totalItems / PUBLISHED_STATE.perPage));
    var currentPage = PUBLISHED_STATE.currentPage;
    
    var startIndex = (currentPage - 1) * PUBLISHED_STATE.perPage;
    var endIndex = Math.min(startIndex + PUBLISHED_STATE.perPage, totalItems);
    
    document.getElementById('pm_page_start').textContent = totalItems > 0 ? startIndex + 1 : 0;
    document.getElementById('pm_page_end').textContent = endIndex;
    document.getElementById('pm_total_items').textContent = totalItems;
    document.getElementById('pm_page_info').textContent = 'Page ' + currentPage + ' of ' + totalPages;
    
    document.getElementById('pm_prev_btn').disabled = currentPage <= 1;
    document.getElementById('pm_next_btn').disabled = currentPage >= totalPages;
}

// ============================================================
// UPDATE STATS
// ============================================================

function updateStats(marks) {
    var total = marks.length;
    
    var passed = 0;
    var failed = 0;
    var pending = 0;
    var published = 0;
    var unpublished = 0;
    var totalScore = 0;
    var totalPoints = 0;
    var retakeCount = 0;
    
    for (var i = 0; i < marks.length; i++) {
        var m = marks[i];
        var isTVET = getProgramType(m.program) === 'TVET';
        var threshold = isTVET ? 50 : 60;
        
        if (m.final_score >= threshold) passed++;
        else if (m.final_score > 0 && m.final_score < threshold) failed++;
        else pending++;
        
        if (m.published === true) published++;
        else unpublished++;
        
        totalScore = totalScore + (m.final_score || 0);
        totalPoints = totalPoints + getEffectiveMarksPoints(m);
        if (m.hasRetake) retakeCount++;
    }
    
    var avg = total > 0 ? (totalScore / total) : 0;
    var gpa = total > 0 ? (totalPoints / total) : 0;
    
    var elements = {
        total: document.getElementById('pm_total_marks'),
        students: document.getElementById('pm_total_students'),
        passed: document.getElementById('pm_passed'),
        failed: document.getElementById('pm_failed'),
        pending: document.getElementById('pm_pending'),
        avg: document.getElementById('pm_avg_score'),
        published: document.getElementById('pm_published_count'),
        unpublished: document.getElementById('pm_unpublished_count'),
        attempted: document.getElementById('pm_units_attempted'),
        unitsPassed: document.getElementById('pm_units_passed'),
        unitsFailed: document.getElementById('pm_units_failed'),
        overallGpa: document.getElementById('pm_overall_gpa'),
        retakeCount: document.getElementById('pm_retake_count')
    };
    
    if (elements.total) elements.total.textContent = total;
    if (elements.students) elements.students.textContent = total;
    if (elements.passed) elements.passed.textContent = passed;
    if (elements.failed) elements.failed.textContent = failed;
    if (elements.pending) elements.pending.textContent = pending;
    if (elements.avg) elements.avg.textContent = avg.toFixed(1) + '%';
    if (elements.published) elements.published.textContent = published;
    if (elements.unpublished) elements.unpublished.textContent = unpublished;
    if (elements.attempted) elements.attempted.textContent = total;
    if (elements.unitsPassed) elements.unitsPassed.textContent = passed;
    if (elements.unitsFailed) elements.unitsFailed.textContent = failed;
    if (elements.overallGpa) elements.overallGpa.textContent = gpa.toFixed(2);
    if (elements.retakeCount) elements.retakeCount.textContent = retakeCount;
}

function updateBadge(marks) {
    var badge = document.getElementById('publishedMarksBadge');
    if (badge) {
        var count = 0;
        for (var i = 0; i < marks.length; i++) {
            if (marks[i].published === true) count++;
        }
        badge.textContent = count;
        badge.style.display = 'inline-block';
    }
}

// ============================================================
// VIEW STUDENT MARKS DETAIL
// ============================================================

function viewStudentMarks(admissionNumber) {
    if (!admissionNumber) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('Please select a student', 'warning');
        }
        return;
    }
    
    // ✅ FIX: Respect current filters — use PUBLISHED_STATE.filtered, not .marks
    var marks = (PUBLISHED_STATE.filtered || []).filter(function(m) {
        return m.admission_number === admissionNumber;
    });
    
    if (marks.length === 0) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('No marks match the current filter for this student', 'warning');
        }
        return;
    }
    
    var firstMark = marks[0];
    var isTVET = getProgramType(firstMark.program) === 'TVET';
    var threshold = isTVET ? 50 : 60;
    
    var studentHasRetake = marks.some(function(m) { return m.hasRetake; });
    var totalStudentRetakes = marks.reduce(function(sum, m) { return sum + (m.retakeCount || 0); }, 0);
    
    var tableRows = '';
    for (var i = 0; i < marks.length; i++) {
        var mark = marks[i];
        var status = getGradingStatus(mark.final_score, mark.program);
        var statusColor = getStatusColor(status);
        var gradeColor = getGradeColor(mark.grade);
        var isPublished = mark.published === true;
        var publishColor = isPublished ? '#10b981' : '#94a3b8';
        var publishText = isPublished ? '✅ Published' : '📝 Draft';
        
        var unitHasRetake = mark.hasRetake || false;
        var retakeBadge = unitHasRetake ? 
            `<span style="display: inline-block; margin-left: 4px; background: #f59e0b; color: white; font-size: 7px; padding: 1px 6px; border-radius: 8px; font-weight: 700;">⭐ R${mark.retakeCount}</span>` : '';
        
        var retakeScoreDisplay = unitHasRetake && mark.retakeScore !== null ?
            `<div style="font-size: 9px; color: ${mark.retakeStatus === 'PASS' ? '#059669' : '#dc2626'}; margin-top: 2px;">
                Retake: ${mark.retakeScore}% ${mark.retakeStatus === 'PASS' ? '✅' : '❌'}
                ${mark.original_score !== null && mark.original_score !== undefined ? `<span style="color: #94a3b8; font-size: 8px;"> (Original: ${mark.original_score}%)</span>` : ''}
            </div>` : '';
        
        var publishButton = isPublished ? 
            '<button onclick="unpublishSingleUnit(\'' + mark.id + '\', \'' + escapeHtml(mark.subject_name) + '\', \'' + escapeHtml(admissionNumber) + '\')" ' +
                'style="background: #dc2626; color: white; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer; font-size: 10px; transition: all 0.2s; white-space: nowrap;" ' +
                'onmouseover="this.style.background=\'#b91c1c\'" ' +
                'onmouseout="this.style.background=\'#dc2626\'">' +
                '<i class="fas fa-lock"></i> Unpublish' +
            '</button>' :
            '<button onclick="publishSingleUnit(\'' + mark.id + '\', \'' + escapeHtml(mark.subject_name) + '\', \'' + escapeHtml(admissionNumber) + '\')" ' +
                'style="background: #10b981; color: white; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer; font-size: 10px; transition: all 0.2s; white-space: nowrap;" ' +
                'onmouseover="this.style.background=\'#059669\'" ' +
                'onmouseout="this.style.background=\'#10b981\'">' +
                '<i class="fas fa-share-alt"></i> Publish' +
            '</button>';
        
        tableRows += 
            '<tr style="border-bottom: 1px solid #f1f5f9; ' + (i % 2 === 0 ? 'background: #fafafa;' : '') + (unitHasRetake ? ' border-left: 3px solid #f59e0b;' : '') + '">' +
                '<td style="padding: 8px 12px; text-align: center; color: #94a3b8;">' + (i + 1) + '</td>' +
                '<td style="padding: 8px 12px; font-weight: 500;">' + escapeHtml(mark.subject_name || 'N/A') + retakeBadge + retakeScoreDisplay + '</td>' +
                '<td style="padding: 8px 12px; text-align: center; font-weight: 600; color: ' + (mark.final_score >= threshold ? '#10b981' : '#dc2626') + ';">' + (mark.final_score || 0) + '%</td>' +
                '<td style="padding: 8px 12px; text-align: center;">' +
                    '<span style="background: ' + gradeColor + '; color: white; padding: 2px 10px; border-radius: 10px; font-weight: 700; font-size: 12px;">' + (mark.grade || '-') + '</span>' +
                '</td>' +
                '<td style="padding: 8px 12px; text-align: center; font-weight: 600;">' + getEffectiveMarksPoints(mark) + '</td>' +
                '<td style="padding: 8px 12px; text-align: center;">' +
                    '<span style="background: ' + statusColor + '; color: white; padding: 2px 10px; border-radius: 10px; font-weight: 600; font-size: 10px;">' + status + '</span>' +
                '</td>' +
                '<td style="padding: 8px 12px; text-align: center;">' +
                    '<span style="color: ' + publishColor + '; font-weight: 600; font-size: 11px;">' + publishText + '</span>' +
                '</td>' +
                '<td style="padding: 8px 12px; text-align: center;">' + publishButton + '</td>' +
            '</tr>';
    }
    
    var totalUnits = marks.length;
    var passedUnits = 0;
    var failedUnits = 0;
    var pendingUnits = 0;
    for (var j = 0; j < marks.length; j++) {
        var mm = marks[j];
        if (mm.final_score >= threshold) passedUnits++;
        else if (mm.final_score > 0 && mm.final_score < threshold) failedUnits++;
        else pendingUnits++;
    }
    var gpa = calculateGPA(marks);
    
    var filterNote = '';
    var fYear = document.getElementById('pm_academic_year')?.value;
    var fBlock = document.getElementById('pm_block_filter')?.value;
    var fProg = document.getElementById('pm_program_filter')?.value;
    if ((fYear && fYear !== 'all') || (fBlock && fBlock !== 'all') || (fProg && fProg !== 'all')) {
        filterNote = '<span style="margin-left: 8px; background: #dbeafe; color: #1e40af; font-size: 9px; padding: 2px 10px; border-radius: 10px; font-weight: 600;">🔍 Filtered View</span>';
    }
    
    var modalHtml = 
        '<div id="studentMarksModal" style="position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.6); z-index: 9999; display: flex; align-items: center; justify-content: center; padding: 20px; backdrop-filter: blur(4px);">' +
            '<div style="background: white; border-radius: 16px; max-width: 950px; width: 100%; max-height: 90vh; overflow: auto; padding: 24px; box-shadow: 0 20px 60px rgba(0,0,0,0.3);">' +
                
                '<div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; border-bottom: 3px solid #0A3D62; padding-bottom: 12px;">' +
                    '<div>' +
                        '<h3 style="margin: 0; color: #0A3D62; font-size: 20px;">' +
                            '<i class="fas fa-user-graduate"></i> ' + escapeHtml(firstMark.student_name || 'Student') +
                            filterNote +
                            (studentHasRetake ? '<span style="display: inline-block; margin-left: 8px; background: #f59e0b; color: white; font-size: 10px; padding: 2px 12px; border-radius: 12px; font-weight: 700;">⭐ R' + totalStudentRetakes + '</span>' : '') +
                        '</h3>' +
                        '<p style="margin: 4px 0 0 0; font-size: 13px; color: #64748b;">' +
                            '<i class="fas fa-id-card"></i> ' + escapeHtml(firstMark.admission_number || 'N/A') + ' &nbsp;|&nbsp; ' +
                            '<i class="fas fa-graduation-cap"></i> ' + escapeHtml(firstMark.program || 'N/A') + ' &nbsp;|&nbsp; ' +
                            '<i class="fas fa-layer-group"></i> ' + escapeHtml(firstMark.block || 'N/A') +
                            (studentHasRetake ? ' &nbsp;|&nbsp; ⭐ Retake unit(s): ' + totalStudentRetakes : '') +
                        '</p>' +
                    '</div>' +
                    '<button onclick="closeStudentMarksModal()" style="background: #dc2626; color: white; border: none; border-radius: 50%; width: 36px; height: 36px; cursor: pointer; font-size: 18px; transition: all 0.2s;" ' +
                            'onmouseover="this.style.background=\'#b91c1c\'" ' +
                            'onmouseout="this.style.background=\'#dc2626\'">' +
                        '<i class="fas fa-times"></i>' +
                    '</button>' +
                '</div>' +
                
                '<div style="display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; margin-bottom: 16px; padding: 12px; background: #f8fafc; border-radius: 8px; border: 1px solid #e5e7eb;">' +
                    '<div style="text-align: center;">' +
                        '<div style="font-size: 10px; color: #94a3b8; text-transform: uppercase;">Total Units</div>' +
                        '<div style="font-size: 20px; font-weight: 700; color: #0A3D62;">' + totalUnits + '</div>' +
                    '</div>' +
                    '<div style="text-align: center;">' +
                        '<div style="font-size: 10px; color: #94a3b8; text-transform: uppercase;">Passed</div>' +
                        '<div style="font-size: 20px; font-weight: 700; color: #10b981;">' + passedUnits + '</div>' +
                    '</div>' +
                    '<div style="text-align: center;">' +
                        '<div style="font-size: 10px; color: #94a3b8; text-transform: uppercase;">Failed</div>' +
                        '<div style="font-size: 20px; font-weight: 700; color: #dc2626;">' + failedUnits + '</div>' +
                    '</div>' +
                    '<div style="text-align: center;">' +
                        '<div style="font-size: 10px; color: #94a3b8; text-transform: uppercase;">Pending</div>' +
                        '<div style="font-size: 20px; font-weight: 700; color: #f59e0b;">' + pendingUnits + '</div>' +
                    '</div>' +
                    '<div style="text-align: center;">' +
                        '<div style="font-size: 10px; color: #94a3b8; text-transform: uppercase;">GPA</div>' +
                        '<div style="font-size: 20px; font-weight: 700; color: #6d28d9;">' + gpa.toFixed(2) + '</div>' +
                    '</div>' +
                    '<div style="text-align: center;">' +
                        '<div style="font-size: 10px; color: #94a3b8; text-transform: uppercase;">⭐ Retake</div>' +
                        '<div style="font-size: 20px; font-weight: 700; color: #f59e0b;">' + totalStudentRetakes + '</div>' +
                    '</div>' +
                '</div>' +
                
                '<div style="overflow-x: auto; margin-bottom: 16px;">' +
                    '<table style="width: 100%; border-collapse: collapse; font-size: 13px;">' +
                        '<thead style="background: #0A3D62; color: white;">' +
                            '<tr>' +
                                '<th style="padding: 10px 12px; text-align: left; width: 40px;">#</th>' +
                                '<th style="padding: 10px 12px; text-align: left;">Subject/Unit</th>' +
                                '<th style="padding: 10px 12px; text-align: center; width: 60px;">Score</th>' +
                                '<th style="padding: 10px 12px; text-align: center; width: 50px;">Grade</th>' +
                                '<th style="padding: 10px 12px; text-align: center; width: 60px;">Points</th>' +
                                '<th style="padding: 10px 12px; text-align: center; width: 80px;">Status</th>' +
                                '<th style="padding: 10px 12px; text-align: center; width: 100px;">Published</th>' +
                                '<th style="padding: 10px 12px; text-align: center; width: 130px;">Action</th>' +
                            '</tr>' +
                        '</thead>' +
                        '<tbody>' + tableRows + '</tbody>' +
                    '</table>' +
                '</div>' +
                
                '<div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; padding-top: 16px; border-top: 1px solid #e5e7eb;">' +
                    '<div style="display: flex; gap: 8px; flex-wrap: wrap;">' +
                        '<button onclick="publishStudentAllMarks(\'' + escapeHtml(admissionNumber) + '\'); closeStudentMarksModal();" ' +
                                'style="background: #10b981; color: white; border: none; padding: 8px 20px; border-radius: 6px; cursor: pointer; font-weight: 600; font-size: 13px; transition: all 0.2s;" ' +
                                'onmouseover="this.style.background=\'#059669\'" ' +
                                'onmouseout="this.style.background=\'#10b981\'">' +
                            '<i class="fas fa-check-double"></i> Publish ' + (filterNote ? 'Filtered' : 'All') + ' Units' +
                        '</button>' +
                        '<button onclick="unpublishStudentAllMarks(\'' + escapeHtml(admissionNumber) + '\'); closeStudentMarksModal();" ' +
                                'style="background: #dc2626; color: white; border: none; padding: 8px 20px; border-radius: 6px; cursor: pointer; font-weight: 600; font-size: 13px; transition: all 0.2s;" ' +
                                'onmouseover="this.style.background=\'#b91c1c\'" ' +
                                'onmouseout="this.style.background=\'#dc2626\'">' +
                            '<i class="fas fa-lock"></i> Unpublish ' + (filterNote ? 'Filtered' : 'All') + ' Units' +
                        '</button>' +
                    '</div>' +
                    '<button onclick="closeStudentMarksModal()" ' +
                            'style="background: #e5e7eb; color: #475569; border: none; padding: 8px 20px; border-radius: 6px; cursor: pointer; font-weight: 600; font-size: 13px; transition: all 0.2s;" ' +
                            'onmouseover="this.style.background=\'#d1d5db\'" ' +
                            'onmouseout="this.style.background=\'#e5e7eb\'">' +
                        '<i class="fas fa-times"></i> Close' +
                    '</button>' +
                '</div>' +
            '</div>' +
        '</div>';
    
    var existingModal = document.getElementById('studentMarksModal');
    if (existingModal) existingModal.remove();
    
    var modalContainer = document.createElement('div');
    modalContainer.innerHTML = modalHtml;
    document.body.appendChild(modalContainer.firstElementChild);
    
    document.getElementById('studentMarksModal').addEventListener('click', function(e) {
        if (e.target === this) closeStudentMarksModal();
    });
}
function closeStudentMarksModal() {
    var modal = document.getElementById('studentMarksModal');
    if (modal) modal.remove();
}

// ============================================================
// PUBLISH/UNPUBLISH FUNCTIONS
// ============================================================

async function publishSingleUnit(markId, subjectName, admissionNumber) {
    if (!markId) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('Invalid mark ID', 'error');
        }
        return;
    }
    
    // Check if this student has retake for this unit
    const { data: retakeExists } = await window.sb
        .from('student_retakes')
        .select('id, attempt_number, exam_score')
        .eq('admission_number', admissionNumber)
        .eq('subject_name', subjectName)
        .limit(1)
        .maybeSingle();
    
    if (retakeExists) {
        const confirmMsg = `⚠️ This student has a retake for "${subjectName}" (Attempt #${retakeExists.attempt_number}, Score: ${retakeExists.exam_score}%).\n\nPublishing will make the retake score visible to the student.\n\nContinue?`;
        if (!confirm(confirmMsg)) {
            return;
        }
    }
    
    if (!confirm('✅ Publish "' + subjectName + '" for student ' + admissionNumber + '?')) return;
    
    try {
        if (typeof window.showLoading === 'function') window.showLoading('Publishing unit...');
        
        var result = await window.sb
            .from('student_marks')
            .update({
                published: true,
                published_at: new Date().toISOString(),
                published_by: window.currentUser?.id || null
            })
            .eq('id', markId)
            .eq('approval_status', 'approved')
            .select();
        
        if (result.error) throw result.error;
        if (!result.data || result.data.length === 0) {
            throw new Error('This mark is not approved or is no longer eligible for publication. Refresh the list and check its approval status.');
        }
        
        var publishedMark = result.data && result.data[0];
        
        if (publishedMark) {
            try {
                var studentName = publishedMark.student_name || 'Student';
                var program = publishedMark.program || 'KRCHN';
                var block = publishedMark.block || 'N/A';
                var academicYear = publishedMark.academic_year || '2025/2026';
                
                var resolvedEmail = await resolvePublishedMarksStudentEmail(admissionNumber);
                
                if (resolvedEmail) {
                    await sendMarksPublishedEmail(
                        resolvedEmail,
                        studentName,
                        program,
                        block,
                        1,
                        academicYear
                    );
                    console.log('✅ Email notification sent to ' + resolvedEmail);
                }
            } catch (emailError) {
                console.error('❌ Error sending email:', emailError);
            }
        }
        
        if (typeof window.showNotification === 'function') {
            window.showNotification('✅ Published "' + subjectName + '" successfully!', 'success');
        }
        
        await loadPublishedMarks();
        viewStudentMarks(admissionNumber);
        
    } catch (error) {
        console.error('Error publishing unit:', error);
        if (typeof window.showNotification === 'function') {
            window.showNotification('❌ Error: ' + error.message, 'error');
        }
    } finally {
        if (typeof window.hideLoading === 'function') window.hideLoading();
    }
}

async function unpublishSingleUnit(markId, subjectName, admissionNumber) {
    if (!markId) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('Invalid mark ID', 'error');
        }
        return;
    }
    
    if (!confirm('🔒 Unpublish "' + subjectName + '" for student ' + admissionNumber + '?')) return;
    
    try {
        if (typeof window.showLoading === 'function') window.showLoading('Unpublishing unit...');
        
        var result = await window.sb
            .from('student_marks')
            .update({
                published: false,
                published_at: null,
                published_by: null
            })
            .eq('id', markId);
        
        if (result.error) throw result.error;
        
        if (typeof window.showNotification === 'function') {
            window.showNotification('🔒 Unpublished "' + subjectName + '"', 'info');
        }
        
        await loadPublishedMarks();
        viewStudentMarks(admissionNumber);
        
    } catch (error) {
        console.error('Error unpublishing unit:', error);
        if (typeof window.showNotification === 'function') {
            window.showNotification('❌ Error: ' + error.message, 'error');
        }
    } finally {
        if (typeof window.hideLoading === 'function') window.hideLoading();
    }
}

async function publishStudentAllMarks(admissionNumber) {
    if (!admissionNumber) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('Please select a student', 'warning');
        }
        return;
    }
    
    // ✅ FIX: Only operate on marks currently visible (filtered)
    var visibleMarkIds = (PUBLISHED_STATE.filtered || [])
        .filter(function(m) { return m.admission_number === admissionNumber; })
        .map(function(m) { return m.id; });
    
    if (visibleMarkIds.length === 0) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('No visible marks to publish for this student', 'warning');
        }
        return;
    }
    
    // Retake warning
    const { data: retakes } = await window.sb
        .from('student_retakes')
        .select('subject_name, attempt_number, exam_score')
        .eq('admission_number', admissionNumber)
        .in('subject_name',
            (PUBLISHED_STATE.filtered || [])
                .filter(function(m) { return m.admission_number === admissionNumber; })
                .map(function(m) { return m.subject_name; })
        );
    
    let retakeMessage = '';
    if (retakes && retakes.length > 0) {
        const retakeList = retakes.map(r => 
            `  • ${r.subject_name} (Attempt #${r.attempt_number}: ${r.exam_score}%)`
        ).join('\n');
        retakeMessage = `\n\n⚠️ STUDENT HAS RETAKE RECORDS:\n${retakeList}\n\nPublishing will make these retake scores visible.`;
    }
    
    var isFiltered = visibleMarkIds.length < PUBLISHED_STATE.marks.filter(function(m) { return m.admission_number === admissionNumber; }).length;
    var scopeNote = isFiltered ? ' (FILTERED — ' + visibleMarkIds.length + ' units only)' : '';
    
    if (!confirm('⚠️ Publish ' + (isFiltered ? 'FILTERED' : 'ALL') + ' marks for student ' + admissionNumber + scopeNote + '?' + retakeMessage)) return;
    
    try {
        if (typeof window.showLoading === 'function') window.showLoading('Publishing marks...');
        
        var result = await window.sb
            .from('student_marks')
            .update({
                published: true,
                published_at: new Date().toISOString(),
                published_by: window.currentUser?.id || null
            })
            .in('id', visibleMarkIds)
            .eq('approval_status', 'approved')
            .select();
        
        if (result.error) throw result.error;
        
        var count = result.data?.length || 0;
        
        if (result.data && result.data.length > 0) {
            try {
                var firstMark = result.data[0];
                var studentName = firstMark.student_name || 'Student';
                var program = firstMark.program || 'KRCHN';
                var block = firstMark.block || 'N/A';
                var academicYear = firstMark.academic_year || '2025/2026';
                
                var resolvedEmail = await resolvePublishedMarksStudentEmail(admissionNumber);
                
                if (resolvedEmail) {
                    await sendMarksPublishedEmail(
                        resolvedEmail,
                        studentName, program, block, count, academicYear
                    );
                }
            } catch (emailError) {
                console.error('❌ Error sending email:', emailError);
            }
        }
        
        if (typeof window.showNotification === 'function') {
            window.showNotification('✅ Published ' + count + ' marks for ' + admissionNumber + scopeNote, 'success');
        }
        
        await loadPublishedMarks();
        
    } catch (error) {
        console.error('Error publishing student marks:', error);
        if (typeof window.showNotification === 'function') {
            window.showNotification('❌ Error: ' + error.message, 'error');
        }
    } finally {
        if (typeof window.hideLoading === 'function') window.hideLoading();
    }
}
async function unpublishStudentAllMarks(admissionNumber) {
    if (!admissionNumber) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('Please select a student', 'warning');
        }
        return;
    }
    
    // ✅ FIX: Only operate on marks currently visible (filtered)
    var visibleMarkIds = (PUBLISHED_STATE.filtered || [])
        .filter(function(m) { return m.admission_number === admissionNumber; })
        .map(function(m) { return m.id; });
    
    if (visibleMarkIds.length === 0) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('No visible marks to unpublish for this student', 'warning');
        }
        return;
    }
    
    var isFiltered = visibleMarkIds.length < PUBLISHED_STATE.marks.filter(function(m) { return m.admission_number === admissionNumber; }).length;
    var scopeNote = isFiltered ? ' (FILTERED — ' + visibleMarkIds.length + ' units only)' : '';
    
    if (!confirm('⚠️ Unpublish ' + (isFiltered ? 'FILTERED' : 'ALL') + ' marks for student ' + admissionNumber + scopeNote + '?')) return;
    
    try {
        if (typeof window.showLoading === 'function') window.showLoading('Unpublishing marks...');
        
        var result = await window.sb
            .from('student_marks')
            .update({
                published: false,
                published_at: null,
                published_by: null
            })
            .in('id', visibleMarkIds)
            .select();
        
        if (result.error) throw result.error;
        
        var count = result.data?.length || 0;
        
        if (typeof window.showNotification === 'function') {
            window.showNotification('🔒 Unpublished ' + count + ' marks for ' + admissionNumber + scopeNote, 'info');
        }
        
        await loadPublishedMarks();
        
    } catch (error) {
        console.error('Error unpublishing student marks:', error);
        if (typeof window.showNotification === 'function') {
            window.showNotification('❌ Error: ' + error.message, 'error');
        }
    } finally {
        if (typeof window.hideLoading === 'function') window.hideLoading();
    }
}
// ============================================================
// BATCH PUBLISH/UNPUBLISH
// ============================================================

async function batchPublishSelected() {
    var selected = Array.from(PUBLISHED_STATE.selectedStudents);
    if (selected.length === 0) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('No students selected', 'warning');
        }
        return;
    }
    
    if (!confirm('⚠️ Publish ALL marks for ' + selected.length + ' selected students?')) return;
    
    if (typeof window.showLoading === 'function') window.showLoading('Publishing selected students...');
    
    try {
        var successCount = 0;
        var errorCount = 0;
        
        for (var i = 0; i < selected.length; i++) {
            var admission = selected[i];
            try {
                var result = await window.sb
                    .from('student_marks')
                    .update({
                        published: true,
                        published_at: new Date().toISOString(),
                        published_by: window.currentUser?.id || null
                    })
                    .eq('admission_number', admission)
                    .eq('approval_status', 'approved');
                
                if (!result.error) {
                    successCount++;
                } else {
                    errorCount++;
                }
            } catch (e) {
                errorCount++;
                console.error('Error publishing:', admission, e);
            }
        }
        
        if (typeof window.hideLoading === 'function') window.hideLoading();
        
        if (typeof window.showNotification === 'function') {
            if (errorCount === 0) {
                window.showNotification('✅ Published ' + successCount + ' students successfully!', 'success');
            } else {
                window.showNotification('⚠️ Published ' + successCount + ' students, ' + errorCount + ' errors', 'warning');
            }
        }
        
        PUBLISHED_STATE.selectedStudents = new Set();
        await loadPublishedMarks();
        
    } catch (error) {
        if (typeof window.hideLoading === 'function') window.hideLoading();
        console.error('Error batch publishing:', error);
        if (typeof window.showNotification === 'function') {
            window.showNotification('❌ Error: ' + error.message, 'error');
        }
    }
}

async function batchUnpublishSelected() {
    var selected = Array.from(PUBLISHED_STATE.selectedStudents);
    if (selected.length === 0) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('No students selected', 'warning');
        }
        return;
    }
    
    if (!confirm('⚠️ Unpublish ALL marks for ' + selected.length + ' selected students?')) return;
    
    if (typeof window.showLoading === 'function') window.showLoading('Unpublishing selected students...');
    
    try {
        var successCount = 0;
        var errorCount = 0;
        
        for (var i = 0; i < selected.length; i++) {
            var admission = selected[i];
            try {
                var result = await window.sb
                    .from('student_marks')
                    .update({
                        published: false,
                        published_at: null,
                        published_by: null
                    })
                    .eq('admission_number', admission);
                
                if (!result.error) {
                    successCount++;
                } else {
                    errorCount++;
                }
            } catch (e) {
                errorCount++;
                console.error('Error unpublishing:', admission, e);
            }
        }
        
        if (typeof window.hideLoading === 'function') window.hideLoading();
        
        if (typeof window.showNotification === 'function') {
            if (errorCount === 0) {
                window.showNotification('🔒 Unpublished ' + successCount + ' students successfully!', 'info');
            } else {
                window.showNotification('⚠️ Unpublished ' + successCount + ' students, ' + errorCount + ' errors', 'warning');
            }
        }
        
        PUBLISHED_STATE.selectedStudents = new Set();
        await loadPublishedMarks();
        
    } catch (error) {
        if (typeof window.hideLoading === 'function') window.hideLoading();
        console.error('Error batch unpublishing:', error);
        if (typeof window.showNotification === 'function') {
            window.showNotification('❌ Error: ' + error.message, 'error');
        }
    }
}

// ============================================================
// PUBLISH BY ACADEMIC YEAR
// ============================================================

async function publishAllByAcademicYear() {
    var academicYear = document.getElementById('pm_academic_year')?.value || 'all';
    if (academicYear === 'all') {
        if (!confirm('⚠️ Publish ALL marks for ALL academic years?')) return;
    } else {
        if (!confirm('⚠️ Publish ALL marks for ' + academicYear + '?')) return;
    }
    
    var marksToPublish = PUBLISHED_STATE.filtered;
    if (academicYear !== 'all') {
        marksToPublish = marksToPublish.filter(function(m) {
            return m.academic_year === academicYear;
        });
    }
    
    await batchPublishMarks(marksToPublish);
}

async function publishByAcademicYearAndProgram(programType) {
    var academicYear = document.getElementById('pm_academic_year')?.value || 'all';
    var programLabel = programType === 'KRCHN' ? 'KRCHN' : 'TVET';
    
    if (academicYear === 'all') {
        if (!confirm('⚠️ Publish ALL ' + programLabel + ' marks for ALL academic years?')) return;
    } else {
        if (!confirm('⚠️ Publish ALL ' + programLabel + ' marks for ' + academicYear + '?')) return;
    }
    
    var marksToPublish = PUBLISHED_STATE.filtered.filter(function(m) {
        if (programType === 'KRCHN') {
            return m.program === 'KRCHN';
        } else {
            return m.program !== 'KRCHN';
        }
    });
    
    if (academicYear !== 'all') {
        marksToPublish = marksToPublish.filter(function(m) {
            return m.academic_year === academicYear;
        });
    }
    
    await batchPublishMarks(marksToPublish);
}

async function publishByBlock() {
    var block = document.getElementById('pm_block_filter')?.value || 'all';
    var academicYear = document.getElementById('pm_academic_year')?.value || 'all';
    
    if (block === 'all') {
        if (!confirm('⚠️ Publish ALL marks for ALL blocks?')) return;
    } else {
        if (!confirm('⚠️ Publish ALL marks for Block: ' + block + '?')) return;
    }
    
    var marksToPublish = PUBLISHED_STATE.filtered;
    if (block !== 'all') {
        marksToPublish = marksToPublish.filter(function(m) {
            return m.block === block;
        });
    }
    if (academicYear !== 'all') {
        marksToPublish = marksToPublish.filter(function(m) {
            return m.academic_year === academicYear;
        });
    }
    
    await batchPublishMarks(marksToPublish);
}

async function batchPublishMarks(marks) {
    if (!marks || marks.length === 0) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('No marks to publish', 'warning');
        }
        return;
    }
    
    // Defensive gate: only approved marks can be published from this module.
    marks = marks.filter(function(mark) { return mark.approval_status === 'approved'; });
    if (marks.length === 0) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('No approved marks available to publish. Approve marks first in Marks Approval.', 'warning');
        }
        return;
    }

    // Publication safeguard: never release an approved row with no numeric final score.
    // Grade points are enforced by the database trigger from final_score + program.
    var missingScoreMarks = marks.filter(function(mark) {
        return mark.final_score === null || mark.final_score === undefined ||
            String(mark.final_score).trim() === '' || !Number.isFinite(Number(mark.final_score));
    });
    if (missingScoreMarks.length > 0) {
        var preview = missingScoreMarks.slice(0, 5).map(function(mark) {
            return (mark.student_name || mark.admission_number || 'Unknown student') +
                ' — ' + (mark.subject_name || 'Unknown unit');
        }).join('; ');
        if (typeof window.showNotification === 'function') {
            window.showNotification(
                'Publication blocked: ' + missingScoreMarks.length +
                ' approved mark(s) have no valid final score. Complete these records first. ' + preview,
                'error'
            );
        }
        console.error('Publication blocked due to missing final scores:', missingScoreMarks);
        return;
    }

    var count = marks.length;
    
    if (typeof window.showLoading === 'function') window.showLoading('Publishing ' + count + ' approved marks...');
    
    try {
        var successCount = 0;
        var publishedStudents = {};
        var retakeCount = 0;
        
        for (var i = 0; i < marks.length; i++) {
            var mark = marks[i];
            
            // Check if this mark has a retake
            var retakeInfo = getStudentRetakeInfo(mark.admission_number, mark.subject_name);
            if (retakeInfo && retakeInfo.count > 0) {
                retakeCount++;
            }
            
            var result = await window.sb
                .from('student_marks')
                .update({
                    published: true,
                    published_at: new Date().toISOString(),
                    published_by: window.currentUser?.id || null
                })
                .eq('id', mark.id)
                .eq('approval_status', 'approved');
            
            if (!result.error) {
                successCount++;
                var key = mark.admission_number;
                if (key && !publishedStudents[key]) {
                    publishedStudents[key] = {
                        admission: mark.admission_number,
                        name: mark.student_name || 'Student',
                        program: mark.program || 'KRCHN',
                        block: mark.block || 'N/A',
                        academic_year: mark.academic_year || '2025/2026',
                        marks: []
                    };
                }
                if (key) {
                    publishedStudents[key].marks.push(mark);
                }
            }
        }
        
        // Send emails to students
        var studentKeys = Object.keys(publishedStudents);
        for (var j = 0; j < studentKeys.length; j++) {
            var key = studentKeys[j];
            var student = publishedStudents[key];
            try {
                var resolvedEmail = await resolvePublishedMarksStudentEmail(key);
                
                if (resolvedEmail) {
                    await sendMarksPublishedEmail(
                        resolvedEmail,
                        student.name,
                        student.program,
                        student.block,
                        student.marks.length,
                        student.academic_year
                    );
                    console.log('✅ Email sent to ' + resolvedEmail);
                }
            } catch (emailError) {
                console.error('❌ Error sending email to student ' + key + ':', emailError);
            }
        }
        
        if (typeof window.hideLoading === 'function') window.hideLoading();
        
        var retakeNote = retakeCount > 0 ? ' (' + retakeCount + ' retake unit' + (retakeCount > 1 ? 's' : '') + ')' : '';
        if (typeof window.showNotification === 'function') {
            window.showNotification('✅ Published ' + successCount + ' marks' + retakeNote, 'success');
        }
        
        // Add to publish history
        addPublishHistory(successCount, marks.length, studentKeys.length);
        
        await loadPublishedMarks();
        
    } catch (error) {
        if (typeof window.hideLoading === 'function') window.hideLoading();
        console.error('Error publishing marks:', error);
        if (typeof window.showNotification === 'function') {
            window.showNotification('❌ Error: ' + error.message, 'error');
        }
    }
}

// ============================================================
// PUBLISH ALL FILTERED MARKS
// ============================================================

async function publishAllFilteredMarks() {
    var marks = PUBLISHED_STATE.filtered;
    if (!marks || marks.length === 0) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('No marks to publish', 'warning');
        }
        return;
    }
    
    var count = marks.length;
    if (!confirm('⚠️ Publish ALL ' + count + ' marks in the current filtered list?')) return;
    
    await batchPublishMarks(marks);
}

async function unpublishAllFilteredMarks() {
    var marks = PUBLISHED_STATE.filtered;
    if (!marks || marks.length === 0) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('No marks to unpublish', 'warning');
        }
        return;
    }
    
    var count = marks.length;
    if (!confirm('⚠️ Unpublish ALL ' + count + ' marks in the current filtered list?')) return;
    
    if (typeof window.showLoading === 'function') window.showLoading('Unpublishing marks...');
    
    try {
        var successCount = 0;
        for (var i = 0; i < marks.length; i++) {
            var mark = marks[i];
            var result = await window.sb
                .from('student_marks')
                .update({
                    published: false,
                    published_at: null,
                    published_by: null
                })
                .eq('id', mark.id);
            
            if (!result.error) successCount++;
        }
        
        if (typeof window.hideLoading === 'function') window.hideLoading();
        
        if (typeof window.showNotification === 'function') {
            window.showNotification('🔒 Unpublished ' + successCount + ' marks', 'info');
        }
        
        await loadPublishedMarks();
        
    } catch (error) {
        if (typeof window.hideLoading === 'function') window.hideLoading();
        console.error('Error unpublishing all marks:', error);
        if (typeof window.showNotification === 'function') {
            window.showNotification('❌ Error: ' + error.message, 'error');
        }
    }
}

// ============================================================
// PUBLISH HISTORY
// ============================================================

function addPublishHistory(publishedCount, totalCount, studentCount) {
    var history = {
        id: Date.now(),
        timestamp: new Date().toISOString(),
        user: window.currentUser?.full_name || window.currentUser?.name || 'Super Admin',
        publishedCount: publishedCount,
        totalCount: totalCount,
        studentCount: studentCount,
        academicYear: document.getElementById('pm_academic_year')?.value || 'all',
        block: document.getElementById('pm_block_filter')?.value || 'all',
        program: document.getElementById('pm_program_filter')?.value || 'all'
    };
    
    PUBLISHED_STATE.publishHistory.unshift(history);
    if (PUBLISHED_STATE.publishHistory.length > 20) {
        PUBLISHED_STATE.publishHistory.pop();
    }
    
    // Save to localStorage
    try {
        localStorage.setItem('pm_publish_history', JSON.stringify(PUBLISHED_STATE.publishHistory));
    } catch(e) {}
    
    renderPublishHistory();
}

function loadPublishHistory() {
    try {
        var stored = localStorage.getItem('pm_publish_history');
        if (stored) {
            PUBLISHED_STATE.publishHistory = JSON.parse(stored);
        }
    } catch(e) {
        PUBLISHED_STATE.publishHistory = [];
    }
    renderPublishHistory();
}

function renderPublishHistory() {
    var container = document.getElementById('pm_publish_history');
    if (!container) return;
    
    var history = PUBLISHED_STATE.publishHistory;
    
    if (!history || history.length === 0) {
        container.innerHTML = '<span style="color: #94a3b8;">No publish activity recorded yet.</span>';
        return;
    }
    
    var html = '<div style="max-height: 100px; overflow-y: auto;">';
    for (var i = 0; i < history.length && i < 10; i++) {
        var h = history[i];
        var time = formatDate(h.timestamp);
        var user = h.user || 'System';
        var detail = h.publishedCount + '/' + h.totalCount + ' marks';
        if (h.academicYear && h.academicYear !== 'all') detail += ' (' + h.academicYear + ')';
        if (h.block && h.block !== 'all') detail += ' - ' + h.block;
        html += '<div style="padding: 4px 0; border-bottom: 1px solid #f1f5f9; font-size: 11px;">';
        html += '<span style="color: #059669;">✅</span> ';
        html += '<strong>' + user + '</strong> published ';
        html += '<span style="color: #0A3D62; font-weight: 600;">' + detail + '</span>';
        html += ' - <span style="color: #94a3b8; font-size: 10px;">' + time + '</span>';
        html += '</div>';
    }
    html += '</div>';
    container.innerHTML = html;
}

// ============================================================
// FILTER STATE (Save/Load)
// ============================================================

function saveFilterState() {
    var state = {
        academicYear: document.getElementById('pm_academic_year')?.value || 'all',
        program: document.getElementById('pm_program_filter')?.value || 'all',
        block: document.getElementById('pm_block_filter')?.value || 'all',
        status: document.getElementById('pm_status_filter')?.value || 'all',
        search: document.getElementById('pm_search')?.value || ''
    };
    
    try {
        localStorage.setItem('pm_filter_state', JSON.stringify(state));
        if (typeof window.showNotification === 'function') {
            window.showNotification('✅ Filters saved!', 'success');
        }
    } catch(e) {
        console.warn('Could not save filter state:', e);
    }
}

function loadFilterState() {
    try {
        var stored = localStorage.getItem('pm_filter_state');
        if (!stored) {
            if (typeof window.showNotification === 'function') {
                window.showNotification('No saved filters found', 'info');
            }
            return;
        }
        
        var state = JSON.parse(stored);
        
        if (state.academicYear) {
            var el = document.getElementById('pm_academic_year');
            if (el) el.value = state.academicYear;
        }
        if (state.program) {
            var el = document.getElementById('pm_program_filter');
            if (el) el.value = state.program;
        }
        if (state.block) {
            var el = document.getElementById('pm_block_filter');
            if (el) el.value = state.block;
        }
        if (state.status) {
            var el = document.getElementById('pm_status_filter');
            if (el) el.value = state.status;
        }
        if (state.search) {
            var el = document.getElementById('pm_search');
            if (el) el.value = state.search;
        }
        
        // Trigger reload with saved filters
        onAcademicYearChange();
        filterPublishedMarks();
        
        if (typeof window.showNotification === 'function') {
            window.showNotification('✅ Filters restored!', 'success');
        }
    } catch(e) {
        console.warn('Could not load filter state:', e);
    }
}

// ============================================================
// EMAIL NOTIFICATION FUNCTION
// ============================================================

async function resolvePublishedMarksStudentEmail(admissionNumber) {
    var key = String(admissionNumber || '').trim();
    if (!key || !window.sb) return null;
    // Admission number and student ID are alternatives, not simultaneous requirements.
    for (const column of ['admission_number', 'student_id']) {
        try {
            var result = await window.sb.from('consolidated_user_profiles_table')
                .select('email').eq(column, key).limit(1).maybeSingle();
            if (!result.error && result.data && String(result.data.email || '').trim()) return String(result.data.email).trim();
        } catch (error) {
            console.warn('[Marks Publication] Email lookup failed using ' + column, error);
        }
    }
    return null;
}

async function sendMarksPublishedEmail(studentEmail, studentName, program, block, marksCount, academicYear) {
    try {
        if (!studentEmail) {
            console.warn('⚠️ No email address for student:', studentName);
            return { success: false, error: 'No email address' };
        }
        
        console.log('📧 Sending marks published email to:', studentEmail);
        
        var programType = getProgramType(program);
        var programDisplay = getProgramDisplayName(program);
        var blockLabel = programType === 'TVET' ? 'Term' : 'Block';
        
        var htmlContent = 
'<!DOCTYPE html>' +
'<html>' +
'<head>' +
'<meta charset="UTF-8">' +
'<meta name="viewport" content="width=device-width, initial-scale=1.0">' +
'<title>Results Published - NCHSM</title>' +
'<style>' +
'body { font-family: "Segoe UI", Tahoma, sans-serif; margin: 0; padding: 0; background: #f0f4f8; }' +
'.container { max-width: 580px; margin: 0 auto; padding: 20px; }' +
'.card { background: white; border-radius: 20px; overflow: hidden; box-shadow: 0 10px 40px rgba(0,0,0,0.1); }' +
'.header { background: linear-gradient(135deg, #0A3D62, #1a5276); padding: 30px 35px; text-align: center; color: white; }' +
'.header h1 { margin: 0; font-size: 24px; }' +
'.header p { margin: 4px 0 0; opacity: 0.8; }' +
'.body { padding: 30px 35px; }' +
'.greeting { background: #e8f4f8; border-radius: 12px; padding: 16px; margin-bottom: 20px; border-left: 4px solid #10b981; }' +
'.greeting p { margin: 0; font-size: 16px; color: #0A3D62; }' +
'.details { background: #f8fafc; border-radius: 12px; padding: 16px; margin-bottom: 20px; }' +
'.details h4 { margin: 0 0 12px 0; color: #1e293b; }' +
'.details table { width: 100%; border-collapse: collapse; font-size: 14px; }' +
'.details td { padding: 8px 0; border-bottom: 1px solid #e2e8f0; }' +
'.details .label { color: #64748B; font-weight: 500; }' +
'.details .value { color: #0A3D62; font-weight: 600; text-align: right; }' +
'.details tr:last-child td { border-bottom: none; }' +
'.btn { display: inline-block; background: #0A3D62; color: white; padding: 14px 28px; border-radius: 10px; text-decoration: none; font-weight: 600; font-size: 16px; }' +
'.footer { background: #F8FAFC; padding: 20px; text-align: center; border-top: 1px solid #E2E8F0; font-size: 0.85rem; color: #64748B; }' +
'.help { background: #fef3c7; border-radius: 12px; padding: 16px; border-left: 4px solid #F59E0B; margin-top: 16px; }' +
'.help p { margin: 0; color: #78350F; font-size: 13px; }' +
'.badge { display: inline-block; padding: 4px 12px; border-radius: 20px; font-size: 0.8rem; font-weight: 600; }' +
'.badge-success { background: #D1FAE5; color: #065F46; }' +
'@media (max-width: 480px) { .body { padding: 20px; } .header { padding: 20px; } .details td { display: block; text-align: left; } .details .value { text-align: left; margin-top: 2px; } }' +
'</style>' +
'</head>' +
'<body>' +
'<div class="container">' +
'<div class="card">' +
'<div class="header">' +
'<h1>📊 Your Results Are Published!</h1>' +
'<p>Nakuru College of Health Sciences and Management</p>' +
'</div>' +
'<div class="body">' +
'<div class="greeting">' +
'<p>👋 <strong>Dear ' + escapeHtml(studentName || 'Student') + '</strong></p>' +
'<p style="margin: 8px 0 0; color: #1e293b;">' +
'We are pleased to inform you that your academic results have been published.' +
'You can now view your marks in the student portal.' +
'</p>' +
'</div>' +
'<div class="details">' +
'<h4>📋 Results Summary</h4>' +
'<table>' +
'<tr><td class="label">📚 Program</td><td class="value">' + escapeHtml(programDisplay || program || 'N/A') + '</td></tr>' +
'<tr><td class="label">📌 ' + blockLabel + '</td><td class="value">' + escapeHtml(block || 'N/A') + '</td></tr>' +
'<tr><td class="label">📅 Academic Year</td><td class="value">' + escapeHtml(academicYear || '2025/2026') + '</td></tr>' +
'<tr><td class="label">📊 Total Units Published</td><td class="value"><span class="badge badge-success">' + marksCount + '</span></td></tr>' +
'<tr><td class="label">📅 Published Date</td><td class="value">' + new Date().toLocaleDateString('en-KE', {timeZone: 'Africa/Nairobi', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric'}) + '</td></tr>' +
'</table>' +
'</div>' +
'<div style="text-align: center; margin: 20px 0;">' +
'<a href="https://nchsm.co.ke/student.html#academic-reports" class="btn">' +
'📊 View My Results' +
'</a>' +
'</div>' +
'<div class="help">' +
'<h5>💡 Need Help?</h5>' +
'<p>📧 portal.nchsm@gmail.com<br>📞 0790969743 | 0702432987</p>' +
'</div>' +
'</div>' +
'<div class="footer">' +
'<p>📞 +254 790 969 743 &nbsp;|&nbsp; 📧 admin@nchsm.co.ke</p>' +
'<p style="font-size:0.75rem;">© ' + new Date().getFullYear() + ' Nakuru College of Health Sciences and Management</p>' +
'<p style="font-size:0.7rem; color: #94a3b8; margin-top: 8px;">This is an automated message from NCHSM Exam System.</p>' +
'</div>' +
'</div>' +
'</div>' +
'</body>' +
'</html>';

        var subject = '📊 Your Results Have Been Published - ' + (academicYear || '2025/2026');
        // Use the same sender and fallback path as CATs/exams wherever available.
        if (typeof window.sendEmailWithBrevo === 'function') {
            return await window.sendEmailWithBrevo(studentEmail, subject, htmlContent);
        }
        // Standalone fallback for pages where the exams module isn't loaded.
        var sessionResult = await window.sb?.auth?.getSession?.();
        var accessToken = sessionResult?.data?.session?.access_token;
        if (!accessToken) return { success: false, error: 'An authenticated session is required to send email.' };
        var response = await fetch('https://lwhtjozfsmbyihenfunw.supabase.co/functions/v1/send-email', {
            method: 'POST',
            headers: {
                'Authorization': 'Bearer ' + (accessToken || ''),
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                to: studentEmail,
                subject: subject,
                html: htmlContent,
                from: 'NCHSM Academic Office <admin@nchsm.co.ke>'
            })
        });

        var data = await response.json();
        
        if (data.success) {
            console.log('✅ Email sent to ' + studentEmail);
            return { success: true, data: data };
        } else {
            console.error('❌ Email failed for ' + studentEmail + ':', data.error);
            return { success: false, error: data.error || 'Email sending failed' };
        }

    } catch (error) {
        console.error('❌ Notification error for ' + studentEmail + ':', error);
        return { success: false, error: error.message };
    }
}

// ============================================================
// BULK PUBLISH MODAL FUNCTIONS
// ============================================================

function openPublishModal() {
    var modal = document.getElementById('publishModal');
    if (!modal) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('Publish modal not found', 'error');
        }
        return;
    }
    populatePublishUnits();
    modal.style.display = 'flex';
}

function closePublishModal() {
    var modal = document.getElementById('publishModal');
    if (modal) modal.style.display = 'none';
}

async function populatePublishUnits(programType) {
    var select = document.getElementById('publish_unit_select');
    if (!select) return;
    
    select.innerHTML = '<option value="">Loading units...</option>';
    
    try {
        var query = window.sb.from('student_marks').select('subject_name, program, block').order('subject_name');
        
        if (programType && programType !== 'all') {
            if (programType === 'KRCHN') {
                query = query.eq('program', 'KRCHN');
            } else if (programType === 'TVET') {
                query = query.neq('program', 'KRCHN');
            }
        }
        
        var result = await query;
        
        if (result.error) throw result.error;
        
        if (!result.data || result.data.length === 0) {
            select.innerHTML = '<option value="">No units found</option>';
            return;
        }
        
        var uniqueUnits = [];
        var unitSet = {};
        for (var i = 0; i < result.data.length; i++) {
            var u = result.data[i];
            if (u.subject_name && !unitSet[u.subject_name]) {
                unitSet[u.subject_name] = true;
                uniqueUnits.push(u.subject_name);
            }
        }
        
        uniqueUnits.sort();
        
        select.innerHTML = '<option value="">-- Select Unit --</option>';
        for (var j = 0; j < uniqueUnits.length; j++) {
            var unit = uniqueUnits[j];
            var option = document.createElement('option');
            option.value = unit;
            var unitData = null;
            for (var k = 0; k < result.data.length; k++) {
                if (result.data[k].subject_name === unit) {
                    unitData = result.data[k];
                    break;
                }
            }
            var programIcon = unitData?.program === 'KRCHN' ? '🎓' : '🔧';
            option.textContent = unit + ' (' + programIcon + ' ' + (unitData?.program || 'N/A') + ')';
            select.appendChild(option);
        }
        
        setTimeout(updatePublishPreview, 100);
        
    } catch (error) {
        console.error('Error populating units:', error);
        select.innerHTML = '<option value="">Error loading units</option>';
        if (typeof window.showNotification === 'function') {
            window.showNotification('Error loading units: ' + error.message, 'error');
        }
    }
}

function updatePublishProgramOptions() {
    var programType = document.getElementById('publish_program_type')?.value || 'all';
    populatePublishUnits(programType);
}

async function updatePublishPreview() {
    var unit = document.getElementById('publish_unit_select')?.value;
    var programType = document.getElementById('publish_program_type')?.value || 'all';
    var block = document.getElementById('publish_block_filter')?.value || 'all';
    var year = document.getElementById('publish_year_filter')?.value || 'all';
    var assessmentType = document.getElementById('publish_assessment_select')?.value || 'all';
    var previewStats = document.getElementById('publish_preview_stats');
    var countDisplay = document.getElementById('publish_count_preview');
    var programPreview = document.getElementById('publish_program_preview');
    
    if (!unit) {
        if (previewStats) previewStats.style.display = 'none';
        return;
    }
    
    try {
        var query = window.sb
            .from('student_marks')
            .select('id', { count: 'exact', head: true })
            .eq('subject_name', unit);
        
        if (programType !== 'all') {
            if (programType === 'KRCHN') {
                query = query.eq('program', 'KRCHN');
            } else if (programType === 'TVET') {
                query = query.neq('program', 'KRCHN');
            }
        }
        if (block !== 'all') query = query.eq('block', block);
        if (year !== 'all') query = query.eq('academic_year', year);
        if (assessmentType !== 'all') query = query.eq('assessment_type', assessmentType);
        
        var result = await query;
        if (result.error) throw result.error;
        
        if (previewStats) {
            previewStats.style.display = 'block';
            if (countDisplay) countDisplay.textContent = result.count || 0;
            
            var programLabel = programType === 'all' ? 'All Programs' : 
                               programType === 'KRCHN' ? '🎓 KRCHN Nursing' : '🔧 TVET Programs';
            if (programPreview) {
                programPreview.textContent = 'Program: ' + programLabel + ' | Block: ' + (block === 'all' ? 'All' : block) + ' | Year: ' + (year === 'all' ? 'All' : year);
            }
        }
        
    } catch (error) {
        console.error('Error updating preview:', error);
    }
}

async function confirmPublishMarks() {
    var unit = document.getElementById('publish_unit_select')?.value;
    var programType = document.getElementById('publish_program_type')?.value || 'all';
    var block = document.getElementById('publish_block_filter')?.value || 'all';
    var year = document.getElementById('publish_year_filter')?.value || 'all';
    var assessmentType = document.getElementById('publish_assessment_select')?.value || 'all';
    
    if (!unit) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('Please select a unit to publish', 'warning');
        }
        return;
    }
    
    var programLabel = 'ALL programs';
    if (programType === 'KRCHN') programLabel = 'KRCHN Nursing';
    else if (programType === 'TVET') programLabel = 'TVET Programs';
    
    var confirmMsg = '⚠️ Publish ALL marks for "' + unit + '"?\n\n' +
        'Program: ' + programLabel + '\n' +
        'Block: ' + (block === 'all' ? 'All' : block) + '\n' +
        'Year: ' + (year === 'all' ? 'All' : year) + '\n\n' +
        'This will make marks visible to ALL students.';
    
    if (!confirm(confirmMsg)) return;
    
    try {
        if (typeof window.showLoading === 'function') window.showLoading('Publishing marks...');
        
        var query = window.sb
            .from('student_marks')
            .update({
                published: true,
                published_at: new Date().toISOString(),
                published_by: window.currentUser?.id || null
            })
            .eq('subject_name', unit)
            // Never publish draft, pending, or rejected marks.
            .eq('approval_status', 'approved')
            .select('*');
        
        if (programType !== 'all') {
            if (programType === 'KRCHN') {
                query = query.eq('program', 'KRCHN');
            } else if (programType === 'TVET') {
                query = query.neq('program', 'KRCHN');
            }
        }
        if (block !== 'all') query = query.eq('block', block);
        if (year !== 'all') query = query.eq('academic_year', year);
        if (assessmentType !== 'all') query = query.eq('assessment_type', assessmentType);
        
        var result = await query;
        if (result.error) throw result.error;
        
        var count = result.data?.length || 0;
        
        var emailSentCount = 0;
        var emailFailedCount = 0;
        var emailSkippedCount = 0;

        if (result.data && result.data.length > 0) {
            var studentMap = {};
            for (var i = 0; i < result.data.length; i++) {
                var mark = result.data[i];
                var key = mark.admission_number;
                if (!studentMap[key]) {
                    studentMap[key] = {
                        name: mark.student_name || 'Student',
                        program: mark.program || 'KRCHN',
                        block: mark.block || 'N/A',
                        academic_year: mark.academic_year || '2025/2026',
                        marks: []
                    };
                }
                studentMap[key].marks.push(mark);
            }
            
            var studentKeys = Object.keys(studentMap);
            for (var j = 0; j < studentKeys.length; j++) {
                var key = studentKeys[j];
                var student = studentMap[key];
                try {
                    var resolvedEmail = await resolvePublishedMarksStudentEmail(key);
                    
                    if (resolvedEmail) {
                        var emailResult = await sendMarksPublishedEmail(
                            resolvedEmail,
                            student.name,
                            student.program,
                            student.block,
                            student.marks.length,
                            student.academic_year
                        );
                        if (emailResult && emailResult.success) emailSentCount++;
                        else emailFailedCount++;
                    } else {
                        emailSkippedCount++;
                        console.warn('[Marks Publication] No email found for admission/student ID:', key);
                    }
                } catch (emailError) {
                    emailFailedCount++;
                    console.error('❌ Error sending email to ' + key + ':', emailError);
                }
            }
        }
        
        if (typeof window.showNotification === 'function') {
            var emailSummary = ' Email notifications: ' + emailSentCount + ' sent';
            if (emailFailedCount) emailSummary += ', ' + emailFailedCount + ' failed';
            if (emailSkippedCount) emailSummary += ', ' + emailSkippedCount + ' missing email';
            window.showNotification('✅ Published ' + count + ' marks for "' + unit + '".' + emailSummary + '.', emailFailedCount || emailSkippedCount ? 'warning' : 'success');
        }
        
        closePublishModal();
        await loadPublishedMarks();
        
    } catch (error) {
        console.error('Error publishing marks:', error);
        if (typeof window.showNotification === 'function') {
            window.showNotification('❌ Error publishing marks: ' + error.message, 'error');
        }
    } finally {
        if (typeof window.hideLoading === 'function') window.hideLoading();
    }
}

// ============================================================
// EXPORT TO CSV WITH RETAKE DATA
// ============================================================

async function exportPublishedMarksToCSV() {
    var marks = PUBLISHED_STATE.filtered;
    if (window.NCHSMMarksAudit) await window.NCHSMMarksAudit('MARKS_EXPORT_REQUESTED',{description:'Requested CSV export of published marks',record_count:marks?.length||0,format:'CSV',filters:{program:document.getElementById('pm_program_filter')?.value||'all',block:document.getElementById('pm_block_filter')?.value||'all'}});
    if (!marks || marks.length === 0) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('No marks to export', 'warning');
        }
        return;
    }
    
    var headers = ['Student Name', 'Admission Number', 'Subject/Unit', 'Block/Term', 'Program', 'Score', 'Grade', 'Points', 'Comment', 'Published', 'Has Retake', 'Retake Count', 'Retake Score'];
    var csvRows = [];
    csvRows.push(headers.join(','));
    
    for (var i = 0; i < marks.length; i++) {
        var mark = marks[i];
        var comment = mark.comment || getGradeComment(mark.final_score, mark.program);
        var row = [
            '"' + (mark.student_name || '').replace(/"/g, '""') + '"',
            '"' + (mark.admission_number || '').replace(/"/g, '""') + '"',
            '"' + (mark.subject_name || '').replace(/"/g, '""') + '"',
            '"' + (mark.block || '').replace(/"/g, '""') + '"',
            '"' + (mark.program || '').replace(/"/g, '""') + '"',
            mark.final_score || 0,
            mark.grade || '-',
            getEffectiveMarksPoints(mark),
            '"' + comment + '"',
            mark.published ? 'Yes' : 'No',
            mark.hasRetake ? 'Yes' : 'No',
            mark.retakeCount || 0,
            mark.retakeScore || ''
        ];
        csvRows.push(row.join(','));
    }
    
    var csvContent = csvRows.join('\n');
    var blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    var link = document.createElement('a');
    var url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', 'published_marks_' + new Date().toISOString().slice(0,10) + '.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    if (window.NCHSMMarksAudit) await window.NCHSMMarksAudit('MARKS_EXPORTED',{description:'Exported published marks to CSV',record_count:marks.length,format:'CSV'});
    
    if (typeof window.showNotification === 'function') {
        window.showNotification('✅ Exported ' + marks.length + ' marks to CSV', 'success');
    }
}

// ============================================================
// PRINT FUNCTION
// ============================================================

function printPublishedMarks() {
    var marks = PUBLISHED_STATE.filtered;
    if (!marks || marks.length === 0) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('No marks to print', 'warning');
        }
        return;
    }
    
    var printWindow = window.open('', '_blank', 'width=1200,height=800');
    if (!printWindow) {
        if (typeof window.showNotification === 'function') {
            window.showNotification('Please allow popups to print', 'warning');
        }
        return;
    }
    
    var tableRows = '';
    for (var i = 0; i < marks.length; i++) {
        var mark = marks[i];
        var isTVET = getProgramType(mark.program) === 'TVET';
        var threshold = isTVET ? 50 : 60;
        var status = mark.final_score >= threshold ? 'PASS' : 'FAIL';
        var comment = mark.comment || getGradeComment(mark.final_score, mark.program);
        var programIcon = isTVET ? '🔧' : '🎓';
        var retakeBadge = mark.hasRetake ? '⭐ R' + mark.retakeCount : '';
        tableRows += 
            '<tr>' +
                '<td style="padding: 6px 10px; border: 1px solid #ddd; text-align: center;">' + (i + 1) + '</td>' +
                '<td style="padding: 6px 10px; border: 1px solid #ddd;">' + (mark.student_name || 'Unknown') + ' ' + retakeBadge + '</td>' +
                '<td style="padding: 6px 10px; border: 1px solid #ddd;">' + (mark.admission_number || '-') + '</td>' +
                '<td style="padding: 6px 10px; border: 1px solid #ddd;">' + (mark.subject_name || 'N/A') + '</td>' +
                '<td style="padding: 6px 10px; border: 1px solid #ddd; text-align: center;">' + (mark.final_score || 0) + '%</td>' +
                '<td style="padding: 6px 10px; border: 1px solid #ddd; text-align: center;">' + (mark.grade || '-') + ' (' + getEffectiveMarksPoints(mark) + ')</td>' +
                '<td style="padding: 6px 10px; border: 1px solid #ddd; text-align: center;">' + (mark.block || '-') + '</td>' +
                '<td style="padding: 6px 10px; border: 1px solid #ddd; text-align: center;">' + programIcon + ' ' + (mark.program || 'N/A') + '</td>' +
                '<td style="padding: 6px 10px; border: 1px solid #ddd; text-align: center;">' + comment + '</td>' +
                '<td style="padding: 6px 10px; border: 1px solid #ddd; text-align: center;">' + status + '</td>' +
                '<td style="padding: 6px 10px; border: 1px solid #ddd; text-align: center;">' + (mark.published ? '✅ Published' : '📝 Draft') + '</td>' +
            '</tr>';
    }
    
    var printHtml = 
'<!DOCTYPE html>' +
'<html>' +
'<head>' +
'<title>Published Marks Report</title>' +
'<style>' +
'body { font-family: Arial, sans-serif; padding: 20px; }' +
'h1 { color: #0A3D62; border-bottom: 2px solid #0A3D62; padding-bottom: 10px; }' +
'.header-info { margin-bottom: 20px; color: #555; }' +
'table { width: 100%; border-collapse: collapse; font-size: 11px; }' +
'th { background: #0A3D62; color: white; padding: 6px 8px; border: 1px solid #0A3D62; text-align: left; }' +
'td { padding: 5px 8px; border: 1px solid #ddd; }' +
'.footer { margin-top: 20px; text-align: center; font-size: 11px; color: #888; }' +
'.print-date { text-align: right; color: #666; font-size: 11px; margin-bottom: 10px; }' +
'.grading-scale { margin-top: 15px; padding: 10px; background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 6px; font-size: 11px; }' +
'</style>' +
'</head>' +
'<body>' +
'<h1>📊 Published Marks Report</h1>' +
'<div class="print-date">Generated: ' + getCurrentDateTime() + '</div>' +
'<div class="header-info">' +
'<p><strong>Total Marks:</strong> ' + marks.length + ' | <strong>Published:</strong> ' + marks.filter(function(m) { return m.published; }).length + '</p>' +
'<p><strong>KRCHN:</strong> ' + marks.filter(function(m) { return m.program === 'KRCHN'; }).length + ' | <strong>TVET:</strong> ' + marks.filter(function(m) { return m.program !== 'KRCHN'; }).length + '</p>' +
'<p><strong>TVET Min Pass:</strong> 50% | <strong>Nursing Min Pass:</strong> 60%</p>' +
'<p><strong>⭐ Retakes:</strong> ' + marks.filter(function(m) { return m.hasRetake; }).length + '</p>' +
'</div>' +
'<div class="grading-scale">' +
'<strong>📊 TVET Grading:</strong> A (75-100%) → 4.0 | B (65-74%) → 3.0 | C (50-64%) → 2.0 | FAIL (Below 50%) → 0.0 &nbsp;|&nbsp;' +
'<strong>🎓 Nursing Grading:</strong> A (75-100%) → 4.0 | B (65-74%) → 3.0 | C (60-64%) → 2.0 | D (Below 60%) → 0.0' +
'</div>' +
'<table>' +
'<thead>' +
'<tr>' +
'<th>#</th>' +
'<th>Student</th>' +
'<th>Admission</th>' +
'<th>Unit</th>' +
'<th>Score</th>' +
'<th>Grade</th>' +
'<th>Block/Term</th>' +
'<th>Program</th>' +
'<th>Comment</th>' +
'<th>Status</th>' +
'<th>Published</th>' +
'</tr>' +
'</thead>' +
'<tbody>' + tableRows + '</tbody>' +
'</table>' +
'<div class="footer">' +
'<p>Generated from NCHSM Super Admin Dashboard</p>' +
'</div>' +
'<script>' +
'window.onload = function() { window.print(); }' +
'<\/script>' +
'</body>' +
'</html>';
    
    printWindow.document.write(printHtml);
    printWindow.document.close();
}

// ============================================================
// INITIALIZATION - WITH SAFETY TIMEOUT
// ============================================================

async function initPublishedMarks() {
    console.log('📊 Initializing Published Marks module with Retake Support...');
    
    var container = document.getElementById('publishedMarksContainer');
    if (!container) {
        console.log('Published marks container not found, skipping initialization');
        return;
    }
    
    var filterSelectors = ['pm_subject_filter', 'pm_program_filter', 'pm_block_filter', 'pm_status_filter', 'pm_student_filter', 'pm_academic_year'];
    for (var i = 0; i < filterSelectors.length; i++) {
        var id = filterSelectors[i];
        var el = document.getElementById(id);
        if (el) {
            el.removeEventListener('change', filterPublishedMarks);
            el.addEventListener('change', filterPublishedMarks);
        }
    }
    
    // Academic year change event
    var academicYearEl = document.getElementById('pm_academic_year');
    if (academicYearEl) {
        academicYearEl.removeEventListener('change', onAcademicYearChange);
        academicYearEl.addEventListener('change', onAcademicYearChange);
    }
    
    var searchInput = document.getElementById('pm_search');
    if (searchInput) {
        searchInput.removeEventListener('input', filterPublishedMarks);
        searchInput.addEventListener('input', filterPublishedMarks);
    }
    
    var programTypeSelect = document.getElementById('publish_program_type');
    if (programTypeSelect) {
        programTypeSelect.removeEventListener('change', updatePublishProgramOptions);
        programTypeSelect.addEventListener('change', updatePublishProgramOptions);
    }
    
    var unitSelect = document.getElementById('publish_unit_select');
    if (unitSelect) {
        unitSelect.removeEventListener('change', updatePublishPreview);
        unitSelect.addEventListener('change', updatePublishPreview);
    }
    
    var blockFilter = document.getElementById('publish_block_filter');
    if (blockFilter) {
        blockFilter.removeEventListener('change', updatePublishPreview);
        blockFilter.addEventListener('change', updatePublishPreview);
    }
    
    var yearFilter = document.getElementById('publish_year_filter');
    if (yearFilter) {
        yearFilter.removeEventListener('change', updatePublishPreview);
        yearFilter.addEventListener('change', updatePublishPreview);
    }
    
    var assessmentSelect = document.getElementById('publish_assessment_select');
    if (assessmentSelect) {
        assessmentSelect.removeEventListener('change', updatePublishPreview);
        assessmentSelect.addEventListener('change', updatePublishPreview);
    }
    
    // Set default academic year to 2025
    if (academicYearEl) {
        academicYearEl.value = '2025';
    }
    
    // Safety watchdog: never start a second load from the timeout.
    // A retry here can create duplicate Supabase requests and duplicate UI work.
    var safetyTimeout = setTimeout(function() {
        if (PUBLISHED_STATE.isLoading) {
            console.warn('⚠️ Published Marks load is taking longer than expected.');
        }
    }, 15000);
    
    // Load saved filter state
    loadFilterState();
    
    await loadPublishedMarks();
    
    // ✅ Clear safety timeout if load completed successfully
    clearTimeout(safetyTimeout);
    
    console.log('✅ Published Marks module initialized with Retake Support!');
    console.log('📊 TVET Grading: A (75-100%), B (65-74%), C (50-64%), FAIL (Below 50%)');
    console.log('📊 Nursing Grading: A (75-100%), B (65-74%), C (60-64%), D (Below 60%)');
    console.log('⭐ Retake Support: ENABLED (per unit)');
    console.log('📧 Email notifications enabled when publishing marks');
    console.log('📋 Per-unit publish/unpublish available in student view');
    console.log('📅 Academic Years: 2023-2030');
}

// ============================================================
// EXPOSE FUNCTIONS GLOBALLY
// ============================================================

window.loadPublishedMarks = loadPublishedMarks;
window.filterPublishedMarks = filterPublishedMarks;
window.filterPublishedByProgram = filterPublishedByProgram;
window.publishStudentAllMarks = publishStudentAllMarks;
window.unpublishStudentAllMarks = unpublishStudentAllMarks;
window.viewStudentMarks = viewStudentMarks;
window.closeStudentMarksModal = closeStudentMarksModal;
window.publishSingleUnit = publishSingleUnit;
window.unpublishSingleUnit = unpublishSingleUnit;
window.publishAllFilteredMarks = publishAllFilteredMarks;
window.unpublishAllFilteredMarks = unpublishAllFilteredMarks;
window.exportPublishedMarksToCSV = exportPublishedMarksToCSV;
window.printPublishedMarks = printPublishedMarks;
window.openPublishModal = openPublishModal;
window.closePublishModal = closePublishModal;
window.confirmPublishMarks = confirmPublishMarks;
window.updatePublishProgramOptions = updatePublishProgramOptions;
window.updatePublishPreview = updatePublishPreview;
window.populatePublishUnits = populatePublishUnits;
window.sendMarksPublishedEmail = sendMarksPublishedEmail;
window.initPublishedMarks = initPublishedMarks;
window.loadPublishedRetakeData = loadPublishedRetakeData;
window.getStudentRetakeInfo = getStudentRetakeInfo;
window.getRetakeBadgeHtml = getRetakeBadgeHtml;
window.getRetakeHistoryHtml = getRetakeHistoryHtml;
window.onAcademicYearChange = onAcademicYearChange;
window.publishAllByAcademicYear = publishAllByAcademicYear;
window.publishByAcademicYearAndProgram = publishByAcademicYearAndProgram;
window.publishByBlock = publishByBlock;
window.batchPublishSelected = batchPublishSelected;
window.batchUnpublishSelected = batchUnpublishSelected;
window.selectAllStudents = selectAllStudents;
window.deselectAllStudents = deselectAllStudents;
window.selectPublishedStudents = selectPublishedStudents;
window.selectDraftStudents = selectDraftStudents;
window.toggleSelectAll = toggleSelectAll;
window.toggleStudentSelection = toggleStudentSelection;
window.updateSelectedCount = updateSelectedCount;
window.goToPage = goToPage;
window.saveFilterState = saveFilterState;
window.loadFilterState = loadFilterState;
window.loadPublishHistory = loadPublishHistory;
window.resetFilters = resetFilters;

console.log('✅ Published Marks functions exposed globally');
console.log('📊 Available: loadPublishedMarks, filterPublishedMarks, publishStudentAllMarks, etc.');
console.log('⭐ Retake support: PER UNIT - only units with retakes show badges');

// ============================================================
// AUTO-INITIALIZE
// ============================================================

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPublishedMarks);
} else {
    initPublishedMarks();
}

console.log('✅ Published Marks module loaded successfully!');
console.log('📊 Features:');
console.log('   - ✅ TVET & KRCHN Nursing support');
console.log('   - ✅ Student Group View (30 per page)');
console.log('   - ✅ Per-unit publish/unpublish');
console.log('   - ✅ Email notifications');
console.log('   - ✅ Bulk publish/unpublish');
console.log('   - ✅ Export to CSV & Print');
console.log('   - ✅ ⭐ Retake/Supplementary Support (PER UNIT)');
console.log('   - ✅ Retake badges only on retaken units (⭐ R1, ⭐ R2)');
console.log('   - ✅ Retake scores override original scores');
console.log('   - ✅ Academic Year filter (2023-2030)');
console.log('   - ✅ Smart filtering with cascade');
console.log('   - ✅ Publish history tracking');
console.log('   - ✅ Filter state save/load');
console.log('   - ✅ All functions working!');
console.log('   - 🔒 NO AUTO-PUBLISH - All actions require confirmation');


/* Ensure the primary-owner access control is loaded on the actual Super Admin page. */
(function loadPrimaryOwnerAcademicAccess(){
  const src='../js/superadmin-academic-access.js?v=20261210-pathfix1';
  const inject=()=>{
    if(document.querySelector('script[data-nchsm-owner-academic-access]'))return;
    const script=document.createElement('script');
    script.src=src;script.async=false;
    script.dataset.nchsmOwnerAcademicAccess='true';
    script.onerror=()=>console.error('[NCHSM] Primary Owner Academic Data Access module failed to load:',src);
    document.head.appendChild(script);
  };
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>setTimeout(inject,250),{once:true});
  else setTimeout(inject,250);
})();

/* Mobile table scrolling: loaded from the core published-marks module on /superadmin. */
(function(){
  const src='../js/superadmin-mobile-tables.js?v=20261210-pathfix1';
  if(document.querySelector('script[data-nchsm-mobile-tables]'))return;
  const s=document.createElement('script');s.src=src;s.dataset.nchsmMobileTables='true';
  s.onerror=()=>console.error('[NCHSM] Mobile table scrolling helper failed to load.');
  document.head.appendChild(s);
})();
