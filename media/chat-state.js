'use strict';

// Positions are disposable UI state. Drafts and messages stay in the host.
function chatPositions(limit) {
  const cache = new Map();
  return {
    get(key) {
      return cache.get(key);
    },
    set(key, value) {
      cache.delete(key);
      cache.set(key, value);
      if (cache.size > limit) cache.delete(cache.keys().next().value);
    }
  };
}

// A full snapshot always supersedes a queued stream frame.
function streamFrames(render) {
  let frame, latest;
  return {
    push(message) {
      latest = message;
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        const message = latest;
        frame = latest = undefined;
        render(message);
      });
    },
    clear() {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = latest = undefined;
    }
  };
}
