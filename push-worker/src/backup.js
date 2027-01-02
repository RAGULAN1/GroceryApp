// Daily backup of every Firestore collection into Workers KV (COMMON_APP_PLAN.md step 0.4).
//  - six short runs, 11:30 AM - 12:20 PM India: just before Firestore's free reads reset, so the shops keep theirs
//  - each run makes at most 25 requests (free plan: 50) and continues where the last one stopped
//  - a day is "complete" only when every collection is saved; if not, the Super Admin is told
// Keys:  bkday:<day>                       one record per day: status, counts, what is missing, which copy (set)
//        bkp:<day>:<set>:<collection>:<n>  the saved pages (rows without the outer [ ])
//        bk:<day>:<collection>             backups from before this step (still listed, downloaded and removed after 14 days)
//        bkrun:<day> the timer's place · bkreads:<reset day>:<set> reads used · bkstop:<reset day> limit reached · bktold:<day> warned
import { fs, istNow, ymd } from "./firestore.js";

export const READ_LIMIT = 20000; // of Firestore's free 50,000 a day; the rest is for the live app
export const READ_WARN = 15000;
const RUN_REQUESTS = 25;
const PAGE = 300; // small, because a free run has little computer time
const PHOTO_PAGE = 20;
const PART_BYTES = 24 * 1024 * 1024; // KV takes 25 MB
const KEEP_DAYS = 14;
const KEEP_HEAVY = 2;
const TRIES = 3; // "Back up now" gives up on a collection after this; the timer tries until its last run
const SHORT = { expirationTtl: 3 * 86400 };

// Photos are big: copied once a week (Sunday), in their own runs, and only the last 2 copies kept.
const HEAVY = new Set(["productImages", "comboImages", "images", "deliveryProofs"]);
// Saved first, in case the backup has to stop early.
const FIRST = ["orders", "bills", "creditBook", "creditEntries", "credit", "entries", "users", "shops", "products", "adminProducts"];
// sub-collections (under shops, users, credit ...) - read with one "collection group" question each
const SUB = ["products", "bills", "meta", "images", "entries", "lists", "codes", "coupons", "combos",
  // each shop's own books (shops/<id>/...)
  "expenses", "stockIns", "stockOuts", "creditBook", "creditEntries", "suppliers", "supplierDues", "purchaseOrders", "workers", "attendance", "priceLog", "counterPoints", "counterPointEntries", "gstLog"];

/** The Firestore day a time belongs to: it starts at midnight Pacific time (1:30 PM India in winter, 12:30 PM in summer). */
export const resetDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

const readJson = async (env, key) => JSON.parse((await env.SUBS.get(key)) || "null");
async function listKeys(env, prefix) {
  const out = [];
  let cursor;
  do {
    const r = await env.SUBS.list({ prefix, ...(cursor ? { cursor } : {}) });
    out.push(...r.keys);
    cursor = r.list_complete === false ? r.cursor : null;
  } while (cursor);
  return out;
}
/** A backup that can be trusted. Those from before this step have no status. */
const isGood = (mark) => !!mark && (!mark.status || mark.status === "complete");
/** Reads used since the last reset by backups (not by the app: the server cannot see those). */
const readsUsed = async (env, exceptSet) => (await listKeys(env, `bkreads:${resetDay()}:`)).filter((k) => !exceptSet || !k.name.endsWith(`:${exceptSet}`)).reduce((s, k) => s + (Number(k.metadata?.n) || 0), 0);

/** The answer as text, or null when it is over max bytes (then it is not read to the end). */
async function readCapped(res, max) {
  const chunks = [];
  let size = 0;
  const r = res.body.getReader();
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await r.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  return { text: await new Blob(chunks).text(), size };
}

const newState = () => ({ day: ymd(istNow()), set: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, photos: istNow().getUTCDay() === 0, todo: null, done: {}, window: resetDay(), reads: 0, allReads: 0, size: 0, tries: 0, stopped: "", error: "", finished: false });

// A collection can have any name without "/" (the live database has one with quote marks in it).
const idOk = (id) => typeof id === "string" && id.length > 0 && !id.includes("/");

