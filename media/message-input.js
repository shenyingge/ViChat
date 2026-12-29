'use strict';
function messageInput({ $, input, send, state, afterSubmit }) {
  function canSubmit() {
    const { busy, hasImage } = state();
    return !!input.value.trim() || (!busy && hasImage);
  }
  function updateInput() {
    const { busy, queueMode } = state();
    $('#traceProject').disabled = $('#reviewDiff').disabled = !!input.value || input.readOnly;
    const size = [input.value, innerWidth, innerHeight].join(':');
    if (input.sizeKey !== size) {
      input.sizeKey = size;
      input.style.height = 'auto';
      input.style.height = Math.min(innerHeight * 0.28, input.scrollHeight + 2) + 'px';
    }
    const label = !busy
      ? viText('Send')
      : queueMode === 'queue'
        ? viText('Add to queue')
        : viText('Steer current task');
    const go = $('#go');
    go.title = label;
    go.setAttribute('aria-label', label);
    go.hidden = !!busy && !input.value.trim();
    go.classList.toggle('empty', !canSubmit());
    go.querySelector('use').setAttribute(
      'href',
      !busy ? '#i-up' : queueMode === 'queue' ? '#i-queue' : '#i-steer'
    );
  }
  function submit(invert = false) {
    if ($('#go').disabled || !canSubmit()) return;
    const { busy, turn } = state();
    const value = input.value;
    input.value = '';
    afterSubmit();
    updateInput();
    send(busy ? 'followup' : 'send', { value, invert, turn });
  }
  input.addEventListener('input', () => {
    updateInput();
    send('draft', { value: input.value });
  });
  return { updateInput, submit };
}
