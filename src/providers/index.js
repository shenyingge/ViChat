'use strict';
const { LocalReader } = require('../../codex');
const { RemoteChat } = require('../../remote');
const { Conversation } = require('../../conversation');
const { Followups } = require('../../followups');
const { agents } = require('../../acp');
const noop = () => {};

function provider(id) {
  if (id === 'codex') return { name: 'Codex', protocol: 'app-server' };
  if (Object.hasOwn(agents, id)) return { name: agents[id].name, protocol: 'acp' };
  throw Error('Unsupported AI provider');
}

function reader(notify, binary) {
  return new LocalReader(notify, binary);
}
function session(id, thread, options = {}) {
  const {
    client,
    draw = noop,
    save = noop,
    approve = async () => false,
    trust,
    warn = noop,
    confirmFull
  } = options;
  const remote = provider(id).protocol === 'acp';
  if (!remote && !client) throw Error('Missing Codex reader');
  const chat = remote
    ? new RemoteChat({ ...thread, provider: id }, draw, save, approve, trust)
    : new Conversation(client, thread, undefined, draw);
  chat.followups = new Followups(chat, draw, warn, confirmFull);
  return chat;
}

// Ephemeral inline requests own their resources. Sidebar sessions share a
// reader, so closing a single tab must never close another tab's writer.
async function withResource(signal, resource, work, onAbort = noop) {
  let closed = false;
  const close = () => {
    if (!closed) {
      closed = true;
      resource.close();
    }
  };
  const abort = () => {
    try {
      onAbort();
    } finally {
      close();
    }
  };
  signal.addEventListener('abort', abort, { once: true });
  try {
    signal.throwIfAborted();
    const result = await work(resource);
    signal.throwIfAborted();
    return result;
  } finally {
    signal.removeEventListener('abort', abort);
    close();
  }
}
module.exports = { reader, session, provider, withResource };
