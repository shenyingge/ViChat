#!/usr/bin/env node
'use strict';
const readline = require('node:readline');
const lines = readline.createInterface({ input: process.stdin });
const emit = message => process.stdout.write(JSON.stringify(message) + '\n');
lines.on('line', line => {
  const { id, method, params } = JSON.parse(line);
  if (id == null) return;
  const reply = result => emit({ id, result });
  if (method === 'initialize') return reply({ userAgent: 'test' });
  if (method === 'test/disconnect') return process.exit(1);
  if (method === 'thread/start' || method === 'thread/resume') {
    const cwd = params.cwd;
    return reply({ thread: { id: params.threadId || 'fake-' + process.pid, cwd },
      cwd, sandbox: { type: 'readOnly' }, approvalPolicy: 'never' });
  }
  if (method === 'turn/start') {
    const threadId = params.threadId;
    const turn = { id: 't-' + process.pid, status: 'inProgress' };
    reply({ turn });
    emit({ method: 'turn/started', params: { threadId, turn } });
    if (params.input?.[0]?.text?.includes('User question: Hold this reply\n')) {
      emit({ method:'item/agentMessage/delta', params:{
        threadId, turnId:turn.id, itemId:'response', delta:'Partial offline reply'
      } });
      return;
    }
    emit({ method: 'item/agentMessage/delta', params: {
      threadId, turnId: turn.id, itemId: 'response', delta: 'Offline reply'
    } });
    if(params.input?.[0]?.text==='disconnect-during-stream')return process.stdout.write('\n',()=>process.exit(1));
    emit({ method: 'turn/completed', params: {
      threadId, turn: { ...turn, status: 'completed', items: [] }
    } });
    return;
  }
  if (method === 'thread/turns/list') return reply({ data: [] });
  if (method === 'model/list') return reply({ data: [{ id: 'fixture', model: 'fixture',
    isDefault: true, supportedReasoningEfforts: [], inputModalities: ['text'] }] });
  reply({ pid: process.pid });
});
