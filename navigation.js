'use strict';
const {viText}=require('./localization');
const v=require('vscode'),path=require('node:path'),os=require('node:os');
const {window,workspace,Uri}=v;
function reference(line,col){
  const patterns=[
    /\[([^\]]+)\]\((<[^>]+>|(?:[^()\n]|\([^()]*\))+)\)/gu,
    /`([^`]+)`/gu,
    /[^\s`"'<>，。；：【】\[\](){}]+/gu
  ];
  for(const re of patterns)for(const m of line.matchAll(re)){
    if(col<m.index||col>=m.index+m[0].length)continue;
    let value=(m[2]??m[1]??m[0]).trim().replace(/^<(.*)>$/,'$1').replace(/[,;]$/,'');
    const suffix=value.match(/(?:#L(\d+)(?:C(\d+))?(?:-L?\d+)?|:(\d+)(?::(\d+))?(?:-\d+)?)$/i);
    const row=Number(suffix?.[1]??suffix?.[3]??m[1]?.match(/(?:\u7b2c\s*|#L|:|lines?\s+)(\d+)/i)?.[1]??1);
    if(suffix)value=value.slice(0,-suffix[0].length);
    if(value.startsWith('file:///'))value=Uri.parse(value).fsPath;
    else if (/^[a-z][a-z0-9+.-]*:/i.test(value))return;
    else if(m[2]){try{value=decodeURIComponent(value)}catch{}}
    if(!value||/[\0\r\n]/.test(value))return;
    if(value.startsWith('~/'))value=path.join(os.homedir(),value.slice(2));
    return {value,row,col:Number(suffix?.[2]??suffix?.[4]??1)};
  }
}
async function candidates(value,cwd,includeDirectories=false){
  const possible=new Set();
  if(path.isAbsolute(value))possible.add(path.normalize(value));
  else {
    if(cwd)possible.add(path.resolve(cwd,value));
    if(!cwd||!/^\.\.?\//.test(value)){
      for(const root of workspace.workspaceFolders??[]){
        const dir=root.uri.fsPath;
        possible.add(path.resolve(dir,value));
        for(const prefix of [root.name,path.basename(dir)]){
          if(value.startsWith(prefix+'/'))possible.add(path.resolve(dir,value.slice(prefix.length+1)));
        }
      }
    }
  }
  const found=new Map();
  for(const file of possible){
    try {
      const stat=await require('fs').promises.stat(file);
      if(stat.isFile()||(includeDirectories&&stat.isDirectory()))found.set(await require('fs').promises.realpath(file),file);
    }catch{}
  }
  return [...found.values()];
}
// Keep URL parts separate from filesystem resolution, including encoded spaces.
function localRef(target){
  const match=target.match(/^(.*?\.html?)([?#].*)$/i);
  const suffix=match&&!/^#L\d+(?:C\d+)?(?:-L?\d+)?$/i.test(match[2])?match[2]:'';
  const ref=reference('[link](<'+(suffix?match[1]:target)+'>)',2);
  if(ref)ref.suffix=suffix;
  return ref;
}
async function openLink(target,label,cwd,valid,browser=false,image=false,inline){
  if(typeof target!=='string'||!target||target.length>4096||/[<>\r\n\0]/.test(target))return;
  if(!image&&/#diff=/i.test(target))return require('./git-diff').openDiff(target,valid);
  const ref=localRef(target);
  if(!ref)return;
  const labelText=String(label||'');
  const row=labelText.match(/#L(\d+)/i)||labelText.match(/\u7b2c\s*(\d+)\s*\u884c/)||labelText.match(/\blines?\s+(\d+)\b/i)||labelText.match(/:(\d+)(?::\d+)?(?:-\d+)?$/);
  if(row&&!/(?:#L|:)\d+/i.test(target))ref.row=Number(row[1]);
  const files=await candidates(ref.value,cwd,true);
  if(!files.length)return window.showInformationMessage(viText("File or directory not found. Check the workspace path."));
  const file=files.length===1?files[0]:await window.showQuickPick(files,{title:viText("Choose destination")});
  if(!file||!valid())return;
  const raster=/\.(?:jpe?g|jpe|png|bmp|gif|ico|webp|avif)$/i.test(file);
  const svg=/\.svg$/i.test(file);
  if(image&&!raster&&!svg)return window.showWarningMessage(viText("Unsupported image format."));
  const uri=Uri.file(file);
  if((await require('node:fs/promises').stat(file)).isDirectory()){
    if(!valid())return;
    // Reveal the directory without replacing the current workspace or chat.
    const action=workspace.getWorkspaceFolder(uri)?'revealInExplorer':'revealFileInOS';
    return v.commands.executeCommand(action,uri);
  }
  if(browser&&/\.html?$/i.test(file))return require('./browser').local(file,ref.suffix,valid);
  // Open explicitly requested images in the native viewer, including files
  // outside the automatic thumbnail roots. Keep SVG source jumps available.
  if(raster||((image||browser)&&svg)){
    if(!valid())return;
    return v.commands.executeCommand('vscode.openWith',uri,'imagePreview.previewEditor',
      {viewColumn:v.ViewColumn.One,preview:true});
  }
  const doc=await workspace.openTextDocument(uri);
  if(!valid())return;
  if(!(ref.row>=1&&ref.row<=doc.lineCount))return window.showWarningMessage(viText("Line number outside file"));
  const point=doc.validatePosition(new v.Position(ref.row-1,Math.max(0,ref.col-1)));
  let end=point;
  if(inline){
    const span=target.match(/(?:#L\d+(?:C\d+)?-L?|:\d+(?::\d+)?-)(\d+)$/i);
    if(span){
      const last=Number(span[1]);
      if(last<ref.row||last>doc.lineCount)return window.showWarningMessage(viText("Line number outside file"));
      end=doc.lineAt(last-1).range.end;
    }
    // Remove the old selection decoration before navigating within the same editor.
    inline.dispose();
  }
  const e=await window.showTextDocument(doc,{viewColumn:inline?.editor.viewColumn??v.ViewColumn.One,
    preview:!inline,selection:new v.Range(point,end)});
  e.revealRange(e.selection,v.TextEditorRevealType.InCenterIfOutsideViewport);
}
module.exports={reference,candidates,openLink,localRef};
