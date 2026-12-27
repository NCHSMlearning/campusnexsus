/* Campus Nexus in-page dialogs: accessible, responsive, promise-based forms and confirmations. */
(function (w, d) {
  'use strict';
  if (w.CNDialogs) return;
  var style = `
  .cn-dialog-backdrop{position:fixed;inset:0;z-index:1000000;background:rgba(9,18,34,.62);display:flex;align-items:center;justify-content:center;padding:18px;backdrop-filter:blur(5px)}
  .cn-dialog{width:min(100%,560px);max-height:min(88vh,820px);overflow:auto;background:var(--cn-dialog-bg,#fff);color:var(--cn-dialog-text,#172033);border:1px solid rgba(148,163,184,.24);border-radius:18px;box-shadow:0 24px 80px rgba(0,0,0,.28);font:inherit}
  .cn-dialog-head{padding:22px 24px 12px;display:flex;align-items:flex-start;justify-content:space-between;gap:16px}
  .cn-dialog-title{margin:0;font-size:19px;font-weight:750;line-height:1.3}
  .cn-dialog-description{margin:7px 0 0;color:#64748b;font-size:13px;line-height:1.5}
  .cn-dialog-close{border:0;background:transparent;color:inherit;font-size:23px;cursor:pointer;line-height:1;padding:0 4px}
  .cn-dialog-body{padding:12px 24px 20px}.cn-dialog-field{display:grid;gap:7px;margin:0 0 15px}.cn-dialog-field label{font-size:13px;font-weight:650}.cn-dialog-field input,.cn-dialog-field select,.cn-dialog-field textarea{box-sizing:border-box;width:100%;min-height:43px;border:1px solid #cbd5e1;border-radius:10px;padding:10px 12px;background:#fff;color:#172033;font:inherit}.cn-dialog-field textarea{min-height:100px;resize:vertical}.cn-dialog-field input:focus,.cn-dialog-field select:focus,.cn-dialog-field textarea:focus{outline:3px solid rgba(14,165,233,.18);border-color:#0ea5e9}.cn-dialog-error{color:#b91c1c;font-size:12px;min-height:0}.cn-dialog-actions{display:flex;justify-content:flex-end;gap:10px;padding:0 24px 22px;flex-wrap:wrap}.cn-dialog-btn{border:1px solid #cbd5e1;border-radius:10px;padding:10px 16px;min-height:42px;font:inherit;font-weight:650;cursor:pointer;background:#fff;color:#334155}.cn-dialog-btn.primary{background:#0f5f9f;border-color:#0f5f9f;color:#fff}.cn-dialog-btn.danger{background:#b91c1c;border-color:#b91c1c;color:#fff}.cn-dialog-toast-host{position:fixed;z-index:1000001;right:18px;bottom:18px;display:grid;gap:9px;width:min(380px,calc(100vw - 36px))}.cn-dialog-toast{padding:13px 16px;border-radius:12px;background:#14243b;color:white;box-shadow:0 12px 35px rgba(0,0,0,.2);font-size:13px}.cn-dialog-toast.error{background:#991b1b}.cn-dialog-toast.success{background:#166534}
  @media(max-width:560px){.cn-dialog-backdrop{padding:10px;align-items:flex-end}.cn-dialog{width:100%;max-height:90vh;border-radius:18px 18px 12px 12px}.cn-dialog-head{padding:18px 18px 10px}.cn-dialog-body{padding:10px 18px 16px}.cn-dialog-actions{padding:0 18px 18px}.cn-dialog-actions button{flex:1}}
  `;
  var styleEl=d.createElement('style');styleEl.textContent=style;d.head.appendChild(styleEl);
  var host=d.createElement('div');host.className='cn-dialog-toast-host';host.setAttribute('aria-live','polite');d.body.appendChild(host);
  function escapeHtml(v){return String(v==null?'':v).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];});}
  function open(opts){
    opts=opts||{};
    return new Promise(function(resolve){
      var backdrop=d.createElement('div');backdrop.className='cn-dialog-backdrop';
      var fields=opts.fields||[];
      var controls=fields.map(function(f,i){var id='cn-field-'+Date.now()+'-'+i, value=f.value==null?'':f.value, type=f.type||'text';var input='';
        if(type==='textarea') input='<textarea id="'+id+'" name="'+escapeHtml(f.name||f.key||('field'+i))+'" '+(f.required?'required':'')+' placeholder="'+escapeHtml(f.placeholder||'')+'">'+escapeHtml(value)+'</textarea>';
        else if(type==='select') input='<select id="'+id+'" name="'+escapeHtml(f.name||f.key||('field'+i))+'" '+(f.required?'required':'')+'><option value="">'+escapeHtml(f.placeholder||'Select…')+'</option>'+(f.options||[]).map(function(o){var val=typeof o==='string'?o:o.value,label=typeof o==='string'?o:o.label;return '<option value="'+escapeHtml(val)+'" '+(String(value)===String(val)?'selected':'')+'>'+escapeHtml(label)+'</option>';}).join('')+'</select>';
        else input='<input id="'+id+'" name="'+escapeHtml(f.name||f.key||('field'+i))+'" type="'+escapeHtml(type)+'" value="'+escapeHtml(value)+'" '+(f.required?'required':'')+' '+(f.min!=null?'min="'+escapeHtml(f.min)+'"':'')+' '+(f.max!=null?'max="'+escapeHtml(f.max)+'"':'')+' placeholder="'+escapeHtml(f.placeholder||'')+'">';
        return '<div class="cn-dialog-field"><label for="'+id+'">'+escapeHtml(f.label||f.name||'Field')+(f.required?' *':'')+'</label>'+input+'<div class="cn-dialog-error" data-error="'+i+'"></div></div>';
      }).join('');
      backdrop.innerHTML='<section class="cn-dialog" role="dialog" aria-modal="true" aria-labelledby="cn-dialog-title"><header class="cn-dialog-head"><div><h2 class="cn-dialog-title" id="cn-dialog-title">'+escapeHtml(opts.title||'Campus Nexus')+'</h2>'+(opts.description?'<p class="cn-dialog-description">'+escapeHtml(opts.description)+'</p>':'')+'</div><button class="cn-dialog-close" type="button" aria-label="Close">×</button></header><div class="cn-dialog-body">'+(opts.message?'<p>'+escapeHtml(opts.message)+'</p>':'')+(fields.length?'<form id="cn-dialog-form" novalidate>'+controls+'</form>':'')+'</div><footer class="cn-dialog-actions"><button type="button" class="cn-dialog-btn cancel">'+escapeHtml(opts.cancelLabel||'Cancel')+'</button><button type="button" class="cn-dialog-btn '+(opts.danger?'danger':'primary')+' submit">'+escapeHtml(opts.submitLabel||'Continue')+'</button></footer></section>';
      d.body.appendChild(backdrop);
      var first=backdrop.querySelector('input,select,textarea,.submit');if(first)first.focus();
      var settled=false;
      function finish(value){if(settled)return;settled=true;d.removeEventListener('keydown',key);backdrop.remove();resolve(value);}
      function key(e){if(e.key==='Escape'){finish(null);}if(e.key==='Tab'){var els=Array.from(backdrop.querySelectorAll('button,input,select,textarea')).filter(function(x){return !x.disabled;});if(!els.length)return;if(e.shiftKey&&d.activeElement===els[0]){e.preventDefault();els[els.length-1].focus();}else if(!e.shiftKey&&d.activeElement===els[els.length-1]){e.preventDefault();els[0].focus();}}}
      d.addEventListener('keydown',key);
      backdrop.querySelector('.cn-dialog-close').onclick=function(){finish(null);};
      backdrop.querySelector('.cancel').onclick=function(){finish(null);};
      backdrop.addEventListener('click',function(e){if(e.target===backdrop)finish(null);});
      backdrop.querySelector('.submit').onclick=async function(){
        var values={};var invalid=false;
        fields.forEach(function(f,i){var el=backdrop.querySelector('[name="'+(f.name||f.key||('field'+i))+'"]');var val=el?el.value:'';values[f.name||f.key||('field'+i)]=val;var err=backdrop.querySelector('[data-error="'+i+'"]');var msg='';if(f.required&&!String(val).trim())msg='This field is required.';if(!msg&&typeof f.validate==='function')msg=f.validate(val,values)||'';if(msg){err.textContent=msg;invalid=true;}else err.textContent='';});
        if(invalid)return;
        try{var result=opts.onSubmit?await opts.onSubmit(values):values;if(result===false)return;finish(result===undefined?values:result);}catch(err){var body=backdrop.querySelector('.cn-dialog-body');var msg=d.createElement('p');msg.className='cn-dialog-error';msg.textContent=err&&err.message||'Unable to complete this action. Please try again.';body.appendChild(msg);}
      };
    });
  }
  function toast(message,type){var el=d.createElement('div');el.className='cn-dialog-toast '+(type||'');el.textContent=String(message||'');host.appendChild(el);setTimeout(function(){el.remove();},4200);}
  w.CNDialogs={form:open,confirm:function(opts){opts=opts||{};return open({title:opts.title||'Please confirm',message:opts.message||'Are you sure you want to continue?',submitLabel:opts.confirmLabel||'Confirm',cancelLabel:opts.cancelLabel||'Cancel',danger:!!opts.danger}).then(function(v){return v!==null;});},alert:function(opts){opts=typeof opts==='string'?{message:opts}:opts||{};return open({title:opts.title||'Notice',message:opts.message||'',submitLabel:opts.okLabel||'OK',cancelLabel:'',}).then(function(){return true;});},toast:toast};
  /* Alerts are informational only; route them into the in-page notification host. */
  w.alert=function(message){toast(message,'info');};
})(window,document);
