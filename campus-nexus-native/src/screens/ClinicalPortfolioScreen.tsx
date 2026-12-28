import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useAccount } from '../auth/AuthContext';
import { fetchClinicalPortfolio, submitClinicalEntry } from '../data/api';
import { describeError } from '../lib/errors';
import { useResource } from '../lib/useResource';
import { Button, Card, Empty, Field, Loaded, Notice, Page, Pill, Section, Text, Tone, s } from '../ui/kit';
import { useTheme } from '../ui/theme';
const today=()=>new Date().toISOString().slice(0,10);
const dateLabel=(v:string|null)=>v?new Date(v+'T00:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}):'—';
export default function ClinicalPortfolioScreen(){
 const {profile}=useAccount(),{c}=useTheme();
 const data=useResource(profile.user_id+'.clinical-portfolio',()=>fetchClinicalPortfolio(profile),'Your clinical portfolio could not be loaded.');
 const [placementId,setPlacementId]=useState(''),[objectiveId,setObjectiveId]=useState('');
 const [entryDate,setEntryDate]=useState(today()),[procedure,setProcedure]=useState(''),[area,setArea]=useState('');
 const [reflection,setReflection]=useState(''),[evidence,setEvidence]=useState('');
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<{tone:Tone;text:string}|null>(null);
 const placements=data.data?.placements||[],entries=data.data?.entries||[],selected=placements.find(p=>p.id===placementId);
 const norm=(v:string)=>v.trim().toLowerCase().replace(/\\s+/g,' ');
 const objectives=(data.data?.objectives||[]).filter(o=>selected&&norm(o.rotation_name)===norm(selected.rotation_name)&&norm(o.program)===norm(selected.programme)&&(!o.intake_year||o.intake_year===selected.intake_year)&&(!norm(o.block)||!norm(selected.academic_period)||norm(selected.academic_period).includes(norm(o.block))||norm(o.block).includes(norm(selected.academic_period))));
 async function submit(){setBusy(true);setNotice(null);try{
  await submitClinicalEntry(profile,{placementId,objectiveId:objectiveId||undefined,entryDate,procedureName:procedure,clinicalArea:area,reflection,evidenceUrl:evidence});
  setNotice({tone:'good',text:'Clinical entry submitted for supervisor review.'});setProcedure('');setArea('');setReflection('');setEvidence('');setObjectiveId('');setEntryDate(today());await data.refresh();
 }catch(e){setNotice({tone:'bad',text:describeError(e,'Your clinical entry was not submitted.')});}finally{setBusy(false);}}
 const statusTone=(v:string):Tone=>v==='verified'?'good':['rejected','returned'].includes(v)?'bad':'warn';
 return <Page refresh={data}>
  <Card style={{gap:8}}><Text variant="title">Clinical portfolio</Text><Text variant="small" color={c.soft}>Assigned placements, published objectives and your clinical logbook.</Text><View style={s.inline}><Pill tone="brand" label={placements.length+' rotations'}/><Pill tone="good" label={entries.filter(e=>e.status==='verified').length+' verified'}/><Pill tone="warn" label={entries.length+' entries'}/></View></Card>
  <Loaded from={data}>{portfolio=><>
   <Section title="Assigned clinical rotations">{portfolio.placements.length?portfolio.placements.map(p=><Card key={p.id} style={{gap:8}}><View style={s.between}><Text variant="heading" style={s.grow}>{p.rotation_name}</Text><Pill tone={p.status==='active'?'good':'neutral'} label={p.status}/></View><Text variant="small" color={c.soft}>{p.facility_name}{p.department?' · '+p.department:''}</Text><Text variant="small" color={c.faint}>{dateLabel(p.start_date)} – {dateLabel(p.end_date)}</Text><Button label={placementId===p.id?'Selected':'Record clinical entry'} kind={placementId===p.id?'quiet':'primary'} onPress={()=>{setPlacementId(p.id);setObjectiveId('');setNotice(null);}}/></Card>):<Empty icon="medical" title="Awaiting clinical placement" detail="Your clinical coordinator has not assigned a placement yet. Published objectives may still be available below."/>}</Section>
   {selected&&<Section title={'New entry · '+selected.rotation_name}><Card style={{gap:12}}>
    <Field label="Clinical date (YYYY-MM-DD)" value={entryDate} onChangeText={setEntryDate} placeholder="YYYY-MM-DD"/>
    <Field label="Procedure or clinical activity" value={procedure} onChangeText={setProcedure} maxLength={180} placeholder="e.g. Wound dressing under supervision"/>
    <Field label="Clinical area / ward" value={area} onChangeText={setArea} maxLength={120} placeholder="Ward or department"/>
    <Text variant="small" color={c.soft}>Published objectives for this rotation</Text>
    {objectives.length?objectives.map(o=><Pressable key={o.id} onPress={()=>setObjectiveId(objectiveId===o.id?'':o.id)} style={[s.row,{borderBottomWidth:1,borderBottomColor:c.line}]}><View style={s.grow}><Text variant="strong">{o.objective_text}</Text><Text variant="small" color={c.faint}>{o.nck_form+' · '+(o.nck_area||'NCK area not mapped')}</Text></View><Pill tone={objectiveId===o.id?'good':'neutral'} label={objectiveId===o.id?'Selected':'Select'}/></Pressable>):<Text variant="small" color={c.faint}>No objectives published for this rotation. You may submit a general activity.</Text>}
    <Field label="Reflection and learning outcomes" value={reflection} onChangeText={setReflection} multiline maxLength={3000} placeholder="Describe what you did, learned and need to improve."/>
    <Field label="Evidence link (optional, HTTPS)" value={evidence} onChangeText={setEvidence} autoCapitalize="none" keyboardType="url" placeholder="https://..."/>
    <Notice tone="neutral" icon="shield-checkmark">Do not enter patient names, admission numbers, photographs or other identifiable patient information.</Notice>
    {notice&&<Notice tone={notice.tone} icon={notice.tone==='good'?'checkmark-circle':'alert-circle'}>{notice.text}</Notice>}
    <Button icon="send" label="Submit clinical entry" busy={busy} disabled={!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)||procedure.trim().length<3} onPress={()=>void submit()}/>
   </Card></Section>}
   <Section title="Published clinical objectives">{portfolio.objectives.length?portfolio.objectives.map(o=><Card key={o.id} style={{gap:5}}><Text variant="strong">{o.objective_text}</Text><Text variant="small" color={c.faint}>{o.rotation_name+' · '+o.nck_form+' · '+(o.nck_area||'NCK area not mapped')}</Text></Card>):<Empty icon="clipboard" title="No objectives published" detail="Objectives appear when your institution publishes them for your cohort."/>}</Section>
   <Section title="My clinical logbook">{portfolio.entries.length?portfolio.entries.map(e=><Card key={e.id} style={{gap:6}}><View style={s.between}><Text variant="strong" style={s.grow}>{e.procedure_name}</Text><Pill tone={statusTone(e.status)} label={e.status}/></View><Text variant="small" color={c.soft}>{e.rotation_name+' · '+dateLabel(e.entry_date)}</Text>{!!e.clinical_area&&<Text variant="small">{e.clinical_area}</Text>}{!!e.reflection&&<Text>{e.reflection}</Text>}<Text variant="small" color={c.faint}>{e.nck_form+' · '+(e.nck_area||'NCK area not mapped')}</Text>{!!e.supervisor_comment&&<Notice tone="neutral" icon="chatbubble-ellipses">{`Supervisor: ${e.supervisor_comment}`}</Notice>}</Card>):<Empty icon="book" title="No clinical entries yet" detail="Submitted activities and supervisor feedback will appear here."/>}</Section>
  </>}</Loaded>
 </Page>;
}