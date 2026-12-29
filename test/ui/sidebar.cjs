'use strict';
/* global state, show, messages, document, requestAnimationFrame, performance */
const fs = require('node:fs'),
  path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = path.resolve(__dirname, '../..');
const reports = path.join(base, 'reports');
function template(lang) {
  const t = require(base + '/localization').translator(lang);
  const boot =
    'window.messages=[];window.acquireVsCodeApi=()=>({postMessage:m=>messages.push(m)});window.show=m=>dispatchEvent(new MessageEvent("message",{data:m}));window.state={type:"state",key:"abc",title:"Sample",cwd:"/test/sample-project",rows:[],composer:{tools:[{id:"codex",name:"Codex"},{id:"cursor",name:"Cursor"},{id:"antigravity",name:"Antigravity"},{id:"other",name:"Another tool"}],access:"read",model:"test",files:[],effort:"high",models:[{id:"test",name:"Sample Model",efforts:["high"],tiers:[]}]}};';
  const html = t
    .html(fs.readFileSync(base + '/chat.html', 'utf8'))
    .replaceAll('%%MEDIA%%', '/media')
    .replaceAll('%%NONCE%%', 'abc')
    .replaceAll('%%SOURCE%%', "'self'")
    .replace('</head>', '<script nonce="abc">' + boot + '</script></head>')
    .replace(
      '</body>',
      '<script nonce="abc">show(state);show({type:"recent",key:state.key,rows:[]})</script></body>'
    );
  return html;
}

