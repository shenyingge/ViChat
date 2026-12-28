'use strict';

// A request belongs to one pipe. Settle it exactly once, even when a timeout,
// a duplicate response and a process exit arrive in the same event loop turn.
class Requests {
  #serial = 0;
  #jobs = new Map();
  get size() {
    return this.#jobs.size;
  }
  send(method, write, timeout) {
    const id = ++this.#serial;
    return new Promise((resolve, reject) => {
      const timer = timeout
        ? setTimeout(() => {
            const job = this.take(id);
            if (job) job.reject(timeout());
          }, 45000)
        : null;
      this.#jobs.set(id, { method, resolve, reject, timer });
      try {
        write(id);
      } catch (error) {
        this.take(id)?.reject(error);
      }
    });
  }
  take(id) {
    const job = this.#jobs.get(id);
    if (job) {
      this.#jobs.delete(id);
      clearTimeout(job.timer);
    }
    return job;
  }
  failAll(error) {
    for (const id of this.#jobs.keys()) this.take(id).reject(error);
  }
}

// Keep protocol error codes and actionable text. Never append raw CLI stderr.
function diagnostic(value, limit) {
  return String(value)
    .replace(/\bBearer\s+[^\s,;]+/gi, 'Bearer [redacted]')
    .replace(
      /(\b(?:api[_-]?key|access[_-]?token|refresh[_-]?token|password|authorization|token)\b["']?\s*[:=]\s*["']?)[^\s"',;]+/gi,
      '$1[redacted]'
    )
    .replace(/\b(?:sk-|ghp_|github_pat_)[a-z0-9_-]{12,}/gi, '[redacted]')
    .slice(0, limit);
}
module.exports = { Requests, diagnostic };
