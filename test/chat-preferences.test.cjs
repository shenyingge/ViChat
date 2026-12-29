'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {modelMemory}=require('../model-memory');
const {preferences,options}=require('../settings');
const {RemoteChat}=require('../remote');
const {changeOptions}=require('../src/chat/remote-options');
const {setup}=require('../composer');
const {inputs,unpack}=require('../attachments');

const catalog=['one','two'].map(model=>({
  model, inputModalities:['image'], supportedReasoningEfforts:[{reasoningEffort:'high'}],
  serviceTiers:[{id:'priority'}]
}));
function fixture(){
  const records=new Map();
  const memory=modelMemory({get:k=>records.get(k),update:(k,v)=>records.set(k,v)},assert.fail);
  const window={showWarningMessage:async()=>undefined};
  const sessions=new Map(),client={call:async(method)=>method==='config/read'
    ? {config:{model:'one'}} : {data:catalog}};
  let serial=0;
  const composer=setup(client,sessions,()=>{},()=>true,()=>true,window,()=>serial);
  async function chat(cwd='a',id,provider){
    const s={client,modelMemory:memory,cwd,id,provider,files:[]};
    memory.initialize(s,'read');
    await preferences(s);
    sessions.set(s,s);
    return s;
  }
  return {chat,composer,window,client,memory,navigate:()=>serial++};
}

test('New chats reuse choices in the same directory without inheriting grants or rewriting other threads',async()=>{
  const {chat,composer,memory}=fixture();
  const old=await chat('a','existing');
  for(const [type,value] of [['model','two'],['effort','high'],['tier','priority'],['access','full']])
    await composer.handle(old,{type,value});
  old.fullConfirmed=true;
  const fresh=await chat('a/');
  assert.deepEqual(options(fresh),{model:'two',access:'full',effort:'high',serviceTier:'priority',files:[]});
  assert.ok(!fresh.fullConfirmed);
  assert.equal((await chat('b')).access,'read');
  assert.equal((await chat('b')).model,'one');
  assert.equal((await chat('a',undefined,'other')).model,'one');
  assert.equal((await chat('a','unrelated')).model,undefined);
  await composer.handle(fresh,{type:'model',value:'one'});
  assert.equal((await chat()).model,'one');
  assert.equal((await chat('a','existing')).model,'two');
  memory.resetAccess();
  assert.equal((await chat()).access,'read');
  assert.equal((await fixture().chat()).model,'one');
});

test('Codex streaming changes only the next options, never agent access or the running turn',async()=>{
  const {chat,composer}=fixture();
  const s=await chat();
  await composer.handle(s,{type:'model',value:'one'});
  s.pending={options:options(s)};
  await composer.handle(s,{type:'model',value:'two'});
  await composer.handle(s,{type:'effort',value:'high'});
  await composer.handle(s,{type:'tier',value:'priority'});
  await composer.handle(s,{type:'access',value:'full'});
  await composer.handle(s,{type:'model',value:'unknown'});
  assert.equal(s.pending.options.model,'one');
  assert.equal(s.pending.options.serviceTier,'default');
  assert.equal(options(s).model,'two');
  assert.equal(options(s).serviceTier,'priority');
  assert.equal(s.access,'read');
});

test('Image-only approval is not reused after switching chats, on cancel or in a new chat',async()=>{
  const {chat,composer,window,navigate}=fixture();
  const s=await chat();
  let sent=0;
  s.send=async text=>{assert.equal(text,'');sent++};
  await composer.submit(s,'   ');
  s.files=[{name:'note',text:'text'}];
  await composer.submit(s,'');
  for(const file of [{url:'  '},{url:'data:application/pdf;base64,AA=='},{url:'data:image/png;base64,AA==',error:true}]){
    s.files=[file];
    await composer.submit(s,'');
  }
  s.files=[{name:'example.png',kind:'Image',url:'data:image/png;base64,AA=='}];
  await composer.submit(s,'',true);
  await composer.handle(s,{type:'access',value:'full'});
  await composer.submit(s,'');
  window.showWarningMessage=async()=>{navigate();return 'Trust this chat'};
  await composer.submit(s,'');
  assert.equal(sent,0);
  assert.ok(!s.fullConfirmed);
  window.showWarningMessage=async()=> 'Trust this chat';
  await composer.submit(s,'');
  assert.equal(sent,1);
  assert.equal(s.fullConfirmed,true);
  assert.ok(!(await chat()).fullConfirmed);
  const history=unpack(inputs('',s.files)[0].text.trim());
  assert.equal(history.question,'');
  assert.equal(history.files[0].name,'example.png');
  s.models[0]={...s.models[0],image:false};
  assert.throws(()=>options(s),/does not support images/);
});

