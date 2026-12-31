/* Review a whole CAT/exam (details, questions, answers) before approving it. */
(function () {
    'use strict';
    const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const text = value => esc(value).replace(/\n/g, '<br>');
    let openRequest = 0;

    function close() {
        openRequest++;
        document.getElementById('examReviewOverlay')?.remove();
        document.removeEventListener('keydown', onKey);
    }
    function onKey(event) { if (event.key === 'Escape') close(); }

    function frame() {
        close();
        const overlay = document.createElement('div');
        overlay.id = 'examReviewOverlay';
        overlay.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(15,23,42,.65);display:flex;align-items:center;justify-content:center;padding:12px';
        overlay.innerHTML = '<div role="dialog" aria-modal="true" aria-label="Review assessment" style="background:#fff;color:#0f172a;border-radius:14px;width:min(900px,100%);max-height:94vh;display:flex;flex-direction:column;overflow:hidden">' +
            '<header style="display:flex;justify-content:space-between;gap:12px;align-items:center;padding:14px 18px;background:var(--cn-brand-readable,var(--cn-institution-primary,#0A3D62));border-bottom:4px solid var(--cn-institution-color-3,#FDB913);color:#fff"><strong id="examReviewTitle" style="font-size:18px;flex:1;min-width:0">Loading assessment…</strong>' +
            '<button type="button" data-review="close" aria-label="Close" style="background:transparent;border:0;color:#fff;font-size:26px;cursor:pointer;line-height:1">×</button></header>' +
            '<div id="examReviewBody" style="overflow:auto;padding:16px 18px;font-size:15px">Loading questions and answers…</div>' +
            '<footer id="examReviewFooter" style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;padding:12px 18px;border-top:1px solid #e2e8f0"></footer></div>';
        overlay.addEventListener('click', event => {
            if (event.target === overlay || event.target.closest('[data-review="close"]')) close();
        });
        const inst = window.CURRENT_INSTITUTION;
        if (/^https:\/\//i.test(inst?.logo_url || '')) {
            const logo = document.createElement('img');
            logo.alt = inst.name || '';
            logo.src = inst.logo_url;
            logo.style.cssText = 'width:44px;height:44px;flex:0 0 44px;padding:3px;box-sizing:border-box;border-radius:11px;background:#fff;object-fit:contain';
            logo.onerror = () => logo.remove();
            overlay.querySelector('header').prepend(logo);
        }
        document.body.appendChild(overlay);
        document.addEventListener('keydown', onKey);
        return overlay;
    }

    function questionCard(q, index) {
        const correct = String(q.correct_answer || '').trim().toUpperCase();
        const options = ['A', 'B', 'C', 'D', 'E'].map(letter => {
            const value = q['option_' + letter.toLowerCase()];
            if (value === null || value === undefined || String(value).trim() === '') return '';
            const right = correct === letter;
            return '<li style="padding:5px 9px;border-radius:7px;margin:3px 0;' + (right ? 'background:#dcfce7;font-weight:700' : 'background:#f8fafc') + '">' + letter + '. ' + text(value) + (right ? ' ✓ Correct answer' : '') + '</li>';
        }).join('');
        const image = /^(https:\/\/|data:image\/)/i.test(q.image_url || '') ? '<img src="' + esc(q.image_url) + '" alt="Question image" style="max-width:100%;max-height:320px;margin:6px 0">' : '';
        const note = (label, value) => value ? '<div style="margin-top:6px;padding:8px 10px;background:#fffbeb;border-radius:7px"><strong>' + label + ':</strong> ' + text(value) + '</div>' : '';
        return '<article style="border:1px solid #e2e8f0;border-radius:10px;padding:12px;margin-bottom:10px">' +
            '<div style="display:flex;justify-content:space-between;gap:10px;color:#64748b;font-size:13px"><span>Question ' + esc(q.question_number || index + 1) + ' · ' + esc(String(q.question_type || 'mcq').replace(/_/g, ' ')) + '</span><span>' + esc(q.marks ?? 0) + ' mark(s)</span></div>' +
            '<div style="margin:6px 0;font-weight:600">' + text(q.question_text) + '</div>' + image +
            (options ? '<ol style="list-style:none;padding:0;margin:0">' + options + '</ol>' : '') +
            note('Marking key', q.marking_key) + note('Explanation', q.explanation) + '</article>';
    }

    window.reviewAssessment = async function (examId) {
        const overlay = frame();
        const request = openRequest;
        const body = overlay.querySelector('#examReviewBody');
        try {
            const [exam, questions] = await Promise.all([
                sb.from('exams').select('*').eq('id', examId).single(),
                sb.rpc('get_exam_questions_for_staff_with_key', { p_exam_id: Number(examId) })
            ]);
            if (exam.error) throw exam.error;
            if (questions.error) throw questions.error;
            const e = exam.data, list = questions.data || [];
            let setBy = '';
            if (e.created_by) {
                const profile = await sb.from('consolidated_user_profiles_table').select('full_name').eq('user_id', e.created_by).limit(1);
                setBy = profile.data?.[0]?.full_name || '';
            }
            if (request !== openRequest) return;

            const total = list.reduce((sum, q) => sum + Number(q.marks || 0), 0);
            const declared = Number(e.total_marks || e.marks_out_of || 0);
            const warnings = [];
            if (!list.length) warnings.push('This assessment has no questions, so it cannot be approved yet.');
            if (declared && total !== declared) warnings.push('The questions add up to ' + total + ' marks, but the assessment is set to ' + declared + '.');
            const noAnswer = list.filter(q => String(q.question_type || 'mcq').toLowerCase() === 'mcq' && !String(q.correct_answer || '').trim()).length;
            if (noAnswer) warnings.push(noAnswer + ' multiple-choice question(s) have no correct answer set.');
            if (!e.exam_date) warnings.push('No assessment date is set.');

            const rows = [
                ['Type', e.exam_type], ['Course / unit', [e.course_code, e.course_name].filter(Boolean).join(' · ')],
                ['Programme', e.target_program || e.program_type], ['Block / term', e.block || e.block_term], ['Intake', e.intake_year],
                ['Date', e.exam_date], ['Start time', e.exam_start_time || e.start_time], ['Duration', e.duration_minutes ? e.duration_minutes + ' minutes' : ''],
                ['Total marks', declared || ''], ['Pass mark', e.pass_mark], ['Questions', list.length], ['Marking', e.marking_mode],
                ['Location', e.location_label || e.location_mode], ['Set by', setBy]
            ].filter(row => row[1] !== null && row[1] !== undefined && row[1] !== '');

            overlay.querySelector('#examReviewTitle').textContent = e.title || e.exam_name || 'Assessment ' + examId;
            body.innerHTML =
                (warnings.length ? '<div style="background:#fef2f2;border:1px solid #fecaca;color:#991b1b;border-radius:9px;padding:10px 12px;margin-bottom:12px">' + warnings.map(w => '<div>⚠ ' + esc(w) + '</div>').join('') + '</div>' : '') +
                '<dl style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin:0 0 12px">' + rows.map(row => '<div><dt style="color:#64748b;font-size:12px">' + esc(row[0]) + '</dt><dd style="margin:0;font-weight:600">' + esc(row[1]) + '</dd></div>').join('') + '</dl>' +
                (e.instructions || e.description ? '<div style="background:#f8fafc;border-radius:9px;padding:10px 12px;margin-bottom:12px"><strong>Instructions</strong><div>' + text(e.instructions || e.description) + '</div></div>' : '') +
                list.map(questionCard).join('');

            const footer = overlay.querySelector('#examReviewFooter');
            const addButton = (label, colour, action) => {
                const button = document.createElement('button');
                button.type = 'button';
                button.textContent = label;
                button.style.cssText = 'border:0;border-radius:8px;padding:10px 16px;font-weight:700;cursor:pointer;color:#fff;background:' + colour;
                button.addEventListener('click', action);
                footer.appendChild(button);
            };
            addButton('Close', '#64748b', close);
            if (String(e.approval_status).toLowerCase() === 'pending') {
                addButton('Reject', '#dc2626', () => { close(); window.rejectAssessment(Number(examId)); });
                if (list.length) addButton('Approve & Publish', '#059669', () => { close(); window.approveAssessment(Number(examId)); });
            }
        } catch (error) {
            console.error('Assessment review failed:', error);
            if (request === openRequest) body.textContent = 'Unable to load this assessment: ' + (error.message || error);
        }
    };
})();
