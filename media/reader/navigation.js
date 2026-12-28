'use strict';
(() => {
  const viText = message => window.viReaderText?.(message) ?? message;
  // The preview body is nested inside the webview. Only take focus from
  // its own empty wrapper, never from an editor, another view or an input.
  const frame = window.frameElement;
  const wrapper = frame?.ownerDocument;
  if (wrapper) {
    const host = wrapper.defaultView;
    function focusBody() {
      if (frame.isConnected && !document.hidden && !document.hasFocus() &&
          wrapper.hasFocus() && wrapper.activeElement === wrapper.body) {
        window.focus();
      }
    }
    function onFocus() { focusBody(); requestAnimationFrame(focusBody); }
    host.addEventListener('focus', onFocus);
    window.addEventListener('pagehide', () => host.removeEventListener('focus', onFocus), {once: true});
    onFocus();
  }

  // Markdown treats /... as relative to the workspace. Local Mac paths in
  // generated reviews need to be resolved relative to the document instead.
  function localPath(link, href) {
    if (!/^\/(Users|Volumes|private)\//.test(href)) return;
    const data = document.getElementById('vscode-markdown-preview-data');
    if (!data) return;
    try {
      const source = new URL(JSON.parse(data.getAttribute('data-settings')).source);
      if (source.protocol !== 'file:' || source.host) return;
      const target = new URL(href, source);
      if (target.host || target.protocol !== 'file:') return;
      const base = source.pathname.split('/').slice(1, -1);
      const parts = target.pathname.split('/').slice(1);
      let common = 0;
      while (common < base.length && base[common] === parts[common]) common++;
      const relative = '../'.repeat(base.length - common) || './';
      const old = link.getAttribute('data-href');
      const value = relative + parts.slice(common).join('/') + target.search + target.hash;
      link.setAttribute('data-href', value);
      // The native Markdown handler reads data-href synchronously.
      queueMicrotask(() => {
        if (link.getAttribute('data-href') !== value) return;
        if (old == null) link.removeAttribute('data-href');
        else link.setAttribute('data-href', old);
      });
    } catch { /* Keep the original Markdown target. */ }
  }

  // VS Code delegates web links to the browser only on a real user action.
  // A simulated click must never navigate the preview document itself.
  let pending;
  function clear(blur=false) {
    if (!pending) return;
    const {link, notice} = pending;
    pending = undefined;
    notice.remove();
    link.removeEventListener('blur', cancel);
    if (blur && document.activeElement === link) link.blur();
  }
  function cancel() { clear(); }
  function confirmLink(link) {
    clear();
    const notice = document.createElement('div');
    notice.setAttribute('role', 'status');
    notice.style.cssText = 'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:2147483647;max-width:90%;padding:7px 12px;border-radius:7px;box-shadow:0 2px 8px #0003;background:var(--vscode-editorWidget-background,#252525);color:var(--vscode-editorWidget-foreground,#eee);border:1px solid var(--vscode-focusBorder,#579ce0);font:13px/1.6 system-ui;overflow-wrap:anywhere;pointer-events:none';
    notice.textContent = (link.hostname || link.protocol) + viText("  ·  Enter Open  ·  Esc Cancel");
    document.body.append(notice);
    pending = {link, notice};
    link.addEventListener('blur', cancel, {once:true});
    link.focus({preventScroll:true});
    if (document.activeElement !== link) clear();
  }
  window.addEventListener('keydown', event => {
    if (!pending || event.isComposing || ['Shift','Alt','Meta','Control'].includes(event.key)) return;
    // Do not synthesize a second click. Enter uses native anchor activation.
    if (event.key === 'Enter' || event.key === 'Tab') clear();
    else clear(true);
  }, true);
  window.addEventListener('blur', () => clear(true));
  window.addEventListener('pagehide', cancel);
  window.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href]');
    if (!(link instanceof HTMLAnchorElement)) return;
    const href = link.getAttribute('href').trim();
    if (!href.startsWith('#')) {
      if (event.isTrusted) return;
      localPath(link, href);
      // Relative and absolute document paths are handled by the native
      // Markdown listener. Cancel the browser default even if it declines.
      event.preventDefault();
      if (!/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) return;
      event.stopPropagation();
      if (/^(https?:|mailto:)$/i.test(link.protocol)) confirmLink(link);
      return;
    }
    const fragment = href.slice(1);
    event.preventDefault();
    event.stopPropagation();
    if (!fragment) { window.scrollTo(0, 0); return; }
    let id;
    try { id = decodeURIComponent(fragment); } catch { id = fragment; }
    const target = document.getElementById(id) || document.getElementById(id.toLowerCase());
    if (target) target.scrollIntoView({block:'start'});
    else if (id.toLowerCase() === 'top') window.scrollTo(0, 0);
  }, true);
})();
