// js/lecturer-messages.js - COMPLETE WITH TVET SUPPORT
/**
 * NCHSM Lecturer Messages Module
 * sender_id is UUID type - use auth UUID
 * Handles both UUID and text ID formats for other modules
 * Supports both Nursing (KRCHN) and TVET programs
 */

const LecturerMessages = {
    messages: [],
    lecturerAssignmentId: null,
    assignedUnits: [],
    isTVET: false,
    currentProgram: 'KRCHN',

    // ============================================
    // PROGRAM TYPE DETECTION
    // ============================================
    getProgramType() {
        return window.CURRENT_PROGRAM_TYPE || 'KRCHN';
    },

    isTVETProgram() {
        return this.getProgramType() === 'TVET';
    },

    getProgramTypeLabel() {
        return this.isTVETProgram() ? '🔧 TVET' : '🎓 Nursing';
    },

    getProgramEmoji() {
        return this.isTVETProgram() ? '🔧' : '🎓';
    },

    getBlockDisplay(blockValue) {
        if (!blockValue) return 'N/A';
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

    // ============================================
    // INITIALIZATION
    // ============================================
    async init() {
        console.log('💬 Initializing Lecturer Messages...');
        this.currentProgram = this.getProgramType();
        this.isTVET = this.isTVETProgram();
        console.log(`📚 Program Type: ${this.getProgramTypeLabel()}`);

        await this.resolveLecturerId();
        await this.loadAssignedUnits();
        await this.loadMessages();
        this.populateMessageForm();
        this.setupEventListeners();
        this.updateStats();
        this.updateProgramBadge();
        console.log('✅ Lecturer Messages initialized');
    },

    // ============================================
    // UPDATE PROGRAM BADGE
    // ============================================
    updateProgramBadge() {
        const typeLabel = this.getProgramTypeLabel();
        const emoji = this.getProgramEmoji();

        const subtitle = document.querySelector('#messages-content .subtitle');
        if (subtitle) {
            subtitle.textContent = `${emoji} ${typeLabel} - Send messages to your students`;
        }

        const formTitle = document.querySelector('#sendMessageForm h4');
        if (formTitle) {
            formTitle.innerHTML = `<i class="fas fa-paper-plane" style="color: #4C1D95; font-size: 22px;"></i> Compose ${typeLabel} Message`;
        }
    },

    // ============================================
    // RESOLVE THE CORRECT LECTURER ID
    // ============================================
    async resolveLecturerId() {
        try {
            const supabase = window.lecturerDB?.supabase;
            const institutionId = await window.lecturerDB?.ensureCurrentInstitutionContext?.();
            if (!institutionId) throw new Error('Lecturer institution context is unavailable.');
            if (!supabase) throw new Error('Supabase client is unavailable.');
            const { data: authData, error: authError } = await supabase.auth.getUser();
            if (authError) throw authError;
            const authId = authData?.user?.id;
            if (!authId) throw new Error('Authenticated lecturer session is unavailable.');
            const { data: identity, error } = await supabase.rpc('current_lecturer_staff_assignment_identity');
            if (error) throw error;
            if (!identity?.id || String(identity.id) !== String(authId) || !identity.assignment_id) throw new Error('Lecturer assignment mapping is missing or ambiguous.');
            const profile = window.lecturerDB?.getCurrentUserProfile?.() || {};
            this.lecturerUuid = authId;
            this.lecturerAssignmentId = String(identity.assignment_id);
            this.currentProgram = String(window.CURRENT_PROGRAM || profile.program || identity.program || 'KRCHN').trim();
            this.isTVET = this.currentProgram.toUpperCase() !== 'KRCHN';
            return this.lecturerAssignmentId;
        } catch (error) {
            console.error('[Lecturer Messages] Secure identity resolution failed:', error);
            this.lecturerAssignmentId = null; this.lecturerUuid = null; this.assignedUnits = [];
            throw error;
        }
    },

    // ============================================
    // LOAD ASSIGNED UNITS - WITH TVET SUPPORT
    // ============================================
    async loadAssignedUnits() {
        const supabase = window.lecturerDB?.supabase;
        if (!supabase) throw new Error('Supabase client is unavailable.');
        const lecturerId = String(this.lecturerAssignmentId || await this.resolveLecturerId() || '');
        if (!lecturerId) throw new Error('Lecturer assignment identity is unavailable.');
        const norm = value => String(value || '').trim().toLowerCase();
        const { data, error } = await supabase.from('lecturer_subject_assignments')
            .select('subject_name, subject_code, block, program, academic_year')
            .eq('lecturer_id', lecturerId);
        if (error) throw error;
        this.assignedUnits = (data || []).filter(row => norm(row.program) === norm(this.currentProgram));
        console.log('[Lecturer Messages] Assigned units loaded:', this.assignedUnits.length);
    },

    // ============================================
    // LOAD MESSAGES
    // ============================================
    async loadMessages() {
        try {
            const userId = this.lecturerUuid || window.lecturerDB?.getCurrentUserId();

            if (!userId) {
                console.warn('No user ID found');
                return;
            }

            const supabase = window.lecturerDB?.supabase;
            if (!supabase) {
                console.warn('Supabase not available');
                return;
            }

            console.log('🔍 Loading messages for user UUID:', userId);

            const { data: messages, error } = await supabase
                .from('messages')
                .select('*')
                .eq('sender_id', userId)
                .order('created_at', { ascending: false });

            if (error) {
                console.error('Error loading messages:', error);
                return;
            }

            this.messages = messages || [];
            this.renderMessages();
            this.updateStats();
            console.log(`✅ Loaded ${this.messages.length} messages (${this.getProgramTypeLabel()})`);

        } catch (error) {
            console.error('Failed to load messages:', error);
            this.messages = [];
            this.renderMessages();
        }
    },

    // ============================================
    // RENDER MESSAGES - WITH TVET SUPPORT
    // ============================================
    renderMessages() {
        const tbody = document.getElementById('messagesTable');
        if (!tbody) return;

        const messages = this.messages;
        const typeLabel = this.getProgramTypeLabel();
        const emoji = this.getProgramEmoji();

        if (!messages || messages.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" style="padding: 50px 20px; text-align: center; color: #94a3b8;">
                        <i class="fas fa-envelope" style="font-size: 48px; display: block; margin-bottom: 15px; color: #e2e8f0;"></i>
                        <h3 style="color: #475569; margin: 0 0 8px 0;">No Messages Sent</h3>
                        <p style="margin: 0; font-size: 16px;">Send your first ${typeLabel} message using the form above.</p>
                        <p style="margin: 5px 0 0 0; font-size: 15px; color: #94a3b8;">Messages are sent immediately!</p>
                    </td>
                </tr>
            `;
            return;
        }

        const statusColors = {
            'sent': '#10b981',
            'delivered': '#3b82f6',
            'read': '#8b5cf6',
            'failed': '#ef4444',
            'pending': '#f59e0b',
            'approved': '#10b981',
            'rejected': '#ef4444'
        };

        const statusIcons = {
            'sent': '✅',
            'delivered': '📨',
            'read': '👁️',
            'failed': '❌',
            'pending': '⏳',
            'approved': '✅',
            'rejected': '❌'
        };

        const statusLabels = {
            'sent': 'Sent',
            'delivered': 'Delivered',
            'read': 'Read',
            'failed': 'Failed',
            'pending': 'Pending',
            'approved': 'Approved',
            'rejected': 'Rejected'
        };

        tbody.innerHTML = messages.map(m => {
            const status = m.approval_status || m.status || 'sent';
            const statusColor = statusColors[status] || '#6b7280';
            const statusIcon = statusIcons[status] || '📨';
            const statusLabel = statusLabels[status] || status;

            const targetDisplay = m.target_group === 'all-students' || m.target === 'all-students' ?
                `All ${this.getProgramTypeLabel()} Students` :
                `Student: ${m.receiver_id?.substring(0, 8) || 'N/A'}`;

            const isTVET = m.is_tvet || this.isTVET;

            return `
                <tr style="border-bottom: 1px solid #f1f5f9; transition: background 0.2s;"
                    onmouseover="this.style.background='#f8fafc'"
                    onmouseout="this.style.background='transparent'">
                    <td style="padding: 14px 18px; font-size: 15px; color: #475569;">
                        ${this.formatDate(m.created_at || m.inserted_at)}
                    </td>
                    <td style="padding: 14px 18px; font-weight: 600; color: #1e293b;">
                        ${this.escapeHtml(m.topic || m.subject || 'No Subject')}
                        ${m.target_group === 'all-students' || m.target === 'all-students' ?
                            `<span style="font-size: 13px; background: #dbeafe; color: #1e40af; padding: 2px 8px; border-radius: 10px; margin-left: 8px;">Bulk</span>` : ''}
                        ${isTVET ? ' <span style="font-size: 12.5px; background: #8b5cf6; color: white; padding: 2px 8px; border-radius: 10px;">TVET</span>' : ''}
                    </td>
                    <td style="padding: 14px 18px; font-size: 15px; color: #475569;">
                        ${this.escapeHtml(targetDisplay)}
                        ${isTVET ? ` <span style="font-size: 12px; color: #8b5cf6;">(TVET)</span>` : ''}
                    </td>
                    <td style="padding: 14px 18px;">
                        <span style="background: ${statusColor}20; color: ${statusColor}; padding: 4px 12px; border-radius: 12px; font-size: 14.5px; font-weight: 500;">
                            ${statusIcon} ${statusLabel}
                        </span>
                    </td>
                    <td style="padding: 14px 18px; text-align: center;">
                        <div style="display: flex; gap: 6px; justify-content: center; flex-wrap: wrap;">
                            <button onclick="LecturerMessages.viewMessage('${m.id}')"
                                    style="background: #4C1D95; color: white; border: none; padding: 6px 12px; border-radius: 6px; cursor: pointer; font-size: 14.5px; display: inline-flex; align-items: center; gap: 4px;">
                                <i class="fas fa-eye"></i> View
                            </button>
                            ${status === 'pending' || status === 'sent' ? `
                                <button onclick="LecturerMessages.deleteMessage('${m.id}')"
                                        style="background: #fee2e2; color: #dc2626; border: none; padding: 6px 12px; border-radius: 6px; cursor: pointer; font-size: 14.5px; display: inline-flex; align-items: center; gap: 4px;">
                                    <i class="fas fa-trash"></i>
                                </button>
                            ` : ''}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');
    },

    // ============================================
    // UPDATE STATS - WITH TVET SUPPORT
    // ============================================
    updateStats() {
        const messages = this.messages;
        const total = messages.length;
        const sent = messages.filter(m => m.status === 'sent' || m.approval_status === 'approved').length;
        const read = messages.filter(m => m.status === 'read' || m.approval_status === 'approved').length;
        const pending = messages.filter(m => m.status === 'pending' || m.approval_status === 'pending').length;
        const typeLabel = this.getProgramTypeLabel();

        const totalEl = document.getElementById('totalMessagesStat');
        if (totalEl) totalEl.textContent = total;

        const sentEl = document.getElementById('sentMessagesStat');
        if (sentEl) sentEl.textContent = sent;

        const readEl = document.getElementById('readMessagesStat');
        if (readEl) readEl.textContent = read;

        const pendingEl = document.getElementById('pendingMessagesStat');
        if (pendingEl) pendingEl.textContent = pending;

        const badge = document.getElementById('messageCountBadge2');
        if (badge) badge.textContent = total;

        const countDisplay = document.getElementById('messageCountDisplay');
        if (countDisplay) countDisplay.textContent = total;

        // Update title
        const title = document.querySelector('#messages-content h2');
        if (title) {
            const emoji = this.getProgramEmoji();
            title.innerHTML = `<i class="fas fa-envelope" style="color: #FDB913;"></i> ${emoji} ${typeLabel} Messages`;
        }
    },

    // ============================================
    // POPULATE MESSAGE FORM - WITH TVET SUPPORT
    // ============================================
    populateMessageForm() {
        const targetSelect = document.getElementById('msgTarget');
        if (!targetSelect) return;

        const profile = window.lecturerDB?.getCurrentUserProfile();
        const program = this.currentProgram || profile?.program || profile?.department;
        const typeLabel = this.getProgramTypeLabel();
        const emoji = this.getProgramEmoji();

        targetSelect.innerHTML = `
            <option value="all-students">📨 All ${typeLabel} Students</option>
        `;

        this.loadStudentsForForm();
        this.updateProgramBadge();
    },

    // ============================================
    // LOAD STUDENTS FOR FORM - WITH TVET SUPPORT
    // ============================================
    async loadStudentsForForm() {
        try {
            const supabase = window.lecturerDB?.supabase;
            const institutionId = await window.lecturerDB?.ensureCurrentInstitutionContext?.();
            if (!institutionId) throw new Error('Lecturer institution context is unavailable.');
            if (!supabase || !this.currentProgram) return;
            if (!this.lecturerAssignmentId) await this.resolveLecturerId();
            if (!this.assignedUnits.length) await this.loadAssignedUnits();
            const norm = value => String(value || '').trim().toLowerCase();
            if (!this.assignedUnits.length) return;
            const registrations = [];
            for (let from = 0; ; from += 1000) {
                const { data, error } = await supabase.from('student_unit_registrations')
                    .select('student_id, unit_code, unit_name, block, program, status')
                    .eq('institution_id', institutionId).eq('program', this.currentProgram).in('status', ['approved', 'completed'])
                    .range(from, from + 999);
                if (error) throw error;
                registrations.push(...(data || []));
                if (!data || data.length < 1000) break;
            }
            const ids = [...new Set(registrations.filter(row => this.assignedUnits.some(unit =>
                norm(unit.block) === norm(row.block) &&
                ((norm(unit.subject_code) && norm(unit.subject_code) === norm(row.unit_code)) || norm(unit.subject_name) === norm(row.unit_name))
            )).map(row => String(row.student_id || '').trim()).filter(Boolean))];
            let students = [];
            for (let i = 0; i < ids.length; i += 500) {
                const { data, error } = await supabase.from('consolidated_user_profiles_table')
                    .select('user_id, full_name, student_id, admission_number, block')
                    .eq('role', 'student').in('user_id', ids.slice(i, i + 500));
                if (error) throw error;
                students.push(...(data || []));
            }
            const targetSelect = document.getElementById('msgTarget');
            if (!targetSelect) return;
            const typeLabel = this.getProgramTypeLabel();
            const allOption = targetSelect.querySelector('option[value="all-students"]');
            targetSelect.innerHTML = '';
            if (allOption) { allOption.textContent = `All ${typeLabel} Programme Students`; targetSelect.appendChild(allOption); }
            students.sort((a,b)=>String(a.full_name||'').localeCompare(String(b.full_name||''))).forEach(student => {
                const option = document.createElement('option'); option.value = student.user_id;
                const block = student.block ? this.getBlockDisplay(student.block) : '';
                option.textContent = `${student.full_name || 'N/A'} (${student.student_id || student.admission_number || 'N/A'})${block ? ' - ' + block : ''}`;
                targetSelect.appendChild(option);
            });
            console.log('[Lecturer Messages] Assigned student recipients loaded:', students.length);
        } catch (error) { console.error('[Lecturer Messages] Failed to load assigned student recipients:', error); }
    },

    // ============================================
    // SETUP EVENT LISTENERS
    // ============================================
    setupEventListeners() {
        const form = document.getElementById('sendMessageForm');
        if (form) {
            form.addEventListener('submit', (e) => this.handleSendMessage(e));
        }

        const msgBody = document.getElementById('msgBody');
        if (msgBody) {
            msgBody.addEventListener('input', () => {
                const count = msgBody.value.length;
                const charCount = document.getElementById('charCount');
                if (charCount) {
                    charCount.textContent = `${count} characters`;
                }
            });
        }

        const searchInput = document.getElementById('messageSearch');
        if (searchInput) {
            let timeout;
            searchInput.addEventListener('input', () => {
                clearTimeout(timeout);
                timeout = setTimeout(() => this.filterMessages(), 300);
            });
        }

        const searchBtn = document.getElementById('messageSearchBtn');
        if (searchBtn) {
            searchBtn.addEventListener('click', () => this.filterMessages());
        }
    },

    // ============================================
    // FILTER MESSAGES
    // ============================================
    filterMessages() {
        const searchTerm = document.getElementById('messageSearch')?.value?.toLowerCase() || '';
        const rows = document.querySelectorAll('#messagesTable tr');
        let visibleCount = 0;

        rows.forEach(row => {
            const text = row.textContent?.toLowerCase() || '';
            const match = text.includes(searchTerm);
            row.style.display = match ? '' : 'none';
            if (match) visibleCount++;
        });

        const countDisplay = document.getElementById('messageCountDisplay');
        if (countDisplay) countDisplay.textContent = visibleCount;
    },

    // ============================================
    // HANDLE SEND MESSAGE - WITH TVET SUPPORT
    // ============================================
    async handleSendMessage(e) {
        if (e) e.preventDefault();

        const btn = document.querySelector('#sendMessageForm button[type="submit"]');
        const originalText = btn?.innerHTML || 'Send Message';
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Sending...';
        }

        const target = document.getElementById('msgTarget')?.value;
        const subject = document.getElementById('msgSubject')?.value;
        const body = document.getElementById('msgBody')?.value;

        if (!target || !subject || !body) {
            window.showNotification('Please fill all fields.', 'error');
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = originalText;
            }
            return;
        }

        try {
            const profile = window.lecturerDB?.getCurrentUserProfile();
            const senderUuid = this.lecturerUuid || profile?.user_id;

            if (!senderUuid) {
                throw new Error('No UUID found for sender');
            }

            const supabase = window.lecturerDB?.supabase;
            if (!supabase) {
                throw new Error('Database connection not available');
            }

            const senderName = profile?.full_name || 'Lecturer';
            const typeLabel = this.getProgramTypeLabel();
            const program = this.currentProgram || profile?.program || 'KRCHN';

            // Get target student details if not bulk
            let targetName = null;
            let targetBlock = null;
            if (target !== 'all-students') {
                const { data: student, error: studentError } = await supabase
                    .from('consolidated_user_profiles_table')
                    .select('full_name, block')
                    .eq('user_id', target)
                    .maybeSingle();

                if (!studentError && student) {
                    targetName = student.full_name;
                    targetBlock = student.block;
                }
            }

            const messageData = {
                sender_id: senderUuid,
                sender_role: 'lecturer',
                topic: subject,
                body: body,
                recipient_role: 'student',
                target_program: program,
                target_group: target === 'all-students' ? 'all-students' : 'specific-user',
                receiver_id: target === 'all-students' ? null : target,
                receiver_name: targetName || null,
                receiver_block: targetBlock || null,
                approval_status: 'pending',
                created_at: new Date().toISOString(),
                program_type: typeLabel,
                is_tvet: this.isTVET,
                sender_name: senderName
            };

            console.log(`📤 Sending ${typeLabel} message with UUID sender_id:`, senderUuid);

            const { data: result, error } = await supabase
                .from('messages')
                .insert([messageData])
                .select();

            if (error) {
                console.error('DB Error:', error);
                throw new Error('Failed to send message: ' + error.message);
            }

            const recipientDisplay = target === 'all-students' ? `all ${typeLabel} students` : `student`;
            window.showNotification(`✅ ${typeLabel} message sent to ${recipientDisplay}!`, 'success');

            document.getElementById('sendMessageForm')?.reset();
            const charCount = document.getElementById('charCount');
            if (charCount) charCount.textContent = '0 characters';

            await this.loadMessages();

        } catch (error) {
            console.error('Error sending message:', error);
            window.showNotification('Failed to send message: ' + error.message, 'error');
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = originalText;
            }
        }
    },

    // ============================================
    // VIEW MESSAGE
    // ============================================
    viewMessage(messageId) {
        const message = this.messages.find(m => m.id === messageId);
        if (!message) {
            window.showNotification('Message not found.', 'error');
            return;
        }

        const subject = message.topic || message.subject || 'No Subject';
        const body = message.body || message.message || 'No content';
        const target = message.target_group === 'all-students' ? 'All Students' : 'Specific Student';
        const typeLabel = this.getProgramTypeLabel();

        alert(`📨 ${typeLabel} Message Details\n━━━━━━━━━━━━━━━━━━━━━━━━━━━\n📌 Subject: ${subject}\n👥 Recipient: ${target}\n📅 Sent: ${this.formatDate(message.created_at || message.inserted_at)}\n${this.isTVET ? '🔧 TVET\n' : ''}\n📝 Message:\n${body}`);
    },

    // ============================================
    // DELETE MESSAGE
    // ============================================
    async deleteMessage(messageId) {
        const message = this.messages.find(m => m.id === messageId);
        if (!message) {
            window.showNotification('Message not found.', 'error');
            return;
        }

        if (!confirm(`Delete message "${message.topic || message.subject || 'Message'}"?`)) return;

        try {
            const supabase = window.lecturerDB?.supabase;
            if (!supabase) {
                throw new Error('Database connection not available');
            }

            const { error } = await supabase
                .from('messages')
                .delete()
                .eq('id', message.id);

            if (error) throw error;

            window.showNotification('✅ Message deleted!', 'success');
            await this.loadMessages();

        } catch (error) {
            console.error('Error deleting message:', error);
            window.showNotification('Failed to delete message: ' + error.message, 'error');
        }
    },

    // ============================================
    // EXPORT MESSAGES - WITH TVET SUPPORT
    // ============================================
    exportMessages() {
        const messages = this.messages;
        if (messages.length === 0) {
            window.showNotification('No messages to export.', 'warning');
            return;
        }

        const typeLabel = this.getProgramTypeLabel();

        const headers = ['Date', 'Subject', 'Recipient', 'Status', 'Program Type'];
        const rows = messages.map(m => {
            const target = m.target_group === 'all-students' ? `All ${typeLabel} Students` : m.receiver_id || 'N/A';
            const status = m.approval_status || m.status || 'sent';
            return [
                this.formatDate(m.created_at || m.inserted_at),
                m.topic || m.subject || 'N/A',
                target,
                status,
                m.program_type || typeLabel
            ];
        });

        const csv = [headers, ...rows].map(row => row.join(',')).join('\n');
        const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${typeLabel}_messages_${new Date().toISOString().split('T')[0]}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        window.showNotification(`✅ ${typeLabel} messages exported successfully!`, 'success');
    },

    // ============================================
    // UTILITY METHODS
    // ============================================
    formatDate(dateString) {
        if (!dateString) return 'N/A';
        try {
            const date = new Date(dateString);
            return date.toLocaleString('en-GB', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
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
        await this.loadMessages();
        this.populateMessageForm();
        this.updateStats();
        this.updateProgramBadge();
        window.showNotification(`${this.getProgramTypeLabel()} messages refreshed!`, 'success');
    }
};

// Initialize on DOM ready
document.addEventListener('DOMContentLoaded', function() {
    setTimeout(() => LecturerMessages.init(), 950);
});

// Make functions globally accessible
window.LecturerMessages = LecturerMessages;
window.sendMessage = (e) => LecturerMessages.handleSendMessage(e);
window.searchMessages = () => LecturerMessages.filterMessages();
window.exportMessages = () => LecturerMessages.exportMessages();

console.log('✅ LecturerMessages module loaded - Uses UUID for sender_id');
console.log('📊 TVET Support: Enabled');