test('A workspace prompt explains its scope and expires when navigating away and back',async()=>{
  const {chat,client,window,navigate}=fixture();
  const s=await chat('folder','thread');
  s.access='write';
  s.pending={id:'turn',options:{access:'write'},messages:new Map()};
  const params={threadId:s.id,turnId:'turn',permissions:{network:{enabled:true}}};
  let answer;
  window.showWarningMessage=async(_,details,allow)=>{
    assert.match(details.detail,/folder[\s\S]*current turn[\s\S]*network/);
    navigate();
    return allow;
  };
  const request=()=>client.approve('item/permissions/requestApproval',params,r=>{answer=r.result});
  await request();
  assert.deepEqual(answer.permissions,{});
  window.showWarningMessage=async(_,details,allow)=>allow;
  await request();
  assert.deepEqual(answer,{permissions:params.permissions,scope:'turn'});
});

for(const provider of ['cursor','antigravity']){
  for(const rejected of [true,false]){
    test(provider+' serializes pending model changes before queued sends, rejected='+rejected,async()=>{
      const {memory}=fixture();
      const calls=[];
      let resolve;
      const pending=new Promise(done=>{resolve=done});
      const s=new RemoteChat({provider,cwd:'a'},()=>{},()=>{});
      Object.assign(s,{connected:true,sid:'session',modelMemory:memory,model:'one',
        models:[{id:'one'},{id:'two'}],cliOptions:[{id:'mode',category:'mode',currentValue:'plan',options:[{value:'auto'}]}],
        followups:{pause:()=>calls.push('pause'),next:()=>calls.push('queue:'+s.model)},
        link:{request:async(method)=>{
          calls.push(method);
          if(method==='session/prompt')return pending;
          if(rejected)throw Error('Rejected');
          return {};
        }}});
      const sending=s.send('test');
      const change=m=>changeOptions(s,m,{state:{panel:{visible:true}},draw(){}});
      await change({type:'cliOption',configId:'mode',value:'auto'});
      await change({type:'model',value:'invalid'});
      assert.ok(!s.pending.nextModel&&!s.pending.nextOptions);
      await change({type:'model',value:'two'});
      assert.deepEqual(calls,['session/prompt']);
      assert.equal(s.model,'one');
      s.pending.text='answer';
      resolve({stopReason:'end_turn'});
      await sending;
      assert.deepEqual(calls,['session/prompt','session/set_model',rejected?'pause':'queue:two']);
      assert.equal(s.entries[0].text,'answer');
      assert.equal(s.entries[0].modelName,'one');
      assert.equal(s.turnInfo[0].modelName,'one');
      const next=new RemoteChat({provider,cwd:'a'},()=>{},()=>{});
      memory.initialize(next,'read');
      assert.equal(next.saved.id,rejected?undefined:'two');
      assert.ok(!s.picking&&!s.pending);
    });
  }
}

test('Enabling confirmation during attach prevents a full-access turn and preserves attachments',async()=>{
  const {Conversation}=require('../conversation');
  let confirm=false;
  const client={attach:async()=>{confirm=true;return 'assigned'},send:assert.fail};
  const s=new Conversation(client,{cwd:'a'},null,()=>{});
  Object.assign(s,{access:'full',confirmFull:()=>confirm,files:[{name:'screen.png',url:'data:image/png;base64,AA=='}]});
  await assert.rejects(s.send(''),/requires confirmation/);
  assert.equal(s.pending,undefined);
  assert.equal(s.files.length,1);
  assert.equal(s.deliveryUnknown,undefined);
});

test('Failed image-only turns keep new drafts and do not enqueue blank messages',()=>{
  const {Conversation}=require('../conversation');
  const s=new Conversation({}, {cwd:'a'},null,()=>{});
  s.followups={items:[],pause(){}};
  s.draft='later';
  s.restore({question:'',originalDraft:'',options:{files:[{id:'first'}]}});
  assert.equal(s.draft,'later');
  assert.equal(s.files[0].id,'first');
  assert.deepEqual(s.followups.items,[]);
});

test('A failed deferred ACP setting pauses the queue until manual retry, preserving the completed answer',async()=>{
  const {Followups}=require('../followups');
  const s=new RemoteChat({provider:'cursor',cwd:'a'},()=>{},()=>{});
  const prompts=[];
  s.followups=new Followups(s,()=>{},assert.fail);
  const option={id:'effort',category:'thought_level',currentValue:'low',options:[{value:'low'},{value:'high'}]};
  Object.assign(s,{connected:true,sid:'session',model:'one',models:[{id:'one'}],cliOptions:[option],
    link:{request:async(method,args)=>{
      if(method==='session/set_config_option')throw Error('Setting refused');
      prompts.push(args.prompt[0].text);
      s.pending.text='completed';
      return {stopReason:'end_turn'};
    }}});
  const running=s.send('first');
  await changeOptions(s,{type:'cliOption',configId:'effort',value:'high'},
    {state:{panel:{visible:true}},draw(){}});
  s.followups.add('next',false);
  await running;
  assert.equal(s.entries[0].text,'completed');
  assert.deepEqual(prompts,['first']);
  assert.ok(s.followups.items[0].paused);
  assert.ok(!s.pending&&!s.picking);
  await s.followups.next(s.followups.items[0].id);
  assert.equal(s.writerMessage,'');
  assert.deepEqual(prompts,['first','next']);
  assert.deepEqual(s.followups.items,[]);
});

