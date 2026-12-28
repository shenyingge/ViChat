'use strict';
const {viText}=require('./localization');
// Async questions are agent messages, not JSON-RPC server requests. The original
// item id and the question's zero-based position identify each answer.
const tag='send_user_message_question_reply';
function parse(text){
  const match=typeof text==='string'&&text.trim().match(/^<send_user_message_question_reply>\s*([\s\S]+?)\s*<\/send_user_message_question_reply>$/);
  if(!match)return;
  try{
    const items=JSON.parse(match[1]);
    if(!Array.isArray(items)||!items.length)return;
    return items.map(x=>{
      const key=JSON.parse(x.questionItemId);
      if(!Array.isArray(key)||key.length!==3||key[0]!=='request_user_input_async'||typeof key[1]!=='string'||
          !Number.isSafeInteger(key[2])||key[2]<0||typeof x.question!=='string'||typeof x.answer!=='string')throw Error();
      return {id:key[1],index:key[2],answer:x.answer};
    });
  }catch{return}
}
function display(text){
  return parse(text)?.map(x=>x.answer).join('\n')??text;
}
function isPrompt(m){
  return m.type==='agentMessage'&&m.delivery==='async'&&typeof m.id==='string'&&m.questions?.length>0;
}
function prompts(items){
  return items.filter(isPrompt).map(m=>({id:m.id,questions:m.questions}));
}
function applyAnswers(row,answers){
  for(const prompt of row.prompts||[]){
    const values=prompt.questions.map((_,i)=>answers.find(a=>a.id===prompt.id&&a.index===i)?.answer);
    if(values.every(v=>v!=null))prompt.values=values;
  }
}
async function submit(s,m,draw,continueChat,confirmSteer){
  if(m.turn!==s.revision||s.picking||s.recovering)return;
  const p=s.pending,live=m.rowId==='pending';
  if(live?(!p?.id||p.stopRequested):!!(p||s.externalBusy||s.entries.at(-1)?.id!==m.rowId))return;
  const row=live?p:s.entries.at(-1),prompt=row?.prompts?.find(x=>x.id===m.id);
  if(!prompt||prompt.values||row.sendingAnswers?.has(m.id)||!Array.isArray(m.values)||
    m.values.length!==prompt.questions.length||m.values.some(v=>typeof v!=='string'||!v.trim()))return;
  const values=m.values.map(v=>v.trim());
  const data=prompt.questions.map((q,i)=>({questionItemId:JSON.stringify(['request_user_input_async',prompt.id,i]),question:q.title,answer:values[i]}));
  const text='<'+tag+'>\n'+JSON.stringify(data)+'\n</'+tag+'>';
  (row.sendingAnswers??=new Set()).add(m.id);
  try{
    if(!live){await continueChat(s,text);return !!s.pending?.reply}
    if(confirmSteer&&!await confirmSteer(s,p))return;
    if(s.pending!==p||p.stopRequested||s.revision!==m.turn)return;
    const result=await s.client.call('turn/steer',{threadId:s.id,expectedTurnId:p.id,input:require('./attachments').inputs(text,[])});
    if(result.turnId!==p.id)throw Error(viText("Could not match this answer to its task. Refresh to check."));
    (p.replies??=[]).push(...parse(text));
    applyAnswers(p,p.replies);
    const entry=s.entries.find(e=>e.id===p.id);
    if(entry)applyAnswers(entry,p.replies);
    return true;
  }finally{
    row.sendingAnswers.delete(m.id);
    draw(s);
  }
}
module.exports={parse,display,isPrompt,prompts,applyAnswers,submit};
