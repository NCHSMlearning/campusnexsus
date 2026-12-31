/* Lecturer-owned examination creation and question import */
(function(){
'use strict';
var $=function(id){return document.getElementById(id)},S={db:null,user:null,owners:[],institution:null,program:'',exams:[],exam:null,paste:[],file:[],venues:[],busy:false};
var esc=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
// Admin Exams shows this same Create Exam form, so both portals stay identical.
var ADMIN_HOST=window.CN_EXAM_FORM_HOST==='admin';
function say(m,t){if(window.showNotification){window.showNotification(m,t||'info');return}alert(m)}
function session(){var candidates=[];if(window.__CN_LECTURER_SESSION__)candidates.push(window.__CN_LECTURER_SESSION__);var keys=['campusNexusExamLecturerAuth','adminSession','userProfile','lecturerSession'];for(var i=0;i<keys.length;i++){for(var store of [sessionStorage,localStorage]){try{var raw=store.getItem(keys[i]);if(!raw)continue;var value=JSON.parse(raw);if(!value||typeof value!=='object')continue;candidates.push(value)}catch(e){}}}candidates.sort(function(a,b){var score=function(v){return (validUuid(v.institution_id)?1000:0)+(v.email?20:0)+(v.staff_id?10:0)+(v.user_id||v.auth_user_id?5:0)};return score(b)-score(a)});return candidates.length?candidates[0]:{}}
function validUuid(v){var x=String(v==null?'':v).trim();return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(x)}
function uuidOrNull(v){var x=String(v==null?'':v).trim();return validUuid(x)?x:null}
function styles(){if($('lebStyles'))return;var s=document.createElement('style');s.id='lebStyles';s.textContent=`.leb-exam-modal{position:fixed;inset:0;z-index:100001;display:none;align-items:center;justify-content:center;padding:16px;background:rgba(4,20,38,.68);overflow-y:auto}.leb-exam-modal:not([hidden]){display:flex!important}.leb-exam-modal .modal-card{position:relative;width:min(900px,100%);max-height:94vh;overflow-y:auto;background:#fff;border-radius:16px;padding:22px;box-shadow:0 24px 70px rgba(0,0,0,.28)}.leb-exam-modal .modal-backdrop{position:fixed;inset:0;z-index:-1}.leb-exam-modal .modal-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;margin-bottom:14px}.leb-exam-modal .modal-heading h2{margin:3px 0 5px;color:#0b3552}.leb-exam-modal .modal-heading p{margin:0;color:#64748b;font-size:12px}.leb-exam-modal .cn-exam-form-section{margin:12px 0;padding:14px;border:1px solid #e2e8f0;border-radius:11px;background:#fff}.leb-exam-modal .cn-exam-form-section h3{margin:0 0 12px;color:#0a3d62;font-size:14px}.leb-exam-modal .cn-exam-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.leb-exam-modal .cn-exam-grid .field{display:flex;flex-direction:column;gap:6px;font-size:12px;font-weight:700;color:#334155}.leb-exam-modal .cn-exam-grid .field input,.leb-exam-modal .cn-exam-grid .field select{width:100%;min-height:40px;box-sizing:border-box;padding:9px 10px;border:1px solid #cbd5e1;border-radius:8px;font:13px Inter,sans-serif}.leb-exam-modal .form-actions{display:flex;justify-content:flex-end;gap:9px;flex-wrap:wrap;padding-top:12px}.leb-exam-modal button:disabled{opacity:.55;cursor:not-allowed}@media(max-width:600px){.leb-exam-modal{align-items:flex-start;padding:8px}.leb-exam-modal .modal-card{width:100%;max-height:96vh;padding:13px;border-radius:13px}.leb-exam-modal .cn-exam-grid{grid-template-columns:1fr}.leb-exam-modal .form-actions button{flex:1;min-height:42px}}.cn-exam-form-section{margin:14px 0;padding:14px;border:1px solid #e2e8f0;border-radius:10px;background:#fff}.cn-exam-form-section h3{margin:0 0 12px;color:#0a3d62;font-size:14px}.cn-exam-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.cn-exam-grid .field{display:flex;flex-direction:column;gap:6px;font-size:12px;font-weight:700;color:#334155}.cn-exam-grid .field input,.cn-exam-grid .field select{width:100%;box-sizing:border-box;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font:13px Inter,sans-serif}@media(max-width:600px){.cn-exam-grid{grid-template-columns:1fr}}.leb-panel{background:#fff;border:1px solid #e2e8f0;border-radius:15px;padding:18px;margin:16px 0;box-shadow:0 4px 16px #0f172a08}.leb-panel h3{margin:0 0 6px;color:#0a3d62}.leb-muted{font-size:12px;color:#64748b;line-height:1.5}.leb-btn{border:0;border-radius:9px;padding:10px 14px;background:#0a3d62;color:#fff;font-weight:700;cursor:pointer;font-size:12px}.leb-btn.alt{background:#eef2f7;color:#17324d;border:1px solid #cbd5e1}.leb-btn:disabled{opacity:.5;cursor:not-allowed}.leb-actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.leb-modal{position:fixed;inset:0;z-index:100001;background:#0f172a99;display:none;align-items:center;justify-content:center;padding:14px;overflow:auto}.leb-modal.open{display:flex}.leb-dialog{background:#fff;border-radius:16px;padding:20px;width:min(900px,100%);max-height:92vh;overflow:auto}.leb-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.leb-head h2{margin:0;color:#0a3d62}.leb-close{border:0;border-radius:8px;background:#f1f5f9;font-size:21px;width:34px;height:34px;cursor:pointer}.leb-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px}.leb-field{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:700;color:#334155}.leb-field.full{grid-column:1/-1}.leb-field input,.leb-field select,.leb-field textarea{width:100%;box-sizing:border-box;padding:10px;border:1px solid #cbd5e1;border-radius:8px;font:13px Inter,sans-serif}.leb-field textarea{min-height:90px}.leb-tabs{display:flex;gap:7px;flex-wrap:wrap;margin:15px 0}.leb-tab{padding:9px 12px;border:1px solid #cbd5e1;border-radius:8px;background:#f8fafc;cursor:pointer;font-weight:700;font-size:12px}.leb-tab.active{background:#0a3d62;color:#fff}.leb-pane{display:none}.leb-pane.active{display:block}.leb-preview{max-height:300px;overflow:auto;border:1px solid #e2e8f0;border-radius:9px;padding:10px;margin-top:10px}.leb-q{padding:10px;border-bottom:1px solid #e2e8f0;font-size:13px}.leb-q small{display:block;color:#64748b;margin-top:5px}.leb-table{width:100%;border-collapse:collapse;font-size:12px}.leb-table th,.leb-table td{text-align:left;padding:10px;border-bottom:1px solid #e2e8f0;vertical-align:top}.leb-table th{background:#f8fafc;color:#475569}.leb-status{padding:10px;border-radius:8px;background:#f1f5f9;font-size:12px;margin-top:10px}@media(max-width:600px){.leb-grid{grid-template-columns:1fr}.leb-field.full{grid-column:auto}.leb-dialog{padding:14px}.leb-panel{padding:13px}}
#lebBuilder{padding:0;overflow:hidden;border:1px solid #dce6f0;border-radius:18px;box-shadow:0 8px 28px rgba(15,42,67,.07)}
#lebBuilder>.leb-builder-head{padding:20px 22px;background:linear-gradient(120deg,#f8fbff,#fff);border-bottom:1px solid #e6edf4}
#lebBuilder .leb-builder-title{display:flex;align-items:center;gap:9px;font-size:17px;font-weight:800;color:#123b5a}
#lebBuilder .leb-builder-title i{color:#0e7490}
#lebBuilder .leb-builder-description{max-width:720px;margin:5px 0 0;color:#64748b;font-size:12px;line-height:1.55}
#lebBuilder .leb-builder-actions{display:flex;gap:8px;flex-wrap:wrap}
#lebBuilder .leb-builder-actions .leb-btn{min-height:40px;padding:10px 15px}
#lebBuilder .leb-list-content{padding:16px 18px 18px}
#lebBuilder .leb-exam-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:14px}
#lebBuilder .leb-exam-stat{padding:11px 13px;border:1px solid #e2eaf2;border-radius:12px;background:#f8fbfe}
#lebBuilder .leb-exam-stat span{display:block;color:#64748b;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.05em}
#lebBuilder .leb-exam-stat strong{display:block;margin-top:3px;color:#123b5a;font-size:20px;font-weight:800}
#lebBuilder .leb-table-wrap{overflow:auto;border:1px solid #e2eaf2;border-radius:13px;background:#fff}
#lebBuilder .leb-table{width:100%;min-width:760px;border-collapse:separate;border-spacing:0;font-size:12px}
#lebBuilder .leb-table th{position:sticky;top:0;z-index:1;padding:12px 14px;background:#f3f7fb;color:#536b80;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.055em;border-bottom:1px solid #dfe8f0;white-space:nowrap}
#lebBuilder .leb-table td{padding:14px;border-bottom:1px solid #edf1f5;vertical-align:middle;color:#29445c;line-height:1.45}
#lebBuilder .leb-table tbody tr:last-child td{border-bottom:0}
#lebBuilder .leb-table tbody tr:hover{background:#f8fbff}
#lebBuilder .leb-exam-name{display:block;color:#153c5a;font-size:12px;font-weight:800}
#lebBuilder .leb-exam-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:6px;color:#75879a;font-size:10px}
#lebBuilder .leb-type-chip,#lebBuilder .leb-program-chip{display:inline-flex;align-items:center;padding:4px 7px;border-radius:6px;background:#eef5fb;color:#285675;font-size:10px;font-weight:750}
#lebBuilder .leb-period{display:block;margin-top:5px;color:#71859a;font-size:11px}
#lebBuilder .leb-schedule-date{display:block;color:#294a66;font-weight:750;white-space:nowrap}
#lebBuilder .leb-schedule-meta{display:block;margin-top:4px;color:#71859a;font-size:10px;white-space:nowrap}
#lebBuilder .leb-approval{display:inline-flex;align-items:center;gap:6px;padding:6px 9px;border-radius:999px;font-size:10px;font-weight:800;white-space:nowrap;text-transform:capitalize}
#lebBuilder .leb-approval:before{content:'';width:6px;height:6px;border-radius:50%;background:currentColor}
#lebBuilder .leb-approval.approved{background:#e8f7ef;color:#16834a}
#lebBuilder .leb-approval.pending,#lebBuilder .leb-approval.submitted{background:#fff5df;color:#a76508}
#lebBuilder .leb-approval.rejected,#lebBuilder .leb-approval.returned{background:#fff0f0;color:#b42318}
#lebBuilder .leb-approval.draft{background:#eef2f6;color:#64748b}
#lebBuilder .leb-question-action{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:36px;padding:8px 12px;border:0;border-radius:9px;background:linear-gradient(110deg,#0b4167,#126b8a);color:#fff;font-size:11px;font-weight:800;white-space:nowrap;box-shadow:0 3px 9px rgba(11,65,103,.15);cursor:pointer}
#lebBuilder .leb-question-action:hover{filter:brightness(1.08);transform:translateY(-1px)}
#lebBuilder .leb-empty{padding:30px 16px;text-align:center;color:#718096}
#lebBuilder .leb-empty i{display:block;margin-bottom:9px;color:#94a3b8;font-size:24px}
@media(max-width:760px){#lebBuilder>.leb-builder-head{padding:16px}#lebBuilder .leb-list-content{padding:12px}#lebBuilder .leb-exam-stats{gap:7px}#lebBuilder .leb-exam-stat{padding:9px}#lebBuilder .leb-exam-stat strong{font-size:18px}}
@media(max-width:520px){#lebBuilder .leb-exam-stats{grid-template-columns:1fr 1fr}#lebBuilder .leb-exam-stat:last-child{grid-column:1/-1}#lebBuilder .leb-builder-actions{width:100%}#lebBuilder .leb-builder-actions button{flex:1}}

/* Campus Nexus Question Builder — responsive premium refresh */
#lebQuestionModal{z-index:100050;align-items:center;justify-content:center;padding:clamp(8px,2vw,24px);background:rgba(8,17,42,.72);backdrop-filter:blur(7px);overscroll-behavior:contain}
#lebQuestionModal .leb-dialog{width:min(1080px,100%);max-height:min(94dvh,980px);padding:0;overflow:auto;overscroll-behavior:contain;border:1px solid #e4e9f4;border-radius:24px;background:#f7f8fe;box-shadow:0 30px 100px rgba(7,17,45,.35);scrollbar-width:thin}
#lebQuestionModal .leb-head{position:relative;display:flex;align-items:flex-start;gap:18px;padding:25px 28px 22px;background:linear-gradient(118deg,#101b3c 0%,#253a91 58%,#5735df 100%);color:#fff;overflow:hidden}
#lebQuestionModal .leb-head:after{content:"";position:absolute;width:230px;height:230px;right:-60px;top:-135px;border:1px solid #ffffff35;border-radius:50%;box-shadow:0 0 0 25px #ffffff0c,0 0 0 52px #ffffff08;pointer-events:none}
#lebQuestionModal .leb-head>div{position:relative;z-index:1;min-width:0}
#lebQuestionModal .leb-head .leb-muted{color:#cbd7ff;font-size:11px;font-weight:750;letter-spacing:.09em;text-transform:uppercase}
#lebQuestionModal .leb-head h2{margin:7px 0 6px;color:#fff;font-size:clamp(23px,3vw,32px);font-weight:850;line-height:1.15;letter-spacing:-.035em}
#lebQuestionModal .leb-head p.leb-muted{max-width:650px;margin:0;color:#e2e8ff;font-size:13px;font-weight:450;letter-spacing:0;text-transform:none;line-height:1.55}
#lebQuestionModal .leb-close{position:relative;z-index:2;flex:0 0 40px;width:40px;height:40px;border:1px solid #ffffff35;border-radius:12px;background:#ffffff18;color:#fff;font-size:24px;transition:background .18s,transform .18s}
#lebQuestionModal .leb-close:hover{background:#ffffff30;transform:rotate(4deg)}
#lebQuestionModal .leb-tabs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin:0;padding:16px 22px;background:#fff;border-bottom:1px solid #e8edf5}
#lebQuestionModal .leb-tab{display:flex;align-items:center;justify-content:center;min-height:54px;padding:11px 12px;border:1px solid #dfe5f0;border-radius:13px;background:#fff;color:#253451;font-size:12px;font-weight:800;transition:all .18s}
#lebQuestionModal .leb-tab:hover{border-color:#9a8af2;background:#f7f5ff}
#lebQuestionModal .leb-tab.active{border-color:#5735df;background:linear-gradient(115deg,#5638e5,#3828b6);color:#fff;box-shadow:0 7px 18px #4c35d933}
#lebQuestionModal .leb-pane{padding:20px 22px 24px}
#lebQuestionModal .leb-status{margin:0 0 18px;padding:16px 18px;border:1px solid #e2e7fb;border-left:4px solid #6549e8;border-radius:15px;background:linear-gradient(110deg,#f0f2ff,#f8f9ff);color:#344264;font-size:13px;line-height:1.7}
#lebQuestionModal .leb-status>b{display:block;margin-bottom:5px;color:#202e60;font-size:14px;font-weight:850}
#lebQuestionModal .leb-status ol{padding-left:20px!important;margin-top:8px!important}
#lebQuestionModal .leb-status li{padding:2px 0}
#lebQuestionModal .leb-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:15px 16px;padding:19px;border:1px solid #e5e9f2;border-radius:17px;background:#fff;box-shadow:0 5px 20px rgba(24,39,82,.045)}
#lebQuestionModal .leb-field{min-width:0;gap:7px;color:#273653;font-size:12px;font-weight:800}
#lebQuestionModal .leb-field input,#lebQuestionModal .leb-field select,#lebQuestionModal .leb-field textarea{min-width:0;min-height:46px;padding:12px 14px;border:1px solid #cbd3e1;border-radius:11px;background:#fff;color:#17233f;font:500 14px Inter,system-ui,sans-serif;box-shadow:0 1px 2px rgba(15,23,42,.025);transition:border-color .18s,box-shadow .18s}
#lebQuestionModal .leb-field textarea{min-height:116px;resize:vertical;line-height:1.55}
#lebQuestionModal .leb-field.full textarea{min-height:118px}
#lebQuestionModal .leb-field input:focus,#lebQuestionModal .leb-field select:focus,#lebQuestionModal .leb-field textarea:focus{outline:none;border-color:#6549e8;box-shadow:0 0 0 4px rgba(101,73,232,.12)}
#lebQuestionModal .leb-field input::placeholder,#lebQuestionModal .leb-field textarea::placeholder{color:#929bb0;font-weight:450}
#lebQuestionModal .leb-option-field{position:relative;padding-left:42px}
#lebQuestionModal .leb-option-field:before{position:absolute;left:0;top:28px;display:grid;place-items:center;width:31px;height:34px;border-radius:9px;background:#e9edff;color:#3e46b9;font-size:14px;font-weight:900}
#lebQuestionModal .leb-option-field.option-a:before{content:"A";background:#e2eaff;color:#2948b8}
#lebQuestionModal .leb-option-field.option-b:before{content:"B";background:#eee5ff;color:#6735bd}
#lebQuestionModal .leb-option-field.option-c:before{content:"C";background:#dcf8ea;color:#087a49}
#lebQuestionModal .leb-option-field.option-d:before{content:"D";background:#ffead9;color:#c35412}
#lebQuestionModal .leb-actions{display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;margin-top:16px!important;padding:13px 0 0;border-top:1px solid #e6eaf2}
#lebQuestionModal .leb-btn{min-height:44px;padding:11px 18px;border:1px solid #4c36d2;border-radius:11px;background:linear-gradient(115deg,#5638e5,#3527b7);color:#fff;font-size:13px;font-weight:850;box-shadow:0 5px 13px #4c35d925;transition:transform .18s,box-shadow .18s}
#lebQuestionModal .leb-btn:hover{transform:translateY(-1px);box-shadow:0 8px 18px #4c35d933}
#lebQuestionModal .leb-btn.alt{border-color:#d6dcea;background:#fff;color:#34415f;box-shadow:none}
#lebQuestionModal .leb-preview{max-height:360px;margin-top:14px;padding:14px;border:1px solid #e0e6f0;border-radius:14px;background:#fff}
#lebQuestionModal #lebFeedback{margin:0;padding:13px 22px;border:0;border-top:1px solid #e5e9f2;border-radius:0;background:#f0f3fa;color:#52617d;font-size:12px}
#lebQuestionModal .leb-pane>.leb-field{padding:17px;border:1px solid #e5e9f2;border-radius:15px;background:#fff}
#lebQuestionModal .leb-pane>.leb-field textarea{min-height:210px}
#lebQuestionModal .leb-field input[type=file]{padding:10px;background:#f8f9fd}
#lebQuestionModal button:focus-visible{outline:3px solid #a99aff;outline-offset:2px}
@media(max-width:700px){
 #lebQuestionModal{align-items:stretch;padding:0}
 #lebQuestionModal .leb-dialog{width:100%;max-height:100dvh;height:100dvh;border:0;border-radius:0}
 #lebQuestionModal .leb-head{padding:19px 17px 17px}
 #lebQuestionModal .leb-head h2{font-size:25px}
 #lebQuestionModal .leb-tabs{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:12px}
 #lebQuestionModal .leb-tab{min-height:48px;padding:9px 7px;font-size:11px}
 #lebQuestionModal .leb-pane{padding:14px 12px 22px}
 #lebQuestionModal .leb-grid{grid-template-columns:1fr;gap:13px;padding:14px}
 #lebQuestionModal .leb-field.full{grid-column:auto}
 #lebQuestionModal .leb-field textarea{min-height:105px}
 #lebQuestionModal .leb-pane>.leb-field textarea{min-height:180px}
 #lebQuestionModal .leb-actions{position:sticky;bottom:0;z-index:4;margin:14px -12px -22px!important;padding:12px;background:rgba(247,248,254,.96);backdrop-filter:blur(10px);border-top:1px solid #e1e6f0}
 #lebQuestionModal .leb-actions .leb-btn{flex:1}
 #lebQuestionModal #lebFeedback{padding:12px}
}
@media(min-width:701px) and (max-height:760px){#lebQuestionModal{align-items:flex-start}#lebQuestionModal .leb-dialog{max-height:96dvh}}

.leb-exam-actions-stack{display:flex!important;flex-direction:column!important;align-items:stretch!important;justify-content:center!important;gap:9px!important;width:100%!important;max-width:220px!important}.leb-exam-actions-stack .leb-question-action{display:flex!important;align-items:center!important;justify-content:center!important;gap:8px!important;width:100%!important;min-height:42px!important;margin:0!important;padding:10px 13px!important;white-space:nowrap!important;border-radius:11px!important;box-sizing:border-box!important}.leb-attendance-action{display:flex!important;flex-direction:column!important;align-items:stretch!important;gap:5px!important;width:100%!important}.leb-attendance-state{display:block!important;color:#64748b!important;font-size:11px!important;line-height:1.35!important;white-space:normal!important}.leb-attendance-action .leb-question-action{width:100%!important}.leb-exam-actions-stack button:focus-visible{outline:3px solid rgba(13,148,136,.28)!important;outline-offset:2px!important}@media(max-width:900px){.leb-exam-actions-stack{max-width:190px!important}}
#lebExamModal{--leb-brand:var(--cn-brand-readable,var(--cn-institution-primary,#1d4ed8));--leb-deep:color-mix(in srgb,var(--leb-brand) 62%,#000);--leb-accent:var(--cn-institution-color-3,#fcd34d);background:rgba(9,16,38,.62);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif}
#lebExamModal .modal-card{width:min(980px,100%);max-height:94vh;padding:0;border-radius:24px;background:#f4f6fb;box-shadow:0 40px 100px rgba(5,10,30,.45);overflow-y:auto;overflow-x:hidden}
#lebExamModal .modal-heading{position:sticky;top:0;z-index:5;margin:0;padding:22px 28px;align-items:center;background:linear-gradient(120deg,var(--leb-deep),var(--leb-brand));border-bottom:4px solid var(--leb-accent);color:#fff}
#lebExamModal .leb-brand-logo{flex:0 0 56px;width:56px;height:56px;margin-right:2px;padding:4px;box-sizing:border-box;border-radius:14px;background:#fff;object-fit:contain}
#lebExamModal .modal-heading>div{flex:1;min-width:0}
#lebExamModal .modal-heading .eyebrow{font-size:11px;font-weight:800;letter-spacing:.16em;color:var(--leb-accent)}
#lebExamModal .modal-heading h2{margin:4px 0;font-size:25px;font-weight:800;letter-spacing:-.02em;color:#fff}
#lebExamModal .modal-heading p{color:rgba(255,255,255,.82);font-size:13px}
#lebExamModal #lebExamClose{flex:0 0 42px;width:42px;height:42px;display:grid;place-items:center;border:1px solid rgba(255,255,255,.28);border-radius:14px;background:rgba(255,255,255,.14);color:#fff;font-size:18px;cursor:pointer}
#lebExamModal #lebExamClose:hover{background:rgba(255,255,255,.28)}
#lebExamModal #lebExamForm{margin:0;padding:20px 24px 0;counter-reset:lebstep}
#lebExamModal .cn-exam-form-section{margin:0 0 18px;padding:22px;border:1px solid #e6e9f2;border-radius:18px;background:#fff;box-shadow:0 6px 22px rgba(20,32,70,.06)}
#lebExamModal .cn-exam-form-section h3{display:flex;align-items:center;gap:12px;margin:0 0 18px;font-size:16px;font-weight:800;letter-spacing:-.01em;color:#111c3a;counter-increment:lebstep}
#lebExamModal .cn-exam-form-section h3::before{content:counter(lebstep);display:grid;place-items:center;width:30px;height:30px;border-radius:10px;background:linear-gradient(135deg,var(--leb-deep),var(--leb-brand));color:#fff;font-size:13px}
#lebExamModal .cn-exam-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
#lebExamModal .span-2{grid-column:1/-1}
#lebExamModal .field{display:flex;flex-direction:column;gap:7px;min-width:0;margin:0;font-size:12.5px;font-weight:700;color:#475272}
#lebExamModal .field input:not([type=checkbox]),#lebExamModal .field select{width:100%;min-height:48px;box-sizing:border-box;margin:0;padding:11px 14px;border:1.5px solid #e2e6f0;border-radius:13px;background:#f9fafd;color:#101a33;font:600 14px Inter,system-ui,sans-serif;transition:border-color .15s,box-shadow .15s,background .15s}
#lebExamModal .field input:not([type=checkbox]):hover,#lebExamModal .field select:hover{border-color:#c3cbe0}
#lebExamModal .field input:not([type=checkbox]):focus,#lebExamModal .field select:focus{outline:none;border-color:var(--leb-brand);background:#fff;box-shadow:0 0 0 4px color-mix(in srgb,var(--leb-brand) 18%,transparent)}
#lebExamModal .field input:disabled,#lebExamModal .field select:disabled{background:#eef0f6;color:#8a93ad;cursor:not-allowed}
#lebExamModal .form-actions{position:sticky;bottom:0;z-index:5;margin:0 -24px;padding:15px 24px;border-top:1px solid #e3e7f1;background:rgba(255,255,255,.92);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}
#lebExamModal .form-actions button{min-height:46px;padding:0 24px;border-radius:13px;font:800 14px Inter,system-ui,sans-serif;cursor:pointer}
#lebExamModal #lebExamCancel{border:1.5px solid #d8ddea;background:#fff;color:#3c4766}
html:not(#_#_#_) #lebExamModal #lebExamSave{border:0;background:linear-gradient(120deg,var(--leb-deep),var(--leb-brand))!important;color:#fff!important;box-shadow:0 10px 24px color-mix(in srgb,var(--leb-brand) 35%,transparent)}
@media(max-width:640px){#lebExamModal{padding:0}#lebExamModal .modal-card{max-height:100dvh;height:100dvh;border-radius:0}#lebExamModal .modal-heading{padding:16px}#lebExamModal .modal-heading h2{font-size:20px}#lebExamModal .modal-heading p{display:none}#lebExamModal #lebExamForm{padding:12px 12px 0}#lebExamModal .cn-exam-form-section{padding:15px;margin-bottom:12px}#lebExamModal .cn-exam-grid,#lebExamModal .cn-exam-form-section div[style*="grid-template-columns:1fr 1fr"]{grid-template-columns:minmax(0,1fr)!important}#lebExamModal .form-actions{margin:0 -12px;padding:12px}#lebExamModal .form-actions button{flex:1}}

#lebBuilder,#lebQuestionModal{--leb-brand:var(--cn-brand-readable,var(--cn-institution-primary,#1d4ed8));--leb-accent:var(--cn-institution-color-3,#fcd34d)}
#lebBuilder .leb-toolbar{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0}
#lebBuilder .leb-toolbar input{flex:1;min-width:220px;min-height:44px;padding:10px 14px;border:1.5px solid #e2e6f0;border-radius:12px;font:600 14px Inter,system-ui,sans-serif}
#lebBuilder .leb-filters{display:flex;gap:4px;padding:4px;border-radius:12px;background:#eef0f6}
html:not(#_#_#_) #lebBuilder .leb-filters button{min-height:36px;padding:0 14px;border:0!important;border-radius:9px;background:transparent!important;color:#475272!important;font-weight:800;cursor:pointer;box-shadow:none}
html:not(#_#_#_) #lebBuilder .leb-filters button.active{background:var(--leb-brand)!important;color:#fff!important}
#lebBuilder .leb-table-wrap{border:0;background:transparent;overflow:visible}
#lebBuilder .leb-table{display:block;width:100%;min-width:0;border:0;background:transparent}
#lebBuilder .leb-table thead{display:none}
#lebBuilder .leb-table tbody{display:grid;gap:12px}
#lebBuilder .leb-table tr{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,1.3fr) minmax(0,1fr) minmax(0,1.2fr) auto;gap:14px;align-items:center;padding:16px 18px;border:1px solid #e6e9f2;border-left:5px solid var(--leb-accent);border-radius:16px;background:#fff;box-shadow:0 4px 16px rgba(20,32,70,.06)}
#lebBuilder .leb-table tr[data-state=approved]{border-left-color:#059669}
#lebBuilder .leb-table tr[hidden]{display:none}
#lebBuilder .leb-table td{display:block;padding:0;border:0;min-width:0}
#lebBuilder .leb-exam-actions-stack{display:flex;flex-direction:column;gap:8px;align-items:stretch;min-width:190px}
#lebBuilder .leb-attendance-action{display:flex;flex-direction:column;gap:4px}
html:not(#_#_#_) #lebBuilder .leb-question-action{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:40px;padding:0 14px;border:1.5px solid var(--leb-brand)!important;border-radius:11px;background:#fff!important;color:var(--leb-brand)!important;font-weight:800;cursor:pointer}
html:not(#_#_#_) #lebBuilder .leb-question-action.leb-manage-questions{background:var(--leb-brand)!important;color:#fff!important}
@media(max-width:900px){#lebBuilder .leb-table tr{grid-template-columns:1fr 1fr}#lebBuilder .leb-table td:first-child,#lebBuilder .leb-table td:last-child{grid-column:1/-1}}
#lebQuestionModal .leb-help{display:flex;gap:14px;align-items:center;justify-content:space-between;flex-wrap:wrap;line-height:1.6}
#lebQuestionModal .leb-help>div{flex:1;min-width:240px}
html:not(#_#_#_) #lebQuestionModal .leb-template{display:inline-flex;align-items:center;gap:8px;min-height:42px;padding:0 16px;border-radius:11px;background:var(--leb-brand)!important;color:#fff!important;font-weight:800;text-decoration:none;white-space:nowrap}
#lebQuestionModal .leb-preview{max-height:none;overflow:visible}
#lebQuestionModal .leb-summary{margin:12px 0;padding:11px 14px;border-radius:11px;font-weight:800;background:#ecfdf5;color:#065f46}
#lebQuestionModal .leb-summary.bad{background:#fff7ed;color:#9a3412}
#lebQuestionModal .leb-card{margin:0 0 12px;padding:14px;border:1px solid #e6e9f2;border-radius:14px;background:#fff}
#lebQuestionModal .leb-card.bad{border-color:#fdba74;background:#fffaf5}
#lebQuestionModal .leb-card-head{display:flex;gap:12px;justify-content:space-between;flex-wrap:wrap;margin-bottom:8px}
#lebQuestionModal .leb-card-head>b{flex:1;min-width:220px;color:#111c3a}
#lebQuestionModal .leb-card-tools{display:flex;gap:8px;align-items:center;font-size:12px;color:#475272}
#lebQuestionModal .leb-card-tools input{width:64px;padding:6px 8px;border:1px solid #d8ddea;border-radius:8px}
html:not(#_#_#_) #lebQuestionModal .leb-card-tools button{padding:6px 10px;border:1px solid #fecaca!important;border-radius:8px;background:#fff!important;color:#b91c1c!important;font-weight:700;cursor:pointer}
#lebQuestionModal .leb-options{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
html:not(#_#_#_) #lebQuestionModal .leb-option{display:flex;gap:10px;align-items:center;min-height:44px;padding:8px 10px;border:1.5px solid #e2e6f0!important;border-radius:11px;background:#f9fafd!important;color:#101a33!important;text-align:left;font-weight:600;cursor:pointer}
html:not(#_#_#_) #lebQuestionModal .leb-option.right{border-color:#059669!important;background:#ecfdf5!important}
#lebQuestionModal .leb-option i{display:grid;place-items:center;flex:0 0 26px;height:26px;border-radius:8px;background:#e8ebf5;font-style:normal;font-weight:800}
#lebQuestionModal .leb-option.right i{background:#059669;color:#fff}
#lebQuestionModal .leb-option span{flex:1;min-width:0;overflow-wrap:anywhere}
#lebQuestionModal .leb-option em{font-style:normal;font-size:12px;font-weight:800;color:#047857;white-space:nowrap}
#lebQuestionModal .leb-key{display:block;font-size:12px;font-weight:800;color:#475272}
#lebQuestionModal .leb-key textarea{display:block;width:100%;box-sizing:border-box;margin-top:5px;padding:9px;border:1px solid #d8ddea;border-radius:10px;font:13px Inter,system-ui,sans-serif}
#lebQuestionModal .leb-card-error{display:block;margin-top:8px;color:#c2410c;font-weight:800}
html:not(#_#_#_) #lebQuestionModal .leb-actions .leb-btn:not(.alt){background:var(--leb-brand)!important;color:#fff!important}
@media(max-width:640px){#lebQuestionModal .leb-options{grid-template-columns:1fr}}
`;document.head.append(s)}
function mount(){styles();var sec=$('myExams');if(ADMIN_HOST&&!$('lebHost')){sec=document.createElement('div');sec.id='lebHost';sec.hidden=true;document.body.append(sec)}if(!sec||$('lebBuilder'))return;var p=document.createElement('div');p.id='lebBuilder';p.className='leb-panel';p.innerHTML='<div class="leb-builder-head"><div style="display:flex;justify-content:space-between;gap:14px;align-items:center;flex-wrap:wrap"><div><h3 class="leb-builder-title"><i class="fas fa-file-circle-plus"></i> My examinations & question builder</h3><p class="leb-builder-description">Create a CAT or examination, then add questions manually, paste a question set, or import a Word/PDF document. Questions can only be added to exams you created.</p></div><div class="leb-builder-actions"><button class="leb-btn" id="lebCreate" type="button"><i class="fas fa-plus"></i> Create exam / CAT</button><button class="leb-btn alt" id="lebRefresh" type="button"><i class="fas fa-rotate"></i> Refresh</button></div></div></div><div class="leb-list-content"><div id="lebList">Loading your examinations…</div></div>';var anchor=sec.querySelector('.exam-filter-panel');if(anchor)anchor.parentNode.insertBefore(p,anchor);else sec.prepend(p);
var m=document.createElement('div');m.id='lebExamModal';m.className='leb-exam-modal';m.hidden=true;m.innerHTML='<div class="modal-backdrop" data-leb-close></div><div class="modal-card"><div class="modal-heading"><div><div class="eyebrow">NEW ASSESSMENT</div><h2>Create examination</h2><p>Saved as a draft. Add the questions and it goes for approval; students see it once approved.</p></div><button class="icon-button" type="button" id="lebExamClose" aria-label="Close"><i class="fa-solid fa-xmark"></i></button></div><form id="lebExamForm"><div class="cn-exam-form-section"><h3>Assessment details</h3><div class="cn-exam-grid"><label class="field span-2"><span>Exam / Assessment Title</span><input id="lebTitle" required maxlength="180" placeholder="e.g. Community Health Nursing I"></label><label class="field"><span>Assessment Type</span><select id="lebType" required><option value="EXAM">EXAM</option><option value="END_TERM">END_TERM</option><option value="CAT">CAT</option><option value="CAT_1">CAT_1</option><option value="CAT_2">CAT_2</option><option value="OSCE">OSCE</option><option value="PRACTICAL">PRACTICAL</option><option value="QUIZ">QUIZ</option><option value="ASSIGNMENT">ASSIGNMENT</option><option value="SUPPLEMENTARY">SUPPLEMENTARY</option><option value="SPECIAL">SPECIAL</option></select></label><label class="field"><span>Assessment Basis</span><select id="lebBasis"><option value="ordinary">Ordinary</option><option value="consolidated">Consolidated</option><option value="supplementary">Supplementary</option><option value="special">Special</option></select></label><label class="field"><span>Programme <b style="color:#dc2626">*</b></span><select id="lebProgram" required><option value="">Select programme first</option></select></label><label class="field"><span>Course / Unit</span><select id="lebCourse" disabled><option value="">Select a programme first</option></select></label><label class="field"><span>Unit name or code</span><input id="lebCode" maxlength="120" placeholder="Select a programme first" disabled></label><label class="field"><span>Written-answer marking</span><select id="lebMarkingMode"><option value="lecturer">Lecturer marking</option><option value="ai_assisted">AI-assisted draft + lecturer approval</option></select></label><label class="field"><span>Publication status</span><input value="Draft — pending institutional approval" disabled></label></div></div><div class="cn-exam-form-section"><h3>Student cohort</h3><div class="cn-exam-grid"><label class="field"><span>Intake year</span><select id="lebYear" required><option value="">Loading intake years…</option></select></label><label class="field"><span>Intake month</span><select id="lebMonth"><option value="">All months / not specified</option><option>January</option><option>February</option><option>March</option><option>April</option><option>May</option><option>June</option><option>July</option><option>August</option><option>September</option><option>October</option><option>November</option><option>December</option></select></label><label class="field"><span id="lebPeriodLabel">Academic period</span><select id="lebBlock" required><option value="">Select academic period</option></select></label></div></div><div class="cn-exam-form-section" id="lebNotificationSection"><h3>Email notification audience</h3><div class="cn-exam-grid"><label class="field span-2"><span>Who should receive the exam notification?</span><select id="lebNotifyScope"><option value="block">Selected programme + intake + block/semester</option><option value="intake">Entire selected intake (all blocks/semesters)</option><option value="program">All students in selected programme (all intakes)</option><option value="institution">All students in this institution (all programmes and intakes)</option></select></label><div class="field span-2" style="padding:12px;border:1px solid #cbd5e1;border-radius:10px;background:#f8fafc"><div id="lebNotifyPreview" aria-live="polite" style="font-size:13px;font-weight:800;color:#0a3d62">Counting eligible student recipients…</div><small style="font-weight:500;color:#64748b">Only approved/active student accounts with a valid email address are counted. Emails are sent after the institution approves and publishes the examination.</small></div><label class="field span-2" style="display:flex;flex-direction:row;align-items:center;gap:9px"><input id="lebNotifyEnabled" type="checkbox" checked style="width:17px;height:17px"><span>Send email notifications when this examination is published</span></label></div></div><div class="cn-exam-form-section"><h3>Marks and duration</h3><div class="cn-exam-grid"><label class="field"><span>Total marks</span><input id="lebTotal" type="number" min="1" max="1000" value="100" required></label><label class="field"><span>Pass mark</span><input id="lebPass" type="number" min="0" max="1000" value="60" required></label><label class="field"><span>Duration (minutes)</span><input id="lebDuration" type="number" min="1" max="600" value="120" required></label><label class="field"><span>Minimum fee balance (%)</span><input id="lebMinFee" type="number" min="0" max="100" value="0" required></label></div></div><div class="cn-exam-form-section"><h3>Schedule and access</h3><div class="cn-exam-grid"><label class="field"><span>Assessment date</span><input id="lebDate" type="date" required></label><label class="field"><span>Start time</span><input id="lebTime" type="time" value="09:00" required></label><label class="field"><span>Marks entry deadline</span><input id="lebDeadline" type="date"></label><label class="field"><span>Attendance location policy</span><select id="lebAttendanceMode"><option value="static">Static — approved venue(s) only</option><option value="flexible">Flexible — students may sit remotely, including at home</option></select></label><label class="field"><span>Venue type</span><select id="lebVenueType"><option value="Main Campus">Main Campus</option><option value="Clinical Placement Site">Clinical Placement Site</option><option value="Approved Examination Centre">Approved Examination Centre</option><option value="Other">Other (enter venue name)</option></select></label><label class="field"><span>Venue name</span><input id="lebVenue" maxlength="180" placeholder="e.g. Nakuru County Teaching & Referral Hospital"></label><div class="field span-2" style="padding:14px;border:1px solid #dbeafe;border-radius:12px;background:#f8fbff"><div style="font-weight:800;color:#0a3d62;margin-bottom:9px"><i class="fas fa-location-dot" style="color:#0879bd"></i> Set examination attendance location</div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin-bottom:12px"><div style="padding:12px;border:1px solid #dbeafe;border-radius:10px;background:#fff"><b style="display:block;color:#173b5b;font-size:13px;margin-bottom:5px">Option 1 · Enter manually</b><small style="display:block;color:#64748b;line-height:1.5">Type the venue latitude and longitude below.</small></div><div style="padding:12px;border:1px solid #dbeafe;border-radius:10px;background:#fff"><b style="display:block;color:#173b5b;font-size:13px;margin-bottom:5px">Option 2 · Pick current location</b><small style="display:block;color:#64748b;line-height:1.5">Stand at the examination venue and capture its GPS coordinates.</small><button type="button" id="lebPickLocation" class="primary-button" style="margin-top:9px;width:100%;min-height:40px"><i class="fas fa-crosshairs"></i> Use my current location</button></div></div><div id="lebGeoStatus" role="status" aria-live="polite" style="font-size:12px;color:#64748b;margin:0 0 10px">No location captured yet. You can enter coordinates manually or use the location button.</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><label class="field"><span>Attendance latitude</span><input id="lebGeoLat" type="number" step="any" min="-90" max="90" placeholder="-0.3031"></label><label class="field"><span>Attendance longitude</span><input id="lebGeoLon" type="number" step="any" min="-180" max="180" placeholder="36.0800"></label></div><div style="font-size:11px;color:#64748b;margin-top:7px">Automatic capture uses this device’s GPS. Allow location access when your browser asks. You can edit the captured coordinates manually.</div><div style="display:flex;justify-content:flex-end;margin-top:10px"><button type="button" id="lebAddVenue" class="secondary-button"><i class="fas fa-plus"></i> Add this approved venue</button></div><div id="lebVenueList" style="display:grid;gap:8px;margin-top:10px"></div></div><label class="field"><span>Geofence radius (metres)</span><input id="lebGeoRadius" type="number" min="10" max="5000" value="150"></label><div class="field span-2" style="padding:10px;border-radius:8px;background:#eff6ff;color:#1e40af;font-weight:500">Students will be asked to sign in to this exam attendance session and grant location permission before the examination link is offered. Coordinates are used to verify that students are within the permitted distance of the venue. Leave them blank only for an online or remote assessment.</div><div class="field span-2 leb-link-optional"><div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 14px;border:1px solid #dce6ef;border-radius:12px;background:#f8fbff"><div><strong style="display:block;color:#173650;font-size:13px">Online examination link</strong><small id="lebLinkState" style="display:block;color:#64748b;margin-top:3px">Disabled — students will not be given an external exam link.</small></div><button type="button" id="lebLinkToggle" aria-pressed="false" aria-controls="lebLinkField" style="display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:38px;padding:9px 14px;border:0;border-radius:9px;background:#64748b;color:#fff;font-weight:800;cursor:pointer"><i class="fas fa-toggle-off"></i><span>Enable link</span></button></div><div id="lebLinkField" hidden style="display:none;margin-top:10px;padding:10px 12px;border-radius:9px;background:#ecfdf5;color:#166534;font-size:12px;font-weight:650">Campus Nexus examination portal will be enabled for this assessment. The portal address is managed by the platform and will not be displayed here.</div></div></div></div><div class="form-actions cn-exam-form-actions"><button type="button" class="secondary-button" id="lebExamCancel">Cancel</button><button type="submit" class="primary-button" id="lebExamSave">Save assessment</button></div></form></div>';document.body.append(m);
var q=document.createElement('div');q.id='lebQuestionModal';q.className='leb-modal';q.innerHTML='<div class="leb-dialog"><div class="leb-head"><div><div class="leb-muted">QUESTION BUILDER · <span id="lebExamName"></span></div><h2>Add examination questions</h2><p class="leb-muted">Questions are saved to this exam only and submitted as pending review.</p></div><button class="leb-close" id="lebQClose">×</button></div><div class="leb-tabs"><button class="leb-tab active" data-pane="manual">Manual entry</button><button class="leb-tab" data-pane="paste">Paste questions</button><button class="leb-tab" data-pane="upload">Upload document</button><button class="leb-tab" data-pane="myquestions">My Questions</button></div><section class="leb-pane active" id="lebManualPane"><form id="lebManualForm"><div class="leb-status"><b>Manual entry instructions</b><ol style="margin:7px 0 0 18px;padding:0;line-height:1.7"><li>Enter one clear question stem.</li><li>Select the correct question type.</li><li>For MCQ, complete all four options (A–D) and enter the correct answer.</li><li>Set the marks, then save. Incomplete MCQs cannot be saved.</li></ol></div><div class="leb-grid"><label class="leb-field full">Question<textarea id="lebStem" required></textarea></label><label class="leb-field full">Marking key / model answer<textarea id="lebMarkingKey" placeholder="Expected points, acceptable alternatives and mark allocation"></textarea></label><label class="leb-field">Type<select id="lebKind"><option value="mcq">Multiple choice (MCQ)</option><option value="short_answer">Short answer</option><option value="essay">Essay</option><option value="fill_blank">Fill in the blank</option></select></label><label class="leb-field">Marks<input id="lebMarks" type="number" min="1" step="1" value="1"></label><label class="leb-field leb-option-field option-a">Option A<input id="lebA" autocomplete="off" placeholder="Enter option A"></label><label class="leb-field leb-option-field option-b">Option B<input id="lebB" autocomplete="off" placeholder="Enter option B"></label><label class="leb-field leb-option-field option-c">Option C<input id="lebC" autocomplete="off" placeholder="Enter option C"></label><label class="leb-field leb-option-field option-d">Option D<input id="lebD" autocomplete="off" placeholder="Enter option D"></label><label class="leb-field">Correct answer<input id="lebAnswer" placeholder="Enter A, B, C or D" maxlength="1" autocapitalize="characters"></label></div><div class="leb-actions" style="justify-content:flex-end;margin-top:12px"><button class="leb-btn" id="lebManualSave">Save question</button></div></form></section><section class="leb-pane" id="lebPastePane"><div class="leb-status leb-help"><div><b>Paste your whole paper below. Questions appear as you type.</b><br>Number each question, put options A–D on separate lines, and mark the answer any way you like: “Answer: B”, a * after the option, or an answer key at the end. You can also just tap the correct option.</div><a class="leb-btn alt leb-template" href="/platform/templates/campus-nexus-question-template.docx" download><i class="fas fa-file-word"></i> Download Word template</a></div><label class="leb-field">Paste question paper<textarea id="lebPasteText" style="min-height:190px" placeholder="1. Which of the following…?&#10;A. Option one&#10;B. Option two&#10;C. Option three&#10;D. Option four&#10;Answer: B"></textarea></label><button class="leb-btn alt" type="button" id="lebParse">Extract questions</button><div class="leb-preview" id="lebPastePreview" hidden></div><div class="leb-actions" style="justify-content:flex-end;margin-top:10px"><button class="leb-btn" id="lebPasteSave" type="button" disabled>Save extracted questions</button></div></section><section class="leb-pane" id="lebUploadPane"><div class="leb-status leb-help"><div><b>Upload a Word, PDF or text file.</b><br>In the Word template you can mark the answer with “Answer: B” or by making the correct option bold. Scanned PDFs cannot be read.</div><a class="leb-btn alt leb-template" href="/platform/templates/campus-nexus-question-template.docx" download><i class="fas fa-file-word"></i> Download Word template</a></div><label class="leb-field">Question document<input id="lebFile" type="file" accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"></label><button class="leb-btn alt" type="button" id="lebExtract">Extract document questions</button><div class="leb-status" id="lebFileStatus">Select a PDF, DOCX or TXT file.</div><div class="leb-preview" id="lebFilePreview" hidden></div><div class="leb-actions" style="justify-content:flex-end;margin-top:10px"><button class="leb-btn" id="lebFileSave" type="button" disabled>Save extracted questions</button></div></section><section class="leb-pane" id="lebMyquestionsPane"><div class="leb-status"><b>My saved questions</b><br>View, edit or delete questions belonging to this examination. Editing a question sends it back for institutional review.</div><div class="leb-actions" style="justify-content:flex-end;margin:10px 0"><button class="leb-btn alt" type="button" id="lebMyQuestionsRefresh">Refresh questions</button></div><div id="lebMyQuestionsList" class="leb-preview">Select this tab to load your saved questions.</div><div id="lebQuestionEditArea" style="margin-top:12px"></div></section><div class="leb-status" id="lebFeedback">Ready.</div></div>';document.body.append(q);
$('lebCreate').onclick=openExam;$('lebRefresh').onclick=loadExams;$('lebExamClose').onclick=$('lebExamCancel').onclick=function(){$('lebExamModal').hidden=true;document.body.classList.remove('modal-open')};$('lebExamModal').querySelector('[data-leb-close]').onclick=function(){$('lebExamModal').hidden=true;document.body.classList.remove('modal-open')};$('lebQClose').onclick=function(){$('lebQuestionModal').classList.remove('open')};$('lebExamForm').onsubmit=createExam;$('lebLinkToggle').onclick=function(){var panel=$('lebLinkField'),button=$('lebLinkToggle'),enabled=button.getAttribute('aria-pressed')!=='true';button.setAttribute('aria-pressed',String(enabled));panel.hidden=!enabled;panel.style.display=enabled?'block':'none';button.style.background=enabled?'#087f5b':'#64748b';button.querySelector('span').textContent=enabled?'Disable link':'Enable link';button.querySelector('i').className=enabled?'fas fa-toggle-on':'fas fa-toggle-off';$('lebLinkState').textContent=enabled?'Enabled — students will use the Campus Nexus examination portal.':'Disabled — students will not be given an online examination link.'};$('lebPickLocation').onclick=pickExamVenueLocation;$('lebAddVenue').onclick=addExamVenue;['lebGeoLat','lebGeoLon'].forEach(function(id){$(id).addEventListener('input',function(){var st=$('lebGeoStatus');if(st)st.textContent='Manual coordinates entered. Confirm that these coordinates identify the examination venue.'})});$('lebNotifyScope').onchange=refreshNotificationPreview;['lebProgram','lebYear','lebMonth','lebBlock'].forEach(function(id){var el=$(id);if(el)el.addEventListener('change',refreshNotificationPreview)});$('lebManualForm').onsubmit=manualSave;$('lebParse').onclick=function(){S.paste=parse($('lebPasteText').value);preview('lebPastePreview',S.paste);$('lebPasteSave').disabled=!S.paste.length||S.paste.some(function(q){return q.validation_errors&&q.validation_errors.length})};$('lebPasteSave').onclick=function(){saveBatch(S.paste,$('lebPasteSave'))};$('lebExtract').onclick=extractFile;var typing=null;$('lebPasteText').addEventListener('input',function(){clearTimeout(typing);typing=setTimeout(function(){var text=$('lebPasteText').value;S.paste=text.trim()?parse(text):[];preview('lebPastePreview',S.paste);if(!text.trim())$('lebPastePreview').hidden=true},500)});$('lebFileSave').onclick=function(){saveBatch(S.file,$('lebFileSave'))};$('lebMyQuestionsRefresh').onclick=loadMyQuestions;$('lebKind').onchange=toggleOptions;
document.querySelectorAll('.leb-tab').forEach(function(b){b.onclick=function(){document.querySelectorAll('.leb-tab').forEach(function(x){x.classList.toggle('active',x===b)});document.querySelectorAll('.leb-pane').forEach(function(x){x.classList.toggle('active',x.id==='leb'+b.dataset.pane.charAt(0).toUpperCase()+b.dataset.pane.slice(1)+'Pane')});if(b.dataset.pane==='myquestions')loadMyQuestions()}});
if(S.program)$('lebProgram').value=S.program;toggleOptions();loadLecturerExamOptions()}
async function loadLecturerExamOptions(resetDependent){
 var prog=$('lebProgram'),year=$('lebYear'),block=$('lebBlock');if(!prog||!year)return;
 if(!validUuid(S.institution)){var message='Your institution link is missing or invalid. Please sign out and sign in again, or ask your institution administrator to verify your staff account.';prog.innerHTML='<option value="">Institution link unavailable</option>';year.innerHTML='<option value="">Institution link unavailable</option>';if(block)block.innerHTML='<option value="">Institution link unavailable</option>';console.error('[Lecturer exam builder] Refusing programme lookup with invalid institution_id:',S.institution);say(message,'error');return;}
 var selected=resetDependent?'':(prog.value||''),selectedYear=resetDependent?'':year.value,selectedBlock=resetDependent?'':(block?block.value:'');
 prog.innerHTML='<option value="">Loading programmes…</option>';year.innerHTML='<option value="">Loading intake years…</option>';
 try{
  var results=await Promise.all([
   S.db.from('programs').select('id,program_code,program_name,structure_type,status').eq('institution_id',S.institution).eq('status','active').order('program_code'),
   S.db.from('consolidated_user_profiles_table').select('program,intake_year,intake_month').eq('institution_id',S.institution).eq('role','student').not('program','is',null).limit(10000)
  ]);
  if(results[0].error)throw results[0].error;if(results[1].error)throw results[1].error;
  var catalog=results[0].data||[],students=results[1].data||[];
  var programs=[...new Set(catalog.map(function(x){return String(x.program_code||'').trim()}).concat(students.map(function(x){return String(x.program||'').trim()})).filter(Boolean))].sort();
  if(selected&&!programs.some(function(x){return x.toLowerCase()===String(selected).toLowerCase()}))programs.push(selected);
  prog.innerHTML='<option value="">Select programme</option>'+programs.map(function(x){return '<option value="'+esc(x)+'">'+esc(x)+'</option>'}).join('');
  if(selected)prog.value=programs.find(function(x){return x.toLowerCase()===String(selected).toLowerCase()})||'';
  var row=catalog.find(function(x){return String(x.program_code)===String(prog.value)}),intakes=[],periods=[],structure=null;
   if(row){
    var intakeResult=await S.db.from('program_intakes').select('intake_year,intake_month,intake_name').eq('program_id',row.id).eq('institution_id',S.institution);
    if(intakeResult.error)throw intakeResult.error;intakes=intakeResult.data||[];
    // Resolve the configured Block / Semester / Term list without allowing
    // stale cached metadata or resolver errors to block the form.
    if(window.CampusAcademicStructure){
     try{structure=await window.CampusAcademicStructure.resolve(S.db,S.institution,prog.value,{refresh:true});}
     catch(structureError){console.warn('Academic structure resolver failed; using programme periods directly.',structureError);}
    }
    periods=structure?.periods?.map(function(x){return typeof x==='string'?x:x.name}).filter(Boolean)||[];
    // program_blocks stores Blocks, Semesters and Terms. Include legacy rows
    // with NULL or differently-cased status values.
    if(!periods.length){
     var periodResult=await S.db.from('program_blocks').select('block_name,block_sequence,status').eq('program_id',row.id).eq('institution_id',S.institution).order('block_sequence',{ascending:true});
     if(periodResult.error)throw periodResult.error;
     periods=(periodResult.data||[]).filter(function(x){return !x.status||String(x.status).toLowerCase()==='active'}).map(function(x){return x.block_name}).filter(Boolean);
    }
   }
   var matching=students.filter(function(x){return !prog.value||String(x.program||'').trim()===String(prog.value)});
  var years=[...new Set(intakes.map(function(x){return String(x.intake_year||'').trim()}).concat(matching.map(function(x){return String(x.intake_year||'').trim()})).filter(function(x){return /^\d{4}$/.test(x)}))].sort();
  year.innerHTML='<option value="">Select intake year</option>'+years.map(function(x){return '<option value="'+esc(x)+'">'+esc(x)+'</option>'}).join('');
  if(!years.length){var y=new Date().getFullYear();year.innerHTML+='<option value="'+y+'">'+y+'</option>'}
  if(selectedYear)year.value=selectedYear;else if(years.includes(String(new Date().getFullYear())))year.value=String(new Date().getFullYear());
  if(!periods.length&&prog.value){
    var legacy=await S.db.from('units_catalog').select('block').eq('institution_id',S.institution).eq('program',prog.value).limit(3000);
    if(legacy.error)throw legacy.error;
    periods=(legacy.data||[]).map(function(x){return x.block}).filter(Boolean);
   }
  var type=structure?.type||row?.structure_type||'Block',singular=type.toLowerCase(),plural=type==='Block'?'Blocks':type==='Semester'?'Semesters':'Terms';
  var label=$('lebPeriodLabel');if(label)label.textContent=singular.charAt(0).toUpperCase()+singular.slice(1);
  if(block){periods=[...new Set(periods.map(String))].sort(function(a,b){return a.localeCompare(b,undefined,{numeric:true})});block.innerHTML='<option value="">Select '+singular+'</option>'+periods.map(function(x){return '<option value="'+esc(x)+'">'+esc(x)+'</option>'}).join('');if(selectedBlock&&!periods.includes(selectedBlock))block.add(new Option(selectedBlock,selectedBlock));if(selectedBlock)block.value=selectedBlock;block.setAttribute('aria-label',singular);}
  if(!prog.dataset.catalogBound){prog.dataset.catalogBound='1';prog.addEventListener('change',function(){if(year)year.value='';if(block)block.value='';loadLecturerExamOptions(false)})}
  if(block&&!block.dataset.unitPeriodBound){block.dataset.unitPeriodBound='1';block.addEventListener('change',function(){loadLecturerUnits()})}
  if(!programs.length)prog.innerHTML='<option value="">No programmes found for this institution</option>';
  await loadLecturerUnits();await refreshNotificationPreview();
 }catch(e){console.warn('Institution programme/intake lookup failed',e);prog.innerHTML='<option value="">Unable to load programmes</option>';year.innerHTML='<option value="">Unable to load intake years</option>';if(block)block.innerHTML='<option value="">Unable to load academic periods</option>';say('Could not load programme and academic period options: '+e.message,'error')}
}
// A search box above the unit list: type part of a name or code, then tap the unit.
function attachUnitSearch(select){
 if($('lebUnitSearch'))return;
 var field=document.createElement('div');field.className='field';
 field.innerHTML='<span>Search unit</span><input id="lebUnitSearch" type="search" autocomplete="off" placeholder="Type a unit name or code" aria-controls="lebUnitResults"><div id="lebUnitResults" role="listbox" hidden style="max-height:220px;overflow:auto;margin-top:6px;border:1px solid #cbd5e1;border-radius:10px;background:#fff"></div>';
 var host=select.closest('label')||select;host.parentNode.insertBefore(field,host);
 var input=field.querySelector('input'),list=field.querySelector('#lebUnitResults');
 var plain=function(v){return String(v||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()};
 var close=function(){list.hidden=true;list.textContent='';input.value=''};
 var choose=function(value){select.value=value;select.dispatchEvent(new Event('change',{bubbles:true}));close()};
 var matches=function(){
  var words=plain(input.value).split(' ').filter(Boolean);
  return Array.from(select.options).filter(function(o){
   if(!o.value||o.value==='other')return false;
   var text=plain(o.textContent),joined=text.replace(/ /g,'');
   return words.every(function(w){return text.indexOf(w)>=0||joined.indexOf(w)>=0});
  });
 };
 var render=function(){
  list.textContent='';
  if(!input.value.trim()){list.hidden=true;return}
  var found=select.disabled?[]:matches();
  if(!found.length){
   var none=document.createElement('div');none.style.cssText='padding:10px 12px;color:#64748b';
   none.textContent=select.disabled?'Select a programme first.':'No unit matches. Choose "Other" in the list below and type it.';
   list.appendChild(none);
  }
  found.slice(0,50).forEach(function(o){
   var b=document.createElement('button');b.type='button';b.setAttribute('role','option');b.textContent=o.textContent;
   b.style.cssText='display:block;width:100%;text-align:left;padding:10px 12px;border:0;border-bottom:1px solid #eef2f7;background:#fff;color:#0f172a;cursor:pointer;font:inherit';
   b.addEventListener('click',function(){choose(o.value)});
   list.appendChild(b);
  });
  list.hidden=false;
 };
 input.addEventListener('input',render);
 input.addEventListener('keydown',function(e){
  // Enter picks the first match instead of saving the whole form.
  if(e.key==='Enter'){e.preventDefault();var found=matches();if(input.value.trim()&&found.length)choose(found[0].value)}
  if(e.key==='Escape'&&!list.hidden){e.preventDefault();e.stopPropagation();close()}
 });
 $('lebExamForm')&&$('lebExamForm').addEventListener('reset',close);
}
async function loadLecturerUnits(){
 var select=$('lebCourse'),program=$('lebProgram')?.value||'',period=$('lebBlock')?.value||'',unitCode=$('lebCode');
 if(!select||!S.db||!S.institution)return;
 attachUnitSearch(select);
 if(!program){
  select.disabled=true;
  select.innerHTML='<option value="">Select a programme first</option>';
  if(unitCode){unitCode.disabled=true;unitCode.placeholder='Select a programme first';unitCode.value='';}
  return;
 }
 select.disabled=false;
 if(unitCode){unitCode.disabled=false;unitCode.placeholder='Optional unit name or code';}
 var previous=select.value;
 select.innerHTML='<option value="">Loading units…</option>';
 try{
  var result=await S.db.from('units_catalog').select('*').eq('institution_id',S.institution).eq('status','active').order('unit_name',{ascending:true}).limit(5000);
  if(result.error)throw result.error;
  var units=(result.data||[]).filter(function(u){return String(u.institution_id||'')===String(S.institution)});
  var norm=function(v){return String(v||'').trim().toUpperCase().replace(/\s+/g,' ')};
  if(program){
   units=units.filter(function(u){var p=u.program||u.program_code||u.target_program||'';return !String(p).trim()||norm(p)===norm(program)});
  }
  if(period){
   var periodUnits=units.filter(function(u){var b=u.block||u.block_name||u.semester||u.term||'';return !String(b).trim()||norm(b)===norm(period)});
   units=periodUnits;
  }
  units.sort(function(a,b){return String(a.unit_name||a.course_name||a.name||'').localeCompare(String(b.unit_name||b.course_name||b.name||''))});
  select.innerHTML='<option value="">Select course / unit</option><option value="other">Other / enter unit below</option>';
  units.forEach(function(u){
   var code=String(u.unit_code||u.course_code||u.code||'').trim();
   var name=String(u.unit_name||u.course_name||u.name||u.title||'').trim();
   var value=code||String(u.id||'');
   if(!value||(!code&&!name))return;
   var opt=document.createElement('option');opt.value=value;opt.textContent=(code?code+' — ':'')+(name||'Unnamed unit');
   opt.dataset.code=code;opt.dataset.name=name;select.appendChild(opt);
  });
  if(previous&&Array.from(select.options).some(function(o){return o.value===previous}))select.value=previous;
  if(!select.dataset.unitBound){
   select.dataset.unitBound='1';
   select.addEventListener('change',function(){
    var option=select.options[select.selectedIndex];
    if(select.value==='other'){$('lebCode').value='';$('lebCode').focus();return}
    if(option&&select.value){$('lebCode').value=option.dataset.code||select.value}
   });
  }
  if(!units.length){
   var opt=document.createElement('option');opt.value='';opt.textContent=program?'No active units found for this programme / period':'No active units found for this institution';select.appendChild(opt);
  }
  console.info('[Lecturer Exam Builder] Loaded institution units:',units.length,'Institution:',S.institution,'Programme:',program,'Period:',period);
 }catch(err){
  console.error('Lecturer unit catalogue load failed:',err);
  select.innerHTML='<option value="">Unable to load units — check institution unit catalogue</option><option value="other">Other / enter unit below</option>';
  say('Could not load course / unit options: '+(err.message||err),'error');
 }
}
async function refreshNotificationPreview(){
 var box=$('lebNotifyPreview');if(!box||!S.db||!S.institution)return;
 var scope=$('lebNotifyScope')?.value||'block',program=$('lebProgram')?.value||'',year=$('lebYear')?.value||'',month=$('lebMonth')?.value||'',block=$('lebBlock')?.value||'';
 if(scope!=='institution'&&!program){box.textContent='Select a programme to calculate recipients.';return}
 if((scope==='block'||scope==='intake')&&!year){box.textContent='Select an intake year to calculate recipients.';return}
 if(scope==='block'&&!block){box.textContent='Select a block/semester to calculate recipients.';return}
 box.textContent='Counting eligible student recipients…';
 try{
  var rows=[],pageSize=1000;
  for(var offset=0;offset<50000;offset+=pageSize){
   var q=S.db.from('consolidated_user_profiles_table').select('user_id,email,full_name,program,block,current_block,current_semester,semester,current_term,term,intake_year,intake_month,status').eq('institution_id',S.institution).eq('role','student').in('status',['approved','active']).order('full_name',{ascending:true}).range(offset,offset+pageSize-1);
   var r=await q;if(r.error)throw r.error;var page=r.data||[];rows=rows.concat(page);if(page.length<pageSize)break;
  }
  var norm=function(v){return String(v||'').trim().toLowerCase().replace(/[_-]+/g,' ').replace(/\s+/g,' ')};
  if(scope!=='institution')rows=rows.filter(function(s){return norm(s.program)===norm(program)});
  if(scope==='block'||scope==='intake')rows=rows.filter(function(s){return String(s.intake_year||'').trim()===String(year).trim()&&(!month||norm(s.intake_month)===norm(month))});
  if(scope==='block')rows=rows.filter(function(s){return norm(s.current_block||s.current_semester||s.current_term||s.block||s.semester||s.term)===norm(block)});
  var validRows=rows.filter(function(s){return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s.email||'').trim())});
  var recipientMap=new Map();
  validRows.forEach(function(s){var email=String(s.email||'').trim().toLowerCase();if(!recipientMap.has(email))recipientMap.set(email,[]);recipientMap.get(email).push(s)});
  var recipients=[...recipientMap.entries()];
  var noEmail=rows.length-validRows.length;
  var escapeHtml=function(v){return String(v??'').replace(/[&<>"']/g,function(ch){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]})};
  var listHtml=recipients.length?recipients.map(function(entry,index){
   var email=entry[0],students=entry[1],names=students.map(function(s){return s.full_name||'Student'}).join(', ');
   var s=students[0],cohort=[s.program,s.intake_month,s.intake_year,s.current_block||s.current_semester||s.current_term||s.block||s.semester||s.term].filter(Boolean).join(' · ');
   return '<tr><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#64748b">'+(index+1)+'</td><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:700;color:#17324d">'+escapeHtml(names)+'</td><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#334155">'+escapeHtml(email)+'</td><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;color:#64748b">'+escapeHtml(cohort)+'</td></tr>';
  }).join(''):'<tr><td colspan="4" style="padding:14px;color:#64748b">No eligible students match this audience yet.</td></tr>';
  box.innerHTML='<div style="font-size:15px;font-weight:800;color:#0a3d62">'+recipients.length.toLocaleString()+' email recipient(s)</div><div style="font-size:12px;font-weight:600;color:#64748b;margin-top:3px">From '+rows.length.toLocaleString()+' eligible student account(s); '+noEmail.toLocaleString()+' missing/invalid email address(es)</div><details style="margin-top:12px;border-top:1px solid #dbe4ee;padding-top:10px"><summary style="cursor:pointer;font-weight:800;color:#0a3d62">Preview students who will receive this email ('+recipients.length.toLocaleString()+')</summary><div style="max-height:280px;overflow:auto;margin-top:9px;border:1px solid #e2e8f0;border-radius:8px;background:#fff"><table style="width:100%;border-collapse:collapse;font-size:12px;text-align:left"><thead style="position:sticky;top:0;background:#f1f5f9;z-index:1"><tr><th style="padding:8px 10px">#</th><th style="padding:8px 10px">Student name</th><th style="padding:8px 10px">Email</th><th style="padding:8px 10px">Programme / intake / block</th></tr></thead><tbody>'+listHtml+'</tbody></table></div></details>';
  box.dataset.recipientCount=String(recipients.length);
  box.dataset.studentAccountCount=String(rows.length);
 }catch(err){console.error('Exam notification recipient preview failed',err);box.textContent='Could not count recipients: '+(err.message||err)}
}
async function pickExamVenueLocation(){var button=$('lebPickLocation'),status=$('lebGeoStatus');if(!navigator.geolocation){if(status)status.textContent='This browser does not support location capture. Enter the coordinates manually.';return}button.disabled=true;button.innerHTML='<i class="fas fa-spinner fa-spin"></i> Finding location…';if(status)status.textContent='Requesting GPS location. Allow location access and wait for an accurate reading…';try{var position=await new Promise(function(resolve,reject){navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,maximumAge:0,timeout:25000})});var lat=Number(position.coords.latitude),lon=Number(position.coords.longitude),accuracy=Number(position.coords.accuracy);if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw new Error('The device returned invalid coordinates.');$('lebGeoLat').value=lat.toFixed(7);$('lebGeoLon').value=lon.toFixed(7);if(status)status.textContent='Location captured: '+lat.toFixed(6)+', '+lon.toFixed(6)+' · GPS accuracy approximately '+(Number.isFinite(accuracy)?Math.round(accuracy)+' m':'unknown')+'. Check that you are physically at the examination venue.';}catch(err){var message=err&&err.code===1?'Location permission was denied. Enable location permission for this site or enter coordinates manually.':err&&err.code===2?'Your current location could not be determined. Move to an area with a clearer GPS signal or enter coordinates manually.':err&&err.code===3?'GPS lookup timed out. Try again outdoors or enter coordinates manually.':(err.message||'Could not capture the venue location.');if(status)status.textContent=message;say(message,'error')}finally{button.disabled=false;button.innerHTML='<i class="fas fa-crosshairs"></i> Use my current location'}}
function renderExamVenues(){var box=$('lebVenueList');if(!box)return;box.innerHTML=S.venues.length?S.venues.map(function(v,i){return '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px;border:1px solid #cbd5e1;border-radius:9px;background:#fff"><div><b style="color:#0a3d62;font-size:12px">'+esc(v.venue_name)+'</b><div style="font-size:11px;color:#64748b">'+Number(v.latitude).toFixed(6)+', '+Number(v.longitude).toFixed(6)+' · '+esc(v.radius_meters)+' m radius</div></div><button type="button" class="leb-btn alt" data-remove-venue="'+i+'" aria-label="Remove venue">Remove</button></div>'}).join(''):'<div style="font-size:11px;color:#64748b">No additional venues added. Add each approved location where students may sit this examination.</div>';box.querySelectorAll('[data-remove-venue]').forEach(function(b){b.onclick=function(){S.venues.splice(Number(b.dataset.removeVenue),1);renderExamVenues()}})}
function addExamVenue(){var type=$('lebVenueType').value,name=$('lebVenue').value.trim(),lat=$('lebGeoLat').value.trim(),lon=$('lebGeoLon').value.trim(),radius=Number($('lebGeoRadius').value||150);if(!name)return say('Enter the name of this examination venue.','error');if(!lat||!lon)return say('Capture or enter latitude and longitude for this venue.','error');if(!Number.isFinite(Number(lat))||Number(lat)<-90||Number(lat)>90||!Number.isFinite(Number(lon))||Number(lon)<-180||Number(lon)>180)return say('The venue coordinates are invalid.','error');if(!Number.isFinite(radius)||radius<10||radius>5000)return say('Geofence radius must be between 10 and 5,000 metres.','error');if(S.venues.some(function(v){return v.venue_name.toLowerCase()===name.toLowerCase()}))return say('This venue has already been added.','warning');S.venues.push({venue_name:name,venue_type:type,latitude:Number(lat),longitude:Number(lon),radius_meters:Math.round(radius)});renderExamVenues();$('lebVenue').value='';$('lebGeoLat').value='';$('lebGeoLon').value='';$('lebGeoStatus').textContent='Venue added. Capture the next venue or save the examination.';say('Approved venue added.','success')}
function brandExamForm(){
 var heading=document.querySelector('#lebExamModal .modal-heading'),inst=window.CURRENT_INSTITUTION;
 if(!heading||!inst)return;
 if(inst.name)heading.querySelector('.eyebrow').textContent=inst.name+' · NEW ASSESSMENT';
 if(/^https:\/\//i.test(inst.logo_url||'')&&!heading.querySelector('.leb-brand-logo')){
  var logo=document.createElement('img');logo.className='leb-brand-logo';logo.alt='';logo.src=inst.logo_url;logo.onerror=function(){logo.remove()};heading.prepend(logo);
 }
}
function openExam(){brandExamForm();S.venues=[];renderExamVenues();var linkToggle=$('lebLinkToggle'),linkPanel=$('lebLinkField');if(linkToggle){linkToggle.setAttribute('aria-pressed','false');linkToggle.style.background='#64748b';linkToggle.querySelector('span').textContent='Enable link';linkToggle.querySelector('i').className='fas fa-toggle-off'}if(linkPanel){linkPanel.hidden=true;linkPanel.style.display='none'}if($('lebLinkState'))$('lebLinkState').textContent='Disabled — students will not be given an online examination link.';var modal=$('lebExamModal');if(!modal)return say('The assessment form could not be loaded. Refresh the page and try again.','error');if(!$('lebDate').value)$('lebDate').value=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Nairobi'}).format(new Date());modal.hidden=false;modal.setAttribute('aria-modal','true');modal.setAttribute('role','dialog');document.body.classList.add('modal-open');refreshNotificationPreview();var first=$('lebTitle');if(first)setTimeout(function(){first.focus()},40)}
async function createExam(e){e.preventDefault();if(S.busy)return;var total=Number($('lebTotal').value),pass=Number($('lebPass').value),dur=Number($('lebDuration').value),fee=Number($('lebMinFee').value),date=$('lebDate').value,time=$('lebTime').value,title=$('lebTitle').value.trim(),program=$('lebProgram').value.trim(),intake=$('lebYear').value,block=$('lebBlock').value;if(!title||!program||!intake||!block||!date||!time)return say('Complete the title, programme, intake year, academic period, date and start time.','error');var invalidFields=[];if($('lebTotal').value.trim()===''||!Number.isFinite(total)||total<=0||total>1000)invalidFields.push('Total marks (enter a number greater than 0 and up to 1,000)');if($('lebPass').value.trim()===''||!Number.isFinite(pass)||pass<0||pass>total)invalidFields.push('Pass mark (enter 0 up to the total marks)');if($('lebDuration').value.trim()===''||!Number.isInteger(dur)||dur<1||dur>600)invalidFields.push('Duration (enter a whole number from 1 to 600 minutes)');if($('lebMinFee').value.trim()!==''&&(!Number.isFinite(fee)||fee<0||fee>100))invalidFields.push('Minimum fee balance (enter 0 to 100%, or leave blank)');if(invalidFields.length)return say('Please correct: '+invalidFields.join('; ')+'. Current values — total: '+$('lebTotal').value+', pass: '+$('lebPass').value+', duration: '+$('lebDuration').value+', minimum fee: '+($('lebMinFee').value||'0 (blank)')+'.','error');var link=null,linkEnabled=$('lebLinkToggle')?.getAttribute('aria-pressed')==='true';if(linkEnabled)link='https://campusnexus.co.ke/exam';var startDateTime=new Date(date+'T'+time+':00'),endDateTime=new Date(startDateTime.getTime()+dur*60000);if(Number.isNaN(startDateTime.getTime()))return say('Invalid assessment date or start time.','error');var unit=$('lebCode').value.trim(),courseSelect=$('lebCourse'),courseOption=courseSelect&&courseSelect.options[courseSelect.selectedIndex],course=courseSelect&&courseSelect.value&&courseSelect.value!=='other'&&courseOption?courseOption.dataset.name||courseOption.textContent:'',courseCode=courseSelect&&courseSelect.value!=='other'&&courseOption?courseOption.dataset.code||courseSelect.value:unit;var payload={institution_id:S.institution,notification_scope:$('lebNotifyScope')?.value||'block',notification_enabled:!!$('lebNotifyEnabled')?.checked,marking_mode:$('lebMarkingMode')?$('lebMarkingMode').value:'lecturer',title:title,exam_name:title,exam_type:$('lebType').value,exam_basis:$('lebBasis').value,course_name:course||unit||null,course_code:courseCode||null,duration_minutes:dur,total_marks:total,marks_out_of:total,MARKS:String(total),pass_mark:pass,min_fee_balance:fee,online_link:link,exam_link:link,program_type:program,target_program:program,block:block,block_term:block,intake_year:Number(intake),intake_month:$('lebMonth').value||null,exam_date:date,exam_start_time:time,start_time:startDateTime.toISOString(),end_time:endDateTime.toISOString(),marks_entry_deadline:$('lebDeadline').value||null,description:$('lebVenue').value.trim()?'Venue: '+$('lebVenue').value.trim():null,status:'draft',approval_status:'pending',approved_by:null,approved_at:null,rejection_reason:null,is_active:true,is_published:false,created_by:S.user,created_by_actor:S.user};if(ADMIN_HOST)payload.is_main_exam=['EXAM','END_TERM'].includes(payload.exam_type);var b=$('lebExamSave');S.busy=true;b.disabled=true;b.textContent='Saving assessment…';try{var geoLat=$('lebGeoLat').value.trim(),geoLon=$('lebGeoLon').value.trim(),geoRadius=Number($('lebGeoRadius').value||150);var allowedVenues=S.venues.slice();if(geoLat||geoLon){if(!geoLat||!geoLon)throw Error('Enter both coordinates for the current venue, or add it after GPS capture.');if(!Number.isFinite(Number(geoLat))||Number(geoLat)<-90||Number(geoLat)>90||!Number.isFinite(Number(geoLon))||Number(geoLon)>180||Number(geoLon)<-180)throw Error('Attendance coordinates are invalid.');if(!Number.isFinite(geoRadius)||geoRadius<10||geoRadius>5000)throw Error('Geofence radius must be between 10 and 5,000 metres.');var currentVenueName=$('lebVenue').value.trim()||'Examination venue';if(!allowedVenues.some(function(v){return v.venue_name.toLowerCase()===currentVenueName.toLowerCase()}))allowedVenues.push({venue_name:currentVenueName,venue_type:$('lebVenueType').value,latitude:Number(geoLat),longitude:Number(geoLon),radius_meters:Math.round(geoRadius)})}var attendanceMode=$('lebAttendanceMode').value==='flexible'?'flexible':'static';if(attendanceMode==='static'&&!allowedVenues.length)throw Error('Static attendance requires at least one approved GPS venue.');var attendanceSession={session_title:title+' — Exam attendance',title:title+' — Exam attendance',session_date:new Date(date+'T'+time+':00+03:00').toISOString(),session_time:time+':00',session_end_time:endDateTime.toISOString(),session_end_date:date,target_program:program,program_type:program,target_block:block,block_term:block,intake_year:String(intake),session_type:'EXAMINATION',location_name:$('lebVenue').value.trim()||'Examination venue',target_latitude:allowedVenues[0].latitude,target_longitude:allowedVenues[0].longitude,target_radius:allowedVenues[0].radius_meters,allowed_venues:allowedVenues,attendance_mode:attendanceMode,unit_name:course||unit||null,unit_code:courseCode||unit||null,course_id:uuidOrNull(courseSelect&&courseSelect.value!=='other'?courseSelect.value:null),created_by:S.user,lecturer_id:S.user,institution_id:S.institution,approval_status:ADMIN_HOST?'approved':'pending',status:'scheduled',is_active:false,capacity:0,is_tvet:program==='PTE'||program==='TVET',created_at:new Date().toISOString()};var sessionResult=await S.db.from('scheduled_sessions').insert(attendanceSession).select('id').single();if(sessionResult.error)throw new Error('Could not create the exam attendance session: '+sessionResult.error.message);payload.attendance_session_id=sessionResult.data.id;var res=await S.db.from('exams').insert(payload).select('*').single();if(res.error){await S.db.from('scheduled_sessions').delete().eq('id',sessionResult.data.id).eq('created_by',S.user);throw res.error;}res.data.attendance_session_id=sessionResult.data.id;$('lebExamModal').hidden=true;document.body.classList.remove('modal-open');$('lebExamForm').reset();$('lebTime').value='09:00';$('lebTotal').value='100';$('lebPass').value='60';$('lebDuration').value='120';$('lebMinFee').value='0';say('Assessment saved with its dedicated attendance session. Now add its questions; students see it once it is approved.','success');if(ADMIN_HOST){if(window.onExamFormSaved)await window.onExamFormSaved(res.data.id,title);return}await loadExams();var ex=S.exams.find(function(x){return String(x.id)===String(res.data.id)})||res.data;openQuestions(ex)}catch(err){console.error('Lecturer assessment create failed',err);say('Could not save assessment: '+(err.message||err),'error')}finally{S.busy=false;b.disabled=false;b.textContent='Save assessment'}}
async function loadExams(){
 var box=$('lebList');box.textContent='Loading your examinations…';
 try{
  var res=await S.db.from('exams').select('*').eq('institution_id',S.institution).order('created_at',{ascending:false}).limit(1000);
  if(res.error)throw res.error;
  S.exams=(res.data||[]).filter(function(x){return S.owners.includes(String(x.created_by||''))||S.owners.includes(String(x.lecturer_id||''))||S.owners.includes(String(x.created_by_user_id||''))});var linkedIds=S.exams.map(function(x){return x.attendance_session_id}).filter(Boolean);if(linkedIds.length){var attendanceRows=await S.db.from('scheduled_sessions').select('id,is_active,status').in('id',linkedIds);if(attendanceRows.error)throw attendanceRows.error;var attendanceMap=new Map((attendanceRows.data||[]).map(function(x){return [String(x.id),x]}));S.exams.forEach(function(x){var a=attendanceMap.get(String(x.attendance_session_id||''));x.attendance_is_active=!!(a&&a.is_active&&a.status==='active')})}
  if(!S.exams.length){box.innerHTML='<div class="leb-empty"><i class="fas fa-folder-open"></i><b>No examinations created yet</b><p class="leb-muted">Select “Create exam / CAT” to create your first assessment.</p></div>';return}
  // A pending assessment is ready for the reviewer only once it has questions.
  var questionCounts=new Map();
  await Promise.all(S.exams.filter(function(x){return String(x.approval_status||'').toLowerCase()==='pending'}).map(async function(x){
   var c=await S.db.from('exam_questions').select('id',{count:'exact',head:true}).eq('exam_id',x.id);
   if(!c.error)questionCounts.set(String(x.id),c.count||0);
  }));
  var approved=0,pending=0,draft=0;
  S.exams.forEach(function(x){var st=String(x.approval_status||x.status||'pending').toLowerCase().replace(/[ -]+/g,'_');if(['approved','released','published'].includes(st))approved++;else if(['draft'].includes(st))draft++;else pending++});
  var rows=S.exams.map(function(x){
   var title=x.title||x.exam_name||'Untitled assessment',type=x.exam_type||'Assessment';
   var status=String(x.approval_status||x.status||'pending').toLowerCase().replace(/[ -]+/g,'_');
   var statusClass=['approved','released','published'].includes(status)?'approved':['rejected','returned'].includes(status)?status:status==='draft'?'draft':status==='submitted'?'submitted':'pending';
   var statusLabel=status.replace(/_/g,' ');
   if(status==='pending'&&questionCounts.has(String(x.id))){var n=questionCounts.get(String(x.id));statusLabel=n?'Sent for approval · '+n+' question'+(n===1?'':'s'):'Add questions to send for approval'}
   var period=x.block_term||x.block||x.semester||x.term||'Academic period not set';
   var dateValue=x.exam_date||x.scheduled_date||'Date not set';
   var timeValue=x.exam_start_time||x.start_time||'Time not set';
   var duration=x.duration_minutes?esc(x.duration_minutes)+' min':'Duration not set';
   var unit=x.course_code||x.course_name||x.unit_name||'Unit not specified';
   var attendanceState=x.attendance_session_id?(x.attendance_is_active?'Open':'Scheduled'):'Not linked';var attendanceButton=x.attendance_session_id?'<button class="leb-question-action" type="button" data-attendance-toggle="'+esc(x.id)+'" data-session-id="'+esc(x.attendance_session_id)+'" data-active="'+(x.attendance_is_active?'1':'0')+'">'+(x.attendance_is_active?'Close attendance':'Open attendance')+'</button>':'<button class="leb-question-action" type="button" data-attendance-create="'+esc(x.id)+'">Create attendance</button>';var state=statusClass==='approved'?'approved':'waiting';return '<tr data-state="'+state+'"><td><span class="leb-exam-name">'+esc(title)+'</span><div class="leb-exam-meta"><span class="leb-type-chip">'+esc(type)+'</span><span>'+esc(unit)+'</span></div></td><td><span class="leb-program-chip">'+esc(x.target_program||x.program_type||'Programme not set')+'</span><span class="leb-period">'+esc(period)+'</span></td><td><span class="leb-schedule-date">'+esc(dateValue)+'</span><span class="leb-schedule-meta">'+esc(timeValue)+' · '+duration+'</span></td><td><span class="leb-approval '+statusClass+'">'+esc(statusLabel)+'</span></td><td><div class="leb-exam-actions-stack"><button class="leb-question-action leb-manage-questions" type="button" data-qexam="'+esc(x.id)+'"><i class="fas fa-list-check"></i><span>Add / view questions</span></button><div class="leb-attendance-action"><small class="leb-attendance-state">Attendance: '+attendanceState+'</small>'+attendanceButton+'</div></div></td></tr>';
  }).join('');
  box.innerHTML='<div class="leb-exam-stats"><div class="leb-exam-stat"><span>My assessments</span><strong>'+S.exams.length+'</strong></div><div class="leb-exam-stat"><span>Approved</span><strong>'+approved+'</strong></div><div class="leb-exam-stat"><span>Awaiting review / draft</span><strong>'+(pending+draft)+'</strong></div></div><div class="leb-toolbar"><input id="lebExamSearch" type="search" placeholder="Search by title, unit or programme" aria-label="Search my assessments"><div class="leb-filters" role="group" aria-label="Filter by approval"><button type="button" class="active" data-filter="all">All</button><button type="button" data-filter="waiting">Waiting</button><button type="button" data-filter="approved">Approved</button></div></div><div class="leb-table-wrap"><table class="leb-table"><thead><tr><th>Examination</th><th>Programme / Academic period</th><th>Schedule</th><th>Approval</th><th>Actions</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
  var search=box.querySelector('#lebExamSearch'),filter='all';
  var narrow=function(){var term=search.value.trim().toLowerCase();box.querySelectorAll('tbody tr').forEach(function(tr){tr.hidden=(filter!=='all'&&tr.dataset.state!==filter)||(!!term&&tr.cells[0].textContent.concat(' ',tr.cells[1].textContent).toLowerCase().indexOf(term)<0)})};
  search.addEventListener('input',narrow);
  box.querySelectorAll('[data-filter]').forEach(function(b){b.onclick=function(){filter=b.dataset.filter;box.querySelectorAll('[data-filter]').forEach(function(x){x.classList.toggle('active',x===b)});narrow()}});
  box.querySelectorAll('[data-qexam]').forEach(function(b){b.onclick=function(){var ex=S.exams.find(function(x){return String(x.id)===b.dataset.qexam});if(ex)openQuestions(ex)}});
  box.querySelectorAll('[data-attendance-create]').forEach(function(b){b.onclick=async function(){var ex=S.exams.find(function(x){return String(x.id)===b.dataset.attendanceCreate});if(!ex)return;b.disabled=true;try{var venue=String(ex.description||'').replace(/^Venue:\s*/i,'')||'Examination venue';var row={session_title:(ex.title||ex.exam_name||'Examination')+' — Exam attendance',title:(ex.title||ex.exam_name||'Examination')+' — Exam attendance',session_date:new Date(String(ex.exam_date||'')+'T'+String(ex.exam_start_time||'09:00').slice(0,5)+':00+03:00').toISOString(),session_time:String(ex.exam_start_time||'09:00').slice(0,5)+':00',session_end_time:ex.end_time||null,target_program:ex.target_program||ex.program_type,program_type:ex.target_program||ex.program_type,target_block:ex.block_term||ex.block,block_term:ex.block_term||ex.block,intake_year:String(ex.intake_year||''),session_type:'EXAMINATION',location_name:venue, target_radius:150,unit_name:ex.course_name||ex.course_code||null,unit_code:ex.course_code||null,course_id:uuidOrNull(ex.course_id),created_by:S.user,lecturer_id:S.user,institution_id:S.institution,approval_status:'pending',status:'scheduled',is_active:false,capacity:0,created_at:new Date().toISOString()};var attendanceSessionId=window.crypto&&typeof window.crypto.randomUUID==='function'?window.crypto.randomUUID():null;if(!attendanceSessionId)throw Error('This browser cannot securely create an attendance session ID. Please update your browser and retry.');row.id=attendanceSessionId;var made=await S.db.from('scheduled_sessions').insert(row).select('id').maybeSingle();if(made.error)throw made.error;var savedSessionId=made.data&&made.data.id;if(!savedSessionId){var verifySession=await S.db.from('scheduled_sessions').select('id').eq('id',attendanceSessionId).eq('created_by',S.user).eq('institution_id',S.institution).maybeSingle();if(verifySession.error)throw verifySession.error;savedSessionId=verifySession.data&&verifySession.data.id}if(!savedSessionId)throw Error('The attendance session could not be confirmed after saving. Check scheduled_sessions insert/select permissions for your institution.');var linked=await S.db.from('exams').update({attendance_session_id:savedSessionId}).eq('id',ex.id).eq('institution_id',S.institution).select('id').maybeSingle();if(linked.error)throw linked.error;var linkedExamId=linked.data&&linked.data.id;if(!linkedExamId){var verifyLink=await S.db.from('exams').select('id,attendance_session_id').eq('id',ex.id).eq('institution_id',S.institution).maybeSingle();if(verifyLink.error)throw verifyLink.error;if(String(verifyLink.data&&verifyLink.data.attendance_session_id||'')===String(savedSessionId))linkedExamId=verifyLink.data.id}if(!linkedExamId){await S.db.from('scheduled_sessions').delete().eq('id',savedSessionId).eq('created_by',S.user).eq('institution_id',S.institution);throw Error('The session was created but could not be linked to this examination. Verify exam update permissions for your institution; the unused session was rolled back.')}say('Attendance session created and linked to this exam.','success');await loadExams()}catch(err){console.error('Create exam attendance failed',err);say('Could not create attendance session: '+(err.message||err),'error')}finally{b.disabled=false}}});
  box.querySelectorAll('[data-attendance-toggle]').forEach(function(b){b.onclick=async function(){var opening=b.dataset.active!=='1',sessionId=b.dataset.sessionId;if(!sessionId)return;b.disabled=true;try{var patch=opening?{status:'active',is_active:true,opened_at:new Date().toISOString(),closed_at:null,opened_by:S.user}:{status:'closed',is_active:false,closed_at:new Date().toISOString()};var changed=await S.db.from('scheduled_sessions').update(patch).eq('id',sessionId).eq('created_by',S.user).eq('institution_id',S.institution).select('id').maybeSingle();if(changed.error)throw changed.error;var changedId=changed.data&&changed.data.id;if(!changedId){var verify=await S.db.from('scheduled_sessions').select('id,status,is_active').eq('id',sessionId).eq('created_by',S.user).eq('institution_id',S.institution).maybeSingle();if(verify.error)throw verify.error;var expectedStatus=opening?'active':'closed';if(verify.data&&String(verify.data.status||'').toLowerCase()===expectedStatus&&verify.data.is_active===opening)changedId=verify.data.id}if(!changedId)throw Error('The attendance session was not updated. No matching session row was returned; check lecturer ownership and institution attendance-session update/select policies.');say(opening?'Exam attendance is now open for student sign-in.':'Exam attendance has been closed.','success');await loadExams()}catch(err){console.error('Toggle exam attendance failed',err);say('Could not update attendance session: '+(err.message||err),'error')}finally{b.disabled=false}}});
 }catch(err){box.textContent='Unable to load your exams: '+err.message}
}
function openQuestions(ex){S.exam=ex;$('lebExamName').textContent=ex.title||ex.exam_name||'';$('lebQuestionModal').classList.add('open')}
function toggleOptions(){var show=$('lebKind').value==='mcq';['lebA','lebB','lebC','lebD','lebAnswer'].forEach(function(id){$(id).closest('label').style.display=show?'flex':'none'})}
// Reads a pasted or uploaded question paper. Understands the common ways people mark the
// answer: "Answer: B", "Ans: b) text", the option's full text, a * or ✓ on the option,
// or an "Answer key" list at the end of the paper.
var LETTERS=['A','B','C','D'];
var OPTION_LINE=/^([*✓✔]\s*)?\(?([A-Ea-e])\s*[).:\]]\s*(.*)$/;
var ANSWER_LINE=/^\**\s*(?:the\s+)?(?:(?:correct|right)\s+(?:answer|option|response)|correct|answer|ans|key)\s*(?:is\s*[:=\-–]?|[:=\-–.])\s*(.*)$/i;
var KEY_LINE=/^(?:marking\s*(?:key|scheme|guide)|rubric|expected\s*answers?|model\s*answer)\s*[:=\-–]?\s*(.*)$/i;
var QUESTION_START=/^\s*(?:(?:Q(?:uestion)?\s*)?\d{1,3}\s*[).:\-]\s+|Question\s+\d{1,3}\b\s*[).:\-]?\s*)/i;
function plain(v){return String(v||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
// "B. To generate knowledge", "(b)", "option B" or the option's own words -> "B".
function answerLetter(value,options){
 var v=String(value||'').replace(/\*/g,'').replace(/^\s*(?:option|letter|choice)\s+/i,'').trim();
 if(!v)return {letter:''};
 var byText=function(t){t=plain(t);return t?LETTERS.filter(function(k){return plain(options[k])===t}):[]};
 var whole=byText(v);if(whole.length===1)return {letter:whole[0]};
 var m=v.match(/^\(?\s*([A-Da-d])\s*(?:[).:\]\-–,;]+\s*(.*))?$/);
 if(!m){var spaced=v.match(/^([A-D])\s+(.+)$/);if(spaced&&plain(spaced[2])===plain(options[spaced[1]]))m=spaced}
 if(m){
  var letter=m[1].toUpperCase(),other=byText(m[2]);
  if(other.length===1&&other[0]!==letter)return {letter:letter,clash:other[0]};
  return {letter:letter};
 }
 var near=LETTERS.filter(function(k){var o=plain(options[k]),t=plain(v);return o&&t.length>5&&(o.indexOf(t)>=0||t.indexOf(o)>=0)});
 return near.length===1?{letter:near[0]}:{letter:'',unread:v};
}
function validateQuestion(q){
 var errors=[];
 if(!q.question_text)errors.push('The question text is empty.');
 if(q.question_type==='mcq'){
  LETTERS.forEach(function(k){if(!q['option_'+k.toLowerCase()])errors.push('Option '+k+' is missing.')});
  if(q.has_option_e)errors.push('Only options A–D are supported. Remove option E.');
  if(!q.correct_answer)errors.push('Tap the correct option.');
  else if(!q['option_'+q.correct_answer.toLowerCase()])errors.push('The answer must be one of A–D.');
 }else if(!String(q.marking_key||'').trim())errors.push('Add a marking key.');
 q.validation_errors=errors;return q;
}
// Lines like "1. B" or "1-B, 2-C" under an "Answer key" heading at the end of the paper.
function takeAnswerKey(lines){
 for(var i=lines.length-1;i>=0;i--){
  if(!/^\s*(?:answer\s*key|answers|marking\s*key|key)\s*:?\s*$/i.test(lines[i]))continue;
  var rest=lines.slice(i+1).join(' '),pair=/(\d{1,3})\s*[).:\-–=]?\s*\(?([A-Da-d])\b\)?/g,map={},m,count=0;
  while((m=pair.exec(rest))){map[Number(m[1])]=m[2].toUpperCase();count++}
  if(count&&!rest.replace(pair,'').replace(/[\s,;|.]+/g,''))return {lines:lines.slice(0,i),map:map};
 }
 return {lines:lines,map:{}};
}
function parse(src){
 var all=[];
 String(src||'').replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ').split('\n').forEach(function(line){
  // Options typed on one line: "A. x   B. y   C. z   D. w"
  if(/(^|\s)\(?[Aa][).]\s*\S.*\s\(?[Bb][).]\s*\S.*\s\(?[Cc][).]\s*\S/.test(line)&&!ANSWER_LINE.test(line.trim()))line=line.replace(/\s+(?=\(?[B-Eb-e][).]\s*\S)/g,'\n').replace(/\s+(?=\(?[Aa][).]\s*\S)/,'\n');
  Array.prototype.push.apply(all,line.split('\n'));
 });
 var key=takeAnswerKey(all),parts=[],cur=[];
 key.lines.forEach(function(line){if(QUESTION_START.test(line)&&cur.some(function(x){return x.trim()})){parts.push(cur);cur=[]}cur.push(line)});
 if(cur.length)parts.push(cur);
 // Headings and instructions above question 1 are not a question.
 var numbered=parts.filter(function(p){return QUESTION_START.test((p.find(function(x){return x.trim()})||''))});
 if(numbered.length)parts=numbered;
 var out=[];
 parts.forEach(function(part){
  var stem=[],options={},answer='',starred='',marks=1,keyLines=[],inKey=false,declared='',last='',number=0;
  part.map(function(x){return x.trim()}).filter(Boolean).forEach(function(line,index){
   if(index===0){var n=line.match(/\d{1,3}/);if(QUESTION_START.test(line)&&n)number=Number(n[0]);line=line.replace(QUESTION_START,'').trim();if(!line)return}
   var inline=line.match(/[\[(]\s*(\d+)\s*(?:marks?|mks?|pts?)\s*[\])]/i);
   if(inline){marks=Number(inline[1]);line=line.replace(inline[0],'').trim();if(!line)return}
   var option=index===0?null:line.match(OPTION_LINE),ans=line.match(ANSWER_LINE),k=line.match(KEY_LINE),m;
   if(k){inKey=true;if(k[1])keyLines.push(k[1])}
   else if(ans){answer=ans[1].trim();inKey=false;last=''}
   else if(inKey)keyLines.push(line);
   else if(option){
    var letter=option[2].toUpperCase(),value=option[3].trim(),marked=!!option[1];
    var tail=value.match(/\s*(?:\*+|✓|✔|[\[(]\s*(?:correct(?:\s*answer)?|✓)\s*[\])])\s*$/i);
    if(tail){marked=true;value=value.slice(0,tail.index).trim()}
    if(marked)starred=starred?'?':letter;
    options[letter]=value;last=letter;
   }
   else if((m=line.match(/^(?:marks?\s*[:=]\s*)?(\d+)\s*(?:marks?|mks?|pts?)$/i)||line.match(/^marks?\s*[:=]\s*(\d+)$/i)))marks=Number(m[1]);
   else if((m=line.match(/^(?:type|question\s*type)\s*[:=\-]\s*(mcq|multiple\s*choice|short\s*answer|essay|long\s*answer|written)\s*$/i)))declared=m[1].toLowerCase().replace(/\s+/g,'_');
   else if(last&&options[last]!==undefined)options[last]=(options[last]+' '+line).trim();
   else stem.push(line);
  });
  var text=stem.join(' ').trim();if(!text&&!Object.keys(options).length)return;
  if(!answer&&starred&&starred!=='?')answer=starred;
  if(!answer&&key.map[number])answer=key.map[number];
  var isMcq=Object.keys(options).length>0||/^[A-D]$/i.test(answer);
  var type=/essay|long|written/.test(declared)?'essay':declared==='short_answer'?'short_answer':isMcq?'mcq':keyLines.length?'essay':'short_answer';
  var found=type==='mcq'?answerLetter(answer,options):{letter:''};
  // For written questions an "Answer:" line is the marking key.
  if(type!=='mcq'&&answer&&!keyLines.length)keyLines.push(answer);
  var q=validateQuestion({question_text:text,question_type:type,marks:Math.max(1,Math.round(marks)||1),option_a:options.A||'',option_b:options.B||'',option_c:options.C||'',option_d:options.D||'',has_option_e:!!options.E,correct_answer:found.letter,marking_key:keyLines.join('\n').trim()});
  if(found.clash)q.validation_errors.push('The answer says '+found.letter+' but its words match option '+found.clash+'. Tap the right one.'),q.correct_answer='';
  out.push(q);
 });
 return out;
}
// One card per question: tap an option to set the answer, change marks, or remove it.
function preview(id,qs){
 var el=$(id),save=$(id==='lebPastePreview'?'lebPasteSave':'lebFileSave');el.hidden=false;
 var bad=qs.filter(function(q){return q.validation_errors.length}).length;
 if(save){save.disabled=!qs.length||!!bad;save.textContent=qs.length&&!bad?'Save '+qs.length+' question'+(qs.length===1?'':'s'):'Save extracted questions'}
 if(!qs.length){el.innerHTML='<p class="leb-muted">No numbered questions found. Start each question with a number, for example “1.”</p>';return}
 var total=qs.reduce(function(n,q){return n+q.marks},0);
 el.innerHTML='<div class="leb-summary '+(bad?'bad':'good')+'">'+qs.length+' question'+(qs.length===1?'':'s')+' · '+total+' marks · '+(bad?bad+' need'+(bad===1?'s':'')+' attention':'ready to save')+'</div>'+qs.map(function(q,i){
  var errors=q.validation_errors;
  return '<div class="leb-card'+(errors.length?' bad':'')+'" data-i="'+i+'"><div class="leb-card-head"><b>'+(i+1)+'. '+esc(q.question_text)+'</b><span class="leb-card-tools"><label>Marks <input type="number" min="1" max="100" value="'+q.marks+'" data-marks></label><button type="button" data-remove aria-label="Remove question '+(i+1)+'">Remove</button></span></div>'+
   (q.question_type==='mcq'?'<div class="leb-options">'+LETTERS.map(function(k){var right=q.correct_answer===k;return '<button type="button" class="leb-option'+(right?' right':'')+'" data-answer="'+k+'" aria-pressed="'+right+'"><i>'+k+'</i><span>'+esc(q['option_'+k.toLowerCase()]||'Missing')+'</span>'+(right?'<em>✓ Answer</em>':'')+'</button>'}).join('')+'</div>'
   :'<label class="leb-key">Marking key<textarea data-key rows="2" placeholder="What earns the marks">'+esc(q.marking_key)+'</textarea></label>')+
   (errors.length?'<small class="leb-card-error">'+errors.map(esc).join(' ')+'</small>':'')+'</div>';
 }).join('');
 el.onclick=function(e){
  var card=e.target.closest('[data-i]');if(!card)return;var i=Number(card.dataset.i);
  var option=e.target.closest('[data-answer]');
  if(option){qs[i].correct_answer=option.dataset.answer;validateQuestion(qs[i]);preview(id,qs)}
  else if(e.target.closest('[data-remove]')){qs.splice(i,1);preview(id,qs)}
 };
 el.onchange=function(e){
  var card=e.target.closest('[data-i]');if(!card)return;var q=qs[Number(card.dataset.i)];
  if(e.target.matches('[data-marks]'))q.marks=Math.max(1,Math.round(Number(e.target.value))||1);
  else if(e.target.matches('[data-key]'))q.marking_key=e.target.value.trim();
  else return;
  validateQuestion(q);preview(id,qs);
 };
}
// Word files: keep list numbering and bold, which plain text extraction would throw away.
function docxLines(html){
 var doc=new DOMParser().parseFromString(html,'text/html'),lines=[],number=0;
 var allBold=function(node){var t=node.textContent.trim();if(!t)return false;var b=Array.prototype.map.call(node.querySelectorAll('strong'),function(s){return s.textContent}).join('').trim();return b===t};
 var own=function(li){var c=li.cloneNode(true);c.querySelectorAll('ol,ul').forEach(function(x){x.remove()});return c};
 function list(el,depth){
  var items=Array.prototype.filter.call(el.children,function(c){return c.tagName==='LI'});
  // A flat list of four under a question is its options.
  var asOptions=depth>0||(items.length===4&&!items.some(function(li){return li.querySelector('ol,ul')})&&lines.length>0&&!OPTION_LINE.test(lines[lines.length-1]));
  items.forEach(function(li,i){
   var node=own(li),text=node.textContent.trim();
   if(asOptions){if(!OPTION_LINE.test(text))text=(LETTERS[i]||'E')+'. '+text;if(allBold(node))text+=' *';}
   else if(!QUESTION_START.test(text))text=(++number)+'. '+text;
   lines.push(text);
   li.querySelectorAll(':scope > ol, :scope > ul').forEach(function(sub){list(sub,depth+1)});
  });
 }
 Array.prototype.forEach.call(doc.body.children,function(el){
  if(el.tagName==='OL'||el.tagName==='UL'){list(el,0);return}
  if(el.tagName==='TABLE'){el.querySelectorAll('tr').forEach(function(tr){lines.push(Array.prototype.map.call(tr.children,function(td){return td.textContent.trim()}).join(' '))});return}
  el.innerHTML.split(/<br\s*\/?>/i).forEach(function(chunk){
   var span=doc.createElement('span');span.innerHTML=chunk;var text=span.textContent.trim();
   if(OPTION_LINE.test(text)&&allBold(span))text+=' *';
   var m=text.match(QUESTION_START);if(m){var n=text.match(/\d+/);if(n)number=Number(n[0])}
   lines.push(text);
  });
 });
 return lines.join('\n');
}
async function manualSave(e){e.preventDefault();var type=$('lebKind').value,q={question_text:$('lebStem').value.trim(),question_type:type,marks:+$('lebMarks').value||1,option_a:$('lebA').value.trim()||null,option_b:$('lebB').value.trim()||null,option_c:$('lebC').value.trim()||null,option_d:$('lebD').value.trim()||null,correct_answer:type==='mcq'?$('lebAnswer').value.trim():'',marking_key:type==='mcq'?'':$('lebMarkingKey').value.trim()};if(!q.question_text)return say('Enter a question.','error');if(type==='mcq'&&(!q.option_a||!q.option_b||!q.option_c||!q.option_d||!q.correct_answer))return say('MCQs require four options and the correct answer.','error');if(type!=='mcq'&&!q.marking_key)return say('Add a marking key for written questions.','error');await saveBatch([q],$('lebManualSave'));$('lebStem').value=''}
async function nextNumber(){var r=await S.db.from('exam_questions').select('question_number').eq('exam_id',S.exam.id).order('question_number',{ascending:false}).limit(1);if(r.error)throw r.error;return +(r.data&&r.data[0]&&r.data[0].question_number||0)+1}
async function saveBatch(qs,b){if(!S.exam||!qs||!qs.length)return say('Select one of your own exams and add questions first.','error');if(S.busy)return;S.busy=true;var old=b.textContent;b.disabled=true;b.textContent='Saving…';try{var n=await nextNumber(),rows=qs.map(function(q,i){if(!q.question_text)throw Error('A question is empty.');if(q.validation_errors&&q.validation_errors.length)throw Error('Question '+(i+1)+': '+q.validation_errors.join(' '));if(q.question_type==='mcq'&&(!q.option_a||!q.option_b||!q.option_c||!q.option_d||!q.correct_answer))throw Error('Question '+(i+1)+': MCQs require options A–D and a correct answer.');if(q.question_type!=='mcq'&&!String(q.marking_key||'').trim())throw Error('Question '+(i+1)+': add a marking key.');return {exam_id:S.exam.id,question_number:n+i,question_text:q.question_text,question_type:q.question_type||'short_answer',option_a:q.option_a||'',option_b:q.option_b||'',option_c:q.option_c||'',option_d:q.option_d||'',correct_answer:q.correct_answer||'',marking_key:q.marking_key||null,marks:Number(q.marks)||1,status:ADMIN_HOST?'approved':'pending',created_by:S.user,lecturer_id:S.user}});var r=await S.db.from('exam_questions').insert(rows);if(r.error)throw r.error;var examState=String(S.exam.approval_status||'pending').toLowerCase();var note=examState==='rejected'?rows.length+' question(s) saved. The assessment has gone back to your HOD/administrator for approval.':examState==='pending'?rows.length+' question(s) saved. The assessment is with your HOD/administrator for approval.':rows.length+' question(s) saved to your examination.';$('lebFeedback').textContent=note;say(note,'success');if(ADMIN_HOST){if(window.onQuestionsSaved)window.onQuestionsSaved(S.exam.id)}else loadExams();if(b.id==='lebPasteSave'){$('lebPasteText').value='';$('lebPastePreview').hidden=true;S.paste=[]}if(b.id==='lebFileSave'){$('lebFilePreview').hidden=true;$('lebFileStatus').textContent='Questions saved.';S.file=[]}if(b.id==='lebManualSave')$('lebManualForm').reset()}catch(err){console.error(err);say('Could not save questions: '+err.message,'error');$('lebFeedback').textContent=err.message}finally{S.busy=false;b.disabled=false;b.textContent=old}}
async function loadMyQuestions(){
 var box=$('lebMyQuestionsList'),edit=$('lebQuestionEditArea');
 if(!S.exam||!box)return;
 box.textContent='Loading your saved questions…';if(edit)edit.innerHTML='';
 try{
  var r=await S.db.from('exam_questions').select('id,exam_id,question_number,question_text,question_type,option_a,option_b,option_c,option_d,correct_answer,marking_key,marks,status,created_by,lecturer_id,rejection_reason').eq('exam_id',S.exam.id).eq('lecturer_id',S.user).order('question_number',{ascending:true});
  if(r.error)throw r.error;
  var rows=r.data||[];
  if(!rows.length){box.innerHTML='<p class="leb-muted">No saved questions found for this examination yet.</p>';return}
  box.innerHTML='<div class="leb-muted"><b>'+rows.length+' saved question(s)</b></div>'+rows.map(function(q){return '<div class="leb-q"><div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap"><div style="flex:1;min-width:180px"><b>'+q.question_number+'. '+esc(q.question_text)+'</b><small>'+esc(q.question_type||'short_answer')+' · '+Number(q.marks||1)+' mark(s) · '+esc(q.status||'pending')+(q.rejection_reason?' · '+esc(q.rejection_reason):'')+'</small>'+(q.question_type==='mcq'?'<small>A. '+esc(q.option_a)+' · B. '+esc(q.option_b)+' · C. '+esc(q.option_c)+' · D. '+esc(q.option_d)+'</small>':'')+'</div><div class="leb-actions"><button type="button" class="leb-btn alt" data-edit-question="'+esc(q.id)+'">Edit</button><button type="button" class="leb-btn" style="background:#b91c1c" data-delete-question="'+esc(q.id)+'">Delete</button></div></div></div>'}).join('');
  box.querySelectorAll('[data-edit-question]').forEach(function(b){b.onclick=function(){var q=rows.find(function(x){return String(x.id)===b.dataset.editQuestion});if(q)renderQuestionEditor(q)}});
  box.querySelectorAll('[data-delete-question]').forEach(function(b){b.onclick=async function(){var q=rows.find(function(x){return String(x.id)===b.dataset.deleteQuestion});if(!q)return;if(!confirm('Delete question '+q.question_number+'? This cannot be undone.'))return;b.disabled=true;try{var d=await S.db.from('exam_questions').delete().eq('id',q.id).eq('exam_id',S.exam.id).eq('lecturer_id',S.user).select('id');if(d.error)throw d.error;if(!d.data||!d.data.length)throw Error('No question was deleted. Check ownership or permissions.');say('Question deleted.','success');await loadMyQuestions()}catch(e){console.error(e);say('Could not delete question: '+e.message,'error');b.disabled=false}}});
 }catch(e){console.error('Load lecturer-owned questions failed',e);box.textContent='Could not load your questions: '+e.message}
}
function renderQuestionEditor(q){
 var area=$('lebQuestionEditArea');if(!area)return;
 var mcq=q.question_type==='mcq';
 area.innerHTML='<form id="lebQuestionEditForm" class="leb-panel"><h3>Edit question '+q.question_number+'</h3><label class="leb-field">Question<textarea id="lebEditStem" required>'+esc(q.question_text)+'</textarea></label><div class="leb-grid" style="margin-top:10px"><label class="leb-field">Question type<select id="lebEditType"><option value="mcq">MCQ</option><option value="short_answer">Short answer</option><option value="essay">Essay</option><option value="fill_blank">Fill in the blank</option></select></label><label class="leb-field">Marks<input id="lebEditMarks" type="number" min="1" step="1" value="'+Number(q.marks||1)+'" required></label><label class="leb-field">Option A<input id="lebEditA" value="'+esc(q.option_a||'')+'"></label><label class="leb-field">Option B<input id="lebEditB" value="'+esc(q.option_b||'')+'"></label><label class="leb-field">Option C<input id="lebEditC" value="'+esc(q.option_c||'')+'"></label><label class="leb-field">Option D<input id="lebEditD" value="'+esc(q.option_d||'')+'"></label><label class="leb-field">Correct answer<input id="lebEditAnswer" value="'+esc(q.correct_answer||'')+'"></label></div><div class="leb-actions" style="justify-content:flex-end;margin-top:12px"><button class="leb-btn alt" type="button" id="lebEditCancel">Cancel</button><button class="leb-btn" type="submit" id="lebEditSave">Save changes & resubmit</button></div></form>';
 var form=$('lebQuestionEditForm');$('lebEditType').value=q.question_type||'short_answer';
 function toggleEdit(){var show=$('lebEditType').value==='mcq';['lebEditA','lebEditB','lebEditC','lebEditD','lebEditAnswer'].forEach(function(id){$(id).closest('label').style.display=show?'flex':'none'})}
 $('lebEditType').onchange=toggleEdit;toggleEdit();$('lebEditCancel').onclick=function(){area.innerHTML=''};
 form.onsubmit=async function(e){e.preventDefault();var type=$('lebEditType').value,stem=$('lebEditStem').value.trim(),a=$('lebEditA').value.trim(),b=$('lebEditB').value.trim(),cc=$('lebEditC').value.trim(),d=$('lebEditD').value.trim(),answer=$('lebEditAnswer').value.trim(),marks=Number($('lebEditMarks').value);if(!stem||!Number.isInteger(marks)||marks<1)return say('Enter a question and valid marks.','error');if(type==='mcq'&&(!a||!b||!cc||!d||!answer||!['A','B','C','D'].includes(answer.toUpperCase())))return say('MCQs require options A–D and a correct answer key.','error');var btn=$('lebEditSave');btn.disabled=true;btn.textContent='Saving…';try{var payload={question_text:stem,question_type:type,marks:marks,option_a:type==='mcq'?a:'',option_b:type==='mcq'?b:'',option_c:type==='mcq'?cc:'',option_d:type==='mcq'?d:'',correct_answer:answer,status:'pending',rejection_reason:null,submitted_at:new Date().toISOString(),approved_at:null,approved_by:null,rejected_at:null,rejected_by:null};var u=await S.db.from('exam_questions').update(payload).eq('id',q.id).eq('exam_id',S.exam.id).eq('created_by',S.user).eq('lecturer_id',S.user).select('id');if(u.error)throw u.error;if(!u.data||!u.data.length)throw Error('No question was updated. Check ownership or permissions.');loadExams();say('Question updated and resubmitted for institutional review.','success');area.innerHTML='';await loadMyQuestions()}catch(err){console.error(err);say('Could not update question: '+err.message,'error');btn.disabled=false;btn.textContent='Save changes & resubmit'}}
}
function loadLib(url){return new Promise(function(resolve,reject){var s=document.createElement('script');s.src=url;s.onload=resolve;s.onerror=function(){reject(Error('Could not load document extraction library.'))};document.head.append(s)})}
async function extractFile(){var f=$('lebFile').files[0];if(!f)return say('Choose a PDF, DOCX or TXT file.','warning');var b=$('lebExtract');b.disabled=true;b.textContent='Extracting…';try{var text='';if(/\.txt$/i.test(f.name))text=await f.text();else if(/\.docx$/i.test(f.name)){if(!window.mammoth)await loadLib('https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js');text=docxLines((await window.mammoth.convertToHtml({arrayBuffer:await f.arrayBuffer()})).value||'')}else if(/\.pdf$/i.test(f.name)||f.type==='application/pdf'){if(!window.pdfjsLib)await loadLib('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';var pdf=await pdfjsLib.getDocument({data:await f.arrayBuffer()}).promise,pg=[];for(var i=1;i<=pdf.numPages;i++){var page=await pdf.getPage(i),tc=await page.getTextContent();pg.push(tc.items.map(function(x){return x.str+(x.hasEOL?'\n':' ')}).join(''))}text=pg.join('\n')}else throw Error('Upload a PDF, DOCX or TXT file.');if(!text.trim())throw Error('No selectable text found. Scanned PDFs require OCR.');S.file=parse(text);preview('lebFilePreview',S.file);$('lebFileStatus').textContent='Extracted '+S.file.length+' question(s) from '+f.name+'. Review before saving.';$('lebFileSave').disabled=!S.file.length||S.file.some(function(q){return q.validation_errors&&q.validation_errors.length});if(!S.file.length)say('No numbered questions detected.','warning')}catch(err){$('lebFileStatus').textContent=err.message;say(err.message,'error')}finally{b.disabled=false;b.textContent='Extract document questions'}}
async function boot(){try{var s=session();S.db=window.sb||window.supabaseClient;if(!S.db)throw Error('Database client unavailable.');var auth=await S.db.auth.getUser().catch(function(){return {data:{user:null}}}),u=auth.data&&auth.data.user;if(u&&u.email&&!s.email)s.email=u.email;S.user=u&&u.id||s.user_id||s.auth_user_id||s.id||s.profile_id;if(!S.user)throw Error('Could not verify lecturer identity. Sign in again.');S.owners=[S.user,s.user_id,s.auth_user_id,s.id,s.profile_id,s.staff_id].filter(Boolean).map(String);S.institution=uuidOrNull(window.CURRENT_INSTITUTION_ID)||uuidOrNull(window.__CN_LECTURER_SESSION__&&window.__CN_LECTURER_SESSION__.institution_id)||uuidOrNull(s.institution_id)||uuidOrNull(s.institutionId)||uuidOrNull(window.currentInstitutionId)||uuidOrNull(typeof lecturerInstitutionId!=='undefined'?lecturerInstitutionId:null);S.program=s.program||s.department||s.course||'';var profileQuery=S.db.from('consolidated_user_profiles_table').select('user_id,staff_id,institution_id,program,department,email');if(S.user)profileQuery=profileQuery.eq('user_id',S.user);var p=await profileQuery.maybeSingle();if((p.error||!p.data)&&s.email){var byEmail=await S.db.from('consolidated_user_profiles_table').select('user_id,staff_id,institution_id,program,department,email').ilike('email',String(s.email).trim()).limit(2);if(!byEmail.error&&byEmail.data&&byEmail.data.length===1)p={data:byEmail.data[0],error:null};else if(byEmail.data&&byEmail.data.length>1)console.warn('Lecturer profile email matched multiple records; refusing ambiguous institution resolution.')}if((p.error||!p.data)&&s.staff_id){var byStaff=await S.db.from('consolidated_user_profiles_table').select('user_id,staff_id,institution_id,program,department,email').eq('staff_id',s.staff_id).limit(2);if(!byStaff.error&&byStaff.data&&byStaff.data.length===1)p={data:byStaff.data[0],error:null}}if(p.error)console.warn('Lecturer profile lookup warning:',p.error.message);if(p.data){S.institution=uuidOrNull(p.data.institution_id)||S.institution;S.program=S.program||p.data.program||p.data.department||'';S.user=p.data.user_id||S.user;S.owners.push(p.data.user_id,p.data.staff_id)}if(!S.institution){var membership=await S.db.from('institution_users').select('institution_id').eq('user_id',S.user).eq('status','active');if(membership.error)throw membership.error;var ids=[...new Set((membership.data||[]).map(function(x){return uuidOrNull(x.institution_id)}).filter(Boolean))];if(ids.length===1)S.institution=ids[0]}S.owners=[...new Set(S.owners.filter(Boolean).map(String))];if(!S.institution)throw Error('Your lecturer account is not linked to an institution.');window.CURRENT_INSTITUTION_ID=S.institution;window.__CN_LECTURER_SESSION__=Object.assign({},s,{user_id:S.user,institution_id:S.institution});if(ADMIN_HOST)S.program='';mount();if(!ADMIN_HOST)await loadExams()}catch(err){console.error('Lecturer exam builder boot failed',err);if(ADMIN_HOST)say('The Create Exam form could not load: '+(err.message||err),'error');var list=$('lebList');if(list)list.innerHTML='<div class="leb-empty"><b>My examinations could not load</b><p>'+esc(err.message||err)+'</p><button class="leb-btn" type="button" id="lebRetryBoot">Retry</button></div>';var retry=$('lebRetryBoot');if(retry)retry.onclick=function(){boot()}}}
if(ADMIN_HOST){var booting=null;window.CNExamForm={open:async function(){if(!$('lebExamModal')){booting=booting||boot();await booting;booting=null}if($('lebExamModal'))openExam()},addQuestions:async function(exam){
 if(!$('lebQuestionModal')){booting=booting||boot();await booting;booting=null}
 if(!$('lebQuestionModal'))return;
 openQuestions(exam);
 var note=$('lebQuestionModal').querySelector('.leb-head p');if(note)note.textContent='Questions are saved to this exam only.';
 var mine=document.querySelector('.leb-tab[data-pane="myquestions"]');if(mine)mine.hidden=true;
 S.paste=[];S.file=[];$('lebPasteText').value='';$('lebPastePreview').hidden=true;$('lebFilePreview').hidden=true;$('lebPasteSave').disabled=true;$('lebFileSave').disabled=true;
 document.querySelector('.leb-tab[data-pane="paste"]').click();
}};}
else if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();

// ============================================================
// WRITTEN-ANSWER MARKING — lecturer review, save and remark
// Loaded on lecturerexams.html after the dashboard's progress viewer.
// Uses the existing exam_grades question rows; does not replace attempts
// or publish results when a lecturer saves a mark.
// ============================================================
(function () {
  'use strict';
  if (window.__cnWrittenMarkingInstalled) return;
  window.__cnWrittenMarkingInstalled = true;

  const getDb = () => window.sb || window.supabaseClient || window.lecturerDB?.supabase || null;
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const written = q => ['short_answer','essay','long_answer','written','text','fill_blank'].includes(String(q.question_type || '').toLowerCase());
  const toast = (message, type) => {
    if (typeof window.showToast === 'function') window.showToast(message, type || 'info');
    else if (typeof window.showNotification === 'function') window.showNotification(message, type || 'info');
    else alert(message);
  };

  async function addMarkingPanel(studentId, studentName, examId) {
    const host = document.getElementById('lecturerProgressContent');
    const db = getDb();
    if (!host || !db || !studentId || !examId) return;
    const panelId = 'cnWrittenMarkingPanel';
    document.getElementById(panelId)?.remove();

    const panel = document.createElement('section');
    panel.id = panelId;
    panel.style.cssText = 'margin-top:16px;padding:16px;border:1px solid #cbd5e1;border-radius:12px;background:#fff;';
    panel.innerHTML = '<div style="color:#475569;text-align:center;padding:12px;"><i class="fas fa-spinner fa-spin"></i> Loading written-answer marking…</div>';
    host.appendChild(panel);

    try {
      const numericExamId = Number(examId);
      const [attemptResult, questionResult] = await Promise.all([
        db.from('exam_attempts')
          .select('id,attempt_number,status,score,percentage,total_marks')
          .eq('student_id', String(studentId)).eq('exam_id', numericExamId)
          .order('attempt_number', {ascending:false}).limit(1),
        db.from('exam_questions').select('id,question_number,question_text,question_type,marks,marking_key')
          .eq('exam_id', numericExamId).order('question_number', {ascending:true})
      ]);
      if (questionResult.error) throw questionResult.error;
      const attempt = !attemptResult.error ? (attemptResult.data || [])[0] : null;
      let attemptId = attempt?.id || null;
      const sentinel = '00000000-0000-0000-0000-000000000000';
      if (!attemptId) {
        const summary = await db.from('exam_grades').select('attempt_id')
          .eq('student_id', String(studentId)).eq('exam_id', numericExamId)
          .eq('question_id', sentinel).order('updated_at', {ascending:false}).limit(1);
        if (summary.error) throw summary.error;
        attemptId = summary.data?.[0]?.attempt_id || null;
      }
      if (!attemptId) throw new Error('No submitted attempt could be identified for this student.');
      const answerQuery = db.from('exam_grades').select('id,question_id,marks,selected_answer,attempt_id')
        .eq('student_id', String(studentId)).eq('exam_id', numericExamId).eq('attempt_id', attemptId)
        .neq('question_id', sentinel);
      const answerResult = await answerQuery;
      if (answerResult.error) throw answerResult.error;
      const answers = new Map((answerResult.data || []).map(row => [String(row.question_id), row]));
      const questions = (questionResult.data || []).filter(written);
      if (!questions.length) {
        panel.innerHTML = '<strong style="color:#0f3b5b;">Written-answer marking</strong><p style="color:#64748b;margin:8px 0 0;">This assessment has no short-answer or long-answer questions requiring manual marking.</p>';
        return;
      }
      const answerText = row => row?.selected_answer != null ? String(row.selected_answer) : '';
      panel.innerHTML = '<div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap;margin-bottom:12px;"><div><h3 style="margin:0;color:#0f3b5b;">Written-answer marking & remarking</h3><p style="margin:4px 0;color:#64748b;font-size:12px;">Review the lecturer key, award marks, and save. Saving does not publish revised results.</p></div><span style="font-size:11px;color:#64748b;">Attempt #' + esc(attempt?.attempt_number || 1) + '</span></div>';
      questions.forEach((q, index) => {
        const row = answers.get(String(q.id));
        const response = answerText(row);
        const max = Math.max(0, Number(q.marks) || 0);
        const existing = Number(row?.marks ?? 0);
        const hasResponse = !!row && String(response).trim() !== '';
        const card = document.createElement('div');
        card.style.cssText = 'padding:13px 0;border-top:1px solid #e2e8f0;';
        card.innerHTML = '<div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start;flex-wrap:wrap;"><strong style="color:#0f172a;">Q' + esc(q.question_number || index + 1) + ' · ' + esc(q.question_type === 'short_answer' ? 'Short answer' : 'Long answer') + '</strong><strong style="color:#0f3b5b;">Max ' + esc(max) + ' marks</strong></div>' +
          '<p style="margin:8px 0;color:#334155;white-space:pre-wrap;">' + esc(q.question_text || '') + '</p>' +
          '<div style="padding:11px;background:#f8fafc;border-radius:8px;margin:8px 0;"><small style="display:block;color:#64748b;font-weight:700;margin-bottom:5px;">STUDENT RESPONSE</small><div style="white-space:pre-wrap;overflow-wrap:anywhere;color:#0f172a;">' + (hasResponse ? esc(response) : '<em style="color:#94a3b8;">No written response recorded</em>') + '</div></div>' +
          '<div style="padding:10px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;margin:8px 0;"><small style="display:block;color:#92400e;font-weight:700;margin-bottom:5px;">LECTURER MARKING KEY</small><div style="white-space:pre-wrap;color:#78350f;">' + esc(q.marking_key || 'No marking key supplied for this question.') + '</div></div>' +
          '<div style="display:flex;gap:10px;align-items:end;flex-wrap:wrap;"><label style="display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:700;color:#475569;">Awarded marks<input type="number" class="cn-written-mark" data-question-id="' + esc(q.id) + '" data-grade-id="' + esc(row?.id || '') + '" min="0" max="' + esc(max) + '" step="1" value="' + esc(existing) + '" ' + (hasResponse ? '' : 'disabled') + ' style="width:130px;padding:9px;border:1px solid #cbd5e1;border-radius:8px;"></label><span style="font-size:11px;color:#64748b;">' + (hasResponse ? (row?.id ? 'Previously saved mark · editable after grading' : 'Answer row unavailable for marking') : 'No response to mark') + '</span></div>';
        panel.appendChild(card);
      });
      const actions = document.createElement('div');
      actions.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;margin-top:12px;padding-top:12px;border-top:1px solid #e2e8f0;';
      actions.innerHTML = '<button type="button" id="cnSaveWrittenMarks" style="padding:10px 15px;border:0;border-radius:8px;background:#0b4774;color:#fff;font-weight:700;cursor:pointer;">Save marks / save remarking</button>';
      panel.appendChild(actions);
      document.getElementById('cnSaveWrittenMarks').addEventListener('click', async function () {
        const button = this;
        const fields = [...panel.querySelectorAll('.cn-written-mark:not(:disabled)')];
        const updates = fields.map(input => ({ input, id: input.dataset.gradeId, questionId: input.dataset.questionId, value: Number(input.value), previous: Number(input.defaultValue || 0) }));
        if (updates.some(item => !item.id || !item.questionId || !Number.isInteger(item.value) || item.value < 0 || item.value > Number(item.input.max))) {
          toast('Every mark must be a whole number between zero and the question maximum. Refresh if an answer row is missing.', 'warning');
          return;
        }
        if (!updates.length) { toast('There are no submitted written answers available to mark.', 'warning'); return; }
        button.disabled = true; button.textContent = 'Saving marks…';
        try {
          const actorResult = await db.auth.getUser();
          const actorId = actorResult.data?.user?.id || null;
          const marks = Object.fromEntries(updates.map(item => [item.questionId, item.value]));
          const feedback = {};
          // Use the database's authorized marking RPC. It validates institution,
          // lecturer role, submitted attempt, question maxima, and marks each row
          // as lecturer-reviewed before recalculating the attempt and pending status.
          const saved = await db.rpc('grade_subjective_exam_attempt', {
            p_student_id: String(studentId),
            p_exam_id: numericExamId,
            p_attempt_id: attemptId,
            p_marks: marks,
            p_feedback: feedback
          });
          if (saved.error) throw saved.error;
          const summary = saved.data || {};
          // Best-effort audit entry; the grading RPC remains the source of truth.
          try {
            await db.from('exam_proctoring_logs').insert({
              student_id: String(studentId), exam_id: numericExamId,
              event_type: 'written_answer_marks_saved',
              details: JSON.stringify({ attempt_id: attemptId, lecturer_id: actorId, changes: updates.map(item => ({ question_id: item.questionId, previous_marks: item.previous, revised_marks: item.value })) }),
              severity: 'info', timestamp: new Date().toISOString()
            });
          } catch (auditError) {
            console.warn('Written-answer mark audit entry could not be recorded:', auditError);
          }
          toast('Written marks saved: ' + (summary.totalScore ?? '—') + '/' + (summary.totalMarks ?? '—') + ' (' + (summary.percentage ?? '—') + '%). ' + (summary.pendingQuestions ?? 0) + ' written question(s) remain pending. Results remain unpublished.', 'success');
          await addMarkingPanel(studentId, studentName, examId);
        } catch (error) {
          console.error('Written-answer marking save failed:', error);
          toast('Could not save written marks: ' + (error?.message || error), 'error');
          button.disabled = false; button.textContent = 'Save marks / save remarking';
        }
      });
    } catch (error) {
      console.error('Written-answer marking panel failed:', error);
      panel.innerHTML = '<div style="color:#991b1b;padding:10px;">Unable to load marking workspace: ' + esc(error?.message || error) + '</div>';
    }
  }

  function installViewerHook() {
    const original = window.viewLecturerStudentProgress;
    if (typeof original !== 'function' || original.__cnWrittenMarkingWrapped) return false;
    const wrapped = async function (studentId, studentName, examId) {
      const result = await original.apply(this, arguments);
      await addMarkingPanel(studentId, studentName, examId);
      return result;
    };
    wrapped.__cnWrittenMarkingWrapped = true;
    window.viewLecturerStudentProgress = wrapped;
    return true;
  }
  if (!installViewerHook()) {
    let attempts = 0;
    const timer = setInterval(() => {
      attempts++;
      if (installViewerHook() || attempts >= 30) clearInterval(timer);
    }, 200);
  }
})();