test('ACP rechecks the complete selection if a later option silently resets an earlier choice',async()=>{
  const s=new RemoteChat({provider:'antigravity',cwd:'a'},()=>{},()=>{});
  const options=['speed','effort'].map(id=>({id,currentValue:'low',options:[{value:'high'}]}));
  Object.assign(s,{connected:true,link:{closed:false},cliOptions:options,
    modelMemory:{rememberSelection:assert.fail},configure:async(option,value)=>{
      option.currentValue=value;
      if(option.id==='effort')options[0].currentValue='low';
    }});
  const nextOptions=new Map([['speed','high'],['effort','high']]);
  await assert.rejects(s.applyNextOptions({nextOptions}),/did not confirm/);
  assert.equal(s.picking,false);
});

function replay(provider,questions,interrupted=-1){
  const saved=[];
  const chat=new RemoteChat({provider,cwd:'a',id:'chat',sid:'s',restrictedMode:'plan',model:'second'},()=>{},x=>saved.push(x));
  const config=(mode,model)=>({configOptions:[
    {id:'model',category:'model',type:'select',currentValue:model,options:[{value:'first'},{value:'second'}]},
    {id:'mode',category:'mode',type:'select',currentValue:mode,options:[{value:'plan'},{value:'default'}]}
  ]});
  const link=chat.link={request:async(method,params)=>{
    const emit=update=>link.update({sessionId:'s',update});
    if(method==='initialize')return {protocolVersion:1,agentCapabilities:{loadSession:true}};
    if(method==='session/load'){
      for(const [index,chunks] of questions.entries()){
        for(const text of chunks)emit({sessionUpdate:'user_message_chunk',content:{type:'text',text}});
        if(index===interrupted)continue;
        emit({sessionUpdate:'agent_message_chunk',content:{type:'text',text:'OK'}});
      }
      return config('default','first');
    }
    assert.equal(method,'session/set_config_option');
    if(params.configId==='model'){
      emit({sessionUpdate:'config_option_update',...config('default','second')});
      return config('default','second');
    }
    return config(params.value,'second');
  }};
  return {chat,saved};
}

test('Antigravity replays split Plan commands without exposing attachment payloads',async()=>{
  const img=inputs('',[{name:'screen.png',kind:'Image'}])[0].text.trimStart();
  const text=inputs('Review',[{name:'report.txt',kind:'Text',text:'Private contents'}])[0].text;
  const {chat}=replay('antigravity',[
    ['/plan',' '+img],['/plan',' '+text],['/plan',' Qu','estion'],['/plan literally'],['/plan'],
    ['/plan',' /plan user command'],['/plan','ning'],['/plan',' '+img+' invalid']
  ]);
  await chat.connect();
  assert.deepEqual(chat.entries.map(x=>x.question),
    ['','Review','Question','/plan literally','/plan','/plan user command','/planning',img+' invalid']);
  assert.equal(chat.entries[0].files[0].name,'screen.png');
  assert.equal(chat.entries[1].files[0].name,'report.txt');
  assert.ok(!JSON.stringify(chat.entries).includes('Private contents'));
  const cursor=replay('cursor',[['/plan',' a task']]).chat;
  await cursor.connect();
  assert.equal(cursor.entries[0].question,'/plan a task');
});

test('Plan replay separates a cancelled request from its follow-up without inventing an answer',async()=>{
  const {chat}=replay('antigravity',[['/plan',' Stopped'],['/plan',' Follow-up']],0);
  await chat.connect();
  assert.deepEqual(chat.entries.map(x=>[x.question,x.text]),[['Stopped',''],['Follow-up','OK']]);
  assert.equal(chat.entries[0].notice,'No reply recorded');
});

test('Temporary mode notifications during model restore cannot overwrite Plan on either connection path',async()=>{
  for(const connect of ['connectWithTrust','connect']){
    const {chat,saved}=replay('antigravity',[]);
    await chat[connect]();
    assert.equal(chat.model,'second');
    assert.equal(chat.restrictedMode,'plan');
    assert.equal(chat.cliOptions.find(x=>x.category==='mode').currentValue,'plan');
    assert.ok(saved.every(x=>x.restrictedMode==='plan'));
    assert.ok(!chat.picking);
  }
});

test('Draft previews only resolve a current local image by its attachment ID',()=>{
  const {draftImage}=require('../attachments');
  const good={id:'new',url:'data:image/png;base64,AA==',name:'sample.png'};
  assert.deepEqual(draftImage([{...good,text:'not sent'}],'new'),good);
  assert.equal(draftImage([good],'old'),undefined);
  assert.equal(draftImage([],'new'),undefined);
  for(const url of ['http://example.invalid','data:image/svg+xml;base64,AA==','file:///tmp/secret'])
    assert.equal(draftImage([{...good,url}],'new'),undefined);
  assert.equal(draftImage([{...good,error:true}],'new'),undefined);
});
