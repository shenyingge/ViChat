'use strict';
const {viText}=require('../localization');
const vscode=require('vscode');
const keymap=require('../keymap');
const preferences=()=>keymap.preview(keymap.read(vscode.workspace.getConfiguration?.('vichat')));
const path=require('node:path');
const {randomBytes}=require('node:crypto');

async function openFile(href, source) {
  if (!href || href.length>4096 || /[\0-\x1f]/.test(href) || /^(?:[a-z][\w+.-]*:|\/\/)/i.test(href)) return;
  const [raw,fragment='']=href.split('#');
  let file=decodeURIComponent(raw.split('?')[0]);
  if (!file || file.includes('\0') || file.startsWith('//')) return;
  if (!path.isAbsolute(file)) {
    if (!source || source.scheme!=='file') return vscode.window.showInformationMessage(viText("Relative clipboard links have no base directory. Open the original file first."));
    file=path.resolve(path.dirname(source.fsPath),file);
  }
  const uri=vscode.Uri.file(file);
  const stat=await vscode.workspace.fs.stat(uri);
  if (!(stat.type & vscode.FileType.File)) throw Error(viText("This link does not point to a regular file."));
  const match=/^L(\d{1,8})(?:C(\d{1,6}))?/i.exec(fragment);
  const at=match&&new vscode.Position(Math.max(0,+match[1]-1),Math.max(0,+(match[2]||1)-1));
  const doc=await vscode.workspace.openTextDocument(uri);
  await vscode.window.showTextDocument(doc,{viewColumn:vscode.ViewColumn.Beside,preview:true,
    selection:at?new vscode.Range(at,at):undefined});
}
function render(ctx,title,content,source,html) {
  if (!content.trim())return vscode.window.showInformationMessage(viText("No readable text."));
  if (Buffer.byteLength(content)>8*1024*1024)throw Error(viText("Content exceeds 8 MB."));
  const media=vscode.Uri.joinPath(ctx.extensionUri,'media');
  const panel=vscode.window.createWebviewPanel('vichat.reader.panel','vichat · '+title,vscode.ViewColumn.Active,
    {enableScripts:true,enableCommandUris:false,localResourceRoots:[media],retainContextWhenHidden:true});
  const w=panel.webview, nonce=randomBytes(18).toString('hex');
  const script=name=>'<script nonce="'+nonce+'" src="'+w.asWebviewUri(vscode.Uri.joinPath(media,name))+'"></script>';
  const listener=vscode.workspace.onDidChangeConfiguration?.(e=>{
    if(e.affectsConfiguration('vichat.reading')||e.affectsConfiguration('vichat.shortcuts'))
      w.postMessage({type:'readerPreferences',prefs:preferences()});
  });
  const native=keymap.onKeys(()=>w.postMessage({type:'readerPreferences',prefs:preferences()}));
  panel.onDidDispose(()=>{listener?.dispose();native.dispose()});
  w.onDidReceiveMessage(async m=>{
    if (m?.type==='ready')return w.postMessage({type:'document',content,html,prefs:preferences()});
    if (!panel.active || m?.type!=='file' || typeof m.href!=='string')return;
    try{await openFile(m.href,source)}catch(e){vscode.window.showWarningMessage('vichat · '+e.message)}
  });
  w.html=`<!doctype html><html lang="${viText.locale}"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'">
    <style>body{padding:22px clamp(16px,5vw,72px);max-width:1000px;margin:auto;line-height:1.75;overflow-wrap:anywhere;font-size:var(--vscode-editor-font-size,14px)}
    table{border-collapse:collapse}th,td{padding:6px 12px;border:1px solid var(--vscode-panel-border,#8885)}
    pre{background:var(--vscode-textCodeBlock-background,#8882);padding:14px;border-radius:6px;overflow:auto}
    img{max-width:100%}blockquote{border-left:3px solid var(--vscode-textBlockQuote-border);margin-left:0;padding-left:16px}
    h1,h2,h3{line-height:1.3}a:focus-visible{outline:2px solid var(--vscode-focusBorder)}</style></head>
    <body><article class="markdown-body"></article>
    ${script('vendor/purify.min.js')}${script('reader/reader.js')}${script('reader/keys.js')}${script('reader/navigation.js')}</body></html>`;
}
function activate(ctx) {
  // Only attach multi-diff listeners when a commit view first uses them.
  let follow, browse;
  const motion=()=>follow??=require('./follow')(vscode,ctx);
  ctx.subscriptions.push(
    vscode.commands.registerCommand('vichat.reader.diffMotion',args=>motion().follow(args)),
    vscode.commands.registerCommand('vichat.reader.settleDiff',()=>motion().settle()),
    vscode.commands.registerCommand('vichat.reader.commitBrowse',action=>{
      browse??=require('./browse')(vscode,ctx);
      return browse(action);
    })
  );
  function command(id,fn){
    ctx.subscriptions.push(vscode.commands.registerCommand(id, async()=>{
      try{await fn()}catch(e){vscode.window.showErrorMessage('vichat · '+e.message)}
    }));
  }
  command('vichat.reader.open',async()=>{
    const doc=vscode.window.activeTextEditor?.document;
    if(!doc) return vscode.window.showInformationMessage(viText("Open a file or use ViChat: Read Clipboard."));
    if(doc.languageId==='markdown')return vscode.commands.executeCommand('markdown.showPreview',doc.uri);
    const html=doc.languageId==='html';
    const source=doc.getText();
    render(ctx,path.basename(doc.fileName),source,doc.uri,html);
  });
  command('vichat.reader.clipboard',async()=>{
    const text=await vscode.env.clipboard.readText();
    if (Buffer.byteLength(text)>2*1024*1024) throw Error(viText("Clipboard exceeds 2 MB."));
    const markdown=require('../media/markdown-it.min.js')({html:false,linkify:true,breaks:true});
    render(ctx,viText("Clipboard"),markdown.render(text),undefined,true);
  });
}
module.exports={activate};