async function exercise(page) {
  const results = [],
    errors = [];
  let count = 0;
  page.on('pageerror', (e) => errors.push(e.message));
  for (const lang of ['en', 'zh-cn']) {
    await page.goto('https://sidebar.test/?lang=' + lang);
    await page.setViewportSize({ width: 260, height: 575 });
    await page.locator('#modelPicker').click();
    assert.equal(await page.locator('#picker [data-config="agent"]').count(), 4);
    await page.locator('#picker [data-value="other"]').click();
    assert.ok(await page.evaluate(() => messages.some((m) => m.type === 'agent' && m.value === 'other')));
    await page.locator('#traceProject').click();
    const prompt = await page.locator('textarea').inputValue();
    if (
      !prompt ||
      /\p{Script=Han}/u.test(prompt) !== (lang === 'zh-cn') ||
      !(await page.locator('#reviewDiff').isDisabled())
    )
      throw Error('Draft missing');
    await page.evaluate(() => {
      show({ type: 'recent', key: state.key, warning: 'Offline', rows: [] });
    });
    await page.locator('#retryRecent').click();
    const disabled = await page.evaluate(() => {
      show({
        ...state,
        reason: 'disconnected',
        draft: 'Unsent',
        writerMessage: 'Connection lost',
        deliveryUnknown: true,
        partialAnswer: '<b>partial</b>',
        queue: [{ id: 'x', text: 'queued', paused: true }]
      });
      return (
        document.querySelector('#go').disabled &&
        document.querySelector('.sendQueued').disabled &&
        document.querySelector('#partial pre').textContent === '<b>partial</b>'
      );
    });
    if (!disabled) throw Error('Missing protection');
    await page.locator('#partial summary').click();
    await page.locator('textarea').press('Enter');
    await page.locator('#retryWriter').click();
    const types = await page.evaluate(() => messages.map((m) => m.type));
    if (types.includes('send') || !types.includes('retryWriter') || !types.includes('draft'))
      throw Error('invalid sequence');
    await page.evaluate(() =>
      show({
        ...state,
        reason: 'input',
        writerMessage: 'Ready',
        draft: 'Unsent',
        rows: [{ id: '1', text: 'Reply', question: 'Original' }]
      })
    );
    if (await page.locator('#go').isDisabled()) throw Error('send not restored');
    await page.locator('#dismissConnection').click();
    await page.locator('#go').click();
    if ((await page.evaluate(() => messages.filter((m) => m.type === 'send').length)) !== 1)
      throw Error('send once');
    await page.evaluate(() =>
      show({ ...state, writerMessage: '', rows: [{ id: '1', text: 'Reply', question: 'Original' }] })
    );
    const checks = await page.evaluate(async () => {
      const answer = () => document.querySelector('#rows .answer');
      const flush = () =>
        new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const row = (text) => ({ id: 'pending', question: 'Question', text });
      show({ ...state, turn: 7, busy: true, rows: [row('before')] });
      for (let i = 0; i < 200; i++) show({ type: 'stream', key: state.key, turn: 7, row: row('part ' + i) });
      show({ type: 'stream', key: 'other', turn: 7, row: row('other') });
      show({ type: 'stream', key: state.key, turn: 6, row: row('old') });
      await flush();
      const stream = answer().textContent === 'part 199';
      show({ type: 'stream', key: state.key, turn: 7, row: row('late') });
      show({
        ...state,
        turn: 7,
        reason: 'done',
        rows: [
          {
            id: 'done',
            question: 'Question',
            text: '**final** [file](/test/a.js#L5) [web](https://example.test) <b>literal</b>'
          }
        ]
      });
      await flush();
      const final =
        answer().querySelector('strong')?.textContent === 'final' &&
        !answer().querySelector('b,a[href]') &&
        !!answer().querySelector('a[data-path]') &&
        !!answer().querySelector('a[data-url]');
      return { stream, final };
    });
    assert.deepEqual(checks, { stream: true, final: true });
    await page.evaluate(() => {
      show({ ...state, reason: 'switch', busy: true, turn: 8,
        composer: { ...state.composer, models: [...state.composer.models, { id: 'second', name: 'Second', efforts: [] }] }
      });
    });
    assert.ok(await page.locator('#accessPicker').isDisabled());
    assert.ok(await page.locator('#attach').isDisabled());
    await page.locator('#modelPicker').click();
    assert.equal(await page.locator('#picker [data-config="agent"]').count(), 0);
    await page.locator('#picker [data-value="second"]').click();
    assert.ok(await page.evaluate(() => messages.some((m) => m.type === 'model' && m.value === 'second')));
    await page.evaluate(() => {
      show({ ...state, reason: 'switch', composer: { ...state.composer, hasImage: true,
        files: [{ name: 'test.png', id: 'image', kind: 'Image', size: 200 }] } });
    });
    await page.locator('textarea').fill('');
    assert.equal(await page.locator('#go').evaluate((b) => b.classList.contains('empty')), false);
    await page.locator('#go').click();
    assert.ok(await page.evaluate(() => messages.some((m) => m.type === 'send' && m.value === '')));
    await page.evaluate(() => show({ ...state, reason: 'switch' }));
    await page.locator('textarea').press('Enter');
    assert.equal(await page.evaluate(() => messages.filter((m) => m.type === 'send' && !m.value).length), 1);
    await checkRemoteSidebar(page, lang);
    for (const width of [220, 240, 260, 280, 300, 320, 336, 360, 390, 400, 420, 421, 425, 480, 540]) {
      await page.setViewportSize({ width, height: 570 });
      for (const access of ['write', 'full', 'read'])
        for (const busy of [true, false])
          for (const failed of [true, false]) {
            const report = await page.evaluate(
              ({ access, busy, failed }) => {
                show({
                  ...state,
                  busy,
                  rows: [{ id: busy ? 'pending' : '1', question: 'Hi', text: 'OK' }],
                  draft: 'Question',
                  composer: { ...state.composer, access, failed },
                  reason: 'failed'
                });
                const el = (id) => document.querySelector(id),
                  bar = el('.bar');
                return {
                  excess: bar.scrollWidth - bar.offsetWidth,
                  text: el('#modelText').offsetWidth,
                  accessWidth: el('#accessPicker span').offsetWidth,
                  right: el('#go').getBoundingClientRect().right
                };
              },
              { access, busy, failed }
            );
            count++;
            if (report.excess > 0 || report.text < 40 || report.accessWidth < 24 || report.right > width)
              results.push({ lang, width, access, busy, failed, ...report });
          }
    }
  }
  return { errors, results, count };
}

