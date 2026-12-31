/* Question Bank: paste or upload a whole paper with the same builder the lecturer workspace uses. */
(function () {
    'use strict';
    async function open(examId) {
        const id = Number(examId);
        if (!id) { alert('Select an examination first.'); return; }
        const { data, error } = await window.sb.from('exams').select('*').eq('id', id).single();
        if (error) { alert('Unable to open this examination: ' + error.message); return; }
        document.getElementById('questionModal')?.style.setProperty('display', 'none');
        await window.CNExamForm.addQuestions(data);
    }
    // After saving, refresh the Question Bank list and the approval queue.
    window.onQuestionsSaved = async function (examId) {
        const select = document.getElementById('questionExamSelect');
        if (select) select.value = String(examId);
        if (typeof window.loadQuestionsForExam === 'function') await window.loadQuestionsForExam();
        window.loadAssessmentApprovals?.(true);
    };
    function button(label, getExamId) {
        const b = document.createElement('button');
        b.type = 'button';
        b.innerHTML = '<i class="fas fa-paste"></i> ' + label;
        b.style.cssText = 'background:var(--cn-brand-readable,#0A3D62);color:#fff;padding:10px 20px;border-radius:8px;cursor:pointer;font-weight:600;border:none';
        b.addEventListener('click', () => open(getExamId()));
        return b;
    }
    function boot() {
        const add = document.querySelector('button[onclick="openAddQuestion()"]');
        if (add && !document.getElementById('adminPasteOpen')) {
            const b = button('Paste or upload a paper', () => document.getElementById('questionExamSelect')?.value);
            b.id = 'adminPasteOpen';
            add.after(b);
        }
        const form = document.getElementById('questionForm');
        if (form && !document.getElementById('adminPasteFromForm')) {
            const b = button('Adding many? Paste or upload a whole paper', () =>
                document.getElementById('questionExamId')?.value || document.getElementById('questionExamSelect')?.value);
            b.id = 'adminPasteFromForm';
            b.style.marginTop = '14px';
            form.after(b);
        }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
