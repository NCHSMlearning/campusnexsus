/** How a shared file is shown inside the app. Pure, unit tested. */
export type FileType = 'pdf' | 'image' | 'video' | 'audio' | 'office' | 'other';
export function fileType(url: string): FileType {
  const ext = (url.split(/[?#]/)[0].match(/\.([a-z0-9]{2,5})$/i)?.[1] ?? '').toLowerCase();
  if (ext === 'pdf') return 'pdf';
  if (/^(png|jpe?g|gif|webp)$/.test(ext)) return 'image';
  if (/^(mp4|webm|mov|m4v)$/.test(ext)) return 'video';
  if (/^(mp3|m4a|wav|ogg|aac)$/.test(ext)) return 'audio';
  return /^(docx?|xlsx?|pptx?)$/.test(ext) ? 'office' : 'other';
}
/** Safe to place inside a script or attribute of the viewer page. */
const quoted = (v: string) => JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');

const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174';
export function viewerPage(url: string, type: 'pdf' | 'image' | 'video', background: string): string {
  const head = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=6"><style>body{margin:0;background:${background};font-family:sans-serif;color:#888;-webkit-user-select:none}canvas,img,video{display:block;width:100%;margin:0 0 8px;background:#fff}video{background:#000}#s{padding:24px;text-align:center}</style>`;
  if (type === 'image') return `${head}<img id="f"><script>document.getElementById('f').src=${quoted(url)}</script>`;
  if (type === 'video') return `${head}<video id="f" controls controlslist="nodownload" playsinline></video><script>document.getElementById('f').src=${quoted(url)}</script>`;
  return `${head}<div id="s">Opening document…</div><div id="p"></div><script src="${PDFJS}/pdf.min.js"></script><script>
const say=m=>window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify(m));
(async()=>{try{
pdfjsLib.GlobalWorkerOptions.workerSrc='${PDFJS}/pdf.worker.min.js';
const doc=await pdfjsLib.getDocument({url:${quoted(url)},isEvalSupported:false}).promise;
document.getElementById('s').remove();
const zoom=()=>(window.visualViewport&&window.visualViewport.scale)||1;
const near=new Set();
const paint=async box=>{const want=Math.round(zoom()*10)/10;if(box.busy||box.drawnAt>=want)return;box.busy=true;
try{const page=await doc.getPage(+box.dataset.n);const base=page.getViewport({scale:1});const css=box.clientWidth||innerWidth;
let scale=css*(window.devicePixelRatio||1)*Math.max(1.5,want)/base.width;scale=Math.min(scale,Math.sqrt(12e6/(base.width*base.height)));
const v=page.getViewport({scale});const c=document.createElement('canvas');c.width=v.width;c.height=v.height;
await page.render({canvasContext:c.getContext('2d'),viewport:v}).promise;box.style.height='auto';box.replaceChildren(c);box.drawnAt=want}finally{box.busy=false}};
const release=box=>{if(!box.firstChild)return;box.style.height=box.clientHeight+'px';box.replaceChildren();box.drawnAt=0};
const seen=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){near.add(e.target);paint(e.target)}else{near.delete(e.target);release(e.target)}}),{rootMargin:'1200px'});
let later;const sharpen=()=>{clearTimeout(later);later=setTimeout(()=>near.forEach(paint),250)};
window.visualViewport&&window.visualViewport.addEventListener('resize',sharpen);
addEventListener('resize',()=>{near.forEach(b=>{b.drawnAt=0});sharpen()});
for(let n=1;n<=doc.numPages;n++){const d=document.createElement('div');d.dataset.n=n;d.style.height=innerWidth*1.414+'px';document.getElementById('p').appendChild(d);seen.observe(d)}
let text='';for(let n=1;n<=Math.min(doc.numPages,40)&&text.length<60000;n++){const t=await (await doc.getPage(n)).getTextContent();text+=t.items.map(i=>i.str).join(' ')+' '}
say({text});
}catch(e){const s=document.getElementById('s');if(s)s.textContent='This document could not be opened. Check your connection and try again.'}})();
</script>`;
}

/** Speech engines refuse long input, so the text is read in sentence-sized pieces. */
export function speechParts(text: string, size = 2500): string[] {
  const sentences = text.replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]*\s*/g) ?? [];
  const parts: string[] = [];
  let part = '';
  for (let sentence of sentences) {
    if (part && part.length + sentence.length > size) { parts.push(part.trim()); part = ''; }
    while (sentence.length > size) { parts.push(sentence.slice(0, size)); sentence = sentence.slice(size); }
    part += sentence;
  }
  if (part.trim()) parts.push(part.trim());
  return parts;
}
