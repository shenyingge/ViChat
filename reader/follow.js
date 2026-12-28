'use strict';

// VS Code's multi-diff list clips the editor without changing its visibleRanges.
// Re-selecting the focused file reveals the outer row, including newly unfolded lines.
module.exports = function registerFollow(v, ctx) {
  const win = v.window;
  const exec = (...args) => v.commands.executeCommand(...args);
  let anchor, pending;
  function reset() { anchor = undefined; }
  function count(editor) {
    return editor.visibleRanges.reduce((n,r)=>n+r.end.line-r.start.line+1,0);
  }
  async function reveal(editor,left) {
    const saved = editor.selection;
    const commands=['multiDiffEditor.focusFileList','list.select'];
    // Keep the focus roundtrip inside one workbench task. A second key must
    // never be delivered to the file tree while the user is holding j.
    if (left) {commands.unshift('diffEditor.switchSide');commands.push('diffEditor.switchSide');}
    await exec('runCommands',{commands});
    if (left && win.activeTextEditor===editor) editor.selection=saved;
    if (win.activeTextEditor === editor) anchor={editor,rows:count(editor),time:Date.now()};
  }
  async function follow({key,left}={}) {
    if (!['j','k','<Down>','<Up>'].includes(key)) return;
    ++sequence;
    const editor = win.activeTextEditor;
    if (editor?.document.uri.scheme==='githubcommit') {
      const rows=count(editor);
      const line=editor.selection.active.line;
      const below=editor.visibleRanges.reduce((n,r)=>n+Math.max(0,r.end.line-Math.max(line,r.start.line-1)),0);
      if (!pending && (anchor?.editor!==editor || (rows>anchor.rows && (below<=4 || rows-anchor.rows>=Math.max(3,below-3))) || Date.now()-anchor.time>1800)) {
        pending=reveal(editor,left).catch(reset).finally(()=>{pending=undefined;});
      }
      if (pending) await pending;
    }
    // Use the optional Neovim adapter only when it is actually running.
    if(v.extensions?.getExtension('asvetliakov.vscode-neovim')?.isActive){
      try{return await exec('vscode-neovim.send',key)}
      catch(error){if(!/command .*not found/i.test(error.message))throw error}
    }
    await exec(key==='j'||key==='<Down>'?'cursorDown':'cursorUp');
  }
  let sequence=0;
  async function settle() {
    const token=++sequence;
    const tab=win.tabGroups.activeTabGroup.activeTab;
    // Let the virtualized row and the file list finish updating after a file jump.
    await new Promise(done=>setTimeout(done,90));
    const editor=win.activeTextEditor;
    if (token!==sequence || pending || !win.state.focused || tab!==win.tabGroups.activeTabGroup.activeTab ||
        editor?.document.uri.scheme!=='githubcommit') return;
    await reveal(editor,false).catch(reset);
  }
  ctx.subscriptions.push(
    win.onDidChangeActiveTextEditor(reset),
    win.onDidChangeTextEditorSelection(e=>{if(e.kind===v.TextEditorSelectionChangeKind.Mouse) reset();})
  );
  return {follow,settle};
};
