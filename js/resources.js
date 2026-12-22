// ============================================================
// RESOURCES MODULE - NOTEBOOKLM STYLE PODCAST
// ✅ Truly extracts and explains content
// ✅ Dual-voice discussion (Male + Female)
// ✅ Natural conversation, not reading
// ✅ Key concept extraction
// ✅ Definition extraction
// ✅ Key point extraction
// ✅ Engaging podcast-style audio
// ✅ Waveform visualization
// ✅ Full PDF text extraction
// ============================================================

class ResourcesModule {
    constructor() {
        // ===== DOM Elements =====
        this.resourcesGrid = document.getElementById('student-resources-grid');
        this.blockFilter = document.getElementById('student-block-resource-filter');
        this.refreshBtn = document.getElementById('student-refresh-block-resources');
        this.searchInput = document.getElementById('student-resource-search');
        this.typeFilter = document.getElementById('student-resource-type-filter');
        this.courseFilter = document.getElementById('student-course-filter');
        this.yearFilter = document.getElementById('student-year-filter');
        this.resourceTypeTabs = document.querySelectorAll('.type-tab');
        
        // UI Elements
        this.programNameDisplay = document.getElementById('program-name-display');
        this.blockTermValue = document.getElementById('block-term-value');
        this.blockTermDisplay = document.getElementById('block-term-display');
        this.filterTitle = document.getElementById('filter-title');
        this.filterSubtitle = document.getElementById('filter-subtitle');
        this.filterInfoText = document.getElementById('filter-info-text');
        this.intakeYearValue = document.getElementById('intake-year-value');
        this.programDisplayBadge = document.getElementById('program-display-badge');
        this.studentCurrentBlock = document.getElementById('student-current-user-block');
        this.pastpaperCount = document.getElementById('student-pastpaper-count');
        
        // Mobile Reader
        this.mobileReader = document.getElementById('student-mobile-reader');
        this.readerTitle = document.getElementById('student-reader-title');
        this.readerContent = document.getElementById('student-reader-content');
        this.readerBackBtn = document.getElementById('student-reader-back-btn');
        
        // Audio Player
        this.audioContainer = document.getElementById('audio-player-container');
        this.audioTitle = document.getElementById('audio-title');
        this.audioStatus = document.getElementById('audio-status');
        this.audioWordCount = document.getElementById('audio-word-count');
        this.audioPlayBtn = document.getElementById('audio-play-btn');
        this.audioPauseBtn = document.getElementById('audio-pause-btn');
        this.audioStopBtn = document.getElementById('audio-stop-btn');
        this.audioSpeed = document.getElementById('audio-speed');
        this.audioCurrentTime = document.getElementById('audio-current-time');
        this.audioDuration = document.getElementById('audio-duration');
        this.audioProgressFill = document.getElementById('audio-progress-fill');
        this.audioProgressBar = document.getElementById('audio-progress-bar');
        this.audioCloseBtn = document.getElementById('audio-close-btn');
        this.audioWave = document.getElementById('audio-wave');
        this.audioSpeakerIndicator = document.getElementById('audio-speaker-indicator');
        
        // AI Summary Modal
        this.summaryModal = document.getElementById('ai-summary-modal');
        this.summaryTitle = document.getElementById('summary-resource-title');
        this.summaryLoading = document.getElementById('summary-loading');
        this.summaryContent = document.getElementById('summary-content');
        this.summaryActions = document.getElementById('summary-actions');
        this.closeSummaryBtn = document.getElementById('close-summary-modal');
        
        // ===== State =====
        this.allResources = [];
        this.filteredResources = [];
        this.currentBlockFilter = 'all';
        this.currentResourceType = 'all';
        this.currentSearchTerm = '';
        this.currentFileType = 'all';
        this.currentCourse = 'all';
        this.currentYear = 'all';
        this.currentExamResourceFilter = null;
        this.isLoading = false;
        this.supabaseClient = null;
        this.academicStructure = null;
        this.academicPeriodType = 'Block';
        
        // ===== Program Detection =====
        this.userProgram = 'krchn';
        this.userProgramDisplay = 'KRCHN Nursing';
        this.userProgramCode = 'KRCHN';
        this.userBlock = 'Introductory';
        this.userTerm = null;
        this.userIntakeYear = null;
        this.userId = null;
        this.isTVETStudent = false;
        this.userProfile = null;
        
        // ===== Audio State =====
        this.audioSynth = null;
        this.isPlaying = false;
        this.isAudioPaused = false;
        this.currentAudioText = '';
        this.audioStartTime = null;
        this.audioProgressInterval = null;
        this.audioVoicesLoaded = false;
        
        // ===== Dual-Voice Podcast State =====
        this.dualVoiceEnabled = true;
        this.maleVoice = null;
        this.femaleVoice = null;
        this.currentDialogueIndex = 0;
        this.dialogueLines = [];
        this.audioDialogueSpeed = 0.95;
        // ===== Pre-recorded Podcast State =====
        this.storedPodcastAudio = null;
        this.currentPodcastResource = null;
        this.currentPodcastUrl = null;
        this.waveAnimationId = null;
        this.audioWaveCanvas = null;
        this.audioWaveCtx = null;
        this.podcastTopic = '';
        this.extractedContent = '';
        // ===== Secure AI Podcast =====
        this.AI_PODCAST_FUNCTION = window.NCHSM_AI_PODCAST_FUNCTION || 'student-podcast';
        this.aiPodcastRequestId = 0;
        
        // ===== TVET Program Codes =====
        this.TVET_PROGRAMS = [
            'DPOTT', 'DCH', 'DHRIT', 'DSL', 'DSW', 'DCJS', 'DHSS', 'DICT', 'DME',
            'CPOTT', 'CCH', 'CHRIT', 'CPC', 'CSL', 'CSW', 'CCJS', 'CAG', 'CHSS', 'CICT',
            'ACH', 'AAG', 'ASW', 'CCA', 'PTE'
        ];
        
        // ===== Block/Term Mapping =====
        this.BLOCK_MAPPING = {
            'all': ['All'],
            'introductory': ['Introductory', 'Intro', 'Foundation', 'Block 0'],
            'block1': ['Block 1', 'Block1', 'B1'],
            'block2': ['Block 2', 'Block2', 'B2'],
            'block3': ['Block 3', 'Block3', 'B3'],
            'block4': ['Block 4', 'Block4', 'B4'],
            'block5': ['Block 5', 'Block5', 'B5'],
            'final': ['Final', 'Final Block', 'Block 6']
        };
        
        this.TERM_MAPPING = {
            'all': ['All'],
            'term1': ['Term 1', 'Term1', 'Trimester 1', 'Semester 1', '1'],
            'term2': ['Term 2', 'Term2', 'Trimester 2', 'Semester 2', '2'],
            'term3': ['Term 3', 'Term3', 'Trimester 3', 'Semester 3', '3'],
            'term4': ['Term 4', 'Term4', 'Trimester 4', 'Semester 4', '4'],
            'term5': ['Term 5', 'Term5', 'Trimester 5', 'Semester 5', '5'],
            'term6': ['Term 6', 'Term6', 'Trimester 6', 'Semester 6', '6'],
            'final': ['Final', 'Final Term', 'Graduating', '7']
        };
        
        this.TERM_NUMBER_MAP = {
            'term1': 1,
            'term2': 2,
            'term3': 3,
            'term4': 4,
            'term5': 5,
            'term6': 6,
            'final': 7
        };
        
        // ===== PDF Viewer =====
        this.pdfjsLib = null;
        this.pdfjsLoaded = false;
        this.currentPDFDoc = null;
        this.currentPDFPage = 1;
        this.totalPDFPages = 0;
        this.pdfScale = 1.5;
        this.isRendering = false;
        this.pageNumPending = null;
        this.currentResource = null;
        this.isFullscreen = false;
        
        // Debounce timers
        this.searchDebounceTimer = null;
        this.filterChangeTimer = null;
        
        this.initializeElements();
    }
    
    // ============================================================
    // INITIALIZATION
    // ============================================================
    initializeElements() {
        console.log('📁 Initializing Student Resources Module with NotebookLM Podcast...');
        
        this.setupEventListeners();
        this.setupMobileReaderEvents();
        this.setupAudioEvents();
        this.setupSummaryEvents();
        this.detectUserProgram();
        // Resource loading is deferred until the authenticated student context is ready.
        this.initWaveformCanvas();
    }
    