async function checkRemoteSidebar(page, lang) {
  const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  await page.evaluate(() => show({ ...state, reason:'switch', composer:{ ...state.composer,
    files:[{id:'tmp', name:'receipt.png', size:72, preview:true}], hasImage:true } }));
  await page.locator('.draftImage .chip').click();
  assert.ok(await page.evaluate(() => messages.some(m => m.type === 'draftImage' && m.id === 'tmp')));
  const preview = (id, url) => page.evaluate(({id,url}) =>
    show({type:'draftImage',key:state.key,id,url,name:'receipt.png'}),{id,url});
  await preview('stale',image);
  await preview('tmp','https://example.invalid/photo.png');
  assert.ok(!(await page.locator('#preview').isVisible()));
  await preview('tmp',image);
  await page.waitForFunction(() => document.querySelector('#display img')?.naturalWidth === 1);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('#display img'));
  await page.locator('.draftImage button:last-child').click();
  assert.ok(await page.evaluate(() => messages.some(m => m.type === 'remove' && m.id === 'tmp')));
  for (const width of [267,342]) {
    await page.setViewportSize({width,height:620});
    await page.evaluate(() => {
      show({ ...state, busy:true, reason:'switch', draft:'Keep this draft', turn:9,
        rows:[{id:'pending',modelName:'Gemini Neon',question:'Test question',text:'Partial answer'}],
        queue:[{id:'a',text:'This is a long follow-up. '.repeat(10)}],
        composer:{...state.composer,agent:'antigravity',agentName:'Antigravity',nextTurn:true,
          model:'m0',models:Array.from({length:14},(_,i)=>({id:'m'+i,name:'Gemini Carbon '+i,efforts:[]})),
          cliOptions:[{id:'thought_level',category:'thought_level',currentValue:'low',
            options:[{value:'low',name:'Low'},{value:'high',name:'High'}]}]} });
    });
    for (const selector of ['#nextTurn','#effortText','.queueTag']) {
      assert.ok(await page.locator(selector).isVisible());
      assert.equal(/\p{Script=Han}/u.test(await page.locator(selector).innerText()),lang==='zh-cn');
    }
    assert.equal(await page.locator('.turnModel').innerText(),'Gemini Neon');
    assert.match(await page.locator('#modelText').textContent(),/Gemini Carbon/);
    assert.equal(await page.locator('#modelText .providerName').isVisible(),width>300);
    assert.match(await page.locator('#modelPicker').getAttribute('aria-label'),/Antigravity/);
    await page.locator('#modelPicker').click();
    await page.waitForFunction(() => document.querySelector('#picker.more'));
    const picker = await page.locator('#picker').boundingBox();
    assert.ok(picker.y >= 0 && picker.y + picker.height <= (await page.locator('.composer').boundingBox()).y);
    await page.locator('#picker').evaluate(el => {el.scrollTop = el.scrollHeight});
    await page.waitForFunction(() => !document.querySelector('#picker.more'));
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Shift+?');
    await page.waitForFunction(() => document.querySelector('#shortcutList.more'));
    assert.ok(await page.locator('#readHint').isVisible());
    assert.ok((await page.locator('.shortcutRow kbd').filter({hasText:'Ctrl+Tab'}).first().boundingBox()).height < 28);
    await page.keyboard.press('Escape');
  }
  await page.evaluate(() => show({ ...state,reason:'switch' }));
  assert.ok(!(await page.locator('#nextTurn').isVisible()));
  await preview('tmp',image);
  assert.ok(!(await page.locator('#preview').isVisible()));
}

async function preview(page, lang) {
  const sample = JSON.parse(fs.readFileSync(path.join(base, 'docs', 'example.' + lang + '.json'), 'utf8'));
  await page.setViewportSize({ width: 450, height: 522 });
  await page.goto('https://sidebar.test/?lang=' + lang);
  await page.evaluate(
    ({ lang, sample }) => {
      document.body.classList.toggle('vscode-light', lang === 'zh-cn');
      show({
        ...state,
        title: sample.title,
        cwd: '/demo/atlas',
        reason: 'switch',
        edit: false,
        composer: {
          ...state.composer,
          models: [{ id: 'test', name: sample.model, efforts: ['high'], tiers: [] }]
        },
        rows: [{ id: 'example', question: sample.question, text: sample.answer }]
      });
    },
    { lang, sample }
  );
  await page.locator('.answer pre').first().waitFor();
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  await page.locator('main').evaluate((el) => {
    el.scrollTop = 0;
  });
  await page.screenshot({
    path: path.join(base, 'docs', 'images', 'sidebar.' + lang + '.png'),
    animations: 'disabled'
  });
}

async function main() {
  fs.mkdirSync(reports, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.VICHAT_BROWSER || undefined });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(6500);
    // Serve only the extension files through an in-memory route.
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== 'https://sidebar.test') return route.abort();
      if (url.pathname === '/')
        return route.fulfill({
          contentType: 'text/html; charset=utf-8',
          body: template(url.searchParams.get('lang'))
        });
      const file = path.resolve(base, '.' + url.pathname);
      if (!file.startsWith(path.join(base, 'media') + path.sep) || !fs.existsSync(file)) return route.abort();
      return route.fulfill({ path: file });
    });
    if (process.argv.includes('--preview')) {
      for (const lang of ['en', 'zh-cn']) await preview(page, lang);
      return;
    }
    try {
      const result = await exercise(page);
      fs.writeFileSync(path.join(reports, 'sidebar.json'), JSON.stringify(result, null, 2));
      assert.deepEqual(result.errors, []);
      assert.equal(result.count, 360);
      assert.deepEqual(result.results, []);
      console.log(result.count + ' sidebar layouts passed, including draft and reconnect checks.');
    } catch (err) {
      await page.screenshot({ path: path.join(reports, 'sidebar-failure.png') }).catch(() => {});
      throw err;
    }
  } finally {
    await browser.close();
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
