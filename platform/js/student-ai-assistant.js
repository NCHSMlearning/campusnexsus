/* Campus Nexus Student AI Assistant — authenticated, tenant-aware. */
(() => {
  'use strict';
  if (window.__CN_STUDENT_AI_INITIALIZED__) return;
  window.__CN_STUDENT_AI_INITIALIZED__ = true;
  const $ = id => document.getElementById(id);
  const getClient = () => window.db?.supabase || window.supabaseClient || window.supabase || null;
  const cfg = () => window.APP_CONFIG || window.app?.config || {};
  const pageKnowledge = () => ({page:document.title,path:location.pathname,currentTab:location.hash,
    availableStudentSections:[...new Map([...document.querySelectorAll('.sidebar-nav-premium a[data-tab],nav a[data-tab]')]
      .map(a=>({label:(a.innerText||a.textContent||'').trim(),tab:a.dataset.tab})).filter(x=>x.label&&x.tab).map(x=>[x.tab,x])).values()]});
  class CampusNexusStudentAI {
    constructor(){this.client=getClient();this.busy=false;this.history=[];this.context=pageKnowledge();this.mount();
      document.addEventListener('appReady',()=>{this.client=getClient();});
      window.addEventListener('hashchange',()=>{this.context=pageKnowledge();});}
    mount(){
      if($('cnStudentAiToggle'))return;
      const style=document.createElement('style');style.id='cnStudentAiStyles';
      style.textContent=[
        '#cnStudentAiToggle{position:fixed;right:22px;bottom:22px;z-index:99990;width:58px;height:58px;border:0;border-radius:50%;background:linear-gradient(135deg,#073b63,#087eaa);color:#fff;font-size:24px;box-shadow:0 8px 28px #0b355744;cursor:pointer}',
        '#cnStudentAiPanel{position:fixed;right:22px;bottom:92px;z-index:99991;width:min(410px,calc(100vw - 24px));height:min(650px,calc(100dvh - 120px));background:#fff;border:1px solid #dce6ef;border-radius:20px;box-shadow:0 20px 70px #102a4340;display:none;overflow:hidden;font-family:Inter,system-ui,sans-serif;color:#172b40}',
        '#cnStudentAiPanel.open{display:flex;flex-direction:column}#cnStudentAiHeader{padding:15px 17px;background:linear-gradient(120deg,#073b63,#087eaa);color:#fff;display:flex;align-items:center;gap:11px}',
        '#cnStudentAiHeader .cn-ai-mark{width:38px;height:38px;border-radius:12px;background:#ffffff24;display:grid;place-items:center;font-size:20px}#cnStudentAiHeader strong{display:block;font-size:14px}#cnStudentAiHeader small{opacity:.82;font-size:11px}',
        '#cnStudentAiClose{margin-left:auto;border:0;background:#ffffff20;color:#fff;border-radius:9px;width:34px;height:34px;font-size:20px;cursor:pointer}',
        '#cnStudentAiMessages{padding:15px;overflow:auto;flex:1;background:#f5f8fb;display:flex;flex-direction:column;gap:11px}.cn-ai-msg{max-width:88%;padding:11px 13px;border-radius:14px;font-size:13px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}',
        '.cn-ai-msg.bot{align-self:flex-start;background:#fff;border:1px solid #e2eaf1;border-bottom-left-radius:4px}.cn-ai-msg.user{align-self:flex-end;background:#0a527b;color:#fff;border-bottom-right-radius:4px}.cn-ai-typing{color:#62778b;font-size:12px;padding:5px 2px}',
        '#cnStudentAiSuggestions{display:flex;gap:7px;overflow:auto;padding:9px 12px;background:#fff;border-top:1px solid #edf1f5}#cnStudentAiSuggestions button{flex:0 0 auto;border:1px solid #d8e5ee;background:#f7fafc;color:#174765;border-radius:999px;padding:7px 10px;font-size:11px;cursor:pointer}',
        '#cnStudentAiForm{display:flex;gap:8px;padding:12px;border-top:1px solid #e8eef3;background:#fff}#cnStudentAiInput{min-width:0;flex:1;border:1px solid #d5e0e9;border-radius:13px;padding:12px;font:13px Inter,system-ui;outline:none}',
        '#cnStudentAiInput:focus{border-color:#087eaa;box-shadow:0 0 0 3px #087eaa18}#cnStudentAiSend{border:0;border-radius:12px;background:#087eaa;color:#fff;padding:0 16px;font-weight:700;cursor:pointer}#cnStudentAiSend:disabled{opacity:.55;cursor:wait}',
        '@media(max-width:600px){#cnStudentAiToggle{right:15px;bottom:calc(84px + env(safe-area-inset-bottom,0px));width:52px;height:52px}#cnStudentAiPanel{right:0;bottom:0;width:100%;height:min(78dvh,680px);max-height:calc(100dvh - 75px);border-radius:20px 20px 0 0;padding-bottom:env(safe-area-inset-bottom,0px)}}'
      ].join('\n');document.head.appendChild(style);
      const toggle=document.createElement('button');toggle.id='cnStudentAiToggle';toggle.type='button';toggle.setAttribute('aria-label','Open Campus Nexus AI Assistant');toggle.textContent='✦';
      const panel=document.createElement('section');panel.id='cnStudentAiPanel';panel.setAttribute('aria-label','Campus Nexus AI Assistant');
      panel.innerHTML='<header id="cnStudentAiHeader"><div class="cn-ai-mark">✦</div><div><strong id="cnStudentAiTitle">Campus Nexus Assistant</strong><small id="cnStudentAiStatus">Your student portal guide</small></div><button id="cnStudentAiClose" type="button" aria-label="Close assistant">×</button></header><div id="cnStudentAiMessages" aria-live="polite"><div class="cn-ai-msg bot">Hello! I can guide you through Campus Nexus, explain student workflows, help locate portal features and troubleshoot common issues. Ask me anything about your student portal.</div></div><div id="cnStudentAiSuggestions"><button type="button">How do I register units?</button><button type="button">Where are my exam results?</button><button type="button">How do I find resources?</button><button type="button">Help with attendance</button></div><form id="cnStudentAiForm"><input id="cnStudentAiInput" maxlength="1500" autocomplete="off" placeholder="Ask anything about Campus Nexus…" aria-label="Ask the assistant"/><button id="cnStudentAiSend" type="submit">Send</button></form>';
      document.body.append(toggle,panel);toggle.addEventListener('click',()=>{panel.classList.toggle('open');if(panel.classList.contains('open'))$('cnStudentAiInput').focus();});
      $('cnStudentAiClose').addEventListener('click',()=>panel.classList.remove('open'));
      $('cnStudentAiForm').addEventListener('submit',e=>{e.preventDefault();this.send();});
      $('cnStudentAiSuggestions').addEventListener('click',e=>{if(e.target.tagName==='BUTTON'){$('cnStudentAiInput').value=e.target.textContent;this.send();}});
    }
    addMessage(role,text){const node=document.createElement('div');node.className='cn-ai-msg '+(role==='user'?'user':'bot');node.textContent=text;$('cnStudentAiMessages').appendChild(node);$('cnStudentAiMessages').scrollTop=$('cnStudentAiMessages').scrollHeight;}
    async send(){
      if(this.busy)return;const input=$('cnStudentAiInput'),message=input.value.trim();if(!message)return;
      this.addMessage('user',message);input.value='';this.busy=true;$('cnStudentAiSend').disabled=true;
      const typing=document.createElement('div');typing.className='cn-ai-typing';typing.textContent='Checking your portal context…';typing.id='cnStudentAiTyping';$('cnStudentAiMessages').appendChild(typing);
      try{
        this.client=getClient();if(!this.client?.auth?.getSession)throw new Error('Your secure student session is not ready. Refresh the portal and try again.');
        const {data,error}=await this.client.auth.getSession();if(error||!data?.session?.access_token)throw new Error('Please sign in again to use the student assistant.');
        const url=String(cfg().SUPABASE_URL||'').replace(/\/$/,'');if(!url)throw new Error('Portal service configuration is unavailable.');
        const response=await fetch(url+'/functions/v1/student-ai-assistant',{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+data.session.access_token,'apikey':cfg().SUPABASE_ANON_KEY||''},body:JSON.stringify({message,history:this.history.slice(-8),pageContext:this.context})});
        const payload=await response.json().catch(()=>({}));if(!response.ok)throw new Error(payload.error||'The assistant could not respond right now.');
        const answer=String(payload.answer||'I could not find a reliable answer. Please contact your institution support team.').slice(0,7000);
        this.history.push({role:'user',content:message},{role:'assistant',content:answer});this.history=this.history.slice(-12);
        $('cnStudentAiTyping')?.remove();this.addMessage('assistant',answer);
        if(payload.institution?.name)$('cnStudentAiTitle').textContent=payload.institution.name+' Assistant';
        $('cnStudentAiStatus').textContent='AI assistant · institution-aware';
      }catch(error){$('cnStudentAiTyping')?.remove();this.addMessage('assistant',error?.message||'Something went wrong. Please try again.');}
      finally{this.busy=false;$('cnStudentAiSend').disabled=false;input.focus();}
    }
  }
  const start=()=>{if(!window.cnStudentAI)window.cnStudentAI=new CampusNexusStudentAI();};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
