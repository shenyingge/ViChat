'use strict';
const {viText}=require('./localization');
const v=require('vscode'),path=require('node:path');

// Public vscode.git API Status values, not working tree or index selectors.
const ADDED=1,RENAMED=3,DELETED=6;
const pattern=/^([^#]+)#diff=([a-f0-9]{7,40})\.\.([a-f0-9]{7,40})$/i;

async function openDiff(target,valid){
  const warn=message=>{if(valid())return v.window.showWarningMessage('ViChat · '+message)};
  if(!valid())return;
  if(!v.workspace.isTrusted)return warn(viText("Trust this workspace to view Git diffs."));
  const match=target.match(pattern);
  let file;
  try{if(match)file=decodeURIComponent(match[1])}catch{}
  if(!file||!path.isAbsolute(file)||/^[\\/]{2}|[\x00-\x1f]/.test(file))
    return warn(viText("Invalid diff link. Use an absolute path and two Git commit hashes."));
  const extension=v.extensions.getExtension('vscode.git');
  if(!extension)return warn(viText("Enable the built-in Git extension first."));
  const git=(await extension.activate()).getAPI(1);
  const uri=v.Uri.file(path.normalize(file));
  // Never open a repository, follow a command URI or run a model-provided command.
  const repo=git.getRepository(uri);
  if(!repo||repo.rootUri.scheme!=='file')return warn(viText("Open this Git repository or worktree in the current window first."));
  const all=path.relative(repo.rootUri.fsPath,uri.fsPath)==='';
  const refs=match.slice(2).map(s=>s.toLowerCase());
  let base,head;
  try{
    [base,head]=await Promise.all(refs.map(async ref=>{
      const {hash}=await repo.getCommit(ref);
      if(!/^[a-f0-9]{40}$/.test(hash)||!hash.startsWith(ref))throw Error('Unexpected revision');
      return hash;
    }));
  }catch{return warn(viText("Could not resolve the commits. Check the repository, hashes and local Git history."))}
  if(!valid())return;
  // diffBetween uses a merge base. Explicit two-dot notation preserves both endpoints.
  if(!repo.diffBetweenWithStats2)return warn(viText("Update VS Code to compare exact revisions."));
  const changes=await repo.diffBetweenWithStats2(base+'..'+head);
  if(!valid())return;
  const selected=all?changes:changes.filter(c=>c.uri.fsPath===uri.fsPath);
  if(!selected.length)return warn(viText("No matching changes between these revisions. Use the new path for renamed files."));
  const rows=selected.map(c=>[
    c.uri,
    c.status===ADDED?undefined:git.toGitUri(c.status===RENAMED?c.originalUri:c.uri,base),
    c.status===DELETED?undefined:git.toGitUri(c.uri,head)
  ]);
  const name=path.basename(all?repo.rootUri.fsPath:uri.fsPath);
  const title=name+' · '+base.slice(0,7)+' ↔ '+head.slice(0,7);
  const [,left,right]=rows[0];
  if(!all&&left&&right)
    return v.commands.executeCommand('vscode.diff',left,right,title,{preview:false,viewColumn:v.ViewColumn.One});
  // Native multi-diff supports a missing side for additions and deletions.
  return v.commands.executeCommand('vscode.changes',title,rows);
}
module.exports={openDiff};
