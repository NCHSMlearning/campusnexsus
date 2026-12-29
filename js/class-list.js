// Class lists with the institution's logo and details, as PDF, Excel or CSV.
(function(){
'use strict';
const COLUMNS=[['no','#',6],['admission','Admission number',22],['name','Student name',30],['gender','Gender',10],['phone','Phone',16],['email','Email',30],['program','Programme',13],['intake','Intake',17],['period','Semester',14],['status','Status',11]];
const LIBS={excel:['cnExcelJs','https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js','ExcelJS'],
 pdf:['cnJsPdf','https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js','jspdf'],
 table:['cnAutoTable','https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js','cnAutoTableReady']};
async function library(key){
 const [name,url,global]=LIBS[key];
 if(key==='table'&&window.jspdf?.jsPDF?.API?.autoTable)return;
 const ok=await window.CampusDocument.ensureLib(name,url,global);
 if(key==='table'?!window.jspdf?.jsPDF?.API?.autoTable:!ok)throw new Error('The export tool could not be loaded. Check your internet connection.');
}
const text=v=>String(v??'').trim();
const hex=v=>/^#[0-9a-f]{6}$/i.test(v||'')?v:'#7A113E';
async function logoImage(url){
 if(!/^https?:/i.test(url||''))return null;
 try{
  const blob=await (await fetch(url)).blob(),src=URL.createObjectURL(blob),img=new Image();
  img.src=src;await img.decode();
  const scale=Math.min(1,240/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');
  canvas.width=Math.round(img.naturalWidth*scale);canvas.height=Math.round(img.naturalHeight*scale);
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);URL.revokeObjectURL(src);
  return {data:canvas.toDataURL('image/png'),width:canvas.width,height:canvas.height};
 }catch(err){console.warn('[Class list] Logo not added:',err.message);return null;}
}
// The institution record, overridden by anything set under Document design.
async function branding(){
 const api=window.CampusInstitutionAdmin||{};let school={...(api.institution||{})},design={};
 try{
  const found=await api.db.from('institutions').select('name,logo_url,primary_color,postal_address,physical_address,contact_phone,contact_email').eq('id',api.institutionId).maybeSingle();
  if(found.data)school={...school,...found.data};
  design=await window.CampusDocument.loadDesign(api.db,api.institutionId);
 }catch(err){console.warn('[Class list] Using the loaded institution details:',err.message);}
 const address=text(design.address)?text(design.address).split(/\n+/):[school.postal_address,school.physical_address].map(text).filter(Boolean);
 const phone=text(design.phone)||text(school.contact_phone),email=text(design.email)||text(school.contact_email);
 return {name:text(school.name)||'Institution',motto:text(design.motto),address:address.join(' · '),contacts:[phone&&'Tel: '+phone,email&&'Email: '+email].filter(Boolean).join(' · '),colour:hex(text(design.color)||text(school.primary_color)),logo:await logoImage(school.logo_url)};
}
function records(students,intakeName){
 return students.slice().sort((a,b)=>text(a.full_name).localeCompare(text(b.full_name))).map((u,i)=>({no:i+1,admission:text(u.admission_number||u.student_id),name:text(u.full_name),gender:text(u.gender).replace(/^./,c=>c.toUpperCase()),phone:text(u.phone),email:text(u.email),program:text(u.program),intake:intakeName(u),period:text(u.current_block||u.block||u.current_semester||u.semester),status:text(u.status).replace(/^./,c=>c.toUpperCase())}));
}
function summary(rows,title){
 const programmes=[...new Set(rows.map(r=>r.program).filter(Boolean))].join(', ');
 return [title,programmes&&'Programme: '+programmes,rows.length+(rows.length===1?' student':' students'),'Generated '+new Date().toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric'})].filter(Boolean).join('   |   ');
}
const fileName=(title,ext)=>'class-list-'+title.replace(/\(\d+\)/,'').replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'').toLowerCase()+'.'+ext;
function download(name,blob){
 const a=document.createElement('a'),url=URL.createObjectURL(blob);a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),4000);
}
// CSV is plain text, so the branding is the heading lines; it cannot hold a logo or colours.
function csvText(brand,rows,title){
 const cell=v=>{let s=String(v??'');if(/^[=+\-@]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
 const head=[brand.name,brand.motto,brand.address,brand.contacts,'CLASS LIST',summary(rows,title)].filter(Boolean).map(line=>cell(line));
 return '\ufeff'+[...head,'',COLUMNS.map(c=>cell(c[1])).join(','),...rows.map(r=>COLUMNS.map(c=>cell(r[c[0]])).join(','))].join('\r\n');
}
async function excel(brand,rows,title){
 await library('excel');
 const book=new window.ExcelJS.Workbook();book.creator=brand.name;
 const sheet=book.addWorksheet('Class list',{pageSetup:{paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,margins:{left:.3,right:.3,top:.4,bottom:.5,header:.2,footer:.2}},views:[{showGridLines:false}]});
 sheet.columns=COLUMNS.map(c=>({key:c[0],width:c[2]}));
 const colour='FF'+brand.colour.slice(1).toUpperCase(),last=COLUMNS.length;
 const line=(value,size,bold,ink)=>{const row=sheet.addRow([]);sheet.mergeCells(row.number,1,row.number,last);const cell=row.getCell(1);cell.value=value;cell.alignment={horizontal:'center',vertical:'middle',wrapText:true};cell.font={name:'Calibri',size,bold,color:{argb:ink||'FF475467'}};row.height=Math.max(18,size*1.7);};
 line(brand.name.toUpperCase(),18,true,colour);
 if(brand.motto)line(brand.motto,11,false);
 if(brand.address)line(brand.address,10,false);
 if(brand.contacts)line(brand.contacts,10,false);
 line('CLASS LIST',14,true,colour);
 line(summary(rows,title),10,true);
 if(brand.logo){const id=book.addImage({base64:brand.logo.data,extension:'png'}),h=70;sheet.addImage(id,{tl:{col:.3,row:.2},ext:{width:Math.round(h*brand.logo.width/brand.logo.height),height:h}});}
 sheet.addRow([]);
 const header=sheet.addRow(COLUMNS.map(c=>c[1]));header.height=22;
 header.eachCell(cell=>{cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:colour}};cell.font={bold:true,color:{argb:'FFFFFFFF'}};cell.alignment={vertical:'middle'};});
 rows.forEach((r,i)=>{const row=sheet.addRow(COLUMNS.map(c=>r[c[0]]));row.eachCell({includeEmpty:true},cell=>{cell.border={bottom:{style:'thin',color:{argb:'FFE4E7EC'}}};if(i%2)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF7F8FB'}};cell.alignment={vertical:'middle'};});});
 sheet.autoFilter={from:{row:header.number,column:1},to:{row:header.number+rows.length,column:last}};
 sheet.views=[{state:'frozen',ySplit:header.number,showGridLines:false}];
 sheet.pageSetup.printTitlesRow=header.number+':'+header.number;
 sheet.headerFooter={oddFooter:'&L'+brand.name.replace(/&/g,'&&')+'&RPage &P of &N'};
 return new Blob([await book.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
async function pdf(brand,rows,title){
 await library('pdf');await library('table');
 const doc=new window.jspdf.jsPDF({orientation:'landscape',unit:'mm',format:'a4'}),width=doc.internal.pageSize.getWidth(),height=doc.internal.pageSize.getHeight();
 const rgb=[1,3,5].map(i=>parseInt(brand.colour.slice(i,i+2),16));
 doc.setFillColor(...rgb);doc.rect(0,0,width,3,'F');
 if(brand.logo){const h=22,w=Math.min(34,h*brand.logo.width/brand.logo.height);doc.addImage(brand.logo.data,'PNG',12,8,w,h);}
 let y=13;
 const centre=(value,size,style,ink)=>{if(!value)return;doc.setFont('helvetica',style);doc.setFontSize(size);doc.setTextColor(...ink);doc.text(value,width/2,y,{align:'center',maxWidth:width-90});y+=size*.45+1.2;};
 centre(brand.name.toUpperCase(),15,'bold',rgb);centre(brand.motto,9,'italic',[90,100,120]);centre(brand.address,9,'normal',[60,70,90]);centre(brand.contacts,9,'normal',[60,70,90]);
 y=Math.max(y+1,33);doc.setDrawColor(...rgb);doc.setLineWidth(.6);doc.line(12,y,width-12,y);y+=7;
 centre('CLASS LIST',13,'bold',rgb);centre(summary(rows,title),9,'normal',[60,70,90]);
 doc.autoTable({startY:y+1,margin:{left:12,right:12,bottom:16},head:[COLUMNS.map(c=>c[1])],body:rows.map(r=>COLUMNS.map(c=>r[c[0]])),
  styles:{fontSize:8,cellPadding:2,overflow:'linebreak',lineColor:[228,231,236],lineWidth:{bottom:.2}},headStyles:{fillColor:rgb,textColor:255,fontStyle:'bold'},alternateRowStyles:{fillColor:[247,248,251]},columnStyles:{0:{cellWidth:9},5:{cellWidth:48}}});
 const pages=doc.internal.getNumberOfPages();
 for(let page=1;page<=pages;page++){doc.setPage(page);doc.setFontSize(8);doc.setFont('helvetica','normal');doc.setTextColor(110,120,140);doc.text(brand.name+' · Class list',12,height-7);doc.text('Page '+page+' of '+pages,width-12,height-7,{align:'right'});}
 return doc.output('blob');
}
async function run(format,students,title,intakeName){
 if(!students.length)return;
 const brand=await branding(),rows=records(students,intakeName);
 title=title.replace(/\s*\(\d+\)$/,'');
 if(format==='csv')return download(fileName(title,'csv'),new Blob([csvText(brand,rows,title)],{type:'text/csv;charset=utf-8'}));
 if(format==='xlsx')return download(fileName(title,'xlsx'),await excel(brand,rows,title));
 const blob=await pdf(brand,rows,title),name=fileName(title,'pdf');
 // PDF opens on the page first, with its own Download button.
 if(window.CampusViewer)window.CampusViewer.open(URL.createObjectURL(blob),name);else download(name,blob);
}
window.CampusClassList={export:run};
})();
