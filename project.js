'use strict';
const path=require('node:path');
const fs=require('node:fs');

function projectDirectory({window,workspace},storage){
  const input=window.tabGroups.activeTabGroup.activeTab?.input;
  const uri=window.activeTextEditor?.document.uri||input?.uri||input?.modified;
  const file=uri?.scheme==='file'?uri:undefined;
  const root=(file&&workspace.getWorkspaceFolder(file))||workspace.workspaceFolders?.find(f=>f.uri.scheme==='file');
  if(root)return root.uri.fsPath;
  if(file)return path.dirname(file.fsPath);
  // A window with no local files should never grant project access to the whole home directory.
  const scratch=path.join(storage.fsPath,'scratch');
  fs.mkdirSync(scratch,{recursive:true,mode:0o700});
  return scratch;
}
module.exports={projectDirectory};