    setupEventListeners() {
        if (this.searchInput) {
            this.searchInput.addEventListener('input', (e) => {
                clearTimeout(this.searchDebounceTimer);
                this.searchDebounceTimer = setTimeout(() => {
                    this.currentSearchTerm = this.searchInput.value.trim();
                    this.applyFilters();
                }, 300);
            });
            
            this.searchInput.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    this.searchInput.value = '';
                    this.currentSearchTerm = '';
                    this.applyFilters();
                }
            });
        }
        
        const filterElements = [this.typeFilter, this.courseFilter, this.yearFilter, this.blockFilter];
        filterElements.forEach(filter => {
            if (filter) {
                filter.addEventListener('change', () => {
                    clearTimeout(this.filterChangeTimer);
                    this.filterChangeTimer = setTimeout(() => {
                        this.updateFilterStates();
                        this.applyFilters();
                    }, 100);
                });
            }
        });
        
        if (this.resourceTypeTabs) {
            this.resourceTypeTabs.forEach(tab => {
                tab.addEventListener('click', (e) => {
                    e.preventDefault();
                    const type = tab.getAttribute('data-type') || 'all';
                    this.filterResourcesByType(type);
                });
            });
        }
        
        if (this.refreshBtn) {
            const newRefreshBtn = this.refreshBtn.cloneNode(true);
            this.refreshBtn.parentNode.replaceChild(newRefreshBtn, this.refreshBtn);
            this.refreshBtn = newRefreshBtn;
            this.refreshBtn.addEventListener('click', () => {
                if (this.isLoading) return;
                this.showSkeletonCards(6);
                this.loadResources();
            });
        }
        
        document.addEventListener('nurseiqProgramChanged', (e) => {
            if (e.detail) {
                this.userProgram = e.detail.isTVET ? 'tvet' : 'krchn';
                this.isTVETStudent = e.detail.isTVET || false;
                this.userProgramDisplay = e.detail.displayName || 'KRCHN Nursing';
                this.updateUIForProgram();
                this.updateBlockFilterOptions();
                this.loadResources();
            }
        });
    }
    
    setupMobileReaderEvents() {
        if (this.readerBackBtn) {
            this.readerBackBtn.addEventListener('click', () => {
                this.closeMobileReader();
            });
        }
    }
    
    // ============================================================
    // MOBILE READER
    // ============================================================
    openMobileReader(resource) {
        if (!this.mobileReader || !this.readerTitle || !this.readerContent) {
            console.warn('Mobile reader elements not found');
            return;
        }
        
        this.readerTitle.textContent = resource.title || 'Resource';
        this.currentResource = resource;
        
        const fileType = this.getFileType(resource.file_path || resource.file_name || resource.file_url || resource.file_type);
        let contentHtml = '';
        
        if (fileType === 'pdf') {
            contentHtml = `
                <div style="text-align:center;padding:30px 0;">
                    <i class="fas fa-file-pdf" style="font-size:64px;color:#ef4444;display:block;margin-bottom:16px;"></i>
                    <p style="font-size:16px;color:#1e293b;font-weight:500;">${this.escapeHtml(resource.title)}</p>
                    <p style="font-size:13px;color:#94a3b8;">PDF Document</p>
                    <button onclick="window.resourcesModule?.openResource(${resource.id})" 
                            style="margin-top:16px;padding:12px 32px;background:#4C1D95;color:white;border:none;border-radius:40px;cursor:pointer;font-weight:600;">
                        <i class="fas fa-eye"></i> Open PDF
                    </button>
                    <div style="margin-top:12px;font-size:12px;color:#94a3b8;">
                        <i class="fas fa-lock"></i> Read Only · No Download
                    </div>
                </div>
            `;
        } else if (fileType === 'image') {
            contentHtml = `
                <div style="text-align:center;">
                    <img src="${resource.file_url}" alt="${this.escapeHtml(resource.title)}" 
                         style="max-width:100%;max-height:70vh;border-radius:8px;border:1px solid #e5e7eb;">
                    <div style="margin-top:12px;font-size:12px;color:#94a3b8;">
                        <i class="fas fa-lock"></i> Read Only · No Download
                    </div>
                </div>
            `;
        } else if (fileType === 'video') {
            contentHtml = `
                <div style="text-align:center;">
                    <video controls controlslist="nodownload" style="width:100%;max-height:60vh;border-radius:8px;">
                        <source src="${resource.file_url}" type="video/mp4">
                        Your browser does not support video playback.
                    </video>
                    <div style="margin-top:12px;font-size:12px;color:#94a3b8;">
                        <i class="fas fa-lock"></i> Read Only · No Download
                    </div>
                </div>
            `;
        } else {
            contentHtml = `
                <div style="text-align:center;padding:30px 0;">
                    <i class="fas fa-file-alt" style="font-size:64px;color:#4C1D95;display:block;margin-bottom:16px;"></i>
                    <p style="font-size:16px;color:#1e293b;font-weight:500;">${this.escapeHtml(resource.title)}</p>
                    <p style="font-size:13px;color:#94a3b8;">File: ${resource.file_path || 'Unknown'}</p>
                    <button onclick="window.resourcesModule?.openUnsupportedResourceInModal(${resource.id})" 
                            style="margin-top:16px;padding:12px 32px;background:#4C1D95;color:white;border:none;border-radius:40px;cursor:pointer;font-weight:600;">
                        <i class="fas fa-eye"></i> View in Portal
                    </button>
                </div>
            `;
        }
        
        this.readerContent.innerHTML = contentHtml;
        this.mobileReader.style.display = 'block';
        document.body.style.overflow = 'hidden';
    }
    
    closeMobileReader() {
        if (this.mobileReader) {
            this.mobileReader.style.display = 'none';
            document.body.style.overflow = '';
        }
        this.stopAudio();
    }
    
    // ============================================================
    // 🎙️ NOTEBOOKLM-STYLE PODCAST AUDIO ENGINE
    // ============================================================
    
    setupAudioEvents() {
        if (this.audioPlayBtn) {
            this.audioPlayBtn.addEventListener('click', () => this.resumeAudio());
        }
        if (this.audioPauseBtn) {
            this.audioPauseBtn.addEventListener('click', () => this.pauseAudio());
        }
        if (this.audioStopBtn) {
            this.audioStopBtn.addEventListener('click', () => this.stopAudio());
        }
        if (this.audioCloseBtn) {
            this.audioCloseBtn.addEventListener('click', () => this.closeAudioPlayer());
        }
        if (this.audioSpeed) {
            this.audioSpeed.addEventListener('change', () => {
                this.audioDialogueSpeed = parseFloat(this.audioSpeed.value);
                if (this.audioSynth) {
                    this.audioSynth.rate = this.audioDialogueSpeed;
                }
                if (this.storedPodcastAudio) {
                    this.storedPodcastAudio.playbackRate = this.audioDialogueSpeed;
                }
            });
            this.audioSpeed.value = '0.95';
        }
        if (this.audioProgressBar) {
            this.audioProgressBar.addEventListener('click', (e) => {
                if (this.storedPodcastAudio && Number.isFinite(this.storedPodcastAudio.duration)) {
                    const rect = this.audioProgressBar.getBoundingClientRect();
                    const ratio = Math.min(
                        1,
                        Math.max(0, (e.clientX - rect.left) / rect.width)
                    );
                    this.storedPodcastAudio.currentTime =
                        ratio * this.storedPodcastAudio.duration;
                } else {
                    this.showToast('Seeking is not supported in generated podcast mode', 'info');
                }
            });
        }
    }
    
    async initAudioWithVoices() {
        return new Promise((resolve) => {
            if (this.audioVoicesLoaded) {
                resolve(true);
                return;
            }
            
            let voices = window.speechSynthesis.getVoices();
            if (voices && voices.length > 0) {
                this.audioVoicesLoaded = true;
                resolve(true);
                return;
            }
            
            window.speechSynthesis.onvoiceschanged = () => {
                voices = window.speechSynthesis.getVoices();
                if (voices && voices.length > 0) {
                    this.audioVoicesLoaded = true;
                    resolve(true);
                }
            };
            
            setTimeout(() => {
                if (!this.audioVoicesLoaded) {
                    voices = window.speechSynthesis.getVoices();
                    if (voices && voices.length > 0) {
                        this.audioVoicesLoaded = true;
                    }
                    resolve(this.audioVoicesLoaded);
                }
            }, 3000);
        });
    }
    
    getMaleVoice() {
        const voices = window.speechSynthesis.getVoices();
        const malePatterns = ['Google UK English Male', 'Google US English Male', 'Microsoft David', 'Daniel'];
        for (const pattern of malePatterns) {
            const found = voices.find(v => v.name.includes(pattern) && v.lang.startsWith('en'));
            if (found) return found;
        }
        return voices.find(v => v.lang.startsWith('en')) || null;
    }
    
    getFemaleVoice() {
        const voices = window.speechSynthesis.getVoices();
        const femalePatterns = ['Google UK English Female', 'Google US English Female', 'Microsoft Zira', 'Samantha', 'Karen'];
        for (const pattern of femalePatterns) {
            const found = voices.find(v => v.name.includes(pattern) && v.lang.startsWith('en'));
            if (found) return found;
        }
        return voices.find(v => v.lang.startsWith('en')) || null;
    }
    
    // ============================================================
    // 🎙️ SMART EXTRACTION FOR NURSING DOCUMENTS
    // ============================================================
    
    intelligentlyExtractContent(text) {
        const result = {
            mainConcept: '',
            mainDefinition: '',
            keyPoints: [],
            explanations: [],
            importantTerms: [],
            termDefinitions: {},
            examTopics: [],
            nursingConcepts: []
        };
        
        // Split into sentences
        const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];
        
        // ===== FIND MAIN CONCEPT =====
        // Look for patterns like "X is Y" or "X are Y"
        for (const sentence of sentences) {
            const clean = sentence.trim();
            // Definition patterns
            const defPatterns = [
                /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+(?:is|are|refers to|means|involves|includes|comprises)\s+(.+)/i,
                /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+(?:is|are)\s+(?:defined as|described as)\s+(.+)/i,
                /^([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+(?:means|refers to)\s+(.+)/i
            ];
            
            for (const pattern of defPatterns) {
                const match = clean.match(pattern);
                if (match) {
                    result.mainConcept = match[1].trim();
                    result.mainDefinition = match[2].trim();
                    break;
                }
            }
            if (result.mainConcept) break;
        }
        
        // If no definition found, look for nursing-specific terms
        if (!result.mainConcept) {
            const nursingKeywords = ['nursing', 'patient', 'care', 'assessment', 'diagnosis', 'treatment', 'surgery', 'medical', 'surgical'];
            for (const sentence of sentences) {
                const clean = sentence.trim();
                const lower = clean.toLowerCase();
                for (const keyword of nursingKeywords) {
                    if (lower.includes(keyword) && clean.length > 30) {
                        // Extract the first 50 chars as concept
                        result.mainConcept = clean.substring(0, Math.min(50, clean.length));
                        // Find a definition nearby
                        for (const s2 of sentences) {
                            if (s2.toLowerCase().includes(keyword) && s2.length > 20 && s2 !== clean) {
                                result.mainDefinition = s2.trim();
                                break;
                            }
                        }
                        if (!result.mainDefinition) {
                            result.mainDefinition = clean;
                        }
                        break;
                    }
                }
                if (result.mainConcept) break;
            }
        }
        
        // ===== EXTRACT KEY POINTS (with nursing focus) =====
        // Look for bullet points, numbered lists, or key phrases
        const bulletPattern = /[•\-*]\s*([^.!?]+[.!?]?)/g;
        let match;
        while ((match = bulletPattern.exec(text)) !== null) {
            const clean = match[1].trim();
            if (clean && clean.length > 10 && clean.length < 150) {
                result.keyPoints.push(clean);
            }
        }
        
        // Look for numbered lists
        const numberedPattern = /\d+\.\s*([^.!?]+[.!?]?)/g;
        while ((match = numberedPattern.exec(text)) !== null) {
            const clean = match[1].trim();
            if (clean && clean.length > 10 && clean.length < 150 && !result.keyPoints.includes(clean)) {
                result.keyPoints.push(clean);
            }
        }
        
        // Look for important nursing concepts
        if (result.keyPoints.length === 0) {
            const nursingKeywords = ['important', 'key', 'essential', 'critical', 'significant', 'fundamental', 'crucial', 
                                   'remember', 'note that', 'consider', 'understand'];
            for (const sentence of sentences) {
                const clean = sentence.trim();
                if (clean.length > 20) {
                    const lower = clean.toLowerCase();
                    if (nursingKeywords.some(kw => lower.includes(kw))) {
                        result.keyPoints.push(clean);
                    }
                }
            }
        }
        
        // ===== EXTRACT IMPORTANT TERMS =====
        // Look for capitalized terms (potential nursing concepts)
        const termMatches = text.match(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\b/g) || [];
        const uniqueTerms = [...new Set(termMatches)];
        const filteredTerms = uniqueTerms.filter(term => 
            term.length > 3 && 
            term.length < 40 &&
            !['This', 'That', 'These', 'Those', 'There', 'Their', 'They', 'When', 'What', 'Which', 'Who', 'Whom', 'With'].includes(term) &&
            !result.keyPoints.some(point => point.includes(term))
        );
        result.importantTerms = filteredTerms.slice(0, 6);
        
        // ===== FIND DEFINITIONS FOR TERMS =====
        for (const term of result.importantTerms) {
            for (const sentence of sentences) {
                const clean = sentence.trim();
                if (clean.toLowerCase().includes(term.toLowerCase()) && 
                    (clean.includes('is ') || clean.includes('are ') || clean.includes('means ') || 
                     clean.includes('refers to') || clean.includes('involves') || clean.includes('includes'))) {
                    const defMatch = clean.match(new RegExp(`${term}\\s+(?:is|are|means|refers to|involves|includes|comprises)\\s+(.+?)(?:\\.|\\!|\\?)`, 'i'));
                    if (defMatch) {
                        result.termDefinitions[term] = defMatch[1].trim();
                        break;
                    }
                }
            }
            if (!result.termDefinitions[term]) {
                // Try to find a simpler definition
                for (const sentence of sentences) {
                    if (sentence.toLowerCase().includes(term.toLowerCase()) && sentence.length > 30) {
                        result.termDefinitions[term] = sentence.trim();
                        break;
                    }
                }
            }
            if (!result.termDefinitions[term]) {
                result.termDefinitions[term] = `a key concept in ${result.mainConcept || 'nursing practice'}`;
            }
        }
        
        // ===== GENERATE EXPLANATIONS =====
        for (let i = 0; i < result.keyPoints.length; i++) {
            let explanation = result.keyPoints[i];
            // Simplify
            explanation = explanation.replace(/^[Ii]t\s+is\s+/, '');
            explanation = explanation.replace(/^[Tt]he\s+(?:key|main|important)\s+/, '');
            explanation = explanation.replace(/\s+that\s+/, ' ');
            if (explanation.length > 120) {
                explanation = explanation.substring(0, 120) + '...';
            }
            result.explanations.push(explanation);
        }
        
        // ===== EXTRACT NURSING-SPECIFIC TOPICS =====
        const nursingTerms = ['assessment', 'diagnosis', 'planning', 'implementation', 'evaluation', 
                            'patient', 'care', 'treatment', 'medication', 'surgery', 'recovery',
                            'monitoring', 'vital signs', 'pain', 'infection', 'wound', 'nutrition',
                            'mobility', 'communication', 'safety', 'ethics', 'advocacy'];
        for (const term of nursingTerms) {
            if (text.toLowerCase().includes(term) && !result.importantTerms.includes(term)) {
                result.nursingConcepts.push(term.charAt(0).toUpperCase() + term.slice(1));
            }
        }
        result.nursingConcepts = result.nursingConcepts.slice(0, 5);
        
        // Merge into important terms if needed
        if (result.importantTerms.length < 3) {
            for (const concept of result.nursingConcepts) {
                if (!result.importantTerms.includes(concept) && !result.keyPoints.some(p => p.includes(concept))) {
                    result.importantTerms.push(concept);
                    result.termDefinitions[concept] = `an important concept in ${result.mainConcept || 'nursing practice'}`;
                }
            }
        }
        
        // Ensure we have at least some content
        if (!result.mainConcept && sentences.length > 0) {
            const firstSentence = sentences[0].trim();
            result.mainConcept = firstSentence.substring(0, Math.min(60, firstSentence.length));
            result.mainDefinition = firstSentence;
        }
        
        if (result.keyPoints.length === 0 && sentences.length > 1) {
            for (let i = 0; i < Math.min(4, sentences.length); i++) {
                const clean = sentences[i].trim();
                if (clean.length > 20) {
                    result.keyPoints.push(clean);
                }
            }
        }
        
        return result;
    }
    
    // ============================================================
    // 🎙️ GENERATE NOTEBOOKLM-STYLE PODCAST SCRIPT
    // ============================================================
    
    generatePodcastScript(text, title = '') {
        const lines = [];
        
        // Clean the text
        const cleanText = text.replace(/\s+/g, ' ').trim();
        
        // ===== STEP 1: INTELLIGENTLY EXTRACT CONTENT =====
        const extracted = this.intelligentlyExtractContent(cleanText);
        
        console.log('📊 Extracted content:', {
            mainConcept: extracted.mainConcept,
            mainDefinition: extracted.mainDefinition,
            keyPoints: extracted.keyPoints,
            importantTerms: extracted.importantTerms
        });
        
        // ===== STEP 2: GENERATE PODCAST SCRIPT =====
        
        // INTRO
        lines.push({
            speaker: 'host1',
            text: `Welcome back to the podcast. Today we're exploring "${title || 'this topic'}".`,
            pauseAfter: 0.7
        });
        lines.push({
            speaker: 'host2',
            text: `This is a fascinating topic. Let's dive in and really understand it.`,
            pauseAfter: 0.6
        });
        lines.push({
            speaker: 'host1',
            text: `Absolutely. Let's start with the big picture.`,
            pauseAfter: 0.5
        });
        
        // ===== EXPLAIN MAIN CONCEPT =====
        if (extracted.mainConcept && extracted.mainConcept.length > 5) {
            lines.push({
                speaker: 'host1',
                text: `So, the core idea here is ${extracted.mainConcept}.`,
                pauseAfter: 0.6
            });
            if (extracted.mainDefinition && extracted.mainDefinition.length > 10) {
                // Shorten definition if too long
                let def = extracted.mainDefinition;
                if (def.length > 120) {
                    def = def.substring(0, 120) + '...';
                }
                lines.push({
                    speaker: 'host2',
                    text: `That's right. ${def}`,
                    pauseAfter: 0.6
                });
            } else {
                lines.push({
                    speaker: 'host2',
                    text: `Let me explain what that means in simple terms.`,
                    pauseAfter: 0.5
                });
            }
        }
        
        // ===== EXPLAIN KEY POINTS =====
        if (extracted.keyPoints && extracted.keyPoints.length > 0) {
            lines.push({
                speaker: 'host1',
                text: `Let's break this down into the key things you need to know.`,
                pauseAfter: 0.5
            });
            
            const pointsToExplain = extracted.keyPoints.slice(0, 4);
            for (let i = 0; i < pointsToExplain.length; i++) {
                const point = pointsToExplain[i];
                const speaker = i % 2 === 0 ? 'host2' : 'host1';
                const otherSpeaker = i % 2 === 0 ? 'host1' : 'host2';
                
                // Clean up the point for speaking
                let cleanPoint = point.replace(/^[Ii]t\s+is\s+/, '');
                cleanPoint = cleanPoint.replace(/^[Tt]he\s+(?:key|main|important)\s+/, '');
                if (cleanPoint.length > 120) {
                    cleanPoint = cleanPoint.substring(0, 120) + '...';
                }
                
                lines.push({
                    speaker: speaker,
                    text: `First, ${cleanPoint}`,
                    pauseAfter: 0.5
                });
                
                // Add explanation
                if (extracted.explanations && extracted.explanations[i] && extracted.explanations[i] !== point) {
                    let exp = extracted.explanations[i];
                    if (exp.length > 100) {
                        exp = exp.substring(0, 100) + '...';
                    }
                    lines.push({
                        speaker: otherSpeaker,
                        text: `In other words, ${exp}`,
                        pauseAfter: 0.5
                    });
                }
            }
        }
        
        // ===== EXPLAIN IMPORTANT TERMS =====
        if (extracted.importantTerms && extracted.importantTerms.length > 0) {
            const termsToExplain = extracted.importantTerms.filter(t => t && t.length > 2).slice(0, 3);
            if (termsToExplain.length > 0) {
                lines.push({
                    speaker: 'host1',
                    text: `Now, let's clarify some important terms.`,
                    pauseAfter: 0.5
                });
                
                for (let i = 0; i < termsToExplain.length; i++) {
                    const term = termsToExplain[i];
                    const definition = extracted.termDefinitions[term] || `an important concept in ${title || 'this topic'}`;
                    const speaker = i % 2 === 0 ? 'host2' : 'host1';
                    
                    let cleanDef = definition;
                    if (cleanDef.length > 100) {
                        cleanDef = cleanDef.substring(0, 100) + '...';
                    }
                    
                    lines.push({
                        speaker: speaker,
                        text: `${term} - ${cleanDef}`,
                        pauseAfter: 0.4
                    });
                }
            }
        }
        
        // ===== SUMMARIZE =====
        lines.push({
            speaker: 'host2',
            text: `So, to summarize, we've learned about ${extracted.mainConcept || 'this topic'}.`,
            pauseAfter: 0.6
        });
        
        if (extracted.keyPoints && extracted.keyPoints.length > 0) {
            const summaryPoints = extracted.keyPoints.slice(0, 2).join(' and ');
            let cleanSummary = summaryPoints;
            if (cleanSummary.length > 100) {
                cleanSummary = cleanSummary.substring(0, 100) + '...';
            }
            lines.push({
                speaker: 'host1',
                text: `The main takeaways are ${cleanSummary.toLowerCase()}.`,
                pauseAfter: 0.6
            });
        }
        
        // OUTRO
        lines.push({
            speaker: 'host2',
            text: `I hope this explanation helped you understand ${title || 'this topic'} better.`,
            pauseAfter: 0.5
        });
        lines.push({
            speaker: 'host1',
            text: `Thanks for listening! If you found this helpful, check out more resources.`,
            pauseAfter: 0.4
        });
        lines.push({
            speaker: 'host2',
            text: `Until next time, keep learning and stay curious!`,
            pauseAfter: 0.0
        });
        
        return lines;
    }
    
    // ============================================================
    // 🤖 SECURE AI PODCAST SCRIPT GENERATION
    // ============================================================

    async createAIPodcastScript(sourceText, resource = {}) {
        const db = this.getSupabaseClient();
        if (!db || !db.functions || typeof db.functions.invoke !== 'function') {
            throw new Error('Supabase Functions client is unavailable. Check that the student portal Supabase client is initialized.');
        }

        const text = String(sourceText || '').replace(/\s+/g, ' ').trim();
        if (text.length < 80) {
            throw new Error('Not enough readable document text was extracted for the AI podcast.');
        }

        const requestId = ++this.aiPodcastRequestId;
        const payload = {
            resource_id: resource.id ?? null,
            title: resource.title || 'NCHSM Learning Resource',
            course_name: resource.course_name || '',
            resource_type: resource.resource_type || 'material',
            program_type: resource.program_type || this.userProgramCode || 'KRCHN',
            block: resource.block || this.userBlock || '',
            term: resource.term || this.userTerm || '',
            audience: 'NCHSM nursing student',
            speakers: [
                { speaker: 'host1', role: 'male educational host' },
                { speaker: 'host2', role: 'female educational co-host' }
            ],
            source_text: text.slice(0, 120000),
            instructions: 'Create a natural two-host educational podcast from the supplied source only. Explain and discuss the material rather than reading it word-for-word. Do not invent facts, references, statistics, clinical guidance, or exam points not supported by the source. Return valid JSON with title and dialogue. Each dialogue item must contain speaker, text, and optional pauseAfter.'
        };

        console.log('🤖 Requesting AI podcast from Supabase Edge Function:', {
            function: this.AI_PODCAST_FUNCTION,
            resourceId: resource.id,
            sourceCharacters: text.length
        });

        const { data, error } = await db.functions.invoke(this.AI_PODCAST_FUNCTION, {
            body: payload
        });

        if (requestId !== this.aiPodcastRequestId) {
            throw new Error('Podcast request was superseded by a newer request.');
        }

        if (error) {
            console.error('❌ Student podcast Edge Function error:', error);
            const detail = error?.context?.message || error?.message || String(error);
            throw new Error(`AI podcast service error: ${detail}`);
        }

        if (!data || data.success === false) {
            throw new Error(data?.error || 'The AI podcast service returned no usable response.');
        }

        let dialogue = data.dialogue || data.lines || data.script;
        if (typeof dialogue === 'string') {
            try {
                const parsed = JSON.parse(dialogue);
                dialogue = parsed.dialogue || parsed.lines || parsed.script || parsed;
            } catch (_) {
                dialogue = dialogue
                    .split(/\n+/)
                    .map((line, i) => ({
                        speaker: i % 2 === 0 ? 'host1' : 'host2',
                        text: line.replace(/^\s*(host1|host2|host|co-host|speaker\s*\d*)\s*[:\-]\s*/i, '').trim(),
                        pauseAfter: 0.45
                    }))
                    .filter(x => x.text);
            }
        }

        if (!Array.isArray(dialogue)) {
            throw new Error('AI returned an invalid podcast dialogue format.');
        }

        const normalized = dialogue.map((line, index) => {
            const rawSpeaker = String(line?.speaker || line?.role || '').toLowerCase();
            const speaker = /host2|female|co-host|cohost|speaker\s*2/.test(rawSpeaker) ? 'host2' : 'host1';
            const text = String(line?.text || line?.content || '').replace(/\s+/g, ' ').trim();
            const pause = Number(line?.pauseAfter);
            return {
                speaker,
                text,
                pauseAfter: Number.isFinite(pause) ? Math.max(0, Math.min(pause, 3)) : 0.45
            };
        }).filter(line => line.text.length > 0);

        if (normalized.length < 2) {
            throw new Error('AI returned too little dialogue to create a podcast.');
        }

        console.log('✅ AI podcast generated:', {
            title: data.title || resource.title,
            lines: normalized.length,
            model: data.model || 'configured model'
        });

        return normalized;
    }

    // ============================================================
    // 🎙️ PLAY NOTEBOOKLM-STYLE PODCAST
    // ============================================================
    
    async playPodcastDialogue(lines) {
        if (!lines || lines.length === 0) {
            this.showToast('No dialogue to play', 'warning');
            return;
        }
        
        window.speechSynthesis.cancel();
        await this.initAudioWithVoices();
        
        this.maleVoice = this.getMaleVoice();
        this.femaleVoice = this.getFemaleVoice();
        
        if (!this.maleVoice || !this.femaleVoice) {
            this.showToast('Using best available voices', 'info');
        }
        
        this.dialogueLines = lines;
        this.currentDialogueIndex = 0;
        this.isPlaying = true;
        this.isAudioPaused = false;
        this.updateAudioUI('playing');
        this.startWaveformAnimation();
        this.updateDialogueProgress();
        
        if (this.audioStatus) {
            this.audioStatus.textContent = `🎙️ Podcast - 0/${lines.length}`;
        }
        
        this.playDialogueLine();
    }
    
    playDialogueLine() {
        if (this.currentDialogueIndex >= this.dialogueLines.length) {
            this.isPlaying = false;
            this.updateAudioUI('stopped');
            this.stopWaveformAnimation();
            this.resetAudioProgress();
            if (this.audioStatus) {
                this.audioStatus.textContent = '✅ Podcast complete!';
            }
            this.showToast('✅ Podcast complete!', 'success');
            return;
        }
        
        const line = this.dialogueLines[this.currentDialogueIndex];
        const isMale = line.speaker === 'host1';
        const voice = isMale ? this.maleVoice : this.femaleVoice;
        const speakerLabel = isMale ? '🎙️ Host' : '🎙️ Co-host';
        const total = this.dialogueLines.length;
        const current = this.currentDialogueIndex + 1;
        
        if (this.audioStatus) {
            this.audioStatus.textContent = `${speakerLabel} ${current}/${total}`;
        }
        if (this.audioSpeakerIndicator) {
            this.audioSpeakerIndicator.textContent = isMale ? '👨 Host explaining...' : '👩 Co-host explaining...';
            this.audioSpeakerIndicator.style.color = isMale ? '#4a90d9' : '#e84393';
        }
        
        this.updateDialogueProgress();
        
        const utterance = new SpeechSynthesisUtterance(line.text);
        if (voice) utterance.voice = voice;
        utterance.rate = this.audioDialogueSpeed;
        utterance.pitch = isMale ? 0.9 : 1.1;
        utterance.volume = 1;
        
        this.audioSynth = utterance;
        
        utterance.onstart = () => {
            this.isPlaying = true;
            this.updateAudioUI('playing');
        };
        
        utterance.onend = () => {
            this.currentDialogueIndex++;
            const pause = line.pauseAfter || 0.4;
            setTimeout(() => {
                if (!this.isAudioPaused) {
                    this.playDialogueLine();
                }
            }, pause * 1000);
        };
        
        utterance.onerror = (e) => {
            console.warn('Dialogue line error:', e);
            this.currentDialogueIndex++;
            setTimeout(() => {
                if (!this.isAudioPaused) {
                    this.playDialogueLine();
                }
            }, 500);
        };
        
        window.speechSynthesis.speak(utterance);
    }
    
    updateDialogueProgress() {
        if (this.dialogueLines.length === 0) return;
        const progress = (this.currentDialogueIndex / this.dialogueLines.length) * 100;
        if (this.audioProgressFill) {
            this.audioProgressFill.style.width = Math.min(progress, 100) + '%';
        }
    }
    
    resumeAudio() {
        if (this.isAudioPaused) {
            this.isAudioPaused = false;
            window.speechSynthesis.resume();
            this.isPlaying = true;
            this.updateAudioUI('playing');
            this.startWaveformAnimation();
            return;
        }
        if (!this.isPlaying && this.dialogueLines.length > 0) {
            this.currentDialogueIndex = Math.min(this.currentDialogueIndex, this.dialogueLines.length - 1);
            this.playDialogueLine();
        }
    }
    
    pauseAudio() {
        if (this.isPlaying) {
            window.speechSynthesis.pause();
            this.isPlaying = false;
            this.isAudioPaused = true;
            this.updateAudioUI('paused');
            this.stopWaveformAnimation();
            if (this.audioSpeakerIndicator) {
                this.audioSpeakerIndicator.textContent = '⏸️ Paused';
            }
        }
    }
    
    stopAudio() {
        if (this.storedPodcastAudio) {
            try {
                this.storedPodcastAudio.pause();
                this.storedPodcastAudio.currentTime = 0;
            } catch (_) {}

            this.isPlaying = false;
            this.isAudioPaused = false;
            this.updateAudioUI('stopped');
            this.stopWaveformAnimation();

            if (this.audioProgressFill) {
                this.audioProgressFill.style.width = '0%';
            }
            if (this.audioCurrentTime) {
                this.audioCurrentTime.textContent = '0:00';
            }
            if (this.audioStatus) {
                this.audioStatus.textContent = 'Podcast stopped';
            }
            return;
        }

        window.speechSynthesis.cancel();

        if (this.audioSynth) {
            this.audioSynth = null;
        }

        this.isPlaying = false;
        this.isAudioPaused = false;
        this.currentDialogueIndex = 0;

        if (this.audioProgressInterval) {
            clearInterval(this.audioProgressInterval);
            this.audioProgressInterval = null;
        }

        this.updateAudioUI('stopped');
        this.stopWaveformAnimation();
        this.resetAudioProgress();
    }

    resetAudioProgress() {
        if (this.audioProgressInterval) {
            clearInterval(this.audioProgressInterval);
            this.audioProgressInterval = null;
        }
        if (this.audioProgressFill) {
            this.audioProgressFill.style.width = '0%';
        }
        if (this.audioCurrentTime) {
            this.audioCurrentTime.textContent = '0:00';
        }
        if (this.audioStatus) {
            this.audioStatus.textContent = '🎧 Ready';
        }
    }
    
    updateAudioUI(state) {
        if (!this.audioPlayBtn || !this.audioPauseBtn) return;
        
        if (state === 'playing') {
            this.audioPlayBtn.style.display = 'none';
            this.audioPauseBtn.style.display = 'flex';
            if (this.audioContainer) {
                this.audioContainer.classList.add('audio-playing');
                this.audioContainer.classList.remove('audio-paused');
            }
        } else if (state === 'paused') {
            this.audioPlayBtn.style.display = 'flex';
            this.audioPauseBtn.style.display = 'none';
            if (this.audioStatus) this.audioStatus.textContent = '⏸️ Paused';
            if (this.audioContainer) {
                this.audioContainer.classList.add('audio-paused');
                this.audioContainer.classList.remove('audio-playing');
            }
        } else {
            this.audioPlayBtn.style.display = 'flex';
            this.audioPauseBtn.style.display = 'none';
            if (this.audioContainer) {
                this.audioContainer.classList.remove('audio-playing', 'audio-paused');
            }
        }
    }
    
    closeAudioPlayer() {
        this.stopAudio();
        if (this.audioContainer) {
            this.audioContainer.style.display = 'none';
        }
    }
    
    showAudioPlayer(text, title) {
        if (!this.audioContainer) return;
        
        this.currentAudioText = text || '';
        if (this.audioTitle) {
            this.audioTitle.textContent = `🎙️ ${title || 'Podcast'}`;
        }
        if (this.audioStatus) this.audioStatus.textContent = '🎙️ Generating podcast...';
        
        const wordCount = text.split(/\s+/).length;
        if (this.audioWordCount) {
            this.audioWordCount.textContent = wordCount + ' words';
        }
        
        this.audioContainer.style.display = 'block';
        this.audioContainer.classList.remove('audio-hidden');
        this.audioContainer.classList.add('audio-podcast-mode');
        
        if (this.audioCurrentTime) this.audioCurrentTime.textContent = '0:00';
        if (this.audioProgressFill) this.audioProgressFill.style.width = '0%';
        if (this.audioDuration) {
            const estimatedDuration = wordCount * 0.15;
            const minutes = Math.floor(estimatedDuration / 60);
            const seconds = Math.floor(estimatedDuration % 60);
            this.audioDuration.textContent = `${minutes}:${seconds.toString().padStart(2, '0')}`;
        }
    }
    
    // ============================================================
    // 🎙️ WAVEFORM VISUALIZATION
    // ============================================================
    
    initWaveformCanvas() {
        if (!this.audioWave) return;
        this.audioWave.innerHTML = '';
        this.audioWaveCanvas = document.createElement('canvas');
        this.audioWaveCanvas.style.width = '100%';
        this.audioWaveCanvas.style.height = '100%';
        this.audioWaveCanvas.style.display = 'block';
        this.audioWaveCanvas.style.borderRadius = '4px';
        this.audioWave.appendChild(this.audioWaveCanvas);
        this.resizeWaveCanvas();
    }
    
    resizeWaveCanvas() {
        if (!this.audioWaveCanvas) return;
        const rect = this.audioWave.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        this.audioWaveCanvas.width = (rect.width || 300) * dpr;
        this.audioWaveCanvas.height = (rect.height || 40) * dpr;
        this.audioWaveCanvas.style.width = (rect.width || 300) + 'px';
        this.audioWaveCanvas.style.height = (rect.height || 40) + 'px';
        this.audioWaveCtx = this.audioWaveCanvas.getContext('2d');
        this.audioWaveCtx.scale(dpr, dpr);
    }
    
    startWaveformAnimation() {
        if (this.waveAnimationId) return;
        this.resizeWaveCanvas();
        this.animateWaveform();
    }
    
    animateWaveform() {
        const canvas = this.audioWaveCanvas;
        const ctx = this.audioWaveCtx;
        if (!canvas || !ctx) return;
        
        const width = canvas.width / (window.devicePixelRatio || 1);
        const height = canvas.height / (window.devicePixelRatio || 1);
        ctx.clearRect(0, 0, width, height);
        
        const barCount = Math.floor(width / 5);
        const barWidth = Math.max(2, width / barCount - 1);
        const time = Date.now() / 400;
        
        for (let i = 0; i < barCount; i++) {
            const seed = (i / barCount) * Math.PI * 6;
            const heightFactor = 0.2 + 0.8 * Math.abs(Math.sin(seed + time + Math.sin(i * 0.3 + time * 0.7)));
            const barHeight = height * 0.1 + height * 0.7 * heightFactor;
            const x = i * (barWidth + 1);
            const y = (height - barHeight) / 2;
            const hue = 220 + 30 * heightFactor;
            const lightness = 50 + 30 * heightFactor;
            ctx.fillStyle = `hsl(${hue}, 80%, ${lightness}%)`;
            ctx.fillRect(x, y, barWidth, barHeight);
        }
        
        this.waveAnimationId = requestAnimationFrame(() => this.animateWaveform());
    }
    
    stopWaveformAnimation() {
        if (this.waveAnimationId) {
            cancelAnimationFrame(this.waveAnimationId);
            this.waveAnimationId = null;
        }
        if (this.audioWaveCanvas && this.audioWaveCtx) {
            const width = this.audioWaveCanvas.width / (window.devicePixelRatio || 1);
            const height = this.audioWaveCanvas.height / (window.devicePixelRatio || 1);
            this.audioWaveCtx.clearRect(0, 0, width, height);
        }
    }
    
    // ============================================================
    // 📄 READ ALOUD - NOTEBOOKLM STYLE PODCAST
    // ============================================================
    
    async readAloud(resourceId) {
        const resource = this.allResources.find(r => r.id == resourceId);

        if (!resource) {
            this.showToast('Resource not found', 'error');
            return;
        }

        // ========================================================
        // PRE-RECORDED PODCAST FIRST
        // If the administrator uploaded podcast_url, play it
        // directly instead of generating an AI podcast.
        // ========================================================
        const storedPodcastUrl = String(
            resource.podcast_url ||
            resource.podcastUrl ||
            ''
        ).trim();

        if (storedPodcastUrl) {
            await this.playStoredPodcast(resource, storedPodcastUrl);
            return;
        }

        // No prerecorded audio: retain the existing AI/local
        // podcast generation as a fallback.
        this.showToast('🎙️ No prerecorded audio found. Preparing podcast...', 'info');

        try {
            let fullText = '';
            const fileType = this.getFileType(resource.file_path || resource.file_name || resource.file_url || resource.file_type);

            fullText = `${resource.title}. `;

            if (resource.resource_type === 'pastpaper') {
                fullText += `This is a past paper for ${resource.course_name || 'nursing'}. `;
                if (resource.exam_type) {
                    fullText += `It covers ${this.getExamTypeLabel(resource.exam_type)} type questions. `;
                }
            }

            if (resource.description && resource.description.length > 10) {
                fullText += resource.description + ' ';
            }

            if (resource.file_url && fileType === 'pdf') {
                try {
                    const extractedText = await this.extractFullPDFText(resource.file_url);
                    if (extractedText && extractedText.length > 100) {
                        fullText += extractedText;
                        this.showToast('✅ PDF content extracted for podcast', 'success');
                    }
                } catch (e) {
                    console.warn('Could not extract PDF text:', e);
                }
            }

            if (!fullText || fullText.length < 50) {
                fullText = this.generateResourceDescription(resource);
            }

            fullText = fullText.replace(/\s+/g, ' ').trim();

            let podcastScript;

            try {
                podcastScript = await this.createAIPodcastScript(fullText, resource);
                this.showToast('🤖 AI podcast generated from the resource', 'success');
            } catch (aiError) {
                console.error('AI podcast generation failed:', aiError);
                this.showToast('⚠️ AI podcast unavailable. Using local podcast fallback.', 'warning');
                podcastScript = this.generatePodcastScript(fullText, resource.title);
            }

            this.showAudioPlayer(fullText, `📚 ${resource.title}`);
            await this.playPodcastDialogue(podcastScript);

        } catch (error) {
            console.error('Podcast error:', error);
            this.showToast('Failed to generate podcast: ' + error.message, 'error');
        }
    }

    // ============================================================
    // 🎧 PLAY ADMIN-UPLOADED PRE-RECORDED PODCAST
    // ============================================================
    async playStoredPodcast(resource, podcastUrl) {
        try {
            this.stopAudio();

            if (this.storedPodcastAudio) {
                try {
                    this.storedPodcastAudio.pause();
                    this.storedPodcastAudio.removeAttribute('src');
                    this.storedPodcastAudio.load();
                } catch (_) {}
            }

            const audio = new Audio();
            audio.preload = 'metadata';
            audio.src = podcastUrl;
            audio.playbackRate = parseFloat(this.audioSpeed?.value || '1') || 1;

            this.storedPodcastAudio = audio;
            this.currentPodcastResource = resource;
            this.currentPodcastUrl = podcastUrl;
            this.isPlaying = false;
            this.isAudioPaused = false;

            this.showAudioPlayer(
                '',
                `🎙️ ${resource.title || 'Podcast'}`
            );

            if (this.audioWordCount) {
                this.audioWordCount.textContent = 'Pre-recorded audio';
            }

            if (this.audioStatus) {
                this.audioStatus.textContent = 'Loading podcast…';
            }

            if (this.audioSpeakerIndicator) {
                this.audioSpeakerIndicator.textContent = '🎧 Pre-recorded lesson';
                this.audioSpeakerIndicator.style.color = '#7c3aed';
            }

            const formatTime = (seconds) => {
                if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
                const mins = Math.floor(seconds / 60);
                const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
                return `${mins}:${secs}`;
            };

            const updateProgress = () => {
                if (!audio || !audio.duration || !Number.isFinite(audio.duration)) return;

                const pct = Math.min(
                    100,
                    Math.max(0, (audio.currentTime / audio.duration) * 100)
                );

                if (this.audioProgressFill) {
                    this.audioProgressFill.style.width = `${pct}%`;
                }

                if (this.audioCurrentTime) {
                    this.audioCurrentTime.textContent = formatTime(audio.currentTime);
                }

                if (this.audioDuration) {
                    this.audioDuration.textContent = formatTime(audio.duration);
                }
            };

            audio.addEventListener('loadedmetadata', () => {
                updateProgress();
                if (this.audioStatus) {
                    this.audioStatus.textContent = 'Ready to play';
                }
            });

            audio.addEventListener('timeupdate', () => {
                updateProgress();
                const second = Math.floor(audio.currentTime || 0);
                if (second - lastTrackedAudioSecond >= 30) {
                    lastTrackedAudioSecond = second;
                    void this.trackResourceActivity(resource, 'audio_progress', second, audio.duration);
                }
            });

            let lastTrackedAudioSecond = -30;
            audio.addEventListener('play', () => {
                void this.trackResourceActivity(resource, 'audio_play', audio.currentTime, audio.duration);
                this.isPlaying = true;
                this.isAudioPaused = false;
                this.updateAudioUI('playing');
                this.startWaveformAnimation();

                if (this.audioStatus) {
                    this.audioStatus.textContent = '▶️ Playing pre-recorded podcast';
                }
            });

            audio.addEventListener('pause', () => {
                if (!audio.ended) {
                    this.isPlaying = false;
                    this.isAudioPaused = true;
                    this.updateAudioUI('paused');
                    this.stopWaveformAnimation();

                    if (this.audioStatus) {
                        this.audioStatus.textContent = '⏸️ Podcast paused';
                    }
                }
            });

            audio.addEventListener('ended', () => {
                void this.trackResourceActivity(resource, 'audio_complete', audio.duration, audio.duration);
                this.isPlaying = false;
                this.isAudioPaused = false;
                this.updateAudioUI('stopped');
                this.stopWaveformAnimation();

                if (this.audioProgressFill) {
                    this.audioProgressFill.style.width = '100%';
                }

                if (this.audioCurrentTime && audio.duration) {
                    this.audioCurrentTime.textContent = formatTime(audio.duration);
                }

                if (this.audioStatus) {
                    this.audioStatus.textContent = '✅ Podcast complete';
                }
            });

            audio.addEventListener('error', (event) => {
                console.error('❌ Pre-recorded podcast audio error:', event, audio.error);
                this.isPlaying = false;
                this.isAudioPaused = false;
                this.stopWaveformAnimation();
                this.updateAudioUI('stopped');

                if (this.audioStatus) {
                    this.audioStatus.textContent = '❌ Audio could not be loaded';
                }

                this.showToast(
                    'Unable to play the uploaded podcast. Check the Supabase Storage URL/bucket permissions.',
                    'error'
                );
            });

            // Try to play immediately after loading.
            await audio.play();

        } catch (error) {
            console.error('❌ Could not play prerecorded podcast:', error);

            if (this.audioStatus) {
                this.audioStatus.textContent = '❌ Playback failed';
            }

            this.showToast(
                'Could not start the prerecorded podcast: ' + (error?.message || error),
                'error'
            );
        }
    }

    playFallbackAudio() {
        if (!this.currentAudioText) {
            this.showToast('No text to read', 'warning');
            return;
        }
        
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(this.currentAudioText);
        utterance.rate = parseFloat(this.audioSpeed?.value || 0.95);
        utterance.pitch = 1;
        utterance.volume = 1;
        
        const voices = window.speechSynthesis.getVoices();
        const preferredVoice = voices.find(v => v.lang.startsWith('en'));
        if (preferredVoice) utterance.voice = preferredVoice;
        
        utterance.onstart = () => {
            this.isPlaying = true;
            this.updateAudioUI('playing');
            this.startWaveformAnimation();
        };
        
        utterance.onend = () => {
            this.isPlaying = false;
            this.updateAudioUI('stopped');
            this.stopWaveformAnimation();
            this.resetAudioProgress();
        };
        
        utterance.onerror = (e) => {
            console.error('Speech error:', e);
            this.isPlaying = false;
            this.updateAudioUI('stopped');
            this.stopWaveformAnimation();
        };
        
        this.audioSynth = utterance;
        window.speechSynthesis.speak(utterance);
    }
    
    // ============================================================
    // 📄 EXTRACT FULL PDF TEXT
    // ============================================================
    
    async extractFullPDFText(pdfUrl) {
        try {
            await this.initializePDFJS();
            if (!this.pdfjsLib) return '';
            
            const loadingTask = this.pdfjsLib.getDocument({
                url: pdfUrl,
                cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/',
                cMapPacked: true,
                verbosity: 0
            });
            
            const pdf = await loadingTask.promise;
            let fullText = '';
            const totalPages = pdf.numPages;
            const maxPages = Math.min(totalPages, 20);
            
            for (let i = 1; i <= maxPages; i++) {
                try {
                    const page = await pdf.getPage(i);
                    const textContent = await page.getTextContent();
                    const pageText = textContent.items.map(item => item.str).join(' ').trim();
                    if (pageText) {
                        fullText += pageText + '\n\n';
                    }
                } catch (pageError) {
                    console.warn(`Could not extract page ${i}:`, pageError);
                }
            }
            
            pdf.destroy();
            return fullText.trim();
            
        } catch (error) {
            console.error('PDF extraction error:', error);
            throw error;
        }
    }
    
    async extractTextFileContent(url) {
        try {
            const response = await fetch(url);
            if (!response.ok) throw new Error('Failed to fetch file');
            const text = await response.text();
            return text.trim();
        } catch (error) {
            console.error('Text extraction error:', error);
            return '';
        }
    }
    
    // ============================================================
    // 📝 GENERATE RESOURCE DESCRIPTION
    // ============================================================
    
    generateResourceDescription(resource) {
        let text = `Resource: ${resource.title}. `;
        if (resource.course_name) text += `Course: ${resource.course_name}. `;
        if (resource.resource_type === 'pastpaper') {
            text += `This is a past paper. `;
            if (resource.exam_type) text += `Exam type: ${this.getExamTypeLabel(resource.exam_type)}. `;
            if (resource.year) text += `Year: ${resource.year}. `;
        } else {
            text += `This is a learning resource. `;
        }
        if (resource.block || resource.term) {
            const blockOrTerm = resource.block || resource.term;
            const isTVET = this.TVET_PROGRAMS.includes(resource.program_type || '');
            const label = isTVET ? 'Term' : 'Block';
            text += `${label}: ${blockOrTerm}. `;
        }
        text += resource.description || `This resource is available for students to study and review.`;
        return text;
    }
    
    getResourceUrl(filePath) {
        if (!filePath) return '';
        if (filePath.startsWith('http://') || filePath.startsWith('https://')) {
            return filePath;
        }
        const supabaseUrl = window.APP_CONFIG?.SUPABASE_URL || 'https://irahplkvocaakjxuisto.supabase.co';
        return `${supabaseUrl}/storage/v1/object/public/resources/${filePath}`;
    }
    
    // ============================================================
    // 📄 OPEN RESOURCE
    // ============================================================
    
    async trackResourceActivity(resource, eventType, progressSeconds = null, durationSeconds = null) {
        try {
            if (!resource || !['view','reader_open','audio_play','audio_progress','audio_complete'].includes(eventType)) return;
            const supabase = this.getSupabaseClient();
            if (!supabase) return;
            if (!this.activityUserId) {
                const { data, error } = await supabase.auth.getUser();
                if (error || !data?.user?.id) return;
                this.activityUserId = data.user.id;
            }
            const profile = this.userProfile || window.currentUserProfile || {};
            const institutionId = String(window.CURRENT_INSTITUTION_ID || profile.institution_id || window.currentInstitutionId || '').trim();
            if (!institutionId || String(resource.institution_id || '') !== institutionId) return;
            const payload = {
                institution_id: institutionId,
                resource_id: Number(resource.id),
                student_user_id: this.activityUserId,
                student_profile_id: profile.id || null,
                student_name: profile.full_name || profile.name || null,
                admission_number: profile.admission_number || profile.student_id || null,
                event_type: eventType,
                progress_seconds: Number.isFinite(Number(progressSeconds)) ? Math.max(0, Math.floor(Number(progressSeconds))) : null,
                duration_seconds: Number.isFinite(Number(durationSeconds)) ? Math.max(0, Math.floor(Number(durationSeconds))) : null
            };
            const { error } = await supabase.from('student_resource_activity').insert(payload);
            if (error) console.warn('[Student Resources] Activity event was not recorded:', error.message);
        } catch (error) {
            console.warn('[Student Resources] Activity tracking unavailable:', error);
        }
    },

    async openResource(resourceId) {
        const resource = this.allResources.find(r => r.id == resourceId);
        if (!resource) {
            this.showToast('Resource not found', 'error');
            return;
        }
        
        this.currentResource = resource;
        void this.trackResourceActivity(resource, 'view');
        const fileType = this.getFileType(resource.file_path || resource.file_name || resource.file_url || resource.file_type);
        
        if (window.innerWidth < 768) {
            // MOBILE: keep documents inside the portal.
            // PPT/PPTX and DOC/DOCX must NOT be sent to the phone's
            // native download/open handler.
            if (fileType === 'pdf') {
                await this.openPDFInModal(resource);
            } else if (['ppt', 'pptx', 'doc', 'docx'].includes(fileType)) {
                this.openOfficeDocumentInModal(resource);
            } else if (fileType === 'image' || fileType === 'video') {
                this.openMobileReader(resource);
            } else {
                this.openUnsupportedResourceInModal(resource);
            }
            return;
        }
        
        if (fileType === 'pdf') {
            await this.openPDFInModal(resource);
        } else if (fileType === 'image') {
            this.openImageInModal(resource);
        } else if (fileType === 'video') {
            this.openVideoInModal(resource);
        } else if (['ppt','pptx','doc','docx'].includes(fileType)) {
            this.openOfficeDocumentInModal(resource);
        } else {
            this.openUnsupportedResourceInModal(resource);
        }
    }
    
    viewPastPaper(resourceId) {
        this.openResource(resourceId);
    }
    
    // ============================================================
    // 🤖 AI SUMMARY
    // ============================================================
    
    setupSummaryEvents() {
        if (this.closeSummaryBtn) {
            this.closeSummaryBtn.addEventListener('click', () => {
                this.closeSummaryModal();
            });
        }
        if (this.summaryModal) {
            this.summaryModal.addEventListener('click', (e) => {
                if (e.target === this.summaryModal) {
                    this.closeSummaryModal();
                }
            });
        }
    }
    
    async generateSummary(resourceId) {
        const resource = this.allResources.find(r => r.id == resourceId);
        if (!resource) {
            this.showToast('Resource not found', 'error');
            return;
        }
        
        if (!this.summaryModal) return;
        
        this.currentResource = resource;
        this.summaryModal.style.display = 'flex';
        
        if (this.summaryTitle) {
            this.summaryTitle.textContent = resource.title || 'Resource';
        }
        
        if (this.summaryLoading) this.summaryLoading.style.display = 'flex';
        if (this.summaryContent) this.summaryContent.style.display = 'none';
        if (this.summaryActions) this.summaryActions.style.display = 'none';
        
        try {
            let content = '';
            if (resource.description) content = resource.description;
            
            if (resource.file_path && resource.file_url) {
                const fileType = this.getFileType(resource.file_path);
                if (fileType === 'pdf') {
                    try {
                        content = await this.extractPDFText(resource.file_url);
                    } catch (e) {
                        console.warn('Could not extract PDF text:', e);
                    }
                }
            }
            
            if (!content || content.length < 50) {
                content = `Resource: ${resource.title || 'Untitled'}\n`;
                content += `Course: ${resource.course_name || 'General'}\n`;
                content += `Type: ${resource.resource_type || 'Material'}\n`;
                content += `Block/Term: ${resource.block || resource.term || 'General'}\n`;
                if (resource.description) content += `\nDescription: ${resource.description}`;
            }
            
            const summary = this.generateSimpleSummary(content);
            
            if (this.summaryLoading) this.summaryLoading.style.display = 'none';
            if (this.summaryContent) {
                this.summaryContent.style.display = 'block';
                this.summaryContent.innerHTML = summary;
            }
            if (this.summaryActions) this.summaryActions.style.display = 'flex';
            
        } catch (error) {
            console.error('Summary error:', error);
            if (this.summaryLoading) this.summaryLoading.style.display = 'none';
            if (this.summaryContent) {
                this.summaryContent.style.display = 'block';
                this.summaryContent.innerHTML = `
                    <div style="color:#ef4444;text-align:center;padding:20px;">
                        <i class="fas fa-exclamation-triangle" style="font-size:32px;display:block;margin-bottom:12px;"></i>
                        <p>Unable to generate summary: ${error.message}</p>
                    </div>
                `;
            }
        }
    }
    
    generateSimpleSummary(text) {
        if (!text || text.length < 10) return '<p>No content available to summarize.</p>';
        let cleanText = text.replace(/\s+/g, ' ').trim();
        if (cleanText.length < 200) return `<p>${this.escapeHtml(cleanText)}</p>`;
        const sentences = cleanText.match(/[^.!?]+[.!?]+/g) || [cleanText];
        let summary = sentences.slice(0, 5).join(' ');
        if (summary.length > 500) summary = summary.substring(0, 500) + '...';
        let html = `<p>${this.escapeHtml(summary)}</p>`;
        if (text.includes('•') || text.includes('-') || text.includes('*')) {
            const bulletItems = text.split(/[•\-*]\s*/).slice(1, 6);
            if (bulletItems.length > 0) {
                html += '<h4 style="color:#FDB913;margin-top:16px;">Key Points:</h4><ul style="list-style:disc;padding-left:20px;color:#e2e8f0;">';
                bulletItems.forEach(item => {
                    if (item.trim()) {
                        html += `<li>${this.escapeHtml(item.trim().substring(0, 100))}</li>`;
                    }
                });
                html += '</ul>';
            }
        }
        const wordCount = cleanText.split(/\s+/).length;
        html += `<p style="color:#64748b;font-size:12px;margin-top:12px;">📄 ${wordCount} words in original document</p>`;
        return html;
    }
    
    async extractPDFText(pdfUrl) {
        try {
            await this.initializePDFJS();
            if (!this.pdfjsLib) return '';
            
            const loadingTask = this.pdfjsLib.getDocument({
                url: pdfUrl,
                cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/',
                cMapPacked: true,
                verbosity: 0
            });
            
            const pdf = await loadingTask.promise;
            let fullText = '';
            const maxPages = Math.min(pdf.numPages, 5);
            
            for (let i = 1; i <= maxPages; i++) {
                const page = await pdf.getPage(i);
                const textContent = await page.getTextContent();
                const pageText = textContent.items.map(item => item.str).join(' ');
                fullText += pageText + '\n';
            }
            
            pdf.destroy();
            return fullText.trim();
            
        } catch (error) {
            console.warn('PDF text extraction error:', error);
            return '';
        }
    }
    
    closeSummaryModal() {
        if (this.summaryModal) {
            this.summaryModal.style.display = 'none';
        }
        if (this.summaryContent) {
            this.summaryContent.innerHTML = '';
        }
        this.currentResource = null;
        this.stopAudio();
    }
    
    playSummaryAudio() {
        if (!this.summaryContent) return;
        const text = this.summaryContent.textContent || '';
        if (text) {
            this.showAudioPlayer(text, 'AI Summary');
            this.readAloud(this.currentResource?.id);
        }
    }
    
    copySummary() {
        if (!this.summaryContent) return;
        const text = this.summaryContent.textContent || '';
        if (text) {
            navigator.clipboard.writeText(text).then(() => {
                this.showToast('Summary copied to clipboard!', 'success');
            }).catch(() => {
                const textarea = document.createElement('textarea');
                textarea.value = text;
                document.body.appendChild(textarea);
                textarea.select();
                document.execCommand('copy');
                document.body.removeChild(textarea);
                this.showToast('Summary copied to clipboard!', 'success');
            });
        }
    }
    
    // ============================================================
    // PROGRAM DETECTION
    // ============================================================
    detectUserProgram() {
        const profile = window.currentUserProfile || window.db?.currentUserProfile ||
            window.userProfile || window.profileModule?.userProfile || this.userProfile || null;

        if (!profile) return null;

        this.userProfile = profile;
        this.userId = profile.user_id || profile.id || null;

        const rawProgram = String(
            profile.program || profile.program_code || profile.program_type || profile.course || ''
        ).trim();
        const normalized = rawProgram.toUpperCase();
        const isNursing = ['NURSING', 'NURSING DEPARTMENT', 'SCHOOL OF NURSING', 'KRCHN',
            'KRCHN NURSING', 'KENYA REGISTERED COMMUNITY HEALTH NURSING'].includes(normalized);

        this.userProgramCode = isNursing ? 'KRCHN' : normalized;
        this.isTVETStudent = this.TVET_PROGRAMS.includes(this.userProgramCode) ||
            String(profile.program_type || '').toUpperCase() === 'TVET';
        this.userProgram = this.isTVETStudent ? 'tvet' : (isNursing ? 'krchn' : 'institutional');
        this.userProgramDisplay = profile.program_name ||
            window.PROGRAM_DISPLAY_NAMES?.[this.userProgramCode] ||
            (isNursing ? 'KRCHN Nursing' : (rawProgram || 'Your Programme'));

        this.userIntakeYear = profile.intake_year || profile.year_of_intake || profile.intake || null;
        this.academicStructure = window.currentAcademicStructure || this.academicStructure || null;
        this.academicPeriodType = this.academicStructure?.type || (this.isTVETStudent ? 'Term' : 'Block');
        this.userBlock = this.getStudentAcademicPeriod(profile);
        this.userTerm = this.academicPeriodType === 'Term' ? this.userBlock : null;

        this.updateUIForProgram();
        this.updateBlockFilterOptions();
        this.updateBlockDisplay();
        return this.userProgramCode;
    }

    getStudentAcademicPeriod(profile = this.userProfile || {}) {
        const type = this.academicStructure?.type || this.academicPeriodType || 'Block';
        const value = type === 'Semester'
            ? (profile.current_semester ?? profile.semester ?? profile.current_block ?? profile.block)
            : type === 'Term'
                ? (profile.current_term ?? profile.term ?? profile.current_block ?? profile.block)
                : (profile.current_block ?? profile.block ?? profile.current_semester ?? profile.semester ?? profile.current_term ?? profile.term);
        return value === null || value === undefined ? '' : String(value).trim();
    }

    async resolveStudentAcademicStructure(supabase, institutionId) {
        const profile = this.userProfile || window.currentUserProfile || {};
        const programCode = this.userProgramCode || profile.program || profile.program_code || profile.program_type;
        if (!window.CampusAcademicStructure?.resolve || !institutionId || !programCode) {
            this.academicStructure = window.currentAcademicStructure || null;
            this.academicPeriodType = this.academicStructure?.type || 'Block';
            return this.academicStructure;
        }

        try {
            this.academicStructure = await window.CampusAcademicStructure.resolve(
                supabase, institutionId, programCode, { refresh: true }
            );
            // Use the institution's canonical programme code (e.g. DCHN rather than
            // a legacy profile alias) when matching lecturer-uploaded resources.
            if (this.academicStructure?.program?.program_code) {
                this.userProgramCode = String(this.academicStructure.program.program_code).trim().toUpperCase();
                this.userProgramDisplay = this.academicStructure.program.program_name ||
                    this.userProgramDisplay;
            }
            this.academicPeriodType = this.academicStructure?.type || 'Block';
            window.currentAcademicStructure = this.academicStructure;
            this.userBlock = this.getStudentAcademicPeriod(profile);
            this.userTerm = this.academicPeriodType === 'Term' ? this.userBlock : null;
            return this.academicStructure;
        } catch (error) {
            console.warn('[Student Resources] Institution academic structure lookup failed:', error);
            this.academicStructure = window.currentAcademicStructure || null;
            this.academicPeriodType = this.academicStructure?.type || 'Block';
            return this.academicStructure;
        }
    }

    async getUserProfile() {
        if (this.userProfile) return this.userProfile;
        if (window.currentUserProfile) return window.currentUserProfile;
        
        const supabase = this.getSupabaseClient();
        if (!supabase) return {};
        
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) return {};
            this.userId = user.id;
            
            const { data: profile, error } = await supabase
                .from('consolidated_user_profiles_table')
                .select('*')
                .eq('user_id', user.id)
                .maybeSingle();
            
            if (profile) {
                this.userProfile = profile;
                window.currentUserProfile = profile;
                if (window.db) window.db.currentUserProfile = profile;
                this.detectUserProgram();
                return profile;
            }
            return {};
        } catch (err) {
            console.error('Error loading profile:', err);
            return {};
        }
    }
    
    getSupabaseClient() {
        if (this.supabaseClient) return this.supabaseClient;
        
        if (window.NCHSMLogin && window.NCHSMLogin.supabase) {
            this.supabaseClient = window.NCHSMLogin.supabase;
            return this.supabaseClient;
        }
        if (window.db && window.db.supabase && typeof window.db.supabase.from === 'function') {
            this.supabaseClient = window.db.supabase;
            return this.supabaseClient;
        }
        if (window.supabase && typeof window.supabase.from === 'function') {
            this.supabaseClient = window.supabase;
            if (!window.db) window.db = {};
            window.db.supabase = this.supabaseClient;
            return this.supabaseClient;
        }
        return null;
    }
    
    // ============================================================
    // UI UPDATES
    // ============================================================
    updateUIForProgram() {
        const periodType = this.academicStructure?.type || this.academicPeriodType || (this.isTVETStudent ? 'Term' : 'Block');
        const periodValue = this.getStudentAcademicPeriod();
        const periodLabel = periodType === 'Semester' ? 'Semester' : periodType === 'Term' ? 'Term' : 'Block';

        if (this.programDisplayBadge) {
            this.programDisplayBadge.style.background = this.isTVETStudent ? '#1a7a5a' : '#4C1D95';
            this.programDisplayBadge.innerHTML = `<i class="fas fa-graduation-cap"></i> <span id="program-name-display">${this.userProgramDisplay || 'Your Programme'}</span>`;
        }
        if (this.programNameDisplay) this.programNameDisplay.textContent = this.userProgramDisplay || 'Your Programme';

        if (this.blockTermDisplay && this.blockTermValue) {
            this.blockTermDisplay.style.background = '#dbeafe';
            this.blockTermDisplay.style.color = '#1e40af';
            this.blockTermDisplay.innerHTML = `<i class="fas fa-calendar-alt"></i> <span id="block-term-value">${this.escapeHtml(periodValue || 'Not assigned')}</span>`;
            this.blockTermValue.textContent = periodValue || 'Not assigned';
        }
        if (this.filterTitle) this.filterTitle.textContent = 'Filter by ' + periodLabel;
        if (this.filterSubtitle) this.filterSubtitle.textContent = 'Select your institution’s ' + periodLabel.toLowerCase() + ' to view materials';
        if (this.filterInfoText) this.filterInfoText.textContent = 'Choose an academic ' + periodLabel.toLowerCase() + ' or view all available materials';
        if (this.intakeYearValue) this.intakeYearValue.textContent = this.userIntakeYear || 'All intakes';
    }

    updateBlockDisplay() {
        if (!this.studentCurrentBlock) return;
        const periodType = this.academicStructure?.type || this.academicPeriodType || 'Block';
        const value = this.getStudentAcademicPeriod() || 'Not assigned';
        this.studentCurrentBlock.textContent = periodType + ': ' + value;
    }

    updateBlockFilterOptions() {
        if (!this.blockFilter) return;
        const structure = this.academicStructure;
        const periodType = structure?.type || this.academicPeriodType || null;
        const periods = Array.isArray(structure?.periods) ? structure.periods : [];
        const selectedPeriod = this.getStudentAcademicPeriod();

        this.blockFilter.replaceChildren();
        const allOption = document.createElement('option');
        allOption.value = 'all';
        allOption.textContent = 'All ' + (structure?.plural || (periodType === 'Semester' ? 'Semesters' : periodType === 'Term' ? 'Terms' : periodType === 'Block' ? 'Blocks' : 'Periods'));
        this.blockFilter.appendChild(allOption);

        if (periods.length) {
            periods.forEach(period => {
                const option = document.createElement('option');
                option.value = 'period:' + period.name;
                option.textContent = period.name;
                this.blockFilter.appendChild(option);
            });
            const match = periods.find(period => period.name.toLowerCase() === String(selectedPeriod).toLowerCase());
            if (match) this.blockFilter.value = 'period:' + match.name;
        } else if (selectedPeriod) {
            // Do not invent Block/Term/Semester choices when the institution has
            // not configured its academic periods. Keep the student's assigned
            // period selectable while allowing all approved materials to remain visible.
            const option = document.createElement('option');
            option.value = 'period:' + selectedPeriod;
            option.textContent = selectedPeriod;
            this.blockFilter.appendChild(option);
            this.blockFilter.value = option.value;
        }
        this.currentBlockFilter = this.blockFilter.value || 'all';
    }

    normalizeAcademicPeriod(value) {
        return String(value ?? '').trim().toLowerCase()
            .replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
    }

    getTermKeyFromNumber(termNumber) {
        const map = { 1: 'term1', 2: 'term2', 3: 'term3', 4: 'term4', 5: 'term5', 6: 'term6', 7: 'final' };
        return map[termNumber] || null;
    }
    
    getTermNumberFromKey(termKey) {
        return this.TERM_NUMBER_MAP[termKey] || null;
    }
    
    updateFilterStates() {
        this.currentBlockFilter = this.blockFilter?.value || 'all';
        this.currentFileType = this.typeFilter?.value || 'all';
        this.currentCourse = this.courseFilter?.value || 'all';
        this.currentYear = this.yearFilter?.value || 'all';
    }
    
    // ============================================================
    // RESOURCE LOADING
    // ============================================================
    async loadResources() {
        if (window.waitForStudentPortalContext) await window.waitForStudentPortalContext();
        if (this.isLoading) return;

        this.userProfile = window.currentUserProfile || window.db?.currentUserProfile || this.userProfile;
        this.detectUserProgram();
        if (!this.userProfile) await this.getUserProfile();

        const supabase = this.getSupabaseClient();
        if (!supabase) {
            this.showError('Database connection error. Please refresh and try again.');
            return;
        }
        if (!this.resourcesGrid) return;

        this.isLoading = true;
        this.showSkeletonCards(6);

        try {
            const profile = this.userProfile || window.currentUserProfile || {};
            const institutionId = String(
                window.CURRENT_INSTITUTION_ID || profile.institution_id || window.currentInstitutionId || ''
            ).trim();
            if (!institutionId) {
                throw new Error('Your institution could not be identified. Please sign in again or contact your institution administrator.');
            }

            await this.resolveStudentAcademicStructure(supabase, institutionId);
            this.updateUIForProgram();
            this.updateBlockFilterOptions();
            this.updateBlockDisplay();

            const programCode = String(
                this.academicStructure?.program?.program_code || this.userProgramCode ||
                profile.program || profile.program_type || ''
            ).trim().toUpperCase();
            if (!programCode) throw new Error('Your programme is missing from your student profile. Contact your institution administrator.');

            const intakeYear = profile.intake_year || profile.year_of_intake || profile.intake || null;
            const yearOfStudy = profile._derived_academic_year || profile.year_of_study || profile.current_year_of_study || profile.current_year || profile.year || null;
            // Fetch only this institution's published catalogue. Apply programme and
            // cohort matching in JavaScript so legacy rows (intake_year vs intake,
            // target_program vs program_type) are handled consistently.
            const { data: resources, error } = await supabase
                .from('resources')
                .select('*')
                .eq('institution_id', institutionId)
                .in('approval_status', ['approved', 'published'])
                .order('created_at', { ascending: false })
                .limit(1000);
            if (error) throw error;

            const normalizeScope = value => String(value ?? "").trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
            const extractStudyYear = value => {
                const match = String(value ?? "").match(/\d+/);
                return match ? Number(match[0]) : null;
            };
            const studentYearNumber = extractStudyYear(yearOfStudy);
            const currentPeriodValue = this.getStudentAcademicPeriod(profile);
            const currentPeriod = normalizeScope(currentPeriodValue);
            const periodOrdinal = value => {
                const match = String(value ?? '').match(/(\d+)/);
                return match ? Number(match[1]) : null;
            };
            const currentPeriodOrdinal = periodOrdinal(currentPeriodValue);
            const periodType = this.academicStructure?.type || this.academicPeriodType || 'Block';
            const studentIntakeYear = String(intakeYear ?? '').trim();
            const studentIntakeMonth = normalizeScope(profile.intake_month || '');
            this.allResources = (Array.isArray(resources) ? resources : []).filter(resource => {
                const status = String(resource.approval_status || "").trim().toLowerCase();
                if (!["approved", "published"].includes(status)) return false;

                // Never cross institution or programme boundaries. Legacy resources
                // may populate either program_type or target_program.
                const resourcePrograms = [resource.program_type, resource.target_program, resource.program]
                    .map(value => String(value || '').trim().toUpperCase()).filter(Boolean);
                if (resourcePrograms.length && !resourcePrograms.includes(programCode)) return false;

                // Prefer the dedicated cohort columns; fall back to the legacy intake field.
                const resourceIntakeYear = String(resource.intake_year ?? resource.intake ?? '').trim();
                if (resourceIntakeYear && studentIntakeYear && resourceIntakeYear !== studentIntakeYear) return false;
                const resourceIntakeMonth = normalizeScope(resource.intake_month || '');
                if (resourceIntakeMonth && studentIntakeMonth && resourceIntakeMonth !== studentIntakeMonth) return false;

                const targetYear = String(resource.year_of_study || "").trim();
                if (targetYear) {
                    const resourceYearNumber = extractStudyYear(targetYear);
                    if (studentYearNumber !== null && resourceYearNumber !== null) {
                        // Previous study years remain available for revision; future years never do.
                        if (resourceYearNumber > studentYearNumber) return false;
                        if (resourceYearNumber === studentYearNumber) {
                            const resourcePeriodValue = resource.block || resource.block_term || resource.term;
                            const resourcePeriod = normalizeScope(resourcePeriodValue);
                            const resourcePeriodOrdinal = periodOrdinal(resourcePeriodValue);
                            // Within the current year, current and earlier numbered periods
                            // are available; later periods remain locked. Use exact matching
                            // for configured labels without a numeric sequence.
                            if (currentPeriodOrdinal !== null && resourcePeriodOrdinal !== null) {
                                if (resourcePeriodOrdinal > currentPeriodOrdinal) return false;
                            } else if (resourcePeriod && currentPeriod && resourcePeriod !== currentPeriod) {
                                return false;
                            }
                        }
                    } else if (!yearOfStudy || normalizeScope(targetYear) !== normalizeScope(yearOfStudy)) {
                        // Preserve safe exact matching for legacy non-numeric year labels.
                        return false;
                    }
                }
                // Resources without a study-year or period are institution/programme-wide materials.
                return true;
            });
            console.info('[Student Resources] Loaded institution-scoped materials', {
                institutionId,
                programCode,
                intake: intakeYear || 'all',
                yearOfStudy: yearOfStudy || 'all years',
                academicStructure: this.academicStructure?.type || 'legacy',
                count: this.allResources.length
            });

            this.updatePastPaperCount();
            this.populateFilters();
            this.applyFilters();
            this.updateDashboardResourceCount();
        } catch (err) {
            console.error('[Student Resources] Resource loading failed:', err);
            this.allResources = [];
            this.showError(err?.message || 'Unable to load learning resources.');
        } finally {
            this.isLoading = false;
        }
    }

    // Open the resource catalogue focused on the unit attached to an exam.
    async openForExam(unitCode, examName) {
        const waitForLoad = async () => {
            let attempts = 0;
            while (this.isLoading && attempts++ < 100) {
                await new Promise(resolve => setTimeout(resolve, 100));
            }
            if (!this.allResources.length && !this.isLoading) await this.loadResources();
            attempts = 0;
            while (this.isLoading && attempts++ < 100) {
                await new Promise(resolve => setTimeout(resolve, 100));
            }
        };
        await waitForLoad();

        this.currentBlockFilter = 'all';
        this.currentResourceType = 'all';
        this.currentFileType = 'all';
        this.currentCourse = 'all';
        this.currentYear = 'all';
        this.currentSearchTerm = '';
        if (this.blockFilter) this.blockFilter.value = 'all';
        if (this.typeFilter) this.typeFilter.value = 'all';
        if (this.courseFilter) this.courseFilter.value = 'all';
        if (this.yearFilter) this.yearFilter.value = 'all';
        if (this.searchInput) this.searchInput.value = '';
        document.querySelectorAll('.type-tab').forEach(tab => {
            tab.classList.toggle('active', tab.getAttribute('data-type') === 'all');
        });

        this.currentExamResourceFilter = {
            code: String(unitCode || '').trim(),
            name: String(examName || '').trim()
        };
        this.applyFilters();

        if (!this.filteredResources.length) {
            const label = this.currentExamResourceFilter.code || this.currentExamResourceFilter.name || 'this unit';
            this.currentExamResourceFilter = null;
            this.applyFilters();
            this.showToast('No uploaded resources matched ' + label + '. Showing all available resources.', 'info');
        } else {
            const label = this.currentExamResourceFilter.code || this.currentExamResourceFilter.name;
            this.showToast('Showing ' + this.filteredResources.length + ' resource(s) for ' + label + '.', 'success');
        }
    }

    // ============================================================
    // FILTERS & RENDERING
    // ============================================================
    applyFilters() {
        if (!this.allResources.length) {
            this.showEmptyState();
            return;
        }
        
        let filtered = [...this.allResources];
        const isTVET = this.isTVETStudent || this.userProgram === 'tvet';
        
        if (this.currentResourceType !== 'all') {
            filtered = filtered.filter(r => r.resource_type === this.currentResourceType);
        }

        // When launched from Next Exam, prioritize resources attached to that
        // assessment's unit code or title without changing the normal catalogue.
        if (this.currentExamResourceFilter) {
            const normalize = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
            const code = normalize(this.currentExamResourceFilter.code);
            const name = normalize(this.currentExamResourceFilter.name);
            filtered = filtered.filter(resource => {
                const fields = [
                    resource.unit_code, resource.course_code, resource.subject_code,
                    resource.unit_name, resource.course_name, resource.title, resource.description
                ].map(normalize).filter(Boolean);
                const codeMatch = code && fields.some(value => value.includes(code));
                const nameMatch = name && fields.some(value => value.includes(name));
                return !!(codeMatch || nameMatch);
            });
        }
        
        if (this.currentBlockFilter !== 'all') {
            if (this.currentBlockFilter.startsWith('period:')) {
                const selectedPeriod = this.currentBlockFilter.slice(7).trim().toLowerCase();
                filtered = filtered.filter(resource => {
                    const value = this.normalizeAcademicPeriod(resource.block || resource.block_term ||
                        resource.term_text || resource.term_name || resource.semester || resource.term);
                    return value === this.normalizeAcademicPeriod(selectedPeriod);
                });
            } else {
                const periodType = this.academicStructure?.type || this.academicPeriodType || 'Block';
                const isTerm = periodType === 'Term';
                const mapping = isTerm ? this.TERM_MAPPING : this.BLOCK_MAPPING;
                const targetKeywords = mapping[this.currentBlockFilter] || [];
                const termNumber = isTerm ? this.getTermNumberFromKey(this.currentBlockFilter) : null;
                filtered = filtered.filter(resource => {
                    if (isTerm && termNumber !== null && Number(resource.term) === termNumber) return true;
                    const value = this.normalizeAcademicPeriod(resource.block || resource.block_term ||
                        resource.term_text || resource.term_name || resource.semester || resource.term);
                    return targetKeywords.some(keyword => value.includes(this.normalizeAcademicPeriod(keyword)));
                });
            }
        }

        const searchTerm = this.currentSearchTerm.toLowerCase();
        if (searchTerm) {
            filtered = filtered.filter(r => {
                const title = (r.title || '').toLowerCase();
                const course = (r.course_name || '').toLowerCase();
                const desc = (r.description || '').toLowerCase();
                const block = (r.block || r.term || '').toString().toLowerCase();
                return title.includes(searchTerm) || course.includes(searchTerm) || 
                       desc.includes(searchTerm) || block.includes(searchTerm);
            });
        }
        
        if (this.currentFileType !== 'all') {
            filtered = filtered.filter(r => this.getFileType(r.file_path) === this.currentFileType);
        }
        
        if (this.currentCourse !== 'all') {
            filtered = filtered.filter(r => (r.course_name || r.program_type) === this.currentCourse);
        }
        
        if (this.currentYear !== 'all' && this.currentResourceType === 'pastpaper') {
            filtered = filtered.filter(r => r.pastpaper_year == this.currentYear);
        }
        
        this.filteredResources = filtered;
        this.renderResources();
        this.updateResourceCount();
    }
    
    // ============================================================
    // 📄 RENDER RESOURCES - FULLY FIXED
    // ============================================================
    
    renderResources() {
        if (!this.resourcesGrid) return;
        if (this.filteredResources.length === 0) {
            this.showEmptyState();
            return;
        }
        
        let html = '';
        for (const resource of this.filteredResources) {
            const isPastPaper = resource.resource_type === 'pastpaper';
            const fileIcon = this.getFileIcon(resource.file_path);
            const iconColor = isPastPaper ? '#d97706' : '#4C1D95';
            const bgColor = isPastPaper ? '#fef3c7' : '#dbeafe';
            
            html += `
                <div class="resource-card" style="display:flex;flex-direction:column;min-height:280px;background:white;border-radius:12px;border:1px solid #e5e7eb;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,0.04);transition:all 0.3s ease;">
                    <div style="padding:16px 20px;background:#f8fafc;border-bottom:1px solid #e5e7eb;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                        <div style="display:flex;align-items:center;gap:12px;">
                            <div style="width:40px;height:40px;border-radius:8px;background:${bgColor};display:flex;align-items:center;justify-content:center;flex-shrink:0;">
                                <i class="${fileIcon}" style="font-size:20px;color:${iconColor};"></i>
                            </div>
                            <div>
                                <div style="font-weight:600;color:#0A3D62;font-size:14px;">${this.escapeHtml(resource.title)}</div>
                                <div style="font-size:11px;color:#94a3b8;display:flex;gap:8px;flex-wrap:wrap;">
                                    <span>${this.escapeHtml(resource.intake || 'N/A')}</span>
                                    <span>•</span>
                                    <span>${isPastPaper ? '📄 Past Paper' : '📚 Material'}</span>
                                    ${resource.course_name ? `<span>• ${this.escapeHtml(resource.course_name)}</span>` : ''}
                                </div>
                            </div>
                        </div>
                        <span style="font-size:11px;color:#94a3b8;background:#f1f5f9;padding:2px 12px;border-radius:12px;"><i class="fas fa-lock"></i> Read Only</span>
                    </div>
                    <div style="padding:12px 20px;flex:1;">
                        <p style="color:#64748b;font-size:13px;margin:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">
                            ${this.escapeHtml(resource.description || 'No description available')}
                        </p>
                    </div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;padding:12px 16px 16px;border-top:1px solid #f1f5f9;min-height:50px;margin-top:auto;background:white;">
                        <button onclick="window.resourcesModule?.openResource(${resource.id})" style="flex:1;min-width:80px;padding:10px 16px;border-radius:8px;font-weight:600;font-size:13px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:none;transition:all 0.2s ease;color:white;background:#4C1D95;">
                            <i class="fas fa-eye"></i> Read Now
                        </button>
                        <button onclick="window.resourcesModule?.readAloud(${resource.id})" style="flex:1;min-width:80px;padding:10px 16px;border-radius:8px;font-weight:600;font-size:13px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:none;transition:all 0.2s ease;color:white;background:linear-gradient(135deg,#4a90d9,#e84393);background-size:200% 200%;">
                            <i class="fas fa-podcast"></i> Podcast
                        </button>
                        <button onclick="window.resourcesModule?.generateSummary(${resource.id})" style="flex:1;min-width:80px;padding:10px 16px;border-radius:8px;font-weight:600;font-size:13px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:none;transition:all 0.2s ease;color:white;background:#7c3aed;">
                            <i class="fas fa-robot"></i> AI Summary
                        </button>
                    </div>
                </div>
            `;
        }
        
        this.resourcesGrid.innerHTML = html;
        this.updateResourceCount();
    }
    
    // ============================================================
    // 📄 OPEN PDF IN MODAL
    // ============================================================
    
    async openPDFInModal(resource) {
        try {
            await this.initializePDFJS();
            this.createPDFViewerModal(resource);
            await this.loadPDFInModal(resource.file_url);
        } catch (error) {
            console.error('PDF error:', error);
            this.showToast('Failed to load PDF: ' + error.message, 'error');
        }
    }
    
    async initializePDFJS() {
        if (this.pdfjsLoaded) return true;
        return new Promise((resolve, reject) => {
            if (typeof window.pdfjsLib !== 'undefined' && window.pdfjsLib) {
                this.pdfjsLib = window.pdfjsLib;
                if (this.pdfjsLib.GlobalWorkerOptions) {
                    this.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
                }
                this.pdfjsLoaded = true;
                resolve(true);
                return;
            }
            const script = document.createElement('script');
            script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
            script.onload = () => {
                this.pdfjsLib = window.pdfjsLib;
                if (this.pdfjsLib && this.pdfjsLib.GlobalWorkerOptions) {
                    this.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
                }
                this.pdfjsLoaded = true;
                resolve(true);
            };
            script.onerror = () => reject(new Error('Failed to load PDF.js'));
            document.head.appendChild(script);
        });
    }
    
    createPDFViewerModal(resource) {
        const existingModal = document.getElementById('pdf-viewer-modal');
        if (existingModal) existingModal.remove();
        const modal = document.createElement('div');
        modal.id = 'pdf-viewer-modal';
        modal.className = 'pdf-viewer-modal';
        modal.innerHTML = `
            <div class="pdf-modal-container" id="pdf-modal-container">
                <div class="pdf-modal-header">
                    <div class="pdf-modal-title"><i class="fas fa-file-pdf" style="color:#ef4444;"></i><span>${this.escapeHtml(resource.title)}</span></div>
                    <div class="pdf-modal-actions">
                        <button class="pdf-modal-btn pdf-podcast-btn" id="pdf-podcast-btn" title="Play Podcast"><i class="fas fa-podcast"></i><span style="margin-left:6px;font-size:12px;">Podcast</span></button>
                        <button class="pdf-modal-btn" id="pdf-fullscreen-btn"><i class="fas fa-expand"></i></button>
                        <button class="pdf-modal-btn" id="pdf-zoom-in-btn"><i class="fas fa-search-plus"></i></button>
                        <button class="pdf-modal-btn" id="pdf-zoom-out-btn"><i class="fas fa-search-minus"></i></button>
                        <button class="pdf-modal-btn close-pdf-modal"><i class="fas fa-times"></i></button>
                    </div>
                </div>
                <div class="pdf-modal-body" id="pdf-modal-body">
                    <div id="pdf-loading-modal" class="pdf-loading-modal"><div class="loading-spinner"></div><p>Loading document...</p></div>
                    <div id="pdf-error-modal" class="pdf-error-modal" style="display:none;"><i class="fas fa-exclamation-triangle"></i><h3>Failed to Load</h3><p id="pdf-error-message-modal"></p><button id="retry-pdf-modal" class="btn-primary">Retry</button></div>
                    <div id="pdf-viewer-modal-area" class="pdf-viewer-modal-area" style="display:none;"><canvas id="pdf-canvas-modal" class="pdf-canvas-modal"></canvas></div>
                </div>
                <div class="pdf-modal-footer">
                    <div class="pdf-nav-controls">
                        <button class="pdf-nav-btn" id="pdf-first-modal"><i class="fas fa-fast-backward"></i></button>
                        <button class="pdf-nav-btn" id="pdf-prev-modal"><i class="fas fa-chevron-left"></i></button>
                        <span class="pdf-page-info"><input type="number" id="pdf-page-modal" value="1" min="1"><span>/</span><span id="pdf-total-modal">1</span></span>
                        <button class="pdf-nav-btn" id="pdf-next-modal"><i class="fas fa-chevron-right"></i></button>
                        <button class="pdf-nav-btn" id="pdf-last-modal"><i class="fas fa-fast-forward"></i></button>
                    </div>
                    <div class="pdf-zoom-info"><span id="pdf-zoom-percent-modal">100%</span></div>
                    <div class="pdf-protected-badge"><i class="fas fa-lock"></i> Read Only</div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        this.addPDFModalStyles();
        this.setupPDFModalEvents();
        modal.style.display = 'flex';
    }
    
    addPDFModalStyles() {
        if (document.getElementById('pdf-modal-styles')) return;
        const styles = document.createElement('style');
        styles.id = 'pdf-modal-styles';
        styles.textContent = `
            .pdf-viewer-modal{position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.92);display:none;justify-content:center;align-items:center;z-index:100000;padding:10px}
            .pdf-modal-container{width:100%;height:100%;max-width:1200px;max-height:98vh;background:#1a1a2e;border-radius:16px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,0.8)}
            .pdf-modal-header{padding:12px 20px;background:linear-gradient(135deg,#16213e,#1a1a2e);border-bottom:1px solid rgba(255,255,255,0.1);display:flex;justify-content:space-between;align-items:center;flex-shrink:0;min-height:56px}
            .pdf-modal-title{display:flex;align-items:center;gap:12px;color:white;font-weight:500;font-size:14px;min-width:0;flex:1}
            .pdf-modal-title span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
            .pdf-modal-title i{font-size:22px;flex-shrink:0}
            .pdf-modal-actions{display:flex;gap:6px;flex-shrink:0}
            .pdf-modal-btn{background:rgba(255,255,255,0.08);border:none;color:#94a3b8;width:38px;height:38px;border-radius:8px;cursor:pointer;font-size:16px;transition:all 0.2s;display:flex;align-items:center;justify-content:center}
            .pdf-modal-btn:hover{background:#4C1D95;color:white;transform:scale(1.05)}
            .pdf-podcast-btn{background:linear-gradient(135deg,#7c3aed,#db2777);color:white;width:auto;padding:0 12px}
            .pdf-podcast-btn:hover{background:linear-gradient(135deg,#6d28d9,#be185d);color:white}
            .pdf-modal-body{flex:1;overflow:auto;background:#1a1a2e;position:relative}
            .pdf-viewer-modal-area{display:flex;justify-content:center;padding:20px;min-height:100%;align-items:flex-start;background:#2d2d3a}
            .pdf-canvas-modal{box-shadow:0 4px 30px rgba(0,0,0,0.5);background:white;border-radius:4px;max-width:100%;height:auto}
            .pdf-modal-footer{padding:10px 20px;background:linear-gradient(135deg,#16213e,#1a1a2e);border-top:1px solid rgba(255,255,255,0.1);display:flex;justify-content:space-between;align-items:center;flex-shrink:0;flex-wrap:wrap;gap:8px;min-height:48px}
            .pdf-nav-controls{display:flex;align-items:center;gap:6px}
            .pdf-nav-btn{background:rgba(255,255,255,0.08);border:none;color:#94a3b8;width:34px;height:34px;border-radius:6px;cursor:pointer;transition:all 0.2s;display:flex;align-items:center;justify-content:center}
            .pdf-nav-btn:hover:not(:disabled){background:#4C1D95;color:white}
            .pdf-nav-btn:disabled{opacity:0.3;cursor:not-allowed}
            .pdf-page-info{display:flex;align-items:center;gap:4px;color:#94a3b8;font-size:14px;margin:0 8px}
            #pdf-page-modal{width:44px;padding:4px 6px;border-radius:4px;border:1px solid rgba(255,255,255,0.15);text-align:center;background:rgba(255,255,255,0.05);color:white;font-size:14px;font-weight:500}
            .pdf-zoom-info{color:#94a3b8;font-size:13px;font-weight:500;min-width:50px;text-align:center}
            .pdf-protected-badge{background:rgba(76,29,149,0.25);padding:4px 12px;border-radius:20px;color:#a78bfa;font-size:11px;display:flex;align-items:center;gap:6px;white-space:nowrap}
            .loading-spinner{width:48px;height:48px;border:4px solid rgba(255,255,255,0.1);border-top-color:#4C1D95;border-radius:50%;animation:spin 0.8s linear infinite;margin:0 auto 16px}
            .pdf-loading-modal,.pdf-error-modal{display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;color:white;padding:30px}
            .pdf-error-modal i{font-size:48px;color:#ef4444;margin-bottom:16px}
            .pdf-error-modal .btn-primary{padding:10px 30px;background:#4C1D95;color:white;border:none;border-radius:8px;font-size:14px;cursor:pointer;font-weight:500}
            @keyframes spin{to{transform:rotate(360deg)}}
            @media(max-width:768px){.pdf-viewer-modal{padding:5px}.pdf-modal-container{max-height:100vh;border-radius:8px}.pdf-modal-header{padding:8px 12px;min-height:44px}.pdf-modal-title{font-size:12px}.pdf-modal-title i{font-size:18px}.pdf-modal-btn{width:32px;height:32px;font-size:14px}.pdf-viewer-modal-area{padding:10px}.pdf-modal-footer{padding:6px 10px;gap:4px}.pdf-nav-btn{width:28px;height:28px;font-size:12px}#pdf-page-modal{width:34px;font-size:12px}.pdf-page-info{font-size:12px;gap:2px;margin:0 4px}}
        `;
        document.head.appendChild(styles);
    }
    
    setupPDFModalEvents() {
        const modal = document.getElementById('pdf-viewer-modal');
        document.querySelector('.close-pdf-modal')?.addEventListener('click', () => this.closePDFModal());
        modal?.addEventListener('click', (e) => { if (e.target === modal) this.closePDFModal(); });
        document.getElementById('pdf-podcast-btn')?.addEventListener('click', () => {
            if (this.currentResource?.id) this.readAloud(this.currentResource.id);
            else this.showToast('Resource not found', 'error');
        });
        document.getElementById('pdf-fullscreen-btn')?.addEventListener('click', () => this.togglePDFFullscreen());
        document.getElementById('pdf-zoom-in-btn')?.addEventListener('click', () => this.zoomPDF(1.2));
        document.getElementById('pdf-zoom-out-btn')?.addEventListener('click', () => this.zoomPDF(0.8));
        document.getElementById('pdf-first-modal')?.addEventListener('click', () => this.goToPDFPage(1));
        document.getElementById('pdf-prev-modal')?.addEventListener('click', () => this.goToPDFPage(this.currentPDFPage - 1));
        document.getElementById('pdf-next-modal')?.addEventListener('click', () => this.goToPDFPage(this.currentPDFPage + 1));
        document.getElementById('pdf-last-modal')?.addEventListener('click', () => this.goToPDFPage(this.totalPDFPages));
        document.addEventListener('keydown', (e) => {
            if (!modal || modal.style.display !== 'flex') return;
            if (e.key === 'Escape' && !this.isFullscreen) this.closePDFModal();
            else if (e.key === 'f' || e.key === 'F') this.togglePDFFullscreen();
            else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); this.goToPDFPage(this.currentPDFPage - 1); }
            else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); this.goToPDFPage(this.currentPDFPage + 1); }
            else if (e.key === 'Home') { e.preventDefault(); this.goToPDFPage(1); }
            else if (e.key === 'End') { e.preventDefault(); this.goToPDFPage(this.totalPDFPages); }
        });
    }
    
    togglePDFFullscreen() {
        const modal = document.getElementById('pdf-viewer-modal');
        if (!modal) return;
        if (document.fullscreenElement) {
            document.exitFullscreen();
            this.isFullscreen = false;
        } else {
            modal.requestFullscreen().catch(() => this.showToast('Fullscreen mode not supported', 'warning'));
            this.isFullscreen = true;
        }
    }
    
    closePDFModal() {
        const modal = document.getElementById('pdf-viewer-modal');
        if (modal) {
            if (document.fullscreenElement) document.exitFullscreen();
            modal.style.display = 'none';
            this.cleanupPDFModal();
            this.stopAudio();
        }
    }
    
    async loadPDFInModal(pdfUrl) {
        try {
            document.getElementById('pdf-loading-modal').style.display = 'flex';
            document.getElementById('pdf-error-modal').style.display = 'none';
            document.getElementById('pdf-viewer-modal-area').style.display = 'none';
            
            const loadingTask = this.pdfjsLib.getDocument({ url: pdfUrl, cMapUrl: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/cmaps/', cMapPacked: true });
            this.currentPDFDoc = await loadingTask.promise;
            this.totalPDFPages = this.currentPDFDoc.numPages;
            document.getElementById('pdf-total-modal').textContent = this.totalPDFPages;
            document.getElementById('pdf-page-modal').max = this.totalPDFPages;
            document.getElementById('pdf-loading-modal').style.display = 'none';
            document.getElementById('pdf-viewer-modal-area').style.display = 'flex';
            this.pdfScale = window.innerWidth < 768 ? 1.0 : 1.3;
            this.updateZoomDisplay();
            await this.renderPDFPage(1);
        } catch (error) {
            document.getElementById('pdf-loading-modal').style.display = 'none';
            document.getElementById('pdf-error-modal').style.display = 'flex';
            document.getElementById('pdf-error-message-modal').textContent = error.message;
            document.getElementById('retry-pdf-modal').onclick = () => this.loadPDFInModal(pdfUrl);
        }
    }
    
    async renderPDFPage(pageNum) {
        if (!this.currentPDFDoc || pageNum < 1 || pageNum > this.totalPDFPages) return;
        if (this.pageRendering) { this.pageNumPending = pageNum; return; }
        this.pageRendering = true;
        try {
            const page = await this.currentPDFDoc.getPage(pageNum);
            const canvas = document.getElementById('pdf-canvas-modal');
            if (!canvas) { this.pageRendering = false; return; }
            const ctx = canvas.getContext('2d', { alpha: false });
            const containerWidth = document.getElementById('pdf-viewer-modal-area').clientWidth - 40;
            const maxWidth = Math.min(containerWidth, 1400);
            const viewport = page.getViewport({ scale: 1 });
            let scale = this.pdfScale;
            if (this.pdfScale === 1.0) {
                const fitScale = (maxWidth - 20) / viewport.width;
                scale = Math.max(fitScale, 0.8);
            }
            const scaledViewport = page.getViewport({ scale: scale });
            const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
            canvas.width = scaledViewport.width * dpr;
            canvas.height = scaledViewport.height * dpr;
            canvas.style.width = scaledViewport.width + 'px';
            canvas.style.height = scaledViewport.height + 'px';
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            await page.render({ canvasContext: ctx, viewport: scaledViewport, background: 'white' }).promise;
            this.currentPDFPage = pageNum;
            document.getElementById('pdf-page-modal').value = pageNum;
            this.updatePDFNavButtons();
        } catch (error) { console.error('Render error:', error); }
        this.pageRendering = false;
        if (this.pageNumPending !== null) { this.renderPDFPage(this.pageNumPending); this.pageNumPending = null; }
    }
    
    goToPDFPage(pageNum) {
        if (pageNum < 1) pageNum = 1;
        if (pageNum > this.totalPDFPages) pageNum = this.totalPDFPages;
        this.renderPDFPage(pageNum);
    }
    
    zoomPDF(factor) {
        this.pdfScale = Math.max(0.5, Math.min(4.0, this.pdfScale * factor));
        this.updateZoomDisplay();
        this.renderPDFPage(this.currentPDFPage);
    }
    
    updateZoomDisplay() {
        document.getElementById('pdf-zoom-percent-modal').textContent = Math.round(this.pdfScale * 100) + '%';
    }
    
    updatePDFNavButtons() {
        document.getElementById('pdf-first-modal').disabled = this.currentPDFPage <= 1;
        document.getElementById('pdf-prev-modal').disabled = this.currentPDFPage <= 1;
        document.getElementById('pdf-next-modal').disabled = this.currentPDFPage >= this.totalPDFPages;
        document.getElementById('pdf-last-modal').disabled = this.currentPDFPage >= this.totalPDFPages;
    }
    
    cleanupPDFModal() {
        if (this.currentPDFDoc) { this.currentPDFDoc.destroy(); this.currentPDFDoc = null; }
        this.currentPDFPage = 1;
        this.totalPDFPages = 0;
        this.pdfScale = 1.0;
        this.pageRendering = false;
        this.pageNumPending = null;
        this.isFullscreen = false;
    }
    
    // ============================================================
    // IMAGE/VIDEO VIEWER
    // ============================================================
    openImageInModal(resource) {
        const modal = document.createElement('div');
        modal.className = 'image-viewer-modal';
        modal.innerHTML = `
            <div style="position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.92);z-index:100000;display:flex;align-items:center;justify-content:center;">
                <div style="background:white;border-radius:12px;max-width:90%;max-height:90%;overflow:hidden;position:relative;padding:20px;">
                    <button onclick="this.closest('.image-viewer-modal').remove()" style="position:absolute;top:10px;right:10px;background:rgba(0,0,0,0.5);color:white;border:none;width:36px;height:36px;border-radius:50%;font-size:20px;cursor:pointer;">×</button>
                    <img src="${resource.file_url}" alt="${this.escapeHtml(resource.title)}" style="max-width:100%;max-height:80vh;display:block;margin:0 auto;">
                    <p style="text-align:center;color:#64748b;font-size:13px;margin-top:12px;"><i class="fas fa-lock"></i> Protected</p>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
    }
    
    openVideoInModal(resource) {
        const modal = document.createElement('div');
        modal.className = 'video-viewer-modal';
        modal.innerHTML = `
            <div style="position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.92);z-index:100000;display:flex;align-items:center;justify-content:center;">
                <div style="background:white;border-radius:12px;max-width:90%;max-height:90%;overflow:hidden;position:relative;width:800px;padding:20px;">
                    <button onclick="this.closest('.video-viewer-modal').remove()" style="position:absolute;top:10px;right:10px;background:rgba(0,0,0,0.5);color:white;border:none;width:36px;height:36px;border-radius:50%;font-size:20px;cursor:pointer;z-index:10;">×</button>
                    <video controls controlslist="nodownload" style="width:100%;max-height:70vh;border-radius:8px;">
                        <source src="${resource.file_url}" type="video/mp4">
                    </video>
                    <p style="text-align:center;color:#64748b;font-size:13px;margin-top:12px;"><i class="fas fa-lock"></i> Protected</p>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
    }
    
    // ============================================================
    // OFFICE DOCUMENT VIEWER - KEEP NOTES INSIDE PORTAL
    // ============================================================
    openOfficeDocumentInModal(resource) {
        const existing = document.getElementById('office-document-viewer-modal');
        if (existing) existing.remove();
        const modal = document.createElement('div');
        modal.id = 'office-document-viewer-modal';
        modal.innerHTML = `
            <div style="position:fixed;inset:0;background:rgba(7,12,24,.96);z-index:100001;display:flex;flex-direction:column;">
                <div style="height:60px;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:0 16px;background:linear-gradient(135deg,#16213e,#1a1a2e);color:white;border-bottom:1px solid rgba(255,255,255,.1);">
                    <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                        <i class="fas fa-file-powerpoint" style="color:#f97316;font-size:20px;"></i>
                        <span style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${this.escapeHtml(resource.title || 'Learning Material')}</span>
                    </div>
                    <div style="display:flex;gap:8px;flex-shrink:0;">
                        <button id="office-podcast-btn" title="Play podcast" style="border:0;border-radius:8px;padding:9px 14px;background:linear-gradient(135deg,#4a90d9,#e84393);color:white;font-weight:700;cursor:pointer;"><i class="fas fa-podcast"></i> Podcast</button>
                        <button id="office-close-btn" title="Close" style="border:0;border-radius:8px;width:40px;height:40px;background:rgba(255,255,255,.1);color:white;font-size:18px;cursor:pointer;"><i class="fas fa-times"></i></button>
                    </div>
                </div>
                <div style="flex:1;position:relative;background:#e5e7eb;">
                    <div id="office-loading" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:12px;color:#334155;background:#f8fafc;z-index:2;"><i class="fas fa-spinner fa-spin" style="font-size:30px;color:#4C1D95;"></i><span>Opening document inside the portal…</span></div>
                    <iframe src="https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(resource.file_url)}" title="${this.escapeHtml(resource.title || 'Document')}" style="width:100%;height:100%;border:0;display:block;background:white;" allowfullscreen></iframe>
                </div>
                <div style="height:38px;display:flex;align-items:center;justify-content:center;background:#111827;color:#94a3b8;font-size:11px;"><i class="fas fa-lock" style="margin-right:6px;"></i> Read Only · Document displayed inside portal</div>
            </div>`;
        document.body.appendChild(modal);
        const iframe = modal.querySelector('iframe');
        iframe.addEventListener('load', () => { const l=modal.querySelector('#office-loading'); if(l) l.style.display='none'; });
        modal.querySelector('#office-close-btn')?.addEventListener('click', () => modal.remove());
        modal.querySelector('#office-podcast-btn')?.addEventListener('click', async () => {
            modal.remove();
            await this.readAloud(resource.id);
        });
        modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
    }

    openUnsupportedResourceInModal(resource) {
        const existing = document.getElementById('unsupported-resource-modal');
        if (existing) existing.remove();
        const modal = document.createElement('div');
        modal.id = 'unsupported-resource-modal';
        modal.innerHTML = `
            <div style="position:fixed;inset:0;background:rgba(7,12,24,.96);z-index:100001;display:flex;align-items:center;justify-content:center;padding:20px;">
                <div style="max-width:520px;width:100%;background:white;border-radius:18px;padding:32px;text-align:center;box-shadow:0 25px 70px rgba(0,0,0,.35);">
                    <i class="fas fa-file-alt" style="font-size:54px;color:#4C1D95;margin-bottom:16px;"></i>
                    <h3 style="margin:0 0 8px;color:#0f172a;">${this.escapeHtml(resource.title || 'Learning Material')}</h3>
                    <p style="color:#64748b;margin:0 0 22px;">This file format cannot be rendered safely inside the portal yet.</p>
                    <button id="unsupported-podcast-btn" style="border:0;border-radius:10px;padding:11px 16px;background:#4C1D95;color:white;font-weight:700;cursor:pointer;margin-right:8px;"><i class="fas fa-podcast"></i> Podcast</button>
                    <button id="unsupported-close-btn" style="border:1px solid #cbd5e1;border-radius:10px;padding:11px 16px;background:white;color:#334155;font-weight:700;cursor:pointer;">Close</button>
                </div>
            </div>`;
        document.body.appendChild(modal);
        modal.querySelector('#unsupported-close-btn')?.addEventListener('click',()=>modal.remove());
        modal.querySelector('#unsupported-podcast-btn')?.addEventListener('click',async()=>{modal.remove();await this.readAloud(resource.id);});
    }

    // ============================================================
    // UTILITY FUNCTIONS
    // ============================================================
    getFileType(filePath) {
        if (!filePath) return 'unknown';
        const raw = String(filePath).trim().toLowerCase();
        const mimeTypes = {
            'application/pdf': 'pdf',
            'image/jpeg': 'image', 'image/png': 'image', 'image/gif': 'image',
            'image/webp': 'image', 'image/bmp': 'image',
            'video/mp4': 'video', 'video/webm': 'video', 'video/quicktime': 'video',
            'application/msword': 'doc',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
            'application/vnd.ms-powerpoint': 'ppt',
            'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx'
        };
        if (mimeTypes[raw]) return mimeTypes[raw];
        const cleanPath = raw.split(/[?#]/)[0];
        const ext = cleanPath.split('.').pop().toLowerCase();
        if (ext === 'pdf') return 'pdf';
        if (['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp'].includes(ext)) return 'image';
        if (['mp4', 'avi', 'mov', 'wmv', 'webm'].includes(ext)) return 'video';
        if (['ppt', 'pptx'].includes(ext)) return ext;
        if (['doc', 'docx'].includes(ext)) return ext;
        if (['txt', 'rtf'].includes(ext)) return ext;
        return 'file';
    }
    
    getFileIcon(filePath) {
        const type = this.getFileType(filePath);
        const icons = { pdf: 'fa-file-pdf', image: 'fa-file-image', video: 'fa-file-video' };
        return `fas ${icons[type] || 'fa-file-alt'}`;
    }
    
    getExamTypeLabel(examType) {
        const labels = { 'CAT_1': 'CAT 1', 'CAT_2': 'CAT 2', 'CAT': 'CAT', 'END_TERM': 'End of Term', 'FINAL': 'Final Exam', 'SUPPLEMENTARY': 'Supplementary', 'SPECIAL': 'Special Exam' };
        return labels[examType] || examType;
    }
    
    escapeHtml(str) {
        if (!str) return '';
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }
    
    // ============================================================
    // SKELETON & LOADING STATES
    // ============================================================
    showSkeletonCards(count = 6) {
        if (!this.resourcesGrid) return;
        let skeletonHtml = '';
        for (let i = 0; i < count; i++) {
            skeletonHtml += `
                <div class="resource-card skeleton" style="padding:20px;background:white;border-radius:12px;border:1px solid #e5e7eb;">
                    <div style="display:flex;gap:12px;margin-bottom:12px;">
                        <div class="skeleton-shimmer" style="width:40px;height:40px;border-radius:8px;background:#e5e7eb;"></div>
                        <div style="flex:1;">
                            <div class="skeleton-shimmer" style="height:16px;width:70%;background:#e5e7eb;border-radius:4px;margin-bottom:8px;"></div>
                            <div class="skeleton-shimmer" style="height:12px;width:40%;background:#e5e7eb;border-radius:4px;"></div>
                        </div>
                    </div>
                    <div class="skeleton-shimmer" style="height:12px;width:100%;background:#e5e7eb;border-radius:4px;margin-bottom:4px;"></div>
                    <div class="skeleton-shimmer" style="height:12px;width:80%;background:#e5e7eb;border-radius:4px;"></div>
                </div>
            `;
        }
        this.resourcesGrid.innerHTML = skeletonHtml;
    }
    
    showError(message, showRetry = true) {
        if (!this.resourcesGrid) return;
        this.resourcesGrid.innerHTML = `
            <div style="grid-column:1/-1;text-align:center;padding:60px 20px;background:white;border-radius:12px;border:1px solid #e5e7eb;">
                <i class="fas fa-exclamation-triangle" style="font-size:48px;color:#ef4444;display:block;margin-bottom:16px;"></i>
                <h3 style="color:#1e293b;">Unable to Load Resources</h3>
                <p style="color:#64748b;">${message}</p>
                ${showRetry ? '<button onclick="window.resourcesModule?.retryLoad()" style="margin-top:16px;padding:10px 32px;background:#4C1D95;color:white;border:none;border-radius:8px;cursor:pointer;font-weight:600;"><i class="fas fa-sync-alt"></i> Retry</button>' : ''}
            </div>
        `;
    }
    
    showEmptyState() {
        if (!this.resourcesGrid) return;
        this.resourcesGrid.innerHTML = `
            <div style="grid-column:1/-1;text-align:center;padding:60px 20px;background:white;border-radius:12px;border:1px solid #e5e7eb;">
                <i class="fas fa-folder-open" style="font-size:48px;color:#94a3b8;display:block;margin-bottom:16px;"></i>
                <h3 style="color:#1e293b;">No Resources Found</h3>
                <p style="color:#64748b;">No resources match your selected filters.</p>
                <button onclick="window.resourcesModule?.resetFilters()" style="margin-top:16px;padding:10px 32px;background:#4C1D95;color:white;border:none;border-radius:8px;cursor:pointer;font-weight:600;"><i class="fas fa-eye"></i> Reset Filters</button>
            </div>
        `;
    }
    
    // ============================================================
    // FILTER FUNCTIONS
    // ============================================================
    populateFilters() {
        if (this.courseFilter) {
            const courses = [...new Set(this.allResources.map(r => r.course_name || r.program_type).filter(Boolean))];
            this.courseFilter.innerHTML = '<option value="all">All Courses</option>';
            courses.sort().forEach(course => {
                const option = document.createElement('option');
                option.value = course;
                option.textContent = course;
                this.courseFilter.appendChild(option);
            });
        }
        if (this.yearFilter) {
            // This selector filters past-paper examination year only; intake is a
            // separate student cohort scope and must not be mixed into this list.
            const years = [...new Set(this.allResources
                .filter(r => r.resource_type === 'pastpaper')
                .map(r => r.pastpaper_year).filter(Boolean))];
            this.yearFilter.innerHTML = '<option value="all">All Years</option>';
            years.sort((a, b) => b - a).forEach(year => {
                const option = document.createElement('option');
                option.value = year;
                option.textContent = year;
                this.yearFilter.appendChild(option);
            });
        }
    }
    
    updatePastPaperCount() {
        const pastpaperCount = this.allResources.filter(r => r.resource_type === 'pastpaper').length;
        if (this.pastpaperCount) this.pastpaperCount.textContent = pastpaperCount;
    }
    
    updateDashboardResourceCount() {
        const totalResources = this.allResources.length;
        const dashboardResourcesEl = document.getElementById('dashboard-new-resources');
        if (dashboardResourcesEl) dashboardResourcesEl.innerText = totalResources;
    }
    
    updateResourceCount() {
        const countEl = document.getElementById('resource-count-display');
        if (countEl) countEl.textContent = `${this.filteredResources.length} resources`;
    }
    
    filterResourcesByType(type) {
        this.currentResourceType = type;
        document.querySelectorAll('.type-tab').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-type') === type);
        });
        if (this.searchInput) this.searchInput.value = '';
        this.currentSearchTerm = '';
        if (this.typeFilter) this.typeFilter.value = 'all';
        if (this.yearFilter) this.yearFilter.value = 'all';
        this.applyFilters();
    }
    
    resetFilters() {
        if (this.blockFilter) this.blockFilter.value = 'all';
        if (this.searchInput) this.searchInput.value = '';
        this.currentSearchTerm = '';
        if (this.typeFilter) this.typeFilter.value = 'all';
        if (this.courseFilter) this.courseFilter.value = 'all';
        if (this.yearFilter) this.yearFilter.value = 'all';
        this.currentBlockFilter = 'all';
        this.currentResourceType = 'all';
        this.currentFileType = 'all';
        this.currentCourse = 'all';
        this.currentYear = 'all';
        document.querySelectorAll('.type-tab').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-type') === 'all');
        });
        this.applyFilters();
    }
    
    // Compatibility entry points used by the dashboard navigation and inline controls.
    loadAllResources() { return this.loadResources(); }
    retryLoad() { return this.loadResources(); }
    
    showToast(message, type = 'info') {
        const toast = document.getElementById('toast');
        if (toast) {
            toast.textContent = message;
            toast.style.display = 'block';
            toast.style.backgroundColor = type === 'error' ? '#dc2626' : type === 'success' ? '#10b981' : '#3b82f6';
            toast.style.color = 'white';
            toast.style.padding = '12px 20px';
            toast.style.borderRadius = '8px';
            toast.style.position = 'fixed';
            toast.style.bottom = '20px';
            toast.style.right = '20px';
            toast.style.zIndex = '100000';
            setTimeout(() => { toast.style.display = 'none'; }, 3000);
        } else {
            console.log(message);
        }
    }
    
    // ============================================================
    // INITIALIZATION
    // ============================================================
    async initialize() {
        console.log('📁 Initializing Student Resources Module with NotebookLM Podcast...');
        this.detectUserProgram();
        await this.getUserProfile();
        
        let attempts = 0;
        const maxAttempts = 40;
        
        const checkAndInit = async () => {
            attempts++;
            const hasDb = !!this.getSupabaseClient();
            let hasUserProfile = window.currentUserProfile || this.userProfile;

            // Retry profile resolution after the portal's Supabase client becomes available.
            if (hasDb && !hasUserProfile) {
                try {
                    const profile = await this.getUserProfile();
                    hasUserProfile = !!(profile && Object.keys(profile).length);
                } catch (profileError) {
                    console.warn('[Student Resources] Profile is not ready yet:', profileError);
                }
            }

            if (hasDb && hasUserProfile) {
                console.log('✅ Database and user ready, loading resources...');
                await this.loadResources();
            } else if (attempts < maxAttempts) {
                console.log(`⏳ Waiting for user profile... (attempt ${attempts}/${maxAttempts})`);
                setTimeout(checkAndInit, 500);
            } else {
                console.error('❌ Timeout waiting for user profile or database context');
                if (this.resourcesGrid) {
                    this.resourcesGrid.innerHTML = `
                        <div style="grid-column:1/-1;text-align:center;padding:60px 20px;background:white;border-radius:12px;border:1px solid #e5e7eb;">
                            <i class="fas fa-user-slash" style="font-size:48px;color:#94a3b8;display:block;margin-bottom:16px;"></i>
                            <h3 style="color:#1e293b;">Unable to Load Profile</h3>
                            <p style="color:#64748b;">Please refresh the page or contact support.</p>
                            <button onclick="location.reload()" style="margin-top:16px;padding:10px 32px;background:#4C1D95;color:white;border:none;border-radius:8px;cursor:pointer;font-weight:600;"><i class="fas fa-sync-alt"></i> Refresh Page</button>
                        </div>
                    `;
                }
            }
        };
        
        if (window.db && typeof window.db.loadUserProfile === 'function' && !window.currentUserProfile) {
            try {
                await window.db.loadUserProfile();
            } catch (e) {
                console.warn('Could not load user profile via db:', e);
            }
        }
        
        checkAndInit();
    }
}

// ============================================================
// EXPORT / GLOBAL INITIALIZATION
// ============================================================

let resourcesModule = null;

function initResourcesModule() {
    if (!document.getElementById('student-resources-grid') && !document.getElementById('resources-grid')) {
        console.log('Resources grid not found');
        return null;
    }
    if (resourcesModule) {
        window.resourcesModule = resourcesModule;
        window.loadStudentResources = () => resourcesModule.loadResources();
        return resourcesModule;
    }
    try {
        resourcesModule = new ResourcesModule();
        resourcesModule.initialize();
        window.resourcesModule = resourcesModule;
        window.loadStudentResources = () => resourcesModule.loadResources();
        return resourcesModule;
    } catch (error) {
        console.error('Resources init error:', error);
        return null;
    }
}

// ============================================================
// AUTO-INITIALIZE
// ============================================================

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
        setTimeout(() => initResourcesModule(), 500);
    });
} else {
    setTimeout(() => initResourcesModule(), 500);
}

document.addEventListener('appReady', () => {
    setTimeout(() => initResourcesModule(), 300);
});

console.log('✅ Resources module loaded with NotebookLM-style Podcast Audio!');
