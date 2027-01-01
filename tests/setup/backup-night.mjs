// One day's backup as the server's timer runs it: six short runs. The Cloudflare storage is a stand-in in memory.
import { backupFile, timerBackup } from "../../push-worker/src/backup.js";

export function storage() {
  const m = new Map();
  return {
    m,
    puts: 0,
    async put(k, v, o = {}) {
      this.puts++;
      m.set(k, { v, metadata: o.metadata });
    },
    get: async (k, type) => (!m.has(k) ? null : type === "stream" ? new Response(m.get(k).v).body : m.get(k).v),
    list: async ({ prefix = "", limit = 1000, cursor = 0 }) => {
      const all = [...m.keys()].filter((k) => k.startsWith(prefix)).sort();
      const keys = all.slice(cursor, cursor + limit).map((name) => ({ name, metadata: m.get(name).metadata }));
      return cursor + limit < all.length ? { keys, list_complete: false, cursor: cursor + limit } : { keys, list_complete: true };
    },
    delete: async (k) => void m.delete(k),
  };
}
export const newEnv = (more) => ({ PROJECT_ID: "kadai-veedhi", SUBS: storage(), ...more });

/** Calls fn while counting the requests to Firestore and which collections they asked for. answer(id, body) may reply instead of the database. */
export async function watch(fn, answer) {
  const real = globalThis.fetch;
  const seen = { requests: 0, ids: [], pages: [] };
  globalThis.fetch = async (url, o = {}) => {
    seen.requests++;
    const q = /runQuery/.test(String(url)) ? JSON.parse(o.body).structuredQuery : null;
    if (q) {
      seen.ids.push(q.from[0].collectionId);
      seen.pages.push(q.limit);
    }
    return (await answer?.(q?.from[0].collectionId || "", q)) || real(url, o);
  };
  try {
    seen.result = await fn();
  } finally {
    globalThis.fetch = real;
  }
  return seen;
}
export const markOf = async (env, day) => JSON.parse((await env.SUBS.get(`bkday:${day}`)) || "null");
export async function fileOf(env, day) {
  const { readable, write } = await backupFile(env, day);
  const [text] = await Promise.all([new Response(readable).text(), write()]);
  return JSON.parse(text);
}

/** The six timer runs of one day, starting at 11:30 AM. sent = the warnings that went to the Super Admin. */
export async function night(t, start, { env = newEnv(), answer, runsWanted = 6, phones = 1 } = {}) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ["Date"], now: start });
  const day = new Date(start + 330 * 60000).toISOString().slice(0, 10);
  const runs = [];
  const sent = [];
  const send = async (to, message) => (sent.push({ to, ...message }), phones);
  for (let i = 0; i < runsWanted; i++) {
    t.mock.timers.setTime(start + i * 600000);
    const r = await watch(() => timerBackup(env, "owner", send), answer);
    if (r.requests) runs.push(r);
  }
  const mark = await markOf(env, day);
  return { env, day, runs, sent, send, mark, saved: mark ? await fileOf(env, day) : {} };
}
