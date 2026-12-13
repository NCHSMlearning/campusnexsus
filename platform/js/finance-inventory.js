(() => {
"use strict";
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money=n=>new Intl.NumberFormat("en-KE",{style:"currency",currency:"KES",maximumFractionDigits:2}).format(Number(n)||0);
let ctx=null,items=[],movements=[],requests=[],lines=[],suppliers=[],channel=null,busy=false;
const q=(table,fields="*")=>ctx.db.from(table).select(fields).eq("institution_id",ctx.institutionId);
function badge(s){return '<span class="fin-ops-badge '+esc(String(s||"draft").toLowerCase())+'">'+esc(String(s||"draft").replace(/_/g," "))+'</span>';}
function markup(){
 const section=document.createElement("section");section.id="inventory";section.className="fin-panel fin-ops-section";
 section.innerHTML=`
 <div class="fin-panel-head"><div><h2>Institution stores & inventory</h2><p>Manage stock, low-stock alerts, expiry dates, staff requisitions, approvals and stock issues.</p></div><button class="fin-btn" id="finInventoryRefresh">↻ Refresh inventory</button></div>
 <div class="fin-ops-grid"><div class="fin-ops-stat"><small>Active stock items</small><strong id="finInvCount">0</strong></div><div class="fin-ops-stat"><small>Low / out of stock</small><strong id="finInvLow">0</strong></div><div class="fin-ops-stat"><small>Pending requisitions</small><strong id="finInvPending">0</strong></div><div class="fin-ops-stat"><small>Stock valuation</small><strong id="finInvValue">KES 0</strong></div></div>
 <div class="fin-ops-forms">
  <form class="fin-ops-form" id="finInventoryItemForm"><h3>Register stock item</h3><div class="fin-entry-grid">
   <label>Item code<input name="item_code" required maxlength="60"></label><label>Item name<input name="item_name" required maxlength="180"></label>
   <label>Category<select name="category"><option value="medical_supplies">Medical supplies</option><option value="clinical_consumables">Clinical consumables</option><option value="laboratory">Laboratory</option><option value="stationery">Stationery</option><option value="ict">ICT</option><option value="cleaning">Cleaning</option><option value="uniforms">Uniforms</option><option value="equipment">Equipment</option><option value="other">Other</option></select></label>
   <label>Unit<input name="unit" required placeholder="pieces, boxes, litres"></label>
   <label>Opening quantity<input name="opening_quantity" type="number" min="0" step=".001" value="0" required></label>
   <label>Reorder level<input name="reorder_level" type="number" min="0" step=".001" value="0" required></label>
   <label>Unit cost (KES)<input name="unit_cost" type="number" min="0" step=".01" value="0" required></label>
   <label>Supplier<select name="supplier_id" id="finInventorySupplier"><option value="">No supplier selected</option></select></label>
   <label>Storage location<input name="storage_location" maxlength="140" placeholder="Main store / Pharmacy"></label>
   <label>Expiry date<input name="expiry_date" type="date"></label>
   <label class="fin-entry-wide">Description<input name="description" maxlength="300"></label>
  </div><button class="fin-btn primary" type="submit">Save stock item</button></form>
  <form class="fin-ops-form" id="finInventoryMovementForm"><h3>Record stock movement</h3><div class="fin-entry-grid">
   <label>Stock item<select name="item_id" id="finMovementItem" required><option value="">Select item</option></select></label>
   <label>Movement type<select name="movement_type"><option value="receive">Receive / purchase</option><option value="issue">Issue to department / staff</option><option value="return">Return to store</option><option value="wastage">Wastage / damaged</option><option value="adjustment_in">Positive adjustment</option><option value="adjustment_out">Negative adjustment</option></select></label>
   <label>Quantity<input name="quantity" type="number" min=".001" step=".001" required></label><label>Unit cost (KES)<input name="unit_cost" type="number" min="0" step=".01" value="0"></label>
   <label>Reference<input name="reference" maxlength="100"></label><label>Notes<input name="notes" maxlength="250"></label>
  </div><p class="fin-ops-help">Stock balances are updated atomically. Issues and wastage cannot exceed available stock.</p><button class="fin-btn primary" type="submit">Record movement</button></form>
  <form class="fin-ops-form" id="finInventoryRequestForm"><h3>Raise staff requisition</h3><div class="fin-entry-grid">
   <label>Requisition number<input name="requisition_number" required placeholder="REQ-2026-001"></label><label>Requested by<input name="requested_by_name" required maxlength="160"></label>
   <label>Staff / payroll number<input name="staff_number" maxlength="60"></label><label>Department<input name="department" required maxlength="120"></label>
   <label>Requested item<select name="item_id" id="finReqItem" required><option value="">Select stock item</option></select></label><label>Quantity requested<input name="requested_quantity" type="number" min=".001" step=".001" required></label>
   <label>Required by<input name="required_by" type="date"></label><label>Priority<select name="priority"><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="urgent">Urgent</option></select></label>
   <label class="fin-entry-wide">Purpose / justification<textarea name="purpose" rows="2" required></textarea></label>
  </div><button class="fin-btn primary" type="submit">Submit staff requisition</button></form>
 </div>
 <div class="fin-panel-head fin-ops-table"><div><h2>Stock register</h2><p>Current quantities, reorder alerts, stock valuation and expiry monitoring.</p></div><input class="fin-search" id="finInventorySearch" type="search" placeholder="Search item, code, category or location"></div>
 <div class="fin-table-wrap"><table class="fin-table"><thead><tr><th>Item / code</th><th>Category</th><th>Location</th><th>On hand</th><th>Reorder level</th><th>Unit cost</th><th>Expiry</th><th>Status</th><th>Action</th></tr></thead><tbody id="finInventoryRows"><tr><td colspan="9" class="fin-empty">Loading stock…</td></tr></tbody></table></div>
 <div class="fin-panel-head fin-ops-table"><div><h2>Staff requisitions</h2><p>Review requests, approve quantities and issue stock against approved requisitions.</p></div></div>
 <div class="fin-table-wrap"><table class="fin-table"><thead><tr><th>Requisition</th><th>Requested by</th><th>Department</th><th>Item</th><th>Requested</th><th>Approved</th><th>Issued</th><th>Required by</th><th>Status / actions</th></tr></thead><tbody id="finInventoryReqRows"><tr><td colspan="9" class="fin-empty">Loading requisitions…</td></tr></tbody></table></div>
 <div class="fin-panel-head fin-ops-table"><div><h2>Stock movement ledger</h2><p>Auditable receipts, issues, returns, wastage and adjustments.</p></div></div>
 <div class="fin-table-wrap"><table class="fin-table"><thead><tr><th>Date</th><th>Item</th><th>Movement</th><th>Quantity</th><th>Unit cost</th><th>Reference</th><th>Recorded by</th></tr></thead><tbody id="finInventoryMovementRows"><tr><td colspan="7" class="fin-empty">Loading movements…</td></tr></tbody></table></div>`;
 document.querySelector(".fin-main").append(section);
}
function formData(form){return Object.fromEntries(new FormData(form).entries());}
async function runForm(form,fn){const button=form.querySelector('button[type="submit"]');button.disabled=true;const old=button.textContent;button.textContent="Saving…";try{await fn(formData(form));form.reset();await load();}catch(e){alert(e.message||"Unable to save inventory record.");}finally{button.disabled=false;button.textContent=old;}}
async function load(){
 if(busy)return;busy=true;
 try{
  const results=await Promise.all([
   q("finance_inventory_items").order("item_name"),
   q("finance_inventory_movements").order("moved_at",{ascending:false}).limit(500),
   q("finance_inventory_requisitions").order("created_at",{ascending:false}).limit(500),
   q("finance_inventory_requisition_items").order("created_at",{ascending:false}),
   q("finance_suppliers","id,supplier_name,status").order("supplier_name")
  ]);
  for(const r of results)if(r.error)throw r.error;
  [items,movements,requests,lines,suppliers]=results.map(r=>r.data||[]);
  render();
 }finally{busy=false;}
}
function render(){
 const active=items.filter(x=>x.status==="active");
 const low=active.filter(x=>Number(x.quantity_on_hand)<=Number(x.reorder_level));
 $("finInvCount").textContent=active.length.toLocaleString("en-KE");
 $("finInvLow").textContent=low.length.toLocaleString("en-KE");
 $("finInvPending").textContent=requests.filter(x=>["submitted","under_review"].includes(x.status)).length.toLocaleString("en-KE");
 $("finInvValue").textContent=money(active.reduce((a,x)=>a+Number(x.quantity_on_hand||0)*Number(x.unit_cost||0),0));
 const supplierOpts='<option value="">No supplier selected</option>'+suppliers.filter(x=>x.status==="active").map(x=>'<option value="'+esc(x.id)+'">'+esc(x.supplier_name)+'</option>').join("");
 $("finInventorySupplier").innerHTML=supplierOpts;
 const stockOpts='<option value="">Select item</option>'+active.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.item_name+" · "+x.item_code+" · "+x.quantity_on_hand+" "+x.unit)+'</option>').join("");
 $("finMovementItem").innerHTML=stockOpts;$("finReqItem").innerHTML=stockOpts;
 const search=($("finInventorySearch").value||"").trim().toLowerCase();
 const filtered=items.filter(x=>[x.item_name,x.item_code,x.category,x.storage_location].join(" ").toLowerCase().includes(search));
 $("finInventoryRows").innerHTML=filtered.length?filtered.map(x=>{
  const isLow=Number(x.quantity_on_hand)<=Number(x.reorder_level),expired=x.expiry_date&&new Date(x.expiry_date+"T23:59:59")<new Date();
  return '<tr><td><strong>'+esc(x.item_name)+'</strong><br><span class="fin-muted">'+esc(x.item_code)+'</span></td><td>'+esc(x.category)+'</td><td>'+esc(x.storage_location||"—")+'</td><td><strong>'+esc(x.quantity_on_hand)+' '+esc(x.unit)+'</strong></td><td>'+esc(x.reorder_level)+' '+esc(x.unit)+'</td><td>'+money(x.unit_cost)+'</td><td>'+esc(x.expiry_date||"—")+'</td><td>'+badge(expired?"expired":isLow?"low_stock":x.status)+'</td><td><button class="fin-row-action" data-inv-edit="'+esc(x.id)+'">Edit</button></td></tr>';
 }).join(""):'<tr><td colspan="9" class="fin-empty">No stock items registered.</td></tr>';
 const itemNames=new Map(items.map(x=>[x.id,x.item_name]));
 $("finInventoryReqRows").innerHTML=requests.length?requests.map(r=>{
  const reqLines=lines.filter(x=>x.requisition_id===r.id);
  return reqLines.map((line,index)=>'<tr><td><strong>'+esc(index===0?r.requisition_number:"")+'</strong></td><td>'+esc(index===0?r.requested_by_name:"")+'</td><td>'+esc(index===0?r.department:"")+'</td><td>'+esc(itemNames.get(line.item_id)||line.item_name_snapshot)+'</td><td>'+esc(line.requested_quantity)+' '+esc(line.unit_snapshot)+'</td><td>'+esc(line.approved_quantity)+'</td><td>'+esc(line.issued_quantity)+'</td><td>'+esc(index===0?r.required_by||"—":"")+'</td><td>'+badge(r.status)+(index===0&&r.status==="submitted"?'<br><button class="fin-row-action" data-inv-approve="'+esc(r.id)+'">Approve</button><button class="fin-row-action" data-inv-reject="'+esc(r.id)+'">Reject</button>':"")+(index===0&&["approved","partially_issued"].includes(r.status)&&reqLines.some(x=>Number(x.issued_quantity)<Number(x.approved_quantity))?'<br><button class="fin-row-action" data-inv-issue="'+esc(r.id)+'">Issue stock</button>':"")+'</td></tr>').join("");
 }).join(""):'<tr><td colspan="9" class="fin-empty">No staff requisitions recorded.</td></tr>';
 $("finInventoryMovementRows").innerHTML=movements.length?movements.map(m=>'<tr><td>'+esc(new Date(m.moved_at).toLocaleString("en-KE"))+'</td><td>'+esc(itemNames.get(m.item_id)||"—")+'</td><td>'+badge(m.movement_type)+'</td><td>'+esc(m.quantity)+'</td><td>'+money(m.unit_cost)+'</td><td>'+esc(m.reference||"—")+'</td><td>'+esc(m.moved_by||"—")+'</td></tr>').join(""):'<tr><td colspan="7" class="fin-empty">No stock movements recorded.</td></tr>';
}
function bind(){
 $("finInventoryItemForm").addEventListener("submit",e=>{e.preventDefault();runForm(e.currentTarget,async v=>{
  const opening=Number(v.opening_quantity||0),cost=Number(v.unit_cost||0);
  const inserted=await ctx.db.from("finance_inventory_items").insert({institution_id:ctx.institutionId,item_code:v.item_code.trim(),item_name:v.item_name.trim(),category:v.category,unit:v.unit.trim(),quantity_on_hand:0,reorder_level:Number(v.reorder_level||0),unit_cost:cost,supplier_id:v.supplier_id||null,storage_location:v.storage_location||null,expiry_date:v.expiry_date||null,description:v.description||null,created_by:ctx.user.id}).select("id").single();
  if(inserted.error)throw inserted.error;
  if(opening>0){const movement=await ctx.db.rpc("finance_record_inventory_movement",{p_item_id:inserted.data.id,p_movement_type:"opening",p_quantity:opening,p_unit_cost:cost,p_reference:"Opening balance",p_notes:"Initial stock registration",p_requisition_item_id:null});if(movement.error)throw movement.error;}
 });});
 $("finInventoryMovementForm").addEventListener("submit",e=>{e.preventDefault();runForm(e.currentTarget,async v=>{
  const item=items.find(x=>x.id===v.item_id);if(!item)throw Error("Select a valid stock item.");
  const result=await ctx.db.rpc("finance_record_inventory_movement",{p_item_id:item.id,p_movement_type:v.movement_type,p_quantity:Number(v.quantity),p_unit_cost:Number(v.unit_cost||item.unit_cost||0),p_reference:v.reference||null,p_notes:v.notes||null,p_requisition_item_id:null});
  if(result.error)throw result.error;
 });});
 $("finInventoryRequestForm").addEventListener("submit",e=>{e.preventDefault();runForm(e.currentTarget,async v=>{
  const item=items.find(x=>x.id===v.item_id);if(!item)throw Error("Select a valid stock item.");
  const header=await ctx.db.from("finance_inventory_requisitions").insert({institution_id:ctx.institutionId,requisition_number:v.requisition_number.trim(),requested_by:ctx.user.id,requested_by_name:v.requested_by_name.trim(),staff_number:v.staff_number||null,department:v.department.trim(),purpose:v.purpose.trim(),required_by:v.required_by||null,priority:v.priority,status:"submitted"}).select("id").single();
  if(header.error)throw header.error;
  const line=await ctx.db.from("finance_inventory_requisition_items").insert({institution_id:ctx.institutionId,requisition_id:header.data.id,item_id:item.id,item_name_snapshot:item.item_name,unit_snapshot:item.unit,requested_quantity:Number(v.requested_quantity),approved_quantity:0,issued_quantity:0});
  if(line.error)throw line.error;
 });});
 $("finInventoryRows").addEventListener("click",async e=>{
  const b=e.target.closest("[data-inv-edit]");if(!b)return;const item=items.find(x=>x.id===b.dataset.invEdit);if(!item)return;
  const reorder=prompt("Reorder level for "+item.item_name+" ("+item.unit+")",String(item.reorder_level));if(reorder===null)return;
  const cost=prompt("Unit cost in KES",String(item.unit_cost));if(cost===null)return;
  const a=Number(reorder),u=Number(cost);if(!Number.isFinite(a)||a<0||!Number.isFinite(u)||u<0){alert("Enter valid non-negative values.");return;}
  const result=await ctx.db.from("finance_inventory_items").update({reorder_level:a,unit_cost:u,updated_at:new Date().toISOString()}).eq("id",item.id).eq("institution_id",ctx.institutionId);
  if(result.error)alert(result.error.message);else load();
 });
 $("finInventoryReqRows").addEventListener("click",async e=>{
  const b=e.target.closest("[data-inv-approve],[data-inv-reject],[data-inv-issue]");if(!b)return;
  const id=b.dataset.invApprove||b.dataset.invReject||b.dataset.invIssue,req=requests.find(x=>x.id===id);if(!req)return;
  if(b.dataset.invApprove){
   const reqLines=lines.filter(x=>x.requisition_id===id);
   for(const line of reqLines){const item=items.find(x=>x.id===line.item_id);if(!item||Number(item.quantity_on_hand)<Number(line.requested_quantity)){alert("Insufficient stock for "+(item?.item_name||line.item_name_snapshot)+". Available: "+(item?.quantity_on_hand??0));return;}}
   if(!confirm("Approve all requested quantities for "+req.requisition_number+"?"))return;
   for(const line of reqLines){const upd=await ctx.db.from("finance_inventory_requisition_items").update({approved_quantity:line.requested_quantity}).eq("id",line.id).eq("institution_id",ctx.institutionId);if(upd.error){alert(upd.error.message);return;}}
   const approved=await ctx.db.from("finance_inventory_requisitions").update({status:"approved",approved_by:ctx.user.id,approved_at:new Date().toISOString()}).eq("id",id).eq("institution_id",ctx.institutionId);
   if(approved.error)alert(approved.error.message);else load();return;
  }
  if(b.dataset.invReject){const reason=prompt("Reason for rejecting this requisition:");if(reason===null)return;const rejected=await ctx.db.from("finance_inventory_requisitions").update({status:"rejected",rejection_reason:reason,updated_at:new Date().toISOString()}).eq("id",id).eq("institution_id",ctx.institutionId);if(rejected.error)alert(rejected.error.message);else load();return;}
  if(b.dataset.invIssue){
   if(!confirm("Issue approved outstanding quantities for "+req.requisition_number+"?"))return;
   for(const line of lines.filter(x=>x.requisition_id===id)){const remaining=Number(line.approved_quantity)-Number(line.issued_quantity);if(remaining<=0)continue;
    const issued=await ctx.db.rpc("finance_record_inventory_movement",{p_item_id:line.item_id,p_movement_type:"issue",p_quantity:remaining,p_unit_cost:items.find(x=>x.id===line.item_id)?.unit_cost||0,p_reference:req.requisition_number,p_notes:"Issued against staff requisition",p_requisition_item_id:line.id});
    if(issued.error){alert(issued.error.message);await load();return;}
   }
   await load();
  }
 });
 $("finInventorySearch").addEventListener("input",render);
 $("finInventoryRefresh").addEventListener("click",()=>load().catch(e=>alert(e.message)));
}
function start(){
 if(!ctx)return;markup();bind();load().catch(e=>{console.error("[Finance inventory]",e);alert("Inventory could not load: "+e.message);});
 channel=ctx.db.channel("finance-inventory-"+ctx.institutionId);
 ["finance_inventory_items","finance_inventory_movements","finance_inventory_requisitions","finance_inventory_requisition_items"].forEach(table=>channel.on("postgres_changes",{event:"*",schema:"public",table,filter:"institution_id=eq."+ctx.institutionId},()=>load().catch(console.error)));
 channel.subscribe();
}
window.addEventListener("campusnexus:finance-ready",()=>{ctx=window.CampusNexusFinance;start();},{once:true});
if(window.CampusNexusFinance){ctx=window.CampusNexusFinance;start();}
window.addEventListener("beforeunload",()=>{if(channel&&ctx)ctx.db.removeChannel(channel);});
})();