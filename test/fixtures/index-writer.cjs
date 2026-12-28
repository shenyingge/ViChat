'use strict';
const { createIndex } = require('../../src/sessions/index-store');
const [dir, provider, count] = process.argv.slice(2);
const store = createIndex(dir, { get: () => [] }, () => {
  throw Error('Index warning');
});
process.send('ready');
process.once('message', () => {
  for (let i = 0; i < Number(count); i++) {
    const sid = provider + '-' + i;
    if (!store.save({ id: 'acp:' + sid, provider, sid, cwd: dir })) throw Error('Write failed');
  }
  process.disconnect();
});
