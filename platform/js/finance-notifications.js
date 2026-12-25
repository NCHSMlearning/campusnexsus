/* Shared Finance Notifications — Finance + Institutional Admin */
(function(){
'use strict';
const TYPES=[
 ['payment_created','New transaction'],['payment_pending','Pending confirmation'],['payment_success','Successful payments'],
 ['payment_failed','Failed payments'],['payment_cancelled','Cancelled payments'],['payment_reversed','Refunds / reversals'],['payment_updated','Other transaction updates']
];
let client=null,userId=null,institutionId=null,channel=null,rows=[];
const $=id=>document.getElementById(id);
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function mount(){
 if($('cnFinanceNotifyRoot'))return;
 const root=document.createElement('div');root.id='cnFinanceNotifyRoot';
 root.innerHTML='<style>#cnFinanceNotifyRoot{position:relative;font:inherit}#cnFNButton{border:1px solid #dbe3ec;background:#fff;color:#17324d;border-radius:12px;padding:10px 13px;cursor:pointer;font-weight:700;position:relative}#cnFNCount{display:inline-grid;place-items:center;margin-left:5px;background:#dc2626;color:#fff;border-radius:20px;min-width:19px;height:19px;font-size:11px}#cnFNPanel{display:none;position:fixed;z-index:10050;right:18px;top:76px;width:min(430px,calc(100vw - 24px));max-height:calc(100vh - 100px);overflow:auto;background:#fff;border:1px solid #dbe3ec;border-radius:18px;box-shadow:0 18px 55px #0f172a2b;padding:16px;color:#172b45}#cnFNPanel.open{display:block}#cnFNPanel h3{margin:0;font-size:17px}#cnFNPanel .cnfn-head{display:flex;align-items:center;justify-content:space-between;gap:10px}#cnFNPanel button{cursor:pointer}#cnFNPanel .cnfn-item{padding:12px 0;border-bottom:1px solid #edf1f5}#cnFNPanel .cnfn-item b{display:block;font-size:13px}#cnFNPanel .cnfn-item p{font-size:12px;line-height:1.5;margin:5px 0;color:#526174}#cnFNPanel small{color:#7b8794}#cnFNPanel .cnfn-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}#cnFNPanel .cnfn-actions button{border:1px solid #dbe3ec;border-radius:9px;background:#f8fafc;padding:8px 10px;font-weight:600}#cnFNPanel label{display:flex;align-items:center;gap:9px;padding:7px 0;font-size:13px}#cnFNPanel .cnfn-settings{border-top:1px solid #e8edf2;margin-top:12px;padding-top:12px}#cnFNPanel .cnfn-empty{padding:24px 4px;text-align:center;color:#718096;font-size:13px}@media(max-width:600px){#cnFNPanel{right:12px;top:68px}}</style><button id="cnFNButton" type="button" aria-expanded="false">♧ Notifications <span id="cnFNCount">0</span></button><section id="cnFNPanel" aria-label="Finance notifications"><div class="cnfn-head"><h3>Transaction notifications</h3><button id="cnFNClose" type="button">✕</button></div><div id="cnFNItems" class="cnfn-empty">Loading notifications…</div><div class="cnfn-actions"><button id="cnFNReadAll" type="button">Mark all read</button><button id="cnFNSettings" type="button">⚙ Notification settings</button></div><div id="cnFNPrefs" class="cnfn-settings" hidden><b>Choose transaction alerts</b><div id="cnFNChecks"></div><label><input id="cnFNEnabled" type="checkbox" checked> Enable finance notifications</label><div class="cnfn-actions"><button id="cnFNSave" type="button">Save preferences</button></div></div></section>';
 const target=document.querySelector('.fin-actions')||document.querySelector('.ia-top-actions')||document.querySelector('.ia-header-actions')||document.querySelector('.ia-topbar')||document.querySelector('header');
 (target||document.body).appendChild(root);
 $('cnFNButton').onclick=()=>{const p=$('cnFNPanel');p.classList.toggle('open');$('cnFNButton').setAttribute('aria-expanded',String(p.classList.contains('open')));};
 $('cnFNClose').onclick=()=>$('cnFNPanel').classList.remove('open');
 $('cnFNSettings').onclick=()=>{$('cnFNPrefs').hidden=!$('cnFNPrefs').hidden;};
 $('cnFNReadAll').onclick=markAllRead;$('cnFNSave').onclick=savePrefs;
 $('cnFNChecks').innerHTML=TYPES.map(([k,l])=>'<label><input type="checkbox" data-cnfn="'+k+'" checked> '+esc(l)+'</label>').join('');
}
async function init(){
 mount();client=window.sb||window.supabaseClient||window.db?.supabase;
 if(!client?.auth)return;
 const {data:{user}}=await client.auth.getUser();if(!user)return;userId=user.id;
 const {data:profile}=await client.from('profiles').select('institution_id').eq('id',userId).maybeSingle();
 institutionId=profile?.institution_id||window.CURRENT_INSTITUTION_ID;if(!institutionId)return;
 await load();await loadPrefs();
 try{channel=client.channel('cn-finance-notifications-'+userId).on('postgres_changes',{event:'*',schema:'public',table:'notifications',filter:'recipient_id=eq.'+userId},()=>load()).subscribe();}catch(e){console.warn('Finance notification realtime unavailable',e);}
}
async function load(){
 const {data,error}=await client.from('notifications').select('id,title,message,subject,is_read,created_at,message_type').eq('institution_id',institutionId).or('recipient_id.eq.'+userId+',user_id.eq.'+userId).order('created_at',{ascending:false}).limit(40);
 if(error){$('cnFNItems').textContent='Notifications could not be loaded.';console.warn(error);return;}
 rows=data||[];const unread=rows.filter(x=>!x.is_read).length;$('cnFNCount').textContent=unread>99?'99+':String(unread);
 $('cnFNItems').className=rows.length?'':'cnfn-empty';
 $('cnFNItems').innerHTML=rows.length?rows.map(n=>'<article class="cnfn-item" data-id="'+esc(n.id)+'"><b>'+esc(n.title||n.subject||'Finance update')+(n.is_read?'':' · New')+'</b><p>'+esc(n.message||'')+'</p><small>'+new Date(n.created_at).toLocaleString()+'</small>'+(n.is_read?'':' <button type="button" data-read="'+esc(n.id)+'">Mark read</button>')+'</article>').join(''):'No transaction notifications yet.';
 $('cnFNItems').querySelectorAll('[data-read]').forEach(b=>b.onclick=()=>markRead(b.dataset.read));
}
async function markRead(id){await client.from('notifications').update({is_read:true,read_at:new Date().toISOString()}).eq('id',id).eq('recipient_id',userId);await load();}
async function markAllRead(){await client.from('notifications').update({is_read:true,read_at:new Date().toISOString()}).eq('recipient_id',userId).eq('institution_id',institutionId).eq('is_read',false);await load();}
async function loadPrefs(){
 const {data}=await client.from('finance_notification_preferences').select('*').eq('user_id',userId).eq('institution_id',institutionId).maybeSingle();
 $('cnFNEnabled').checked=data?.enabled!==false;const types=data?.event_types||{};
 document.querySelectorAll('[data-cnfn]').forEach(x=>x.checked=types[x.dataset.cnfn]!==false);
}
async function savePrefs(){
 const event_types={};document.querySelectorAll('[data-cnfn]').forEach(x=>event_types[x.dataset.cnfn]=x.checked);
 const {error}=await client.from('finance_notification_preferences').upsert({user_id:userId,institution_id:institutionId,enabled:$('cnFNEnabled').checked,event_types,updated_at:new Date().toISOString()},{onConflict:'user_id,institution_id'});
 if(error){alert('Could not save notification settings: '+error.message);return;}alert('Notification preferences saved.');
}
document.addEventListener('DOMContentLoaded',()=>setTimeout(()=>init().catch(e=>console.warn('Finance notifications unavailable',e)),500));
window.CampusNexusFinanceNotifications={refresh:load};
})();