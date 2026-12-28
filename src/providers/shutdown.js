'use strict';

// Released writers receive EOF first so the app server can commit history.
// Escalate only for the exact subprocess that failed to shut down.
const closing = new WeakSet();
function shutdown(child, grace = 0) {
  if (!child || closing.has(child)) return;
  closing.add(child);
  const alive = () => child.exitCode === null && !child.signalCode;
  let timer;
  child.once('close', () => clearTimeout(timer));
  try {
    if (child.stdin.writable) child.stdin.end();
  } catch {}
  function terminate() {
    if (!alive()) return;
    child.kill();
    timer = setTimeout(() => {
      if (alive()) child.kill('SIGKILL');
    }, 2000);
    timer.unref();
  }
  if (grace && alive()) {
    timer = setTimeout(terminate, grace);
    timer.unref();
  } else terminate();
}
module.exports = { shutdown };
