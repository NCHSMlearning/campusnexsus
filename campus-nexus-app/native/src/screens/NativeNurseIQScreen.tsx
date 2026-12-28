import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { CLINICAL_CASES, SKILL_GUIDES } from './NativeNurseIQContent';
import type { NativeInstitution, NativeProfile } from './NativeLoginScreen';

type Track = 'fqe' | 'skills' | 'clinical';
type Unit = { id: number; unit_code?: string; unit_name?: string; description?: string; program?: string; block?: string; term?: string; year?: number | string };
type Attempt = { id: string; score: number; total_questions: number; accuracy?: number; completed_at?: string; course_name?: string };
type Objective = { id: string; rotation_name?: string; objective_code?: string; objective_text?: string; nck_form?: string; nck_area?: string; block?: string; intake_year?: string };
type Question = {
  id: string; question_text?: string; unit_name?: string; option_a?: string; option_b?: string; option_c?: string; option_d?: string; option_e?: string;
  correct_answer?: string; explanation?: string; difficulty?: string; category?: string; assessment_type?: string;
  question_type?: string; topic?: string; unit_catalog_id?: number; unit?: Unit;
};
type Props = { user: User; profile: NativeProfile; institution: NativeInstitution; };
const TRACKS: { id: Track; title: string; subtitle: string; icon: string; tint: string; terms: string[] }[] = [
  { id: 'fqe', title: 'FQE revision', subtitle: 'Final qualifying examination practice', icon: '✦', tint: '#7558D8', terms: ['fqe','final qualifying','final exam','nclex','exam'] },
  { id: 'skills', title: 'Skills revision', subtitle: 'Procedures, practical skills and OSCE preparation', icon: '✚', tint: '#0D9C87', terms: ['skill','procedure','osce','practical','competency'] },
  { id: 'clinical', title: 'Clinical revision', subtitle: 'Clinical judgement and patient scenarios', icon: '♡', tint: '#D45D7C', terms: ['clinical','case study','patient scenario','diagnosis','management'] },
];
const clean = (value: unknown) => String(value ?? '').trim().toLowerCase();
const getOptions = (q: Question) => [q.option_a, q.option_b, q.option_c, q.option_d, q.option_e].filter((v): v is string => !!String(v || '').trim());
const getTrackText = (q: Question) => [q.category,q.assessment_type,q.question_type,q.topic,q.unit_name,q.unit?.unit_name,q.unit?.unit_code].map(clean).join(' ');
const normalizePeriod = (v: unknown) => clean(v).replace(/[^a-z0-9]/g,'');