/** "Back up now": the page carries the place reached, so check that it is one of ours. */
function checkState(s) {
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(s.day) && /^[a-z0-9]{4,20}$/.test(s.set) && (s.todo === null || (Array.isArray(s.todo) && s.todo.every((i) => idOk(i?.id)))) && Object.keys(s.done || {}).every(idOk) && s.reads >= 0;
  if (!ok) throw Object.assign(new Error("Wrong backup place. Please start again."), { status: 400 });
  return s;
}

/**
 * One short run. state = null to start, else what the last run returned; continue until state.finished.
 * last: this is the final chance (the timer's sixth run) - close the day with what there is.
 */
export async function backupStep(env, token, state, { max = RUN_REQUESTS, last = false, timer = false } = {}) {
  const s = state ? checkState(state) : newState();
  if (s.finished) return s;
  if (s.window !== resetDay()) Object.assign(s, { window: resetDay(), reads: 0 });
  const others = await readsUsed(env, s.set);
  const stopKey = `bkstop:${s.window}`;
  if (await env.SUBS.get(stopKey)) s.stopped = "limit";
  let used = 0;
  /** Returns true when Firestore's own limit is reached. */
  const limitReached = async (e) => {
    if (e.status !== 429) return false;
    s.stopped = "limit";
    await env.SUBS.put(stopKey, "1", SHORT);
    return true;
  };

  if (!s.stopped && !s.todo) {
    used++;
    try {
      const roots = (await (await fs(env, token, ":listCollectionIds", { pageSize: 100 })).json()).collectionIds || [];
      const rank = (id) => (HEAVY.has(id) ? 99 : FIRST.includes(id) ? FIRST.indexOf(id) : 50);
      s.todo = [...new Set([...roots, ...SUB])].filter((id) => s.photos || !HEAVY.has(id)).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).map((id) => ({ id, n: 0, part: 0, at: "", limit: HEAVY.has(id) ? PHOTO_PAGE : PAGE, tries: 0 }));
    } catch (e) {
      s.tries++;
      s.error = e.message;
      await limitReached(e);
    }
  }

  // data first (a failed one once more), then photos in their own run, then what keeps failing
  const todo = s.todo || [];
  const data = todo.filter((i) => !HEAVY.has(i.id));
  const photos = todo.filter((i) => HEAVY.has(i.id));
  const fresh = (list) => list.some((i) => i.tries < 2);
  const queue = fresh(data) ? data : fresh(photos) ? photos : data.length ? data : photos;
  for (const item of [...queue]) {
    while (!s.stopped && used < max) {
      if (others + s.reads + item.limit > READ_LIMIT) {
        s.stopped = "reads";
        break;
      }
      used++;
      try {
        const res = await fs(env, token, ":runQuery", {
          structuredQuery: {
            from: [{ collectionId: item.id, allDescendants: true }],
            orderBy: [{ field: { fieldPath: "__name__" } }],
            limit: item.limit,
            ...(item.at ? { startAt: { values: [{ referenceValue: item.at }], before: false } } : {}),
          },
        });
        const page = await readCapped(res, Number(env.BACKUP_PART_BYTES) || PART_BYTES);
        if (!page) {
          addReads(s, item.limit);
          if (item.limit === 1) throw new Error("one record is too large");
          item.limit = Math.ceil(item.limit / 2);
          continue;
        }
        // (the records are counted without opening them: that would need too much computer time)
        const found = [...page.text.matchAll(/"document":\s*\{\s*"name":\s*("(?:[^"\\]|\\.)+")/g)];
        addReads(s, Math.max(1, found.length));
        if (found.length) {
          await env.SUBS.put(`bkp:${s.day}:${s.set}:${encodeURIComponent(item.id)}:${String(item.part).padStart(4, "0")}`, page.text.trim().slice(1, -1), { metadata: { size: page.size } });
          item.part++;
          item.n += found.length;
          item.at = JSON.parse(found.at(-1)[1]);
          s.size += page.size;
        }
        if (found.length < item.limit) {
          s.done[item.id] = item.n;
          s.todo = s.todo.filter((x) => x !== item);
          break;
        }
      } catch (e) {
        item.tries++;
        item.error = String(e.message).slice(0, 200);
        await limitReached(e);
        break;
      }
    }
    if (s.stopped || used >= max) break;
  }

  s.total = Object.keys(s.done).length + (s.todo || []).length;
  s.left = (s.todo || []).length;
  if (s.allReads) await env.SUBS.put(`bkreads:${s.window}:${s.set}`, "", { ...SHORT, metadata: { n: s.reads } });
  const giveUp = !timer && (s.todo ? s.todo.every((i) => i.tries >= TRIES) : s.tries >= TRIES);
  if ((s.todo && !s.todo.length) || s.stopped || last || giveUp) await finish(env, s);
  return s;
}

function addReads(s, n) {
  s.reads += n;
  s.allReads += n;
}

/** Closes the day: what is saved, what is missing. A complete backup is never replaced by a worse one. */
async function finish(env, s) {
  const left = s.todo || [];
  const counts = { ...s.done, ...Object.fromEntries(left.filter((i) => i.n).map((i) => [i.id, i.n])) };
  s.finished = true;
  s.mark = {
    day: s.day, at: new Date().toISOString(), set: s.set, photos: s.photos,
    status: s.todo && !left.length ? "complete" : "partial",
    collections: Object.keys(counts), counts, size: s.size, reads: s.allReads,
    missing: s.todo ? left.map((i) => i.id) : ["everything"],
    stopped: s.stopped, error: left.find((i) => i.error)?.error || s.error,
  };
  const key = `bkday:${s.day}`;
  const old = await readJson(env, key);
  const better = !old || s.mark.status === "complete" || (!isGood(old) && s.mark.collections.length >= (old.collections || []).length);
  if (better) await env.SUBS.put(key, JSON.stringify(s.mark));
  await tidy(env, s, better, old?.set).catch((e) => console.log("backup tidy", e.message));
}

/** Keeps the last 14 days (photos: the last 2 copies), and always the last good backup. */
async function tidy(env, s, kept, oldSet) {
  const marks = new Map();
  for (const k of await listKeys(env, "bkday:")) {
    const m = await readJson(env, k.name);
    if (!m) return; // the storage is not up to date yet: remove nothing, the next backup does it
    marks.set(k.name.slice(6), m);
  }
  if (kept) marks.set(s.day, s.mark);
  const days = [...marks.keys()].sort().reverse();
  const lastGood = days.find((d) => isGood(marks.get(d)));
  const keep = new Set([...days.slice(0, KEEP_DAYS), lastGood]);
  const photoDays = days.filter((d) => isGood(marks.get(d)) && marks.get(d).collections?.some((id) => HEAVY.has(id)));
  const photosFrom = photoDays[KEEP_HEAVY - 1] || "";
  const yesterday = ymd(new Date(istNow().getTime() - 86400000));
  const gone = [];
  for (const { name } of await listKeys(env, "bk")) {
    const [kind, day, set] = name.split(":");
    if (kind !== "bk" && kind !== "bkp") continue;
    const id = name.split(":")[kind === "bk" ? 2 : 3];
    const m = marks.get(day);
    // (another copy of today that has no record yet is still being made by the timer or by "Back up now": leave it)
    const replaced = m ? (kind === "bk" ? !!m.set : m.set !== set && (day < yesterday || set === s.set || set === oldSet)) : day < yesterday;
    if ((m && !keep.has(day)) || replaced || (HEAVY.has(id) && day < photosFrom)) gone.push(name);
  }
  for (const name of gone.slice(0, 300)) await env.SUBS.delete(name);
  if (gone.length <= 300) for (const d of days) if (!keep.has(d)) await env.SUBS.delete(`bkday:${d}`);
}

// ---------- the timer ----------

/** One of the six timer runs. */
export async function timerBackup(env, token, send) {
  const now = istNow();
  const day = ymd(now);
  const mark = await readJson(env, `bkday:${day}`);
  // (one made by hand early in the morning does not count: the next one would be more than a day later)
  if (isGood(mark) && new Date(mark.at).getTime() >= Date.parse(`${day}T05:00:00Z`)) return { skipped: "already complete" };
  const key = `bkrun:${day}`;
  const place = await readJson(env, key);
  if (place?.finished) return { skipped: "finished" };
  const last = now.getUTCHours() * 60 + now.getUTCMinutes() >= 12 * 60 + 20;
  const s = await backupStep(env, token, place, { last, timer: true });
  await env.SUBS.put(key, JSON.stringify(s), SHORT);
  if (s.finished && s.mark.status !== "complete") await warn(env, send, day, s.mark);
  return s;
}

/** 1 PM (the 30-minute timer): also notices a day when no backup ran at all. Needs no Google login. */
export async function checkBackup(env, send) {
  const now = istNow();
  if (now.getUTCHours() !== 13 || now.getUTCMinutes() >= 30) return;
  const day = ymd(now);
  const mark = await readJson(env, `bkday:${day}`);
  if (!isGood(mark)) await warn(env, send, day, mark, true);
}

const NAMES = { orders: "orders", bills: "bills", shops: "shops", users: "customers", creditBook: "credit books", creditEntries: "credit entries", products: "products" };
/** One message for each problem day. */
async function warn(env, send, day, mark, lastChance) {
  const key = `bktold:${day}`;
  if (await env.SUBS.get(key)) return;
  const what = (mark?.missing || []).slice(0, 4).map((id) => NAMES[id] || id).join(", ") + (mark?.missing?.length > 4 ? ` +${mark.missing.length - 4}` : "");
  const sent = await send("s:admin:", {
    title: "⚠️ Backup problem · காப்புப்பிரதி சிக்கல்",
    body: mark
      ? `Today's backup is not complete. Missing: ${what}. Open Admin → Server & backups.\nஇன்றைய காப்புப்பிரதி முழுமையடையவில்லை.`
      : "There is no backup today. Open Admin → Server & backups and tap Back up now.\nஇன்று காப்புப்பிரதி எடுக்கப்படவில்லை.",
    url: "/admin",
    tag: "backup-problem",
  }, 5);
  if (sent || lastChance) await env.SUBS.put(key, "1", SHORT);
}

// ---------- the owner's page ----------

/** The saved days and the free limits. */
export async function backupList(env) {
  const names = (await listKeys(env, "bkday:")).map((k) => k.name).sort().reverse();
  const backups = [];
  for (const k of names.slice(0, KEEP_DAYS + 2)) {
    const m = await readJson(env, k);
    if (m?.day) backups.push(m);
  }
  const parts = (await listKeys(env, "bk")).filter((k) => /^bkp?:/.test(k.name));
  const today = ymd(istNow());
  const known = backups.find((b) => b.counts && isGood(b));
  return {
    ok: true,
    backups,
    phones: (await env.SUBS.list({ prefix: "s:admin:", limit: 5 })).keys.filter((k) => k.metadata?.e).length,
    reads: await readsUsed(env),
    readLimit: READ_LIMIT,
    readWarn: READ_WARN,
    estimate: known ? Object.values(known.counts).reduce((s, n) => s + Math.max(1, n), 0) : null,
    storage: parts.reduce((s, k) => s + (Number(k.metadata?.size) || 0), 0),
    saves: parts.filter((k) => k.name.startsWith(`bkp:${today}:`)).length,
  };
}

/** One day's backup as one JSON file { "<collection>": [Firestore rows] } (streamed, not read). */
export async function backupFile(env, day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day || ""))) throw Object.assign(new Error("day needed"), { status: 400 });
  const mark = await readJson(env, `bkday:${day}`);
  const files = new Map((mark?.set ? mark.collections : []).map((id) => [id, []]));
  for (const { name } of await listKeys(env, mark?.set ? `bkp:${day}:${mark.set}:` : `bk:${day}:`)) {
    const id = mark?.set ? decodeURIComponent(name.split(":")[3]) : name.split(":").slice(2).join(":");
    files.set(id, [...(files.get(id) || []), name]);
  }
  if (!files.size) throw Object.assign(new Error("No backup for that day"), { status: 404 });
  const { readable, writable } = new TransformStream();
  const write = async () => {
    const w = writable.getWriter();
    const enc = new TextEncoder();
    await w.write(enc.encode(`{"backupDay":"${day}"${mark?.set ? `,\n"backupInfo":${JSON.stringify(mark)}` : ""}`));
    for (const [id, keys] of files) {
      await w.write(enc.encode(`,\n${JSON.stringify(id)}:${mark?.set ? "[" : ""}`));
      for (const [i, k] of keys.entries()) {
        if (i) await w.write(enc.encode(","));
        const stream = await env.SUBS.get(k, "stream");
        // a missing page must not give a file that looks whole
        if (!stream) return void (await w.abort(new Error(`${k} is missing`)));
        const r = stream.getReader();
        for (;;) {
          const { done, value } = await r.read();
          if (done) break;
          await w.write(value);
        }
      }
      if (mark?.set) await w.write(enc.encode("]"));
    }
    await w.write(enc.encode("}\n"));
    await w.close();
  };
  return { readable, write };
}
