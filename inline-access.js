'use strict';

function inlineAccess(config) {
  return config.get('inlineAccess', 'read') === 'full' ? 'full' : 'read';
}

// Never reuse the sidebar's approval or authorize a replaced editor session.
async function authorizeInline(session, current, confirm) {
  if (!current()) return false;
  if (session.access === 'read') return true;
  if (session.access !== 'full') return false;
  const { provider, source, access } = session;
  const allowed = await confirm(provider, source.cwd);
  return allowed === true && current() && session.provider === provider &&
    session.source === source && session.access === access;
}

module.exports = { inlineAccess, authorizeInline };
