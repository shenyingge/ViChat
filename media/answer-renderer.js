'use strict';
function answerRenderer({ node, send, rich, stopFollowing }) {
  const md = window.markdownit({ html: false, breaks: true, linkify: false });
  // Let Markdown handle code fences and indentation before recognizing standalone
  // desktop directives. Model-provided attributes never become DOM attributes.
  md.block.ruler.before(
    'fence',
    'codex_block',
    (state, line, end, silent) => {
      if ((state.parentType !== 'root' && state.parentType !== 'paragraph') || state.sCount[line] >= 4)
        return false;
      const start = state.bMarks[line] + state.tShift[line],
        stop = state.eMarks[line];
      const value = state.src.slice(start, stop).trimEnd(),
        env = state.env;
      if (/^::browser-complete\{title="(?:[^"\\]|\\.)*"\}$/.test(value)) {
        if (!silent) state.line = line + 1;
        return true;
      }
      if (value === '<oai-mem-citation>') {
        // Hold back a partial trailer while streaming. Preserve malformed literals on completion.
        const tail = state.src.slice(stop).trim();
        const partial =
          env.live &&
          !tail.includes('</oai-mem-citation>') &&
          ('<citation_entries>'.startsWith(tail) || tail.startsWith('<citation_entries>'));
        if (
          !partial &&
          !/^<citation_entries>[\s\S]*?<\/citation_entries>\s*<rollout_ids>[\s\S]*?<\/rollout_ids>\s*<\/oai-mem-citation>$/.test(
            tail
          )
        )
          return false;
        if (!silent) state.line = end;
        return true;
      }
      if (!env.writing && /^:::writing\s*\{[^\n]*\bvariant\s*=\s*"[^"]+"[^\n]*\}$/.test(value)) {
        if (silent) return true;
        env.writing = stop;
        state.push('writing_open', 'section', 1).attrSet('class', 'writing');
      } else if (env.writing && value === ':::') {
        if (silent) return true;
        env.drafts.push(state.src.slice(env.writing, state.bMarks[line]).trim());
        env.writing = 0;
        state.push('writing_close', 'section', -1);
      } else return false;
      state.line = line + 1;
      return true;
    },
    { alt: ['paragraph'] }
  );
  // Preserve TeX delimiters before Markdown interprets them as escapes.
  // Code spans and fences use their own parsers and stay literal.
  md.inline.ruler.before('escape', 'tex_delimited', (state, silent) => {
    const start = state.pos,
      open = state.src.slice(start, start + 2);
    if (open !== '\\(' && open !== '\\[' && open !== '$$') return false;
    const close = open === '$$' ? '$$' : open === '\\(' ? '\\)' : '\\]';
    const end = state.src.indexOf(close, start + 2);
    if (end < 0 || end + 2 > state.posMax) return false;
    if (!silent) state.push('text', '', 0).content = state.src.slice(start, end + 2);
    state.pos = end + 2;
    return true;
  });
  // Only accept local destinations here. Leave ordinary Markdown to markdown-it.
  md.inline.ruler.before('link', 'local_path', (state, silent) => {
    if (state.src[state.pos] !== '[' || state.linkLevel) return false;
    const m = state.src
      .slice(state.pos, state.posMax)
      .match(
        /^\[([^\]\n]+)\]\(((?:file:\/\/\/|~?\/(?!\/)|\.\.?\/|[\p{L}\p{N}_.@+-]+\/)(?:[^()<>\n]|\([^()<>\n]*\))+)\)/u
      );
    if (!m || !m[2].includes(' ') || /["'].*["']$/.test(m[2])) return false;
    if (!silent) {
      state.push('link_open', 'a', 1).attrSet('href', md.normalizeLink(m[2]));
      state.push('text', '', 0).content = m[1];
      state.push('link_close', 'a', -1);
    }
    state.pos += m[0].length;
    return true;
  });
  function renderAnswer(body, text, live = false) {
    if (body.source === text && body.live === live) return;
    const env = { drafts: [], live },
      temp = document.createElement('div');
    if (/^\s*(?:<!doctype html|<html[\s>])/i.test(text)) {
      const pre = node('pre', '', '');
      pre.append(node('code', 'language-html', text));
      temp.append(pre);
    } else temp.innerHTML = md.render(text, env);
    // Compare the undecorated blocks. Reuse code tools, selections, rendered
    // diagrams and table scrollers when later tokens arrive.
    let index = 0,
      draftIndex = 0;
    for (const raw of [...temp.children]) {
      const draft = raw.matches('.writing') ? env.drafts[draftIndex++] : undefined;
      const signature = raw.outerHTML;
      const old = body.children[index++];
      const growing = live && raw === temp.lastElementChild && raw.matches('pre');
      if (old?.raw === signature && old.draft === draft) {
        if (old.deferred && !growing) {
          old.deferred = false;
          rich.finishCode(old.querySelector('pre > code'));
        }
        continue;
      }
      if (growing && old?.deferred) {
        const code = old.querySelector('pre > code'),
          next = raw.firstElementChild;
        if (
          code &&
          next &&
          code.className === next.className &&
          next.textContent.startsWith(code.textContent)
        ) {
          const suffix = next.textContent.slice(code.textContent.length);
          if (code.firstChild) code.firstChild.appendData(suffix);
          else code.textContent = suffix;
          old.raw = signature;
          continue;
        }
      }
      // A growing plain paragraph needs only a text append, skipping link/math annotation.
      const prev = old?.firstElementChild;
      if (
        prev?.matches('p') &&
        raw.matches('p') &&
        prev.childNodes.length === 1 &&
        raw.childNodes.length === 1 &&
        prev.firstChild.nodeType === 3 &&
        raw.firstChild.nodeType === 3 &&
        raw.textContent.startsWith(prev.textContent) &&
        !/\\(?:\(|\[)|\$\$|https?:\/\/|file:\/\/\/|\.html?\b|\.[a-z\d]{1,12}(?:#L\d+|:\d+)/i.test(
          raw.textContent
        )
      ) {
        prev.firstChild.appendData(raw.textContent.slice(prev.textContent.length));
        old.raw = signature;
        continue;
      }
      const block = node('div', 'md-block', '');
      block.raw = signature;
      block.draft = draft;
      block.append(raw);
      if (draft) {
        const head = node('div', 'writingHead', '');
        const copy = node('button', 'copyDraft', viText('Copy text'));
        copy.onclick = () => {
          send('copy', { text: draft });
          copy.textContent = viText('Copied');
          setTimeout(() => (copy.textContent = viText('Copy text')), 1500);
        };
        head.append(node('span', '', viText('Draft')), copy);
        raw.prepend(head);
      }
      annotate(block);
      markCells(block);
      block.deferred = growing;
      rich.decorate(block, block.deferred);
      const scroller = old?.querySelector('pre,table');
      const left = scroller?.scrollLeft,
        top = scroller?.scrollTop;
      if (old) old.replaceWith(block);
      else body.append(block);
      if (scroller) {
        const next = block.querySelector('pre,table');
        if (next) {
          next.scrollLeft = left;
          next.scrollTop = top;
        }
      }
    }
    while (body.children.length > index) body.lastElementChild.remove();
    body.source = text;
    body.live = live;
  }

  const valid = md.validateLink.bind(md);
  md.validateLink = (url) => /^file:\/\/\//i.test(url) || valid(url);
  md.renderer.rules.image = (tokens, i) =>
    '<img alt="' +
    md.utils.escapeHtml(tokens[i].content || viText('Image')) +
    '" data-src="' +
    md.utils.escapeHtml(tokens[i].attrGet('src') || '') +
    '">';
  function webLink(a, url) {
    a.className = 'external';
    a.title = url;
    a.tabIndex = 0;
    a.dataset.browser = 'web';
    a.setAttribute('role', 'link');
    a.dataset.url = url;
  }
  const anchorSelector = 'a[data-path],a[data-url]';
  function prepareTable(root) {
    for (const cell of root.querySelectorAll('th,td')) {
      // Markdown produced by models sometimes wraps a whole link in backticks,
      // or leaves unescaped spaces in a local path. Parse only complete cells.
      if (cell.querySelector('a,img,pre')) continue;
      const value = cell.textContent.trim();
      const m = value.match(/^\[([^\]\n]+)\]\(([^\r\n]+)\)$/);
      const raw = (m ? m[2] : value).trim().replace(/^<(.+)>$/, '$1');
      if (!raw || /[<>\r\n]/.test(raw)) continue;
      const web = /^https?:\/\/[^\s]+$/i.test(raw);
      if (!web) {
        const rooted = /^(?:file:\/\/\/|~?\/(?!\/)|\.\.?\/)/i.test(raw);
        const filename =
          /^[^\s:?*<>]+\.[a-z][a-z\d]{0,10}(?:#L\d+(?:C\d+)?(?:-L?\d+)?|:\d+(?::\d+)?(?:-\d+)?)?$/i.test(raw);
        const relative = m && /^[\p{L}\p{N}_.@+-]+\//u.test(raw);
        if (raw.startsWith('//') || !(rooted || filename || relative)) continue;
        if (!m && /[\s,，、；]/.test(raw) && !cell.querySelector('code')) continue;
      }
      const a = node('a', '', m ? m[1] : '');
      if (!m) a.append(...cell.childNodes);
      if (web) webLink(a, raw);
      else a.dataset.path = raw;
      cell.replaceChildren(a);
    }
  }
  function markCells(root) {
    for (const cell of root.querySelectorAll('th,td')) {
      const links = cell.querySelectorAll('a');
      if (links.length !== 1 || !links[0].matches(anchorSelector)) continue;
      const link = links[0];
      if (cell.textContent.trim() !== link.textContent.trim()) continue;
      cell.classList.add('linkCell');
      cell.title = link.title;
    }
  }
  function annotate(root) {
    // Treat links as data. No model-supplied URL is ever navigated by the WebView.
    prepareTable(root);
    for (const c of root.querySelectorAll('code')) {
      if (c.closest('pre,a')) continue;
      const t = c.textContent.trim();
      if (/^https?:\/\/[^\s<>]+$/i.test(t)) {
        const a = node('a', '', '');
        webLink(a, t);
        c.replaceWith(a);
        a.append(c);
        continue;
      }
      if (
        /^(?:(?:file:\/\/\/|~?\/|\.\.?\/)[^:<>\r\n]+|(?:[\p{L}\p{N}_.~@+-]+\/)*[\p{L}\p{N}_@%+.-]+)\.html?(?:[?#][^\s<>]*|:\d+(?::\d+)?)?$/iu.test(
          t
        ) ||
        /^(?!https?:)(?:[\w.~@+/-]+\/)*[\w@.+-]+\.[a-zA-Z][a-zA-Z0-9]{0,10}(?:#L\d+(?:C\d+)?(?:-L?\d+)?|:\d+(?::\d+)?)?$/.test(
          t
        )
      ) {
        const a = node('a', '', '');
        a.dataset.path = t;
        c.replaceWith(a);
        a.append(c);
      }
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode())
      if (!walker.currentNode.parentElement.closest('a,pre,code')) nodes.push(walker.currentNode);
    // Bare paths to HTML do not need a line number. Preserve the original code-link grammar.
    const re =
      /https?:\/\/[^\s<>`"“”，。；、（）]+|(?:file:\/\/\/)?(?:[.\p{L}\p{N}_~@%+-]+\/|\/)*[\p{L}\p{N}_@%+.-]+\.html?(?![\w-]|\.\w)(?:[?#][^\s<>`"“”，。；、（）]*|:\d+(?::\d+)?)?|(?:[.~\w@+-]+\/|\/)*[\w@+.-]+\.[a-z\d]{1,12}(?:#L\d+(?:C\d+)?(?:-L?\d+)?|:\d+(?::\d+)?)/giu;
    for (const n of nodes) {
      let pos = 0;
      const frag = document.createDocumentFragment();
      for (const m of n.data.matchAll(re)) {
        const text = m[0].replace(/[,.;:!?)\]]+$/, '');
        const a = node('a', '', text);
        if (/^https?:\/\//i.test(text)) webLink(a, text);
        else a.dataset.path = text;
        frag.append(n.data.slice(pos, m.index), a);
        pos = m.index + text.length;
      }
      if (pos) {
        frag.append(n.data.slice(pos));
        n.replaceWith(frag);
      }
    }
    for (const a of root.querySelectorAll('a[href]')) {
      const href = a.getAttribute('href');
      a.removeAttribute('href');
      if (/^https?:\/\//i.test(href)) {
        webLink(a, href);
        continue;
      }
      if (href?.startsWith('#')) {
        a.className = 'external';
        a.onclick = (e) => {
          e.stopPropagation();
          stopFollowing();
          let name;
          try {
            name = decodeURIComponent(href.slice(1));
          } catch {
            return;
          }
          [...(root.closest('.answer,.commentary') || root).querySelectorAll('h1,h2,h3,h4,h5,h6')]
            .find((h) => h.textContent.toLowerCase().replace(/\s+/g, '-') === name)
            ?.scrollIntoView();
        };
        continue;
      }
      if (
        !href ||
        /^(?:#|\/\/)/.test(href) ||
        (/^[a-z][\w+.-]*:/i.test(href) && !/^file:\/\/\//i.test(href) && !/:\d+(?::\d+)?$/.test(href))
      )
        continue;
      a.dataset.path = href;
    }
    for (const a of root.querySelectorAll('a[data-path]')) {
      a.title = a.dataset.path;
      a.tabIndex = 0;
      a.setAttribute('role', 'link');
    }
  }
  return renderAnswer;
}
