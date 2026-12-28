'use strict';
const { viText } = require('../../localization');
const { threadIndex } = require('../../projects');
const { agents } = require('../../acp');

function createHistory({
  state,
  client,
  directory,
  remoteIndex,
  settings,
  projectDir,
  sessions,
  title,
  post
}) {
  let catalog,
    drawerIndex,
    drawerOffline = false;
  const projectIndexNow = () =>
    directory.index(
      state.current,
      remoteIndex(),
      settings().get('preferWorkspace', true) ? projectDir() : null
    );
  async function getProjects() {
    // A stalled app server must not block the other agents.
    await bounded(directory.refresh()).catch(() => {});
    return projectIndexNow();
  }
  function bounded(promise) {
    let timer;
    const limit = new Promise((_, reject) => {
      timer = setTimeout(() => reject(Error(viText('Codex is not responding.'))), 2500);
    });
    return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
  }
  const choices = new Map(),
    recent = new Map();
  let historyRequest = 0,
    recentRequest = 0;
  function describe(t, s, index, groups) {
    const id = s?.key || t.id;
    index.set(id, { t, s });
    const provider = s?.remote || (t.remote && t.provider);
    const agent = provider ? agents[provider]?.name : 'Codex';
    const name = s?.label || title(t);
    return {
      id,
      threadId: t.id,
      agent,
      name: provider && name.startsWith(agent + ' · ') ? name.slice(agent.length + 3) : name,
      cwd: t.cwd,
      active: s === state.current,
      project: groups?.match(t),
      busy: !!s?.pending || !!s?.externalBusy || t.status?.type === 'active',
      updated: t.updatedAt || s?.updated
    };
  }
  async function history(m, latePage) {
    const home = !!m.recent,
      quick = !home && m.quick === true,
      index = home ? recent : choices;
    const session = state.current;
    const prefer = home && settings().get('preferWorkspace', true) && !!session?.cwd;
    const request = home ? ++recentRequest : m.cursor ? historyRequest : ++historyRequest;
    const query = home
      ? ''
      : String(m.query || '')
          .trim()
          .slice(0, 200);
    const data = { type: home ? 'recent' : 'history', query, key: m.key, request: m.request };
    try {
      const byId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(query);
      // Fetch only index metadata once per switcher, then filter locally as the user types.
      const listing = latePage
        ? Promise.resolve(latePage)
        : quick
          ? threadIndex(client).select(() => true, 0, Infinity)
          : byId
            ? client.read(query).then((t) => ({ data: [t] }))
            : client.list(m.cursor || undefined, query || undefined);
      const [page, groups] = await Promise.all([
        bounded(listing).catch((e) => {
          if (m.cursor) throw e;
          data.warning = viText('Codex unavailable. Showing local chats and other agents only.');
          // A slow result is still useful unless the view or query has changed.
          listing
            .then((page) => {
              if (
                !state.closed &&
                session === state.current &&
                request === (home ? recentRequest : historyRequest)
              )
                return history(m, page);
            })
            .catch(() => {});
          return { data: [] };
        }),
        home && !prefer ? null : !home && m.cursor && catalog ? catalog : getProjects()
      ]);
      const target = prefer && groups.match(session);
      if (prefer && !data.warning) {
        // A project may have no entries in the global page. Don't open a writer
        // or load any turn contents to populate the home screen.
        const local = await bounded(
          threadIndex(client).select(
            (t) => (target ? groups.match(t) === target : t.cwd === session.cwd),
            0,
            3
          )
        ).catch(() => null);
        if (local) page.data = [...local.data, ...page.data];
      }
      if (request !== (home ? recentRequest : historyRequest)) return;
      if (home && session !== state.current) return;
      if (!home) {
        catalog = groups;
        if (!m.cursor) {
          drawerIndex = threadIndex(client);
          drawerOffline = !!data.warning;
        }
      }
      if (!m.cursor) index.clear();
      const rows = [];
      function add(t, s) {
        if (quick && s === session) return;
        if (!index.has(s?.key || t.id)) rows.push(describe(t, s, index, groups));
      }
      if (!m.cursor)
        for (const s of sessions.values()) {
          const draft = s.draft || s.files.length || s.followups.items.length;
          if (
            (draft || s.pending || s.externalBusy || ((s === state.current || data.warning) && s.id)) &&
            (!home || s !== state.current) &&
            (!query || [s.label, s.cwd, s.agentName].join(' ').toLowerCase().includes(query.toLowerCase()))
          )
            add(s, s);
        }
      const loaded = new Map([...sessions.values()].filter((s) => s.id).map((s) => [s.id, s]));
      const external = !m.cursor
        ? remoteIndex()
            .filter(
              (t) => !query || [t.name, t.id, t.cwd].join(' ').toLowerCase().includes(query.toLowerCase())
            )
            .map((t) => ({ ...t, remote: true }))
        : [];
      const combined = external.length
        ? [...page.data, ...external].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
        : page.data;
      for (const t of combined) add(t, loaded.get(t.id));
      if (quick) {
        const rank = (r) => {
          const i = state.visits.indexOf(r.threadId || r.id);
          return i < 0 ? state.visits.length : i;
        };
        rows.sort((a, b) => rank(a) - rank(b));
      }
      if (prefer) {
        const score = (r) => ((target ? r.project === target : r.cwd === session.cwd) ? 0 : r.busy ? 1 : 2);
        rows.sort((a, b) => score(a) - score(b));
      }
      post({
        ...data,
        rows: home ? rows.slice(0, 3) : rows,
        count: rows.length,
        cursor: page.nextCursor,
        append: !!m.cursor,
        projects: home ? undefined : groups?.items,
        expandRoot: m.expandRoot,
        expandId: m.expandRoot && groups?.match({ cwd: m.expandRoot }),
        preview: settings().get('projectPreviewCount', 3)
      });
    } catch (e) {
      if (request === (home ? recentRequest : historyRequest) && (!home || session === state.current))
        post({ ...data, error: e.message });
    }
  }
  async function projectRows(m) {
    const p = catalog?.byId.get(m.id),
      generation = historyRequest;
    if (!p) return;
    const reply = { type: 'projectRows', id: m.id, request: m.request };
    try {
      const offset = m.cursors?.[0] ?? 0;
      if (!Number.isSafeInteger(offset) || offset < 0) return;
      const groups = catalog;
      const external =
        offset === 0
          ? remoteIndex()
              .filter((t) => groups.match(t) === p.id)
              .map((t) => ({ ...t, remote: true }))
          : [];
      const page = drawerOffline
        ? { data: [], next: null }
        : await bounded(drawerIndex.select((t) => groups.match(t) === p.id, offset)).catch((e) => {
            if (!external.length) throw e;
            return { data: [], next: null };
          });
      if (generation !== historyRequest) return;
      const loaded = new Map([...sessions.values()].filter((s) => s.id).map((s) => [s.id, s]));
      const rows = [...page.data, ...external].map((t) => describe(t, loaded.get(t.id), choices, groups));
      post({ ...reply, rows, cursors: [page.next] });
    } catch (e) {
      post({ ...reply, error: e.message });
    }
  }
  return { history, projectRows, choices, recent, project: (id) => catalog?.byId.get(id) };
}
module.exports = { createHistory };
