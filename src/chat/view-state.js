'use strict';
const { agents } = require('../../acp');
const tools = [{ id: 'codex', name: 'Codex' },
  ...Object.entries(agents).map(([id, agent]) => ({ id, name: agent.name }))];
const { hasImage, info } = require('../../attachments');

function viewState(s, reason, edit, { requests, modeMemory, confirmFullAccess, enterMode, queueMode }) {
  const p = s.pending;
  const pending = p && {
    id: 'pending',
    question: p.question,
    modelName: p.modelName,
    files: p.options.files.map(info),
    activity: p.activity,
    progress: p.progress,
    questions: p.questions,
    prompts: p.prompts,
    text: p.text
  };
  // Full snapshots cover navigation and recovery. Streaming never resends history.
  if (reason === 'stream' && pending) {
    return { type: 'stream', key: s.key, turn: s.revision, row: pending };
  }
  const rows = pending ? [...s.entries, pending] : s.entries;
  return {
    type: 'state',
    key: s.key,
    threadId: s.id || '',
    title: s.label,
    cwd: s.cwd,
    rows,
    older: !!s.cursor,
    busy: !!p,
    externalBusy: !p && !!s.externalBusy,
    turn: s.revision,
    deliveryUnknown: !!s.deliveryUnknown,
    partialAnswer: s.partialAnswer || '',
    recalling: !!p?.recalling,
    existing: !!s.id,
    writerBusy: !!s.writerBusy,
    recovering: !!s.recovering,
    writerMessage: s.writerMessage || '',
    composer: {
      agent: s.remote || 'codex',
      projectMode: s.remote && modeMemory.read(s),
      canRemember: !!(s.remote && s.modeKey && s.modeKey === modeMemory.key(s)),
      agentName: s.agentName,
      cliOptions: p?.nextOptions?.size
        ? s.cliOptions?.map((opt) => opt.category === 'mode' ? opt : {
            ...opt, currentValue: p.nextOptions.get(opt.id) ?? opt.currentValue
          })
        : s.cliOptions,
      fullConfirmed: !!s.fullConfirmed,
      confirmFull: confirmFullAccess(),
      files: s.files.map(f => hasImage([f]) ? { ...info(f), preview: true } : info(f)),
      hasImage: hasImage(s.files),
      tools,
      picking: !!s.picking,
      access: p?.options.access || s.access,
      models: s.models,
      model: p?.nextModel || s.model,
      nextTurn: !!(p?.nextModel || p?.nextOptions?.size ||
        (p?.selection && Object.entries(p.selection).some(([key, value]) => s[key] !== value))),
      effort: s.effort,
      tier: s.tier || 'default',
      failed: s.modelError,
      fromThread: s.fromThread
    },
    requests: [...requests.values()].filter((x) => x.s === s).map(({ id, questions }) => ({ id, questions })),
    draft: s.draft,
    reason,
    edit,
    queue: s.followups.items,
    enter: enterMode(),
    queueMode: s.remote ? 'queue' : queueMode()
  };
}
module.exports = { viewState };
