'use strict';
const { testCredentials } = require('./test-credentials.cjs');
// Explicit opt-in only. Live tests consume quota on the selected CLI account.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { stage } = require('./package.cjs');
const { resolveCli } = require('../cli-paths');

async function run() {
  if (process.argv[2] !== '--send-test-prompts') throw Error('Pass --send-test-prompts to use real provider quota.');
  if (process.platform !== 'darwin') throw Error('This two-window launcher uses macOS desktop apps.');
  const provider = process.argv.find(x=>x.startsWith('--provider='))?.slice(11)??'codex';
  if (!['codex','cursor','antigravity'].includes(provider))throw Error('Unknown test provider.');
  const acp = provider!=='codex';
  const binary = resolveCli(provider);
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'vw-'));
  const at = (...parts) => path.join(root,...parts);
  try {
    fs.mkdirSync(at('project'));
    fs.writeFileSync(at('project','sample.js'),'const sample = 41 + 1;\n');
    const variants = [process.argv.includes('--both-insiders') ? 'insiders' : 'stable','insiders'];
    const results = await Promise.all(variants.map(async (variant,index) => {
      const role = index ? 'B' : 'A';
      const project = at(acp?'project-'+role:'project');
      if(acp){
        fs.mkdirSync(project);
        const marker = require('node:crypto').randomInt(600000,900000);
        fs.writeFileSync(path.join(project,'sample.js'),'const marker = '+marker+';\n');
      }
      const ext = at(role+'ext'), profile = at(role);
      for (const dir of [ext, path.join(profile,'User'),at(role+'plugins')]) fs.mkdirSync(dir,{recursive:true});
      const manifest = stage(variant,ext);
      fs.writeFileSync(path.join(profile,'User/settings.json'),JSON.stringify({
        'vichat.openOnStartup':false, 'vichat.restoreLastChat':false, ['vichat.'+provider+'Path']:binary,
        'telemetry.telemetryLevel':'off','update.mode':'none','extensions.autoUpdate':false,
        'workbench.startupEditor':'none','chat.disableAIFeatures':true
      }));
      const chinese = index && process.env.VICHAT_TEST_ZH_PACK;
      if (chinese) fs.copyFileSync(chinese,path.join(profile,'languagepacks.json'));
      const insiders = variant==='insiders';
      const app = insiders ? 'Visual Studio Code - Insiders' : 'Visual Studio Code';
      const exe = '/Applications/'+app+'.app/Contents/MacOS/'+(insiders?'Code - Insiders':'Code');
      const child = spawn(exe,[
        ...testCredentials(),
        '--verbose','--user-data-dir='+profile,'--extensions-dir='+at(role+'plugins'),
        '--locale='+(chinese?'zh-cn':'en'),'--disable-extensions','--disable-updates',
        '--skip-welcome','--skip-release-notes','--disable-workspace-trust',
        '--extensionDevelopmentPath='+ext,'--extensionTestsPath='+path.resolve(__dirname,acp?'../test/acp-host.cjs':'../test/live-host.cjs'),
        ...(insiders?['--enable-proposed-api='+manifest.publisher+'.'+manifest.name]:[]),project
      ],{stdio:'ignore',timeout:acp?300000:180000,env:{...process.env,VICHAT_TEST_ROLE:role,VICHAT_TEST_PROVIDER:provider}});
      return new Promise(resolve=>{
        child.on('error',()=>resolve(false));
        child.on('close',code=>resolve(code===0 && fs.existsSync(at(role+'.pass'))));
      });
    }));
    for (const role of ['A','B']) {
      if (fs.existsSync(at(role+'.log'))) console.log(fs.readFileSync(at(role+'.log'),'utf8').trim());
    }
    if(!results.every(Boolean))throw Error('Two-window test did not complete.');
  } finally { fs.rmSync(root,{recursive:true,force:true}); }
}
run().catch(error=>{console.error(error.message);process.exitCode=1});
