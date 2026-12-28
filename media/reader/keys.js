"use strict";
(() => {
  // Resolve bindings only in navigation mode. Find queries and link labels
  // always receive the literal keystrokes, including remapped keys.
  const defaults={down:'j',up:'k',pageDown:'d',pageUp:'u',bottom:'G',hints:'f'};
  const viText = message => prefs.labels?.[message] ?? message;
  window.viReaderText = viText;
  let prefs={},keys=defaults,previousData;
  function configure(data){
    prefs=data||{};
    keys={...defaults,...prefs.keys};
  }
  function readPreferences(){
    if(!document.getElementById('vscode-markdown-preview-data'))return;
    const data=document.querySelector('.markdown-body > [data-vichat-keys]:first-child')?.dataset.vichatKeys;
    if(data===previousData)return;
    previousData=data;
    try{configure(data?JSON.parse(decodeURIComponent(data)):null)}catch{configure(null)}
  }
  window.addEventListener('message',event=>{
    if(!document.getElementById('vscode-markdown-preview-data')&&
       ['document','readerPreferences'].includes(event.data?.type))configure(event.data.prefs);
  });
  function navigationKey(key){
    for(const action of Object.keys(defaults))if(keys[action]===key)return defaults[action];
    return Object.values(defaults).includes(key)?'Unbound':key;
  }
  // src/core.ts
  function navigation(lastQuery = "") {
    return { mode: "navigation", pending: { kind: "none" }, lastQuery };
  }
  function transition(state, event) {
    if (event.type === "timeout") {
      return state.mode === "navigation" && state.pending.kind !== "none" ? { state: navigation(state.lastQuery), consumed: false, effects: [{ type: "clear-pending-timeout" }] } : { state, consumed: false, effects: [] };
    }
    const input = event.input;
    const hadPendingInput = state.mode === "navigation" && state.pending.kind !== "none";
    const result = resolveKey(state, input);
    const effects = hadPendingInput ? [{ type: "clear-pending-timeout" }] : [];
    if (result.state.mode === "navigation" && result.state.pending.kind !== "none") {
      effects.push({ type: "start-pending-timeout" });
    }
    return { ...result, effects };
  }
  function resolveKey(state, input) {
    if (input.composing || input.ctrl || input.meta || input.alt) return { state, consumed: false };
    if (input.editable) {
      if (state.mode === "find") return { state: navigation(state.lastQuery), consumed: false, action: { type: "cancel-find" } };
      if (state.mode === "linkHints") return { state: navigation(state.lastQuery), consumed: false, action: { type: "hide-link-hints" } };
      return { state, consumed: false };
    }
    if (input.repeat && !["h", "j", "k", "l", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp", "d", "u"].includes(input.key)) {
      return { state, consumed: false };
    }
    if (state.mode === "disabled") {
      return input.key === "\\" ? { state: navigation(state.lastQuery), consumed: true } : { state, consumed: false };
    }
    if (state.mode === "insert") {
      return input.key === "Escape" ? { state: navigation(state.lastQuery), consumed: true } : { state, consumed: false };
    }
    if (state.mode === "help") {
      return input.key === "Escape" || input.key === "?" ? { state: navigation(state.lastQuery), consumed: true, action: { type: "hide-help" } } : { state, consumed: true };
    }
    if (state.mode === "find") return resolveFindKey(state, input);
    if (state.mode === "linkHints") return resolveLinkHintKey(state, input);
    if (state.pending.kind === "prefix") {
      return input.key === "g" ? { state: navigation(state.lastQuery), consumed: true, action: { type: "scroll", direction: "up", amount: "top", count: 1 } } : resolveKey(navigation(state.lastQuery), input);
    }
    if (state.pending.kind === "count") {
      if (/^[0-9]$/.test(input.key)) {
        const value = Math.min(99, state.pending.value * 10 + Number(input.key));
        return { state: { ...state, pending: { kind: "count", value } }, consumed: true };
      }
      const result = resolveKey(navigation(state.lastQuery), input);
      if (result.action?.type === "scroll") result.action.count = state.pending.value;
      return result;
    }
    if (state.pending.kind === "none" && /^[1-9]$/.test(input.key)) {
      return { state: { ...state, pending: { kind: "count", value: Number(input.key) } }, consumed: true };
    }
    if (input.key === "Escape") return { state: navigation(state.lastQuery), consumed: true };
    if (input.key === "\\") return { state: { mode: "disabled", lastQuery: state.lastQuery }, consumed: true };
    if (input.key === "i") return { state: { mode: "insert", lastQuery: state.lastQuery }, consumed: true };
    if (input.key === "?") return { state: { mode: "help", lastQuery: state.lastQuery }, consumed: true, action: { type: "show-help" } };
    if (input.key === "/") return { state: { mode: "find", draft: state.lastQuery, lastQuery: state.lastQuery }, consumed: true, action: { type: "show-find", query: state.lastQuery } };
    if (input.key === "f") return { state: { mode: "linkHints", filter: "", lastQuery: state.lastQuery }, consumed: true, action: { type: "show-link-hints" } };
    if ((input.key === "n" || input.key === "N") && state.lastQuery) {
      return { state, consumed: true, action: { type: "step-find", direction: input.key === "n" ? "next" : "previous" } };
    }
    if (input.key === "g") return { state: { ...state, pending: { kind: "prefix", key: "g" } }, consumed: true };
    if (input.key === "j" || input.key === "ArrowDown") return scroll(state, "down", "line");
    if (input.key === "k" || input.key === "ArrowUp") return scroll(state, "up", "line");
    if (input.key === "h" || input.key === "ArrowLeft") return scroll(state, "left", "line");
    if (input.key === "l" || input.key === "ArrowRight") return scroll(state, "right", "line");
    if (input.key === "G") return scroll(state, "down", "bottom");
    if (input.key === "d" || input.key === "u") return scroll(state, input.key === "d" ? "down" : "up", "half");
    return { state, consumed: false };
  }
  function resolveFindKey(state, input) {
    if (input.key === "Escape") return { state: navigation(state.lastQuery), consumed: true, action: { type: "cancel-find" } };
    if (input.key === "Enter") {
      return { state: navigation(state.draft), consumed: true, action: { type: "confirm-find", query: state.draft } };
    }
    const draft = input.key === "Backspace" ? Array.from(state.draft).slice(0, -1).join("") : input.key.length === 1 ? state.draft + input.key : void 0;
    return draft === void 0 ? { state, consumed: true } : { state: { ...state, draft }, consumed: true, action: { type: "update-find", query: draft } };
  }
  function resolveLinkHintKey(state, input) {
    if (input.key === "Escape") return { state: navigation(state.lastQuery), consumed: true, action: { type: "hide-link-hints" } };
    if (input.key === "Backspace") {
      const filter2 = Array.from(state.filter).slice(0, -1).join("");
      return { state: { ...state, filter: filter2 }, consumed: true, action: { type: "update-link-filter", filter: filter2 } };
    }
    if (input.key.length !== 1) return { state, consumed: true };
    const filter = state.filter + input.key.toLowerCase();
    const matchingIndex = input.hintCodes.findIndex((code) => code === filter);
    if (matchingIndex >= 0) {
      return { state: navigation(state.lastQuery), consumed: true, action: { type: "activate-link-hint", index: matchingIndex } };
    }
    return { state: { ...state, filter }, consumed: true, action: { type: "update-link-filter", filter } };
  }
  function scroll(state, direction, amount) {
    return { state: navigation(state.lastQuery), consumed: true, action: { type: "scroll", direction, amount, count: 1 } };
  }
  function resetPendingInput(state) {
    return state.mode === "navigation" ? navigation(state.lastQuery) : state;
  }

  // src/preview.ts
  var sessionKey = "__vimiumMarkdownPreviewSession";
  var root = document.documentElement;
  var hintAlphabet = "asdfghjklqwertyuiopzxcvbnm";
  var maxFindMatches = 5e3;
  var scrollFrameStep = 24;
  var PreviewScroller = class {
    motion;
    frameId;
    by(delta, input) {
      if(prefs.smoothScroll===false){
        this.stop();
        window.scrollBy({left:delta.x,top:delta.y,behavior:'instant'});
        return;
      }
      if (input.repeat) {
        const velocity = { x: Math.sign(delta.x) * scrollFrameStep, y: Math.sign(delta.y) * scrollFrameStep };
        if (this.motion?.kind !== "held" || this.motion.key !== input.key) {
          this.motion = { kind: "held", key: input.key, velocity };
        }
        this.schedule();
        return;
      }
      const current = this.position();
      const previousTarget = this.motion?.kind === "target" || this.motion?.kind === "target-while-held" ? this.motion.target : current;
      const previousDirection = { x: Math.sign(previousTarget.x - current.x), y: Math.sign(previousTarget.y - current.y) };
      const deltaDirection = { x: Math.sign(delta.x), y: Math.sign(delta.y) };
      const sameDirection = (delta.x === 0 || previousDirection.x === deltaDirection.x) && (delta.y === 0 || previousDirection.y === deltaDirection.y) && (delta.x !== 0 || delta.y !== 0);
      const target = sameDirection ? { x: previousTarget.x + delta.x, y: previousTarget.y + delta.y } : { x: current.x + delta.x, y: current.y + delta.y };
      this.toWhileHeld(target, input.key, delta);
    }
    to(target) {
      if(prefs.smoothScroll===false){
        this.stop();
        window.scrollTo({left:target.x,top:target.y,behavior:'instant'});
        return;
      }
      const current = this.position();
      const boundedTarget = this.clamp(target);
      const distance = Math.hypot(boundedTarget.x - current.x, boundedTarget.y - current.y);
      this.motion = { kind: "target", target: boundedTarget, step: Math.min(48, Math.max(4, distance / 15)) };
      this.schedule();
    }
    release(key) {
      if (this.motion?.kind === "held" && this.motion.key === key) {
        this.stop();
      } else if (this.motion?.kind === "target-while-held" && this.motion.key === key) {
        this.motion = { kind: "target", target: this.motion.target, step: this.motion.step };
      }
    }
    stop() {
      this.motion = void 0;
      if (this.frameId !== void 0) window.cancelAnimationFrame(this.frameId);
      this.frameId = void 0;
    }
    position() {
      return { x: window.scrollX, y: window.scrollY };
    }
    toWhileHeld(target, key, direction) {
      const boundedTarget = this.clamp(target);
      const current = this.position();
      const distance = Math.hypot(boundedTarget.x - current.x, boundedTarget.y - current.y);
      this.motion = {
        kind: "target-while-held",
        target: boundedTarget,
        step: Math.min(48, Math.max(4, distance / 15)),
        key,
        velocity: { x: Math.sign(direction.x) * scrollFrameStep, y: Math.sign(direction.y) * scrollFrameStep }
      };
      this.schedule();
    }
    clamp(point) {
      return {
        x: Math.max(0, Math.min(point.x, document.documentElement.scrollWidth - window.innerWidth)),
        y: Math.max(0, Math.min(point.y, document.documentElement.scrollHeight - window.innerHeight))
      };
    }
    schedule() {
      if (this.frameId !== void 0) return;
      const scroller = this;
      this.frameId = window.requestAnimationFrame(function advanceScroll() {
        scroller.advance();
      });
    }
    advance() {
      this.frameId = void 0;
      const motion = this.motion;
      if (!motion) return;
      const current = this.position();
      if (motion.kind === "held") {
        const next2 = this.clamp({ x: current.x + motion.velocity.x, y: current.y + motion.velocity.y });
        window.scrollTo({ left: next2.x, top: next2.y, behavior: "instant" });
        if (next2.x === current.x && next2.y === current.y) this.stop();
        else this.schedule();
        return;
      }
      motion.target = this.clamp(motion.target);
      const delta = { x: motion.target.x - current.x, y: motion.target.y - current.y };
      const distance = Math.hypot(delta.x, delta.y);
      if (distance < 0.5) {
        this.motion = motion.kind === "target-while-held" ? { kind: "held", key: motion.key, velocity: motion.velocity } : void 0;
        if (this.motion) this.schedule();
        return;
      }
      const scale = Math.min(1, motion.step / distance);
      const next = this.clamp({ x: current.x + delta.x * scale, y: current.y + delta.y * scale });
      window.scrollTo({ left: next.x, top: next.y, behavior: "instant" });
      if (next.x === current.x && next.y === current.y) this.stop();
      else this.schedule();
    }
  };
  var sessionWindow = window;
  if (!sessionWindow[sessionKey]) {
    let render = function() {
      root.dataset.vimKeysMode = session.state.mode;
      if (session.state.mode === "help") {
        panel.textContent = `${viText("Document reader")}
h / ${keys.down} / ${keys.up} / l  ${viText("Scroll")}
gg / ${keys.bottom}  ${viText("Top / Bottom")}
${keys.pageDown} / ${keys.pageUp}  ${viText("Page · 1–99 Repeat")}
i  ${viText("Insert")} · \\  ${viText("Disable")} · ?  ${viText("Close")}
/  ${viText("Find")} · ${keys.hints}  ${viText("Link hints")}`;
        if (document.getElementById("vscode-markdown-preview-data"))
          panel.textContent += viText("\nSpace m  Return to Markdown source\nCtrl+W  h/j/k/l Switch windows · w Cycle · p Back");
        panel.hidden = false;
      } else if (session.state.mode === "find") {
        panel.textContent = `/${session.state.draft}
Enter: confirm  Esc: cancel`;
        panel.hidden = false;
      } else if (session.state.mode === "linkHints") {
        panel.textContent = `Link hints ${session.state.filter}
Type a label  Esc: cancel`;
        panel.hidden = false;
      } else {
        panel.hidden = true;
        panel.textContent = "";
      }
    }, run = function(action, input) {
      if (!action) return;
      if (action.type === "scroll") {
        runScroll(action, input ?? { key: "", repeat: false });
        return;
      }
      if (action.type === "show-find" || action.type === "update-find") {
        showFindPreview(action.query);
        return;
      }
      if (action.type === "confirm-find") {
        session.searchRanges = collectTextRanges(action.query);
        session.draftRanges = [];
        session.searchIndex = session.searchRanges.length > 0 ? 0 : -1;
        applySearchHighlights(session.searchRanges, session.searchIndex);
        scrollToSearchIndex();
        return;
      }
      if (action.type === "cancel-find") {
        session.draftRanges = [];
        applySearchHighlights(session.searchRanges, session.searchIndex);
        return;
      }
      if (action.type === "step-find") {
        stepSearch(action.direction);
        return;
      }
      if (action.type === "show-link-hints") {
        createLinkHints();
        return;
      }
      if (action.type === "update-link-filter") {
        filterLinkHints(action.filter);
        return;
      }
      if (action.type === "hide-link-hints") {
        clearLinkHints();
        return;
      }
      if (action.type === "activate-link-hint") {
        const hint = session.hints[action.index];
        clearLinkHints();
        if (hint && hint.link.isConnected && hint.link.ownerDocument === document && hint.link.getAttribute("href") === hint.href) {
          hint.link.click();
        }
      }
    }, runScroll = function(action, input) {
      const line = Math.max(1, Number.parseFloat(getComputedStyle(document.body).lineHeight) || 24);
      if (action.amount === "top") {
        session.scroller.to({ x: window.scrollX, y: 0 });
        return;
      }
      if (action.amount === "bottom") {
        session.scroller.to({ x: window.scrollX, y: document.documentElement.scrollHeight });
        return;
      }
      const amount = action.amount === "half" ? Math.max(1, window.innerHeight * (prefs.pagePercent||50) / 100)
        : (action.direction==='up'||action.direction==='down')&&prefs.scrollStep||line;
      const distance = amount * action.count;
      const delta = action.direction === "right" ? { x: distance, y: 0 } : action.direction === "left" ? { x: -distance, y: 0 } : action.direction === "down" ? { x: 0, y: distance } : { x: 0, y: -distance };
      session.scroller.by(delta, input);
    }, handleKeyDown = function(event) {
      readPreferences();
      const target = event.target;
      const editable = target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      // VS Code resolves Ctrl+W as a chord. Let the next key bubble to
      // the host instead of interpreting h/j/k/l and arrows as scrolling.
      if (session.windowChord && !["Control", "Shift", "Alt", "Meta"].includes(event.key)) {
        const pending = performance.now() < session.windowChord;
        session.windowChord = 0;
        if (pending && !editable && !event.isComposing) {
          event.preventDefault();
          return;
        }
      }
      if (event.ctrlKey && event.key === "w" && !event.altKey && !event.metaKey &&
          !event.shiftKey && !event.isComposing && !editable &&
          (document.getElementById("vscode-markdown-preview-data") || document.querySelector("article.markdown-body"))) {
        session.windowChord = performance.now() + 5000;
        session.scroller.stop();
        session.state = resetPendingInput(session.state);
        clearPendingTimer();
        event.preventDefault();
        return;
      }
      // The host resolves Space-prefixed chords. Suppress the browser page jump
      // without stopping propagation, only in the native Markdown preview.
      if (event.key === " " && session.state.mode === "navigation" &&
          !editable && !event.isComposing && event.keyCode !== 229 &&
          !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey &&
          document.getElementById("vscode-markdown-preview-data") &&
          !target.closest?.("button,summary,[role=button]")) {
        event.preventDefault();
      }
      const result = transition(session.state, { type: "key", input: {
        key: session.state.mode==='navigation'?navigationKey(event.key):event.key,
        ctrl: event.ctrlKey,
        meta: event.metaKey,
        alt: event.altKey,
        composing: event.isComposing || event.keyCode === 229,
        editable,
        repeat: event.repeat,
        hintCodes: session.state.mode === "linkHints" ? session.hints.map((hint) => hint.code) : []
      } });
      session.state = result.state;
      applyTimerEffects(result.effects);
      render();
      if (result.consumed && result.action?.type !== "scroll") session.scroller.stop();
      run(result.action, { key: event.key, repeat: event.repeat });
      if (result.consumed) {
        event.preventDefault();
        event.stopPropagation();
      }
    }, handleKeyUp = function(event) {
      session.scroller.release(event.key);
    }, stopScroll = function() {
      session.scroller.stop();
    }, handleBlur = function() {
      session.windowChord = 0;
      session.scroller.stop();
      session.state = resetPendingInput(session.state);
      if (session.state.mode === "find") {
        session.state = { mode: "navigation", pending: { kind: "none" }, lastQuery: session.state.lastQuery };
        clearSearchHighlights();
      } else if (session.state.mode === "linkHints") {
        session.state = { mode: "navigation", pending: { kind: "none" }, lastQuery: session.state.lastQuery };
        clearLinkHints();
      }
      clearPendingTimer();
      render();
    }, applyTimerEffects = function(effects) {
      for (const effect of effects) {
        clearPendingTimer();
        if (effect.type === "start-pending-timeout") {
          session.pendingTimer = window.setTimeout(() => {
            const result = transition(session.state, { type: "timeout" });
            session.state = result.state;
            applyTimerEffects(result.effects);
            render();
          }, prefs.sequenceTimeout||750);
        }
      }
    }, clearPendingTimer = function() {
      if (session.pendingTimer !== void 0) window.clearTimeout(session.pendingTimer);
      session.pendingTimer = void 0;
    }, collectTextRanges = function(query) {
      const body = document.querySelector(".markdown-body");
      if (!body || !query) return [];
      const foldedQuery = query.toLowerCase();
      const ranges = [];
      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
        acceptNode(node2) {
          const parent = node2.parentElement;
          return parent?.closest("script,style,noscript,#vim-keys-markdown-preview-panel,[data-vim-keys-hint]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        }
      });
      let node = walker.nextNode();
      while (node) {
        const value = node.textContent ?? "";
        const foldedValue = value.toLowerCase();
        if (foldedValue.length === value.length && foldedQuery.length === query.length) {
          let offset = 0;
          let match = foldedValue.indexOf(foldedQuery, offset);
          while (match >= 0) {
            const range = document.createRange();
            range.setStart(node, match);
            range.setEnd(node, match + query.length);
            ranges.push(range);
            if (ranges.length >= maxFindMatches) break;
            offset = match + Math.max(1, query.length);
            match = foldedValue.indexOf(foldedQuery, offset);
          }
        }
        if (ranges.length >= maxFindMatches) break;
        node = walker.nextNode();
      }
      return ranges;
    }, showFindPreview = function(query) {
      session.draftRanges = collectTextRanges(query);
      applySearchHighlights(session.draftRanges, -1);
    }, applySearchHighlights = function(ranges, activeIndex) {
      const registry = window.CSS?.highlights;
      const HighlightType = window.Highlight;
      if (!registry || !HighlightType) return;
      registry.delete("vim-keys-markdown-preview-find");
      registry.delete("vim-keys-markdown-preview-find-active");
      if (ranges.length > 0) {
        registry.set("vim-keys-markdown-preview-find", new HighlightType(...ranges));
        if (activeIndex >= 0) {
          registry.set("vim-keys-markdown-preview-find-active", new HighlightType(ranges[activeIndex]));
        }
      }
    }, clearSearchHighlights = function() {
      session.searchRanges = [];
      session.draftRanges = [];
      session.searchIndex = -1;
      const registry = window.CSS?.highlights;
      registry?.delete("vim-keys-markdown-preview-find");
      registry?.delete("vim-keys-markdown-preview-find-active");
    }, scrollToSearchIndex = function() {
      const range = session.searchRanges[session.searchIndex];
      if (!range) return;
      const rect = range.getBoundingClientRect();
      session.scroller.to({ x: window.scrollX, y: window.scrollY + rect.top - window.innerHeight / 2 });
      applySearchHighlights(session.searchRanges, session.searchIndex);
    }, stepSearch = function(direction) {
      const total = session.searchRanges.length;
      if (total === 0) {
        session.scroller.stop();
        return;
      }
      session.searchIndex = (session.searchIndex + (direction === "next" ? 1 : -1) + total) % total;
      scrollToSearchIndex();
    }, createLinkHints = function() {
      clearLinkHints();
      const links = Array.from(document.querySelectorAll("a[href]")).filter((element) => element instanceof HTMLAnchorElement && element.getClientRects().length > 0 && getComputedStyle(element).visibility === "visible" && element.closest("#vim-keys-markdown-preview-panel,[data-vim-keys-hint]") === null).slice(0, hintAlphabet.length ** 3);
      const codes = makeHintCodes(links.length);
      for (let index = 0; index < links.length; index += 1) {
        const link = links[index];
        const href = link.getAttribute("href");
        if (href === null) continue;
        const rect = link.getClientRects()[0];
        const label = document.createElement("span");
        label.dataset.vimKeysHint = "true";
        label.textContent = codes[index];
        label.style.cssText = `position:absolute;z-index:2147483646;left:${rect.left + window.scrollX}px;top:${rect.top + window.scrollY}px;padding:1px 4px;color:#111;background:#ffdf5d;border:1px solid #9a7410;border-radius:3px;font:12px/1.2 sans-serif;font-weight:bold`;
        document.body.append(label);
        session.hints.push({ link, href, code: codes[index], label });
      }
      filterLinkHints("");
    }, makeHintCodes = function(count) {
      let length = 1;
      while (hintAlphabet.length ** length < count) length += 1;
      const codes = [];
      for (let index = 0; index < count; index += 1) {
        let value = index;
        let code = "";
        for (let position = 0; position < length; position += 1) {
          code = hintAlphabet[value % hintAlphabet.length] + code;
          value = Math.floor(value / hintAlphabet.length);
        }
        codes.push(code);
      }
      return codes;
    }, filterLinkHints = function(filter) {
      for (const hint of session.hints) hint.label.hidden = !hint.code.startsWith(filter);
    }, clearLinkHints = function() {
      for (const hint of session.hints) hint.label.remove();
      session.hints = [];
    }, handleMutations = function(records) {
      let contentChanged = false;
      let linksChanged = false;
      for (const record of records) {
        if (session.state.mode === "linkHints" && affectsLinkHints(record)) linksChanged = true;
        if (record.target instanceof Element && record.target.closest(".markdown-body")) contentChanged = true;
        for (const node of [...record.addedNodes, ...record.removedNodes]) {
          if (node instanceof Element && (node.matches(".markdown-body") || node.querySelector(".markdown-body"))) {
            contentChanged = true;
            break;
          }
        }
        if (contentChanged && linksChanged) break;
      }
      if (linksChanged) {
        const lastQuery2 = session.state.lastQuery;
        session.state = { mode: "navigation", pending: { kind: "none" }, lastQuery: lastQuery2 };
        clearLinkHints();
        render();
      }
      if (!contentChanged) return;
      session.scroller.stop();
      if (!document.querySelector(".markdown-body")) {
        dispose();
        return;
      }
      const lastQuery = session.state.lastQuery;
      session.state = session.state.mode === "disabled" ? { mode: "disabled", lastQuery } : { mode: "navigation", pending: { kind: "none" }, lastQuery };
      clearPendingTimer();
      clearSearchHighlights();
      clearLinkHints();
      render();
    }, affectsLinkHints = function(record) {
      const ownUi = "#vim-keys-markdown-preview-panel,[data-vim-keys-hint]";
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      if (target?.closest(ownUi)) return false;
      if (record.type === "attributes") return record.target instanceof HTMLAnchorElement;
      if (record.type === "characterData") return target?.closest("a[href]") instanceof HTMLAnchorElement;
      return [...record.addedNodes, ...record.removedNodes].some(containsHintableLink);
    }, containsHintableLink = function(node) {
      const ownUi = "#vim-keys-markdown-preview-panel,[data-vim-keys-hint]";
      if (!(node instanceof Element) || node.closest(ownUi)) return false;
      if (node instanceof HTMLAnchorElement && node.hasAttribute("href")) return true;
      return Array.from(node.querySelectorAll("a[href]")).some((element) => element instanceof HTMLAnchorElement && element.closest(ownUi) === null);
    }, dispose = function() {
      document.removeEventListener("keydown", session.onKeyDown, true);
      document.removeEventListener("keyup", handleKeyUp, true);
      document.removeEventListener("wheel", stopScroll, true);
      document.removeEventListener("pointerdown", stopScroll, true);
      window.removeEventListener("blur", session.onBlur);
      session.observer.disconnect();
      session.scroller.stop();
      clearPendingTimer();
      clearSearchHighlights();
      clearLinkHints();
      session.highlightStyle.remove();
      session.panel.remove();
      delete sessionWindow[sessionKey];
    };
    render2 = render, run2 = run, runScroll2 = runScroll, handleKeyDown2 = handleKeyDown, handleKeyUp2 = handleKeyUp, stopScroll2 = stopScroll, handleBlur2 = handleBlur, applyTimerEffects2 = applyTimerEffects, clearPendingTimer2 = clearPendingTimer, collectTextRanges2 = collectTextRanges, showFindPreview2 = showFindPreview, applySearchHighlights2 = applySearchHighlights, clearSearchHighlights2 = clearSearchHighlights, scrollToSearchIndex2 = scrollToSearchIndex, stepSearch2 = stepSearch, createLinkHints2 = createLinkHints, makeHintCodes2 = makeHintCodes, filterLinkHints2 = filterLinkHints, clearLinkHints2 = clearLinkHints, handleMutations2 = handleMutations, affectsLinkHints2 = affectsLinkHints, containsHintableLink2 = containsHintableLink, dispose2 = dispose;
    const panel = document.createElement("div");
    panel.id = "vim-keys-markdown-preview-panel";
    panel.hidden = true;
    panel.setAttribute("role", "status");
    panel.style.cssText = "position:fixed;z-index:2147483647;right:16px;top:16px;max-width:32rem;padding:10px 14px;color:var(--vscode-editor-foreground,#fff);background:var(--vscode-editor-background,#222);border:1px solid var(--vscode-focusBorder,#888);font:13px/1.5 sans-serif;white-space:pre-wrap";
    document.body.append(panel);
    const highlightStyle = document.createElement("style");
    highlightStyle.textContent = "::highlight(vim-keys-markdown-preview-find){background-color:rgba(255,210,0,.45);color:inherit}::highlight(vim-keys-markdown-preview-find-active){background-color:rgba(255,130,0,.75);color:inherit}";
    document.head.append(highlightStyle);
    const session = {
      state: { mode: "navigation", pending: { kind: "none" }, lastQuery: "" },
      scroller: new PreviewScroller(),
      panel,
      observer: new MutationObserver(handleMutations),
      pendingTimer: void 0,
      hints: [],
      searchRanges: [],
      draftRanges: [],
      searchIndex: -1,
      highlightStyle,
      onKeyDown: handleKeyDown,
      onBlur: handleBlur
    };
    document.addEventListener("keydown", session.onKeyDown, true);
    document.addEventListener("keyup", handleKeyUp, true);
    document.addEventListener("wheel", stopScroll, true);
    document.addEventListener("pointerdown", stopScroll, true);
    window.addEventListener("blur", session.onBlur);
    session.observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["href"]
    });
    sessionWindow[sessionKey] = session;
    render();
  }
  var render2;
  var run2;
  var runScroll2;
  var handleKeyDown2;
  var handleKeyUp2;
  var stopScroll2;
  var handleBlur2;
  var applyTimerEffects2;
  var clearPendingTimer2;
  var collectTextRanges2;
  var showFindPreview2;
  var applySearchHighlights2;
  var clearSearchHighlights2;
  var scrollToSearchIndex2;
  var stepSearch2;
  var createLinkHints2;
  var makeHintCodes2;
  var filterLinkHints2;
  var clearLinkHints2;
  var handleMutations2;
  var affectsLinkHints2;
  var containsHintableLink2;
  var dispose2;
})();
