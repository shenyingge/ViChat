'use strict';
const {viText}=require('./localization');
const {parentPort,workerData}=require('node:worker_threads');
const maxText=128*1024;
async function pdfText(bytes){
  const {getDocument}=await import('./pdfjs.mjs');
  const task=getDocument({data:new Uint8Array(bytes),isEvalSupported:false,disableFontFace:true,useSystemFonts:false,verbosity:0});
  try{
    const doc=await task.promise;
    let text='',skipped=0;
    for(let i=1;i<=doc.numPages;i++){
      const page=await doc.getPage(i);
      const parts=await page.getTextContent();
      const part=parts.items.map(t=>typeof t.str==='string'?t.str+(t.hasEOL?'\n':''):'').join('').trim();
      page.cleanup();
      if(!part){skipped++;continue}
      text+='\n[Page '+i+']\n'+part+'\n';
      if(Buffer.byteLength(text)>maxText)throw Error(viText("PDF text exceeds 128 KiB. Split the file before adding it."));
    }
    if(!text.trim())throw Error(viText("No text found. Try a screenshot instead."));
    return skipped?viText("(Skipped ")+skipped+viText(" pages without text)\n")+text:text;
  }finally{await task.destroy()}
}

pdfText(workerData.bytes).then(text=>parentPort.postMessage({text})).catch(e=>parentPort.postMessage({error:e.message}));
