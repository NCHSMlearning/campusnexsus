(function(){
'use strict';
const client=()=>window.sb||window.supabaseClient||window.examSupabase||null;
const $=id=>document.getElementById(id);
let loaded=false;
function setMessage(message,type){
 const node=$('examAccessPolicyMessage');if(!node)return;
 node.textContent=message;node.dataset.state=type||'info';
}
function paint(policy){
 const secure=policy.allow_secure_browser!==false;
 const web=policy.allow_web_browser!==false;
 const secureInput=$('examPolicySecureBrowser'),webInput=$('examPolicyWebBrowser');
 if(secureInput)secureInput.checked=secure;
 if(webInput)webInput.checked=web;
 const secureState=$('examPolicySecureState'),webState=$('examPolicyWebState');
 if(secureState)secureState.textContent=secure?'Available to students':'Disabled for students';
 if(webState)webState.textContent=web?'Available to students':'Disabled for students';
 const updated=$('examPolicyUpdated');
 if(updated)updated.textContent=policy.updated_at?'Last updated '+new Date(policy.updated_at).toLocaleString('en-KE',{dateStyle:'medium',timeStyle:'short'}):'Using the default policy (both methods enabled)';
}
async function load(){
 const db=client();if(!db?.rpc){setMessage('Examination settings service is unavailable. Refresh the dashboard and try again.','error');return;}
 setMessage('Loading institution examination policy…','loading');
 const {data,error}=await db.rpc('get_institution_exam_access_policy');
 if(error){console.error('[Exam Access Policy] Load failed:',error);setMessage('Could not load the saved policy: '+error.message,'error');return;}
 paint(data||{allow_secure_browser:true,allow_web_browser:true});
 setMessage('These choices control which examination methods appear to students in this institution.','success');
 loaded=true;
}
async function save(){
 const db=client(),button=$('examPolicySave');
 if(!db?.rpc)return setMessage('Examination settings service is unavailable.','error');
 const secure=!!$('examPolicySecureBrowser')?.checked,web=!!$('examPolicyWebBrowser')?.checked;
 if(!secure&&!web){setMessage('At least one examination method must remain enabled.','error');return;}
 if(button){button.disabled=true;button.innerHTML='<i class="fas fa-spinner fa-spin"></i> Saving policy…';}
 const {data,error}=await db.rpc('save_institution_exam_access_policy',{p_allow_secure_browser:secure,p_allow_web_browser:web});
 if(button){button.disabled=false;button.innerHTML='<i class="fas fa-save"></i> Save examination policy';}
 if(error){console.error('[Exam Access Policy] Save failed:',error);setMessage('Policy was not saved: '+error.message,'error');return;}
 paint(data||{allow_secure_browser:secure,allow_web_browser:web});
 setMessage('Examination access policy saved. New exam launches will use these settings.','success');
}
document.addEventListener('DOMContentLoaded',()=>{
 $('examPolicySave')?.addEventListener('click',save);
 $('examAccessPolicyRefresh')?.addEventListener('click',load);
 load();
});
window.CampusNexusExamAccessPolicy={refresh:load};
})();