'use strict';
function usageView(send,node){
  const $=s=>document.querySelector(s);
  const panel=$('#usagePanel'),button=$('#quota'),limits=$('#limits'),time=$('#usageTime');
  const names={codex:'Codex',cursor:'Cursor',antigravity:'Antigravity'},cache=new Map();
  let provider='codex',model;
  const fmt=t=>new Date(t).toLocaleString(viText.locale,{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
  function period(n){
    if(n===10080)return viText("Weekly");
    if(!n)return provider==='cursor'?'':viText("Current period");
    return n%1440===0?n/1440+viText(" d"):n%60===0?n/60+viText(" hr"):n+viText(" min");
  }
  button.onclick=()=>{panel.showModal();if(provider!=='codex')send('readUsage');else if(!time.textContent)time.textContent=viText("Loading usage…")};
  $('#closeUsage').onclick=()=>panel.close();
  $('#refreshUsage').onclick=()=>{time.textContent=viText("Refreshing…");send('refreshUsage')};
  function draw({data,error,loading}={}){
    const name=names[provider],pct=v=>Math.round(v*10)/10;
    const windows=data?.windows||[];
    let first=windows[0];
    if(provider==='antigravity'){
      const group=/^gemini/i.test(model)?/gemini/i:/^(claude|gpt)/i.test(model)?/claude|gpt/i:null;
      const relevant=windows.filter(w=>group?.test(w.label));
      first=relevant.find(w=>w.minutes===300)||relevant[0];
    }
    const title=name+viText(" remaining quota");
    panel.querySelector('b').textContent=title;panel.setAttribute('aria-label',title);
    const label=first?(first.minutes===10080?viText("Weekly remaining"):[period(first.minutes),viText('Remaining')].filter(Boolean).join(' '))+' '+pct(first.remaining)+'%':loading?viText("Usage…"):viText("Usage");
    button.style.setProperty('--remaining',(first?.remaining??0)+'%');
    button.classList.toggle('low',data?.allowed===false||(!!first&&first.remaining<15));
    button.textContent=label+(error?' *':'');
    const summary=windows.map(w=>[w.label,period(w.minutes),viText("Remaining ")+pct(w.remaining)+'%'].filter(Boolean).join(' ')).join('\n');
    button.setAttribute('aria-busy',String(!!loading));
    button.title=loading&&!summary?viText("Loading usage…"):summary?title+'\n'+summary:viText("View ")+name+viText(" usage");
    button.setAttribute('aria-label',button.title);
    limits.replaceChildren();
    for(const w of windows){
      const line=node('div','limitRow','');
      const text=[w.label,period(w.minutes)].filter(Boolean).join(' ');
      line.append(node('span','',text),node('b','',pct(w.remaining)+'%'));
      const bar=node('progress',w.remaining<15?'low':'','');bar.max=100;bar.value=w.remaining;bar.setAttribute('aria-label',text+' '+viText('Remaining'));
      limits.append(line,bar);
      if(w.reset)limits.append(node('small','',fmt(w.reset*1000)+viText(" reset")));
    }
    if(data?.note)limits.append(node('small','',data.note));
    if(data?.balance!=null){
      const line=node('div','limitRow','');
      const amount=Number(data.balance);
      line.append(node('span','',viText("Credit balance")),node('b','',Number.isFinite(amount)?amount.toLocaleString(viText.locale,{maximumFractionDigits:2}):data.balance));
      limits.append(line);
    }
    if(data?.allowed===false)limits.append(node('p','failure',viText("Standard quota unavailable")));
    if(!limits.childElementCount&&!loading)limits.append(node('p','',viText("No usage data available")));
    const fallback=provider==='cursor'?viText("Type /usage in Cursor CLI."):provider==='antigravity'?viText("Run agy usage in a terminal."):viText("Try again later.");
    time.textContent=(loading?viText("Loading usage… "):error?viText("Could not refresh.")+fallback+' ':'')+(data?.checked?viText("Last updated ")+fmt(data.checked):'');
    $('#refreshUsage').disabled=!!loading;
  }
  function receive(m){
    const id=m.provider||'codex';
    cache.set(id,m);if(provider===id)draw(m);
  }
  receive.select=(id,next)=>{
    if(id===provider&&model===next)return;
    const switched=id!==provider;provider=id;model=next;
    draw(cache.get(id)||{loading:id!=='codex'});
    if(switched)send('readUsage');
  };
  return receive;
}
