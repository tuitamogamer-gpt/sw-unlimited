'use strict';

// A room has exactly one authoritative revision, even with many HTTP workers.
// No client is allowed to provide a checkpoint or select its own revision.
function unavailable() {
  return Object.assign(new Error('Room storage unavailable.'), { status: 503, code: 'ROOM_STORE' });
}

function createMemoryRoomStore({ limit = 128 } = {}) {
  const rows = new Map();
  return {
    async read(code) {
      const row = rows.get(code);
      if (row && row.expiresAt <= Date.now()) rows.delete(code);
      return structuredClone(rows.get(code) || null);
    },
    async compareAndSwap(code, revision, room) {
      if (revision === null) {
        for (const [id, row] of rows) if (row.expiresAt <= Date.now()) rows.delete(id);
        if (rows.size >= limit) throw unavailable();
      }
      const current = rows.get(code);
      if ((current?.revision ?? null) !== revision || current?.expiresAt <= Date.now()) return false;
      if (room) rows.set(code, structuredClone(room));
      else rows.delete(code);
      return true;
    },
  };
}

function createSupabaseRoomStore({ url = process.env.SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY, fetcher = fetch } = {}) {
  const base = new URL(url);
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(base.hostname))
    || base.username || base.password || base.search || base.hash || base.pathname !== '/'
    || typeof key !== 'string' || key.length < 20) throw unavailable();

  async function rpc(name, input) {
    try {
      const response = await fetcher(new URL('/rest/v1/rpc/' + name, base), {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
        headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(input),
      });
      if (!response.ok) throw unavailable();
      return await response.json();
    } catch { throw unavailable(); }
  }
  return {
    async read(code) {
      const room = await rpc('swu_read_room', { p_code: code });
      if (room !== null && (!Number.isSafeInteger(room?.revision) || !Number.isSafeInteger(room.expiresAt)
        || typeof room.host !== 'string')) throw unavailable();
      return room;
    },
    async compareAndSwap(code, revision, room) {
      const committed = await rpc('swu_write_room', { p_code: code, p_revision: revision, p_room: room });
      if (typeof committed !== 'boolean') throw unavailable();
      return committed;
    },
  };
}

function environmentRoomStore() {
  // Never silently host independent copies of the same room on different workers.
  if (!process.env.VERCEL && !process.env.SWU_ROOM_STORE) return createMemoryRoomStore();
  if (process.env.SWU_ROOM_STORE && process.env.SWU_ROOM_STORE !== 'supabase') return null;
  if ((process.env.SWU_SESSION_SECRET || '').length < 32) return null;
  try { return createSupabaseRoomStore(); } catch { return null; }
}

module.exports = { createMemoryRoomStore, createSupabaseRoomStore, environmentRoomStore };