export default function NativeNurseIQScreen({ user, profile, institution }: Props) {
  const [track, setTrack] = useState<Track>('fqe');
  const [units, setUnits] = useState<Unit[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [objectives, setObjectives] = useState<Objective[]>([]);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [selectedUnit, setSelectedUnit] = useState<number | null>(null);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);
  const [correctCount, setCorrectCount] = useState(0);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [finished, setFinished] = useState(false);
  const [expandedGuide, setExpandedGuide] = useState<string | null>(null);
  const [expandedCase, setExpandedCase] = useState<string | null>(null);

  const currentTrack = TRACKS.find(t => t.id === track)!;
  const currentUnit = units.find(u => Number(u.id) === selectedUnit);
  const trackQuestions = useMemo(() => {
    const tagged = questions.filter(q => currentTrack.terms.some(term => getTrackText(q).includes(term)));
    if (track === 'fqe') return questions;
    if (track === 'clinical') {
      const clinicalUnits = questions.filter(q => /medical|midwifery|pediatric|paediatric|immuni[sz]ation|community health|mental health|psychiatr/i.test(String(q.unit?.unit_name || q.unit_name || '')));
      return [...new Map([...tagged, ...clinicalUnits].map(q => [q.id,q])).values()];
    }
    return tagged;
  }, [questions, currentTrack, track]);
  const trackObjectives = useMemo(() => track === 'fqe' ? [] : objectives, [objectives, track]);
  const unitQuestions = useMemo(() => selectedUnit === -1 ? trackQuestions : trackQuestions.filter(q => Number(q.unit_catalog_id ?? q.unit?.id) === selectedUnit), [trackQuestions, selectedUnit]);
  const question = unitQuestions[index];
  const averageAccuracy = attempts.length ? Math.round(attempts.reduce((sum,a)=>sum+Number(a.accuracy ?? (a.total_questions ? a.score/a.total_questions*100 : 0)),0)/attempts.length) : null;
  const questionsPractised = attempts.reduce((sum,a)=>sum+Number(a.total_questions||0),0);

  const loadBank = useCallback(async () => {
    setLoading(true); setError('');
    try {
      if (!profile.institution_id) throw new Error('Your account is not linked to an institution.');
      const program = String(profile.program || '').trim();
      if (!program) throw new Error('Your programme is missing from your student profile. Ask your institution administrator to update it.');
      const { data: unitRows, error: unitError } = await supabase.from('units_catalog')
        .select('id,unit_code,unit_name,description,program,block,term,year')
        .eq('institution_id', profile.institution_id).ilike('program', program).ilike('status', 'active');
      if (unitError) throw unitError;
      // Revision is cumulative: students can revisit all published units in their programme, not only the current block.
      const eligible = (unitRows || []) as Unit[];
      const allowed = new Set(eligible.map(u => Number(u.id)));
      if (!allowed.size) { setUnits([]); setQuestions([]); setObjectives([]); setSelectedUnit(null); return; }
      const { data: rows, error: questionError } = await supabase.from('medical_assessments')
        .select('*,unit:units_catalog!medical_assessments_unit_catalog_id_fkey(id,unit_code,unit_name,description,program,block,term,year)')
        .eq('institution_id', profile.institution_id).eq('is_active', true).eq('is_published', true).eq('status', 'approved')
        .order('updated_at', { ascending: false });
      if (questionError) throw questionError;
      const safeQuestions = ((rows || []) as Question[]).filter(q => allowed.has(Number(q.unit_catalog_id ?? q.unit?.id)));
      setUnits(eligible.filter(u => safeQuestions.some(q => Number(q.unit_catalog_id ?? q.unit?.id) === Number(u.id))));
      setQuestions(safeQuestions);
      const { data: objectiveRows, error: objectiveError } = await supabase.from('clinical_rotation_objectives')
        .select('id,rotation_name,objective_code,objective_text,nck_form,nck_area,block,intake_year')
        .eq('institution_id', profile.institution_id).ilike('program', program)
        .eq('is_active', true).eq('status', 'published').order('display_order', { ascending: true });
      if (objectiveError) throw objectiveError;
      const uniqueObjectives = Array.from(new Map(((objectiveRows || []) as Objective[]).map(item => [`${clean(item.objective_code)}|${clean(item.objective_text)}|${clean(item.rotation_name)}`, item])).values());
      setObjectives(uniqueObjectives);
      const { data: attemptRows, error: attemptError } = await supabase.from('nurseiq_attempts')
        .select('id,score,total_questions,accuracy,completed_at,course_name')
        .eq('student_id', user.id).eq('institution_id', profile.institution_id)
        .order('completed_at', { ascending: false }).limit(20);
      if (attemptError) throw attemptError;
      setAttempts((attemptRows || []) as Attempt[]);
      setSelectedUnit(null); setIndex(0); setSelected(null); setChecked(false); setFinished(false); setCorrectCount(0); setAnsweredCount(0);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The Nurse IQ question bank could not be loaded.');
    } finally { setLoading(false); }
  }, [user.id, profile.institution_id, profile.program]);

  useEffect(() => { void loadBank(); }, [loadBank]);

  function chooseTrack(next: Track) {
    setTrack(next); setSelectedUnit(null); setIndex(0); setSelected(null); setChecked(false); setFinished(false); setCorrectCount(0); setAnsweredCount(0);
  }
  function startMixedPractice() { setSelectedUnit(-1); setIndex(0); setSelected(null); setChecked(false); setFinished(false); setCorrectCount(0); setAnsweredCount(0); }
  function startUnit(unitId: number) {
    setSelectedUnit(unitId); setIndex(0); setSelected(null); setChecked(false); setFinished(false); setCorrectCount(0); setAnsweredCount(0);
  }
  function checkAnswer() {
    if (selected === null || !question || checked) return;
    const options = getOptions(question);
    const isCorrect = options[selected] === String(question.correct_answer || '');
    setChecked(true); setAnsweredCount(v => v + 1); if (isCorrect) setCorrectCount(v => v + 1);
  }
  async function nextQuestion() {
    if (index + 1 < unitQuestions.length) { setIndex(v => v + 1); setSelected(null); setChecked(false); return; }
    setSaving(true);
    try {
      const total = unitQuestions.length;
      const correct = correctCount;
      const { data: savedAttempt, error: saveError } = await supabase.from('nurseiq_attempts').insert({
        student_id: user.id, institution_id: institution.institution_id, score: correct,
        total_questions: total, answered_questions: answeredCount, accuracy: total ? Math.round((correct / total) * 100) : 0,
        unit_catalog_id: currentUnit?.id ?? null, course_name: currentUnit?.unit_name || currentUnit?.unit_code || currentTrack.title,
        completed_at: new Date().toISOString()
      }).select('id,score,total_questions,accuracy,completed_at,course_name').single();
      if (saveError) throw saveError;
      if (savedAttempt) setAttempts(previous => [savedAttempt as Attempt, ...previous].slice(0,20));
      setFinished(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Your revision result could not be saved.'); }
    finally { setSaving(false); }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.headingRow}><View><Text style={styles.kicker}>NURSING LEARNING INTELLIGENCE</Text><Text style={styles.title}>Nurse IQ</Text></View><View style={styles.brain}><Text style={styles.brainText}>IQ</Text></View></View>
      <Text style={styles.intro}>Build confidence through structured revision, practice and clinical thinking.</Text>
      <View style={styles.progressSummary}><View style={styles.progressStat}><Text style={styles.progressValue}>{attempts.length}</Text><Text style={styles.progressLabel}>Attempts</Text></View><View style={styles.progressDivider}/><View style={styles.progressStat}><Text style={styles.progressValue}>{questionsPractised}</Text><Text style={styles.progressLabel}>Questions practised</Text></View><View style={styles.progressDivider}/><View style={styles.progressStat}><Text style={styles.progressValue}>{averageAccuracy===null?'—':averageAccuracy+'%'}</Text><Text style={styles.progressLabel}>Average accuracy</Text></View></View>
      <View style={styles.trackGrid}>{TRACKS.map(item => <Pressable key={item.id} onPress={() => chooseTrack(item.id)} style={[styles.trackCard,track===item.id&&styles.trackActive,{borderColor:track===item.id?item.tint:'#E5EAF0'}]}><View style={[styles.trackIcon,{backgroundColor:item.tint+'18'}]}><Text style={[styles.trackIconText,{color:item.tint}]}>{item.icon}</Text></View><Text style={styles.trackTitle}>{item.title}</Text><Text style={styles.trackSubtitle}>{item.subtitle}</Text>{track===item.id&&<Text style={[styles.activeLabel,{color:item.tint}]}>SELECTED</Text>}</Pressable>)}</View>
      <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>{selectedUnit === null ? 'Choose a revision unit' : currentUnit?.unit_name || 'Practice questions'}</Text><Pressable onPress={() => { setSelectedUnit(null); setFinished(false); }}><Text style={styles.backLink}>{selectedUnit === null ? 'Refresh' : 'All units'}</Text></Pressable></View>
      {loading ? <View style={styles.loading}><ActivityIndicator color="#6946C8"/><Text style={styles.muted}>Loading approved revision questions…</Text></View> : null}
      {!!error && <View style={styles.errorCard}><Text style={styles.errorText}>{error}</Text><Pressable onPress={() => {setError('');void loadBank();}}><Text style={styles.retry}>Try again</Text></Pressable></View>}
      {!loading && !error && selectedUnit === null && units.length === 0 && trackObjectives.length === 0 ? <View style={styles.empty}><Text style={styles.emptyTitle}>No revision units available yet</Text><Text style={styles.muted}>There are no approved, published Nurse IQ questions mapped to your active programme and academic period for this revision track.</Text></View> : null}
      {!loading && !error && selectedUnit === null && track === 'fqe' && trackQuestions.length > 0 ? <Pressable onPress={startMixedPractice} style={styles.mixedCard}><View style={styles.mixedIcon}><Text style={styles.mixedIconText}>✦</Text></View><View style={styles.mixedCopy}><Text style={styles.mixedTitle}>Mixed FQE practice</Text><Text style={styles.mixedMeta}>{trackQuestions.length} questions across your programme</Text></View><Text style={styles.arrow}>›</Text></Pressable> : null}
      {!loading && !error && selectedUnit === null && units.length > 0 ? <View style={styles.unitList}>{units.filter(u => trackQuestions.some(q => Number(q.unit_catalog_id ?? q.unit?.id)===Number(u.id))).map(unit => {const count=trackQuestions.filter(q=>Number(q.unit_catalog_id ?? q.unit?.id)===Number(unit.id)).length;return <Pressable key={unit.id} onPress={() => startUnit(Number(unit.id))} style={styles.unitCard}><View style={styles.unitIcon}><Text style={styles.unitIconText}>▤</Text></View><View style={styles.unitBody}><Text style={styles.unitCode}>{unit.unit_code || 'NURSING UNIT'}</Text><Text style={styles.unitName}>{unit.unit_name || 'Untitled unit'}</Text><Text style={styles.unitMeta}>{count} approved questions · {unit.block || unit.term || 'Programme revision'}</Text></View><Text style={styles.arrow}>›</Text></Pressable>;})}</View> : null}
      {!loading && !error && selectedUnit === null && trackObjectives.length > 0 ? <View style={styles.objectiveSection}><Text style={styles.objectiveHeading}>{track === 'skills' ? 'Clinical skills objectives' : 'Clinical practice objectives'}</Text><Text style={styles.objectiveIntro}>Institution-published objectives for your programme. Use these to guide your practical and clinical revision.</Text>{trackObjectives.map(item => <View key={item.id} style={styles.objectiveCard}><Text style={styles.objectiveCode}>{item.objective_code || item.nck_area || item.nck_form || 'CLINICAL OBJECTIVE'}</Text><Text style={styles.objectiveTitle}>{item.rotation_name || 'Clinical practice'}</Text><Text style={styles.objectiveText}>{item.objective_text}</Text><Text style={styles.objectiveMeta}>{item.block || 'Programme-wide'}{item.nck_area ? ' · '+item.nck_area : ''}</Text></View>)}</View> : null}
      {!loading && !error && track === 'skills' && selectedUnit === null ? <View style={styles.objectiveSection}><Text style={styles.objectiveHeading}>Nursing skills revision guides</Text><Text style={styles.objectiveIntro}>Review the purpose, preparation, core steps and safety checks. Follow your institution's approved procedure and supervisor guidance.</Text>{SKILL_GUIDES.map(item => <View key={item.id} style={styles.guideCard}><Pressable onPress={() => setExpandedGuide(expandedGuide===item.id?null:item.id)} style={styles.guideHeader}><View style={styles.guideCopy}><Text style={styles.guideCategory}>{item.category}</Text><Text style={styles.guideTitle}>{item.title}</Text><Text style={styles.guideObjective}>{item.objective}</Text></View><Text style={styles.guideToggle}>{expandedGuide===item.id?'−':'+'}</Text></Pressable>{expandedGuide===item.id?<View style={styles.guideDetails}><Text style={styles.guideLabel}>Preparation</Text>{item.preparation.map((step,i)=><Text key={'p'+i} style={styles.guideStep}>{i+1}. {step}</Text>)}<Text style={styles.guideLabel}>Core steps</Text>{item.steps.map((step,i)=><Text key={'s'+i} style={styles.guideStep}>{i+1}. {step}</Text>)}<Text style={styles.guideLabel}>Safety checks</Text>{item.safety.map((step,i)=><Text key={'c'+i} style={styles.guideSafety}>• {step}</Text>)}</View>:null}</View>)}</View>:null}
      {!loading && !error && track === 'clinical' && selectedUnit === null ? <View style={styles.objectiveSection}><Text style={styles.objectiveHeading}>Clinical case studies</Text><Text style={styles.objectiveIntro}>Practise recognising cues, prioritising care, escalating deterioration and evaluating the response.</Text>{CLINICAL_CASES.map(item=><View key={item.id} style={styles.guideCard}><Pressable onPress={()=>setExpandedCase(expandedCase===item.id?null:item.id)} style={styles.guideHeader}><View style={styles.guideCopy}><Text style={styles.guideCategory}>CASE-BASED REVISION</Text><Text style={styles.guideTitle}>{item.title}</Text><Text style={styles.guideObjective}>{item.scenario}</Text></View><Text style={styles.guideToggle}>{expandedCase===item.id?'−':'+'}</Text></Pressable>{expandedCase===item.id?<View style={styles.guideDetails}><Text style={styles.guideLabel}>Important cues</Text>{item.cues.map((step,i)=><Text key={'q'+i} style={styles.guideStep}>• {step}</Text>)}<Text style={styles.guideLabel}>Priority</Text><Text style={styles.guideStep}>{item.priority}</Text><Text style={styles.guideLabel}>Nursing actions</Text>{item.actions.map((step,i)=><Text key={'a'+i} style={styles.guideStep}>{i+1}. {step}</Text>)}<Text style={styles.guideLabel}>Clinical rationale</Text><Text style={styles.guideStep}>{item.rationale}</Text><Text style={styles.guideLabel}>Review point</Text><Text style={styles.guideSafety}>{item.review}</Text></View>:null}</View>)}</View>:null}
      {selectedUnit !== null && !loading && !error && !finished && question ? <View style={styles.questionCard}><View style={styles.questionMeta}><Text style={styles.questionCount}>QUESTION {index+1} OF {unitQuestions.length}</Text><Text style={styles.difficulty}>{String(question.difficulty || 'STANDARD').toUpperCase()}</Text></View><View style={styles.progressTrack}><View style={[styles.progressFill,{width:(((index+1)/unitQuestions.length*100)+'%') as `${number}%`}]}/></View><Text style={styles.questionText}>{question.question_text || 'Question text unavailable.'}</Text>{getOptions(question).map((option,i)=>{const correct=checked&&option===question.correct_answer;const wrong=checked&&selected===i&&!correct;return <Pressable key={i} disabled={checked} onPress={() => setSelected(i)} style={[styles.option,selected===i&&!checked&&styles.optionSelected,correct&&styles.optionCorrect,wrong&&styles.optionWrong]}><Text style={[styles.optionLetter,correct&&styles.optionLetterCorrect]}>{String.fromCharCode(65+i)}</Text><Text style={styles.optionText}>{option}</Text>{correct?<Text style={styles.resultIcon}>✓</Text>:null}</Pressable>;})}{checked?<View style={styles.explanation}><Text style={styles.explanationTitle}>{getOptions(question)[selected ?? -1]===String(question.correct_answer||'')?'Correct answer':'Review the correct answer'}</Text><Text style={styles.explanationText}>{question.explanation || 'No explanation has been provided for this question yet.'}</Text></View>:null}<Pressable disabled={selected===null||saving} onPress={checked?nextQuestion:checkAnswer} style={[styles.primaryButton,(selected===null&&!checked||saving)&&styles.disabled]}>{saving?<ActivityIndicator color="#fff"/>:<Text style={styles.primaryText}>{checked?(index+1===unitQuestions.length?'Finish revision':'Next question'):'Check answer'}</Text>}</Pressable></View> : null}
      {selectedUnit !== null && !loading && !error && finished ? <View style={styles.resultCard}><Text style={styles.resultEmoji}>✦</Text><Text style={styles.resultTitle}>Revision completed</Text><Text style={styles.resultScore}>{correctCount} / {unitQuestions.length}</Text><Text style={styles.resultCopy}>Your attempt has been saved to your Nurse IQ progress.</Text><Pressable style={styles.primaryButton} onPress={() => startUnit(Number(selectedUnit))}><Text style={styles.primaryText}>Practise again</Text></Pressable></View> : null}
      <Text style={styles.disclaimer}>Practice content is drawn from institution-approved and published question banks. Always follow your institution's clinical skills and assessment guidance.</Text>
    </ScrollView>
  );
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#F5F7FB'},content:{padding:18,paddingBottom:34},
 progressSummary:{backgroundColor:'#fff',borderWidth:1,borderColor:'#E8ECF2',borderRadius:14,paddingVertical:12,paddingHorizontal:8,flexDirection:'row',alignItems:'center',justifyContent:'space-around',marginBottom:16},progressStat:{alignItems:'center',flex:1},progressValue:{fontSize:17,fontWeight:'900',color:'#26324A'},progressLabel:{fontSize:8,fontWeight:'800',color:'#8490A2',marginTop:3},progressDivider:{width:1,height:27,backgroundColor:'#E9EDF3'},headingRow:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},kicker:{fontSize:9,fontWeight:'900',letterSpacing:1.5,color:'#7658C8'},title:{fontSize:30,fontWeight:'900',letterSpacing:-1,color:'#17213B',marginTop:5},brain:{width:48,height:48,borderRadius:16,backgroundColor:'#EEE9FC',alignItems:'center',justifyContent:'center'},brainText:{fontSize:16,fontWeight:'900',color:'#6946C8'},
 intro:{fontSize:13,lineHeight:20,color:'#66738A',marginTop:8,marginBottom:17},
 trackGrid:{gap:9},trackCard:{backgroundColor:'#fff',borderWidth:1.5,borderRadius:16,padding:13,flexDirection:'row',alignItems:'center',gap:11},trackActive:{backgroundColor:'#FBFAFF'},trackIcon:{width:39,height:39,borderRadius:13,alignItems:'center',justifyContent:'center'},trackIconText:{fontSize:21,fontWeight:'900'},trackTitle:{fontSize:13,fontWeight:'900',color:'#1D2942'},trackSubtitle:{fontSize:10,color:'#718096',marginTop:3,flex:1},activeLabel:{fontSize:8,fontWeight:'900',letterSpacing:.7},
 sectionHeader:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginTop:24,marginBottom:11},sectionTitle:{fontSize:16,fontWeight:'900',color:'#1D2942',flex:1},backLink:{fontSize:11,fontWeight:'800',color:'#6B4BC3',padding:7},
 loading:{padding:25,alignItems:'center',gap:9},muted:{fontSize:11,lineHeight:17,color:'#738096'},errorCard:{padding:15,backgroundColor:'#FFF1F1',borderRadius:14},errorText:{fontSize:12,color:'#9F3434'},retry:{fontSize:12,fontWeight:'900',color:'#8E2D2D',marginTop:10},empty:{padding:20,borderRadius:16,backgroundColor:'#fff',gap:7},emptyTitle:{fontSize:14,fontWeight:'900',color:'#26324A'},
 mixedCard:{backgroundColor:'#EEE9FC',borderWidth:1,borderColor:'#D8CFF1',borderRadius:15,padding:13,flexDirection:'row',alignItems:'center',gap:11,marginBottom:10},mixedIcon:{width:40,height:40,borderRadius:12,backgroundColor:'#DCD3F5',alignItems:'center',justifyContent:'center'},mixedIconText:{fontSize:22,color:'#6946C8'},mixedCopy:{flex:1},mixedTitle:{fontSize:12,fontWeight:'900',color:'#30225B'},mixedMeta:{fontSize:10,color:'#756A95',marginTop:3},objectiveSection:{marginTop:16,gap:9},guideCard:{backgroundColor:'#fff',borderRadius:14,borderWidth:1,borderColor:'#E6EAF1',overflow:'hidden'},guideHeader:{padding:13,flexDirection:'row',alignItems:'center',gap:10},guideCopy:{flex:1},guideCategory:{fontSize:8,fontWeight:'900',letterSpacing:1,color:'#0D8A78'},guideTitle:{fontSize:12,fontWeight:'900',color:'#26334A',marginTop:4},guideObjective:{fontSize:10,lineHeight:15,color:'#758196',marginTop:5},guideToggle:{width:27,height:27,borderRadius:9,backgroundColor:'#F0ECFC',textAlign:'center',textAlignVertical:'center',color:'#6946C8',fontSize:20,fontWeight:'800',overflow:'hidden'},guideDetails:{paddingHorizontal:13,paddingBottom:14,borderTopWidth:1,borderTopColor:'#EEF0F4'},guideLabel:{fontSize:9,fontWeight:'900',letterSpacing:.7,color:'#6C4BC2',marginTop:12,marginBottom:5},guideStep:{fontSize:10,lineHeight:16,color:'#4E5B71',marginTop:3},guideSafety:{fontSize:10,lineHeight:16,color:'#A34A46',marginTop:3},objectiveHeading:{fontSize:14,fontWeight:'900',color:'#25324A'},objectiveIntro:{fontSize:10,lineHeight:16,color:'#7B8799',marginBottom:3},objectiveCard:{backgroundColor:'#fff',padding:14,borderRadius:14,borderWidth:1,borderColor:'#E6EAF1'},objectiveCode:{fontSize:8,fontWeight:'900',letterSpacing:1,color:'#0D8A78'},objectiveTitle:{fontSize:12,fontWeight:'900',color:'#26334A',marginTop:6},objectiveText:{fontSize:11,lineHeight:17,color:'#58657A',marginTop:6},objectiveMeta:{fontSize:9,color:'#8A95A5',marginTop:7},unitList:{gap:9},unitCard:{backgroundColor:'#fff',borderRadius:15,padding:13,flexDirection:'row',alignItems:'center',gap:12,borderWidth:1,borderColor:'#E8ECF2'},unitIcon:{width:42,height:42,borderRadius:13,backgroundColor:'#F0ECFC',alignItems:'center',justifyContent:'center'},unitIconText:{fontSize:20,color:'#6946C8'},unitBody:{flex:1},unitCode:{fontSize:9,fontWeight:'900',letterSpacing:1,color:'#775BC6'},unitName:{fontSize:13,fontWeight:'800',color:'#24304A',marginTop:3},unitMeta:{fontSize:10,color:'#8390A3',marginTop:4},arrow:{fontSize:24,color:'#8994A7'},
 questionCard:{backgroundColor:'#fff',padding:17,borderRadius:18,borderWidth:1,borderColor:'#E6EAF1'},questionMeta:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},questionCount:{fontSize:9,fontWeight:'900',letterSpacing:1,color:'#6B4BC3'},difficulty:{fontSize:9,fontWeight:'900',color:'#8B6D26',backgroundColor:'#FFF5D9',paddingHorizontal:9,paddingVertical:5,borderRadius:9},progressTrack:{height:5,backgroundColor:'#EDF0F5',borderRadius:5,marginTop:13,marginBottom:19},progressFill:{height:5,backgroundColor:'#7456C8',borderRadius:5},questionText:{fontSize:16,fontWeight:'800',lineHeight:24,color:'#1E2A43',marginBottom:17},option:{flexDirection:'row',alignItems:'center',gap:11,padding:12,borderRadius:12,borderWidth:1,borderColor:'#E5E9F0',marginBottom:9,backgroundColor:'#fff'},optionSelected:{borderColor:'#785ACB',backgroundColor:'#F6F2FF'},optionCorrect:{borderColor:'#159B72',backgroundColor:'#EDFBF5'},optionWrong:{borderColor:'#D35D68',backgroundColor:'#FFF2F3'},optionLetter:{width:27,height:27,borderRadius:9,backgroundColor:'#EEF1F6',textAlign:'center',textAlignVertical:'center',overflow:'hidden',fontSize:11,fontWeight:'900',color:'#536078',paddingTop:6},optionLetterCorrect:{backgroundColor:'#D3F4E5',color:'#087B55'},optionText:{flex:1,fontSize:12,lineHeight:18,color:'#344057'},resultIcon:{fontSize:17,fontWeight:'900',color:'#087B55'},explanation:{backgroundColor:'#F1F8F6',borderRadius:12,padding:13,marginTop:6,marginBottom:12},explanationTitle:{fontSize:11,fontWeight:'900',color:'#14785C'},explanationText:{fontSize:11,lineHeight:17,color:'#435E56',marginTop:5},primaryButton:{height:49,borderRadius:13,backgroundColor:'#6946C8',alignItems:'center',justifyContent:'center',marginTop:12},primaryText:{fontSize:13,fontWeight:'900',color:'#fff'},disabled:{opacity:.45},
 resultCard:{backgroundColor:'#fff',padding:22,borderRadius:18,alignItems:'center'},resultEmoji:{fontSize:28,color:'#7456C8'},resultTitle:{fontSize:18,fontWeight:'900',color:'#24304A',marginTop:7},resultScore:{fontSize:35,fontWeight:'900',color:'#6946C8',marginTop:8},resultCopy:{fontSize:11,color:'#728096',marginTop:6,textAlign:'center'},disclaimer:{fontSize:9,lineHeight:15,color:'#98A1B0',marginTop:22,textAlign:'center'}
});
