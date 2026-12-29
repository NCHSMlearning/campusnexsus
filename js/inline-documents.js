// Documents and print layouts open inside the page instead of a new tab.
(function(){
'use strict';
const ID='cnInlineViewer',nativeOpen=window.open.bind(window);
const IMAGE=/\.(jpe?g|png|gif|webp|bmp|avif|svg)$/i,AUDIO=/\.(mp3|wav|m4a|ogg|aac)$/i,OFFICE=/\.(docx?|xlsx?|pptx?|zip|rar)$/i;
const path=url=>{try{return decodeURIComponent(new URL(url,location.href).pathname);}catch(_){return'';}};
const isDocument=url=>{const u=String(url||'');return /^(blob|data):/i.test(u)||u.includes('/storage/v1/object/')||/\.(pdf|jpe?g|png|gif|webp|docx?|xlsx?|pptx?|csv|txt|mp3|wav|m4a)$/i.test(path(u));};
function shell(title){
 let dialog=document.getElementById(ID);
 if(!dialog){
  dialog=document.createElement('dialog');dialog.id=ID;
  dialog.style.cssText='width:min(1100px,97vw);height:92vh;max-width:97vw;max-height:92vh;padding:0;border:0;border-radius:12px;overflow:hidden;background:#fff';
  document.body.append(dialog);
 }
 if(dialog.open)dialog.close();
 dialog.textContent='';
 const column=document.createElement('div');column.style.cssText='display:flex;flex-direction:column;height:100%';
 const bar=document.createElement('div');bar.style.cssText='display:flex;gap:8px;align-items:center;padding:8px 10px;background:#122c49;flex:none';
 const name=document.createElement('strong');name.textContent=title;name.style.cssText='margin-right:auto;color:#fff;font:700 14px system-ui;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0';
 const body=document.createElement('div');body.style.cssText='flex:1;min-height:0;overflow:auto;background:#e8edf5;display:flex;flex-direction:column';
 bar.append(name);column.append(bar,body);dialog.append(column);
 const add=(text,action)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.style.cssText='flex:none;padding:7px 14px;border-radius:8px;border:1px solid #fff;background:#fff;color:#122c49;font:700 13px system-ui;cursor:pointer;width:auto;min-width:0;margin:0';b.addEventListener('click',action);bar.append(b);return b;};
 return {dialog,body,add,close:()=>dialog.close()};
}
function frameIn(body){const f=document.createElement('iframe');f.title='Document';f.style.cssText='flex:1;width:100%;min-height:0;border:0;background:#fff';body.append(f);return f;}
function download(url,name){
 const u=new URL(url,location.href);
 if(u.pathname.includes('/storage/v1/object/'))u.searchParams.set('download',name);
 const a=document.createElement('a');a.href=u.href;a.download=name;document.body.append(a);a.click();a.remove();
}
function open(url,title){
 const name=title||path(url).split('/').pop()||'Document',view=shell(name);
 if(IMAGE.test(path(url))){const img=document.createElement('img');img.src=url;img.alt=name;img.style.cssText='max-width:100%;height:auto;margin:auto;padding:10px;box-sizing:border-box';view.body.append(img);}
 else if(AUDIO.test(path(url))){const audio=document.createElement('audio');audio.controls=true;audio.src=url;audio.style.cssText='width:min(520px,92%);margin:auto';view.body.append(audio);}
 else if(OFFICE.test(path(url))){const note=document.createElement('p');note.textContent='This file type cannot be shown in the browser. Use Download to open it.';note.style.cssText='margin:auto;padding:20px;color:#172033;font:600 15px system-ui;text-align:center';view.body.append(note);}
 else frameIn(view.body).src=url;
 if(!String(url).startsWith('data:'))view.add('Download',()=>download(url,name));
 view.add('Close',view.close);view.dialog.showModal();
 return view;
}
// Code that used a blank tab (to print, or to load a signed link later) gets a frame on this page.
function blankWindow(){
 const view=shell('Preview'),frame=frameIn(view.body);
 view.add('Print',()=>{try{frame.contentWindow.focus();frame.contentWindow.print();}catch(_){alert('Use the print button inside the document.');}});
 view.add('Close',view.close);view.dialog.showModal();
 const win=frame.contentWindow;
 // Printing code closes its window afterwards; keep the preview unless nothing was ever written.
 win.close=()=>{try{if(!win.document.body?.childElementCount)view.close();}catch(_){view.close();}};
 return win;
}
window.open=function(url,target,features){
 const u=String(url||'');
 if(target!=='_self'&&target!=='_top'&&target!=='_parent'){
  if(!u||u==='about:blank')return blankWindow();
  if(isDocument(u)){open(u);return window;}
 }
 return nativeOpen(url,target,features);
};
document.addEventListener('click',event=>{
 const link=event.target.closest?.('a[href]')||event.composedPath?.().find(el=>el.tagName==='A'&&el.href);
 if(!link||link.hasAttribute('download')||event.defaultPrevented||!isDocument(link.href))return;
 event.preventDefault();open(link.href,link.closest('article')?.querySelector('strong')?.textContent);
},true);
window.CampusViewer={open};
})();
