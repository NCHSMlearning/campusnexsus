import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';
import type { User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { NativeInstitution } from './NativeLoginScreen';

type Assignment={id:string;title:string;instructions?:string;unit_code?:string;unit_name?:string;assignment_type?:string;max_marks?:number;due_at?:string;allow_document_upload?:boolean;allow_resubmission?:boolean;max_attempts?:number;};
type Submission={id:string;assignment_id:string;attempt_number?:number;status?:string;submitted_at?:string;file_path?:string;file_name?:string;file_type?:string;file_size?:number;answers?:{question_id:string;answer_text:string}[];result_released?:boolean;marks_obtained?:number;max_marks?:number;percentage?:number;feedback?:string;};
type Question={id:string;question_text?:string;text?:string;question_type?:string;options?:Array<string|{value:string}>;marks?:number;};
type PickedDocument={uri:string;name:string;mimeType?:string|null;size?:number|null};
type Props={user:User;institution:NativeInstitution;assignment:Assignment;existing?:Submission;onClose:()=>void;onSubmitted:(submission:Submission)=>void;};
const MAX_FILE_SIZE=10*1024*1024;
const MIME_PDF='application/pdf';
const MIME_DOCX='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export default function NativeAssignmentScreen({user,institution,assignment,existing,onClose,onSubmitted}:Props){
 const [questions,setQuestions]=useState<Question[]>([]);
 const [submission,setSubmission]=useState<Submission|undefined>(existing);
 const [answers,setAnswers]=useState<Record<string,string>>({});
 const [file,setFile]=useState<PickedDocument|null>(null);
 const [loading,setLoading]=useState(true);const [submitting,setSubmitting]=useState(false);const [error,setError]=useState('');const [notice,setNotice]=useState('');
 const locked=!!(submission&&(submission.result_released||['graded','released'].includes(String(submission.status||'').toLowerCase())));
 const duePassed=!!(assignment.due_at&&new Date(assignment.due_at).getTime()<Date.now());
 useEffect(()=>{let active=true;(async()=>{setLoading(true);setError('');try{
  const [{data,error},{data:ownSubmission,error:submissionError}]=await Promise.all([
   supabase.rpc('get_online_assignment_questions',{p_assignment_id:assignment.id}),
   supabase.from('online_submissions').select('*').eq('assignment_id',assignment.id).eq('student_id',user.id).eq('institution_id',institution.institution_id).order('attempt_number',{ascending:false}).order('submitted_at',{ascending:false}).limit(1).maybeSingle()
  ]);
  if(error)throw error;
  if(submissionError)throw submissionError;
  const rows=(Array.isArray(data)?data:[]) as Question[];
  const currentSubmission=(ownSubmission||existing) as Submission|undefined;
  if(active){setQuestions(rows);setSubmission(currentSubmission);const initial:Record<string,string>={};(currentSubmission?.answers||[]).forEach(a=>{initial[String(a.question_id)]=String(a.answer_text||'');});setAnswers(initial);}
 }catch(e){if(active)setError(e instanceof Error?e.message:'Assignment questions could not be loaded.');}finally{if(active)setLoading(false);}})();return()=>{active=false;};},[assignment.id,user.id,institution.institution_id,existing?.id]);

 async function chooseDocument(){
  setError('');setNotice('');
  try{
   const result=await DocumentPicker.getDocumentAsync({type:[MIME_PDF,MIME_DOCX],copyToCacheDirectory:true,multiple:false});
   if(result.canceled||!result.assets?.[0])return;
   const picked=result.assets[0] as PickedDocument;
   if((picked.size||0)>MAX_FILE_SIZE)throw new Error('The selected document is larger than 10 MB.');
   if(![MIME_PDF,MIME_DOCX].includes(String(picked.mimeType||''))&&!/\.(pdf|docx)$/i.test(picked.name))throw new Error('Choose a PDF or Microsoft Word (.docx) document.');
   setFile(picked);
  }catch(e){setError(e instanceof Error?e.message:'The document could not be selected.');}
 }
 async function submit(){
  if(submitting||locked)return;
  setError('');setNotice('');
  if(duePassed&&!submission){setError('This assignment is past its due date. New submissions are closed.');return;}
  if(submission&&assignment.allow_resubmission===false){setError('Your institution has disabled resubmission for this assignment.');return;}
  const attemptNumber=Number(submission?.attempt_number||1);
  if(assignment.max_attempts&&attemptNumber>assignment.max_attempts){setError('You have reached the maximum number of attempts.');return;}
  if(assignment.allow_document_upload!==false&&!file&&!submission?.file_path){setError('Please attach your completed PDF or Word document.');return;}
  setSubmitting(true);let newPath:string|null=null;
  try{
   let filePath=submission?.file_path||null,fileName=submission?.file_name||null,fileType:string|null=null,fileSize:number|null=null;
   if(file){
    const extension=file.name.split('.').pop()?.toLowerCase()||'pdf';
    const safe=file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
    const path=user.id+'/'+assignment.id+'/'+Date.now()+'_'+safe;
    const base64=await FileSystem.readAsStringAsync(file.uri,{encoding:FileSystem.EncodingType.Base64});
    const bytes=decode(base64);
    if(bytes.byteLength>MAX_FILE_SIZE)throw new Error('The selected document is larger than 10 MB.');
    const mime=String(file.mimeType||(extension==='pdf'?MIME_PDF:MIME_DOCX));
    const upload=await supabase.storage.from('assignment-submissions').upload(path,bytes,{upsert:false,contentType:mime});
    if(upload.error)throw upload.error;
    newPath=path;filePath=path;fileName=file.name;fileType=mime;fileSize=file.size||bytes.byteLength;
   }
   const answerRows=questions.map(q=>({question_id:q.id,answer_text:String(answers[q.id]||'')}));
   const payload={assignment_id:assignment.id,student_id:user.id,institution_id:institution.institution_id,attempt_number:attemptNumber,status:'submitted',submitted_at:new Date().toISOString(),result_released:false,marks_obtained:null,percentage:null,feedback:null,answers:answerRows,file_path:filePath,file_name:fileName,file_type:fileType||submission?.file_type||null,file_size:fileSize||submission?.file_size||null,graded_by:null,graded_at:null,released_at:null,review_required:false};
   let saved:Submission;
   if(submission){
    const {data,error}=await supabase.from('online_submissions').update(payload).eq('id',submission.id).eq('student_id',user.id).eq('institution_id',institution.institution_id).select('*').single();
    if(error)throw error;saved=data as Submission;
    if(submission.file_path&&newPath&&submission.file_path!==newPath)await supabase.storage.from('assignment-submissions').remove([submission.file_path]);
   }else{
    const {data,error}=await supabase.from('online_submissions').insert(payload).select('*').single();
    if(error)throw error;saved=data as Submission;
   }
   setSubmission(saved);onSubmitted(saved);setNotice('Your assignment has been submitted successfully.');
  }catch(e){if(newPath)await supabase.storage.from('assignment-submissions').remove([newPath]);setError(e instanceof Error?e.message:'Assignment submission failed.');}
  finally{setSubmitting(false);}
 }
 function setAnswer(id:string,value:string){setAnswers(previous=>({...previous,[id]:value}));}
 return <View style={styles.screen}>
  <View style={styles.header}><Pressable onPress={onClose} style={styles.back}><Text style={styles.backText}>‹  Back to assignments</Text></Pressable><Text style={styles.kicker}>{assignment.assignment_type||'ASSIGNMENT'}</Text><Text style={styles.title}>{assignment.title}</Text><Text style={styles.meta}>{assignment.unit_code||assignment.unit_name||'Programme assignment'} · Due {assignment.due_at?new Date(assignment.due_at).toLocaleString():'date to be confirmed'}</Text></View>
  <ScrollView contentContainerStyle={styles.content}>
   {!!assignment.instructions?<View style={styles.instructions}><Text style={styles.label}>Instructions</Text><Text style={styles.instructionsText}>{assignment.instructions}</Text></View>:null}
   {loading?<View style={styles.loading}><ActivityIndicator color="#6946C8"/><Text style={styles.meta}>Loading assignment questions…</Text></View>:null}
   {!!error?<View style={styles.error}><Text style={styles.errorText}>{error}</Text></View>:null}
   {!loading&&questions.map((q,i)=><View key={q.id} style={styles.questionCard}><View style={styles.questionTop}><Text style={styles.questionNumber}>QUESTION {i+1}</Text><Text style={styles.marks}>{q.marks||0} marks</Text></View><Text style={styles.question}>{q.question_text||q.text||'Question'}</Text>{q.question_type==='mcq'||q.question_type==='true_false'?(q.question_type==='true_false'?['True','False']:(q.options||[]).map(o=>typeof o==='object'?o.value:o)).map((option,index)=><Pressable key={index} onPress={()=>!locked&&setAnswer(q.id,String(option))} style={[styles.option,answers[q.id]===String(option)&&styles.optionSelected]}><Text style={styles.optionLetter}>{String.fromCharCode(65+index)}</Text><Text style={styles.optionText}>{String(option)}</Text>{answers[q.id]===String(option)?<Text style={styles.tick}>✓</Text>:null}</Pressable>):<TextInput multiline value={answers[q.id]||''} editable={!locked} onChangeText={v=>setAnswer(q.id,v)} placeholder="Write your answer here…" placeholderTextColor="#97A2B2" style={styles.answerInput}/>}</View>)}
   {assignment.allow_document_upload!==false?<View style={styles.uploadCard}><Text style={styles.label}>Attach your completed work</Text><Text style={styles.uploadHint}>PDF or Word (.docx), maximum 10 MB.</Text><Pressable onPress={chooseDocument} disabled={locked||submitting} style={styles.pickButton}><Text style={styles.pickButtonText}>{file?'Choose a different document':'Choose document'}</Text></Pressable><Text style={styles.fileName}>{file?.name||submission?.file_name||'No document selected'}</Text></View>:null}
   {locked?<View style={styles.locked}><Text style={styles.lockedTitle}>Submission locked</Text><Text style={styles.lockedText}>Your lecturer has graded or released this result. The submitted work can no longer be edited.</Text>{submission?.percentage!=null?<Text style={styles.score}>{submission.percentage}%</Text>:null}{!!submission?.feedback?<Text style={styles.feedback}>{submission.feedback}</Text>:null}</View>:null}
   {!!notice?<View style={styles.success}><Text style={styles.successText}>{notice}</Text></View>:null}
   {!locked?<Pressable disabled={submitting||loading} onPress={submit} style={[styles.submit,(submitting||loading)&&styles.disabled]}>{submitting?<ActivityIndicator color="#fff"/>:<Text style={styles.submitText}>{submission?'Replace & submit again':'Submit assignment'}</Text>}</Pressable>:null}
   <Text style={styles.footer}>Your submission is stored in your institution's existing Campus Nexus learning records.</Text>
  </ScrollView>
 </View>;
}
const styles=StyleSheet.create({
 screen:{flex:1,backgroundColor:'#F5F7FB'},header:{padding:16,paddingBottom:12},back:{alignSelf:'flex-start',paddingVertical:5,paddingRight:10},backText:{fontSize:10,fontWeight:'900',color:'#6946C8'},kicker:{fontSize:8,fontWeight:'900',letterSpacing:1.2,color:'#7658C8',marginTop:10},title:{fontSize:22,fontWeight:'900',color:'#1D2942',marginTop:5},meta:{fontSize:10,lineHeight:15,color:'#7D899C',marginTop:5},content:{padding:16,paddingTop:3,paddingBottom:28,gap:11},instructions:{backgroundColor:'#fff',borderRadius:14,padding:14,borderWidth:1,borderColor:'#E7EBF1'},label:{fontSize:10,fontWeight:'900',letterSpacing:.6,color:'#34415A'},instructionsText:{fontSize:11,lineHeight:17,color:'#56647A',marginTop:7},loading:{alignItems:'center',padding:22,gap:8},questionCard:{backgroundColor:'#fff',borderRadius:14,padding:14,borderWidth:1,borderColor:'#E7EBF1'},questionTop:{flexDirection:'row',justifyContent:'space-between'},questionNumber:{fontSize:8,fontWeight:'900',letterSpacing:1,color:'#6B4BC3'},marks:{fontSize:9,fontWeight:'800',color:'#8792A3'},question:{fontSize:13,fontWeight:'800',lineHeight:20,color:'#26324A',marginTop:9,marginBottom:10},option:{flexDirection:'row',alignItems:'center',gap:9,padding:10,borderRadius:10,borderWidth:1,borderColor:'#E6EAF1',marginTop:7},optionSelected:{borderColor:'#7658C8',backgroundColor:'#F4F0FD'},optionLetter:{fontSize:9,fontWeight:'900',color:'#6B4BC3'},optionText:{fontSize:10,color:'#46536A',flex:1},tick:{fontSize:14,fontWeight:'900',color:'#16866A'},answerInput:{minHeight:100,borderRadius:10,borderWidth:1,borderColor:'#E1E6EE',padding:11,textAlignVertical:'top',fontSize:11,color:'#34415A',marginTop:5},uploadCard:{backgroundColor:'#fff',borderRadius:14,padding:14,borderWidth:1,borderColor:'#E7EBF1'},uploadHint:{fontSize:9,color:'#8290A3',marginTop:5},pickButton:{alignSelf:'flex-start',paddingHorizontal:14,paddingVertical:10,borderRadius:10,backgroundColor:'#EEE9FC',marginTop:11},pickButtonText:{fontSize:10,fontWeight:'900',color:'#6946C8'},fileName:{fontSize:10,color:'#68758A',marginTop:8},submit:{height:49,borderRadius:13,backgroundColor:'#6946C8',alignItems:'center',justifyContent:'center'},submitText:{fontSize:12,fontWeight:'900',color:'#fff'},disabled:{opacity:.55},error:{padding:11,borderRadius:10,backgroundColor:'#FFF0F0'},errorText:{fontSize:10,color:'#A43C48'},success:{padding:11,borderRadius:10,backgroundColor:'#EAF8F1'},successText:{fontSize:10,color:'#147B59'},locked:{padding:14,borderRadius:13,backgroundColor:'#FFF8E8',borderWidth:1,borderColor:'#F2DDB1'},lockedTitle:{fontSize:12,fontWeight:'900',color:'#8C621E'},lockedText:{fontSize:10,lineHeight:15,color:'#8B6B35',marginTop:5},score:{fontSize:23,fontWeight:'900',color:'#16866A',marginTop:8},feedback:{fontSize:10,lineHeight:15,color:'#5E4C2E',marginTop:8},footer:{fontSize:9,lineHeight:14,color:'#9AA4B2',textAlign:'center',marginTop:6}
});
