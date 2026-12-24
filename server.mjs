// The world server for Loam Sweet Loam: shared Survival and Creative worlds, duels and free-for-all fights for up to 20 real people.
// It runs the same rules as the browser and has the last word on everything. See README.md for how to start it.
import http from 'node:http'; import crypto from 'node:crypto'; import { performance } from 'node:perf_hooks'; import { WebSocketServer } from 'ws';
import { Sim } from './core/sim.mjs'; import { Match, MAPS, KITS } from './core/match.mjs'; import { hashStr } from './core/util.mjs'; import { Store, openChunks, packChunks } from './store.mjs'; import { cleanName, tidyChat } from './words.mjs';

const env = process.env, num = (k, d, a, b) => Math.max(a, Math.min(b, Math.floor(Number(env[k]) || d)));
const PORT = Number(env.PORT ?? 8795), SECRET = env.WORLD_SERVER_SECRET || '', GUESTS = env.ALLOW_GUESTS === '1', ORIGINS = (env.ALLOWED_ORIGINS || '').split(',').map((x) => x.trim().replace(/\/+$/, '')).filter(Boolean), PROXY = env.TRUST_PROXY === '1';
const MAX_ROOMS = num('MAX_ROOMS', 12, 1, 200), MAX_PEOPLE = num('MAX_PEOPLE', 80, 2, 1000), MAX_WORLDS = num('MAX_WORLDS', 500, 1, 1000), PER_OWNER = num('WORLDS_PER_PLAYER', 5, 1, 50), PER_IP = num('CONNECTIONS_PER_ADDRESS', 8, 1, 500), SAVE_MS = num('SAVE_SECONDS', 45, 2, 600) * 1000, HOLD_MS = num('HOLD_SECONDS', 12, 1, 120) * 1000, EMPTY_MS = 15000;
if (SECRET && SECRET.length < 32) { console.error('WORLD_SERVER_SECRET must be at least 32 characters long.'); process.exit(1); }
if (!SECRET && !GUESTS) { console.error('Set WORLD_SERVER_SECRET (the same value as on the website), or ALLOW_GUESTS=1 to try it on your own computer.'); process.exit(1); }
const store = new Store(env), rooms = new Map(), people = new Map(), addresses = new Map(), stats = { ticks: 0, ms: 0, worst: 0, late: 0 }; let stopping = false;
const say = (c, ...m) => { if (c?.ws.readyState === 1) c.ws.send(JSON.stringify(m)); }, now = () => performance.now(), clamp = (v, a, b) => Math.max(a, Math.min(b, Math.floor(Number(v)) || 0));
class Oops extends Error {}
const newCode = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let c; do c = Array.from({ length: 6 }, () => A[crypto.randomInt(A.length)]).join(''); while (rooms.has(c) || store.index.has(c)); return c; };

// ---- who is who ----
/** A ticket comes from the website, which has already checked the account. It cannot be made or changed without the shared secret. */
function readTicket(t) {
  if (!SECRET || typeof t !== 'string' || t.length > 1200) return null; const [body, sig] = t.split('.'); if (!body || !/^[0-9a-f]{64}$/.test(sig || '')) return null;
  const want = crypto.createHmac('sha256', SECRET).update('loam-world-v1:' + body).digest(); if (!crypto.timingSafeEqual(want, Buffer.from(sig, 'hex'))) return null;
  try { const o = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); if (!(o.exp > Date.now()) || o.exp > Date.now() + 600000 || !/^[0-9a-f-]{36}$/i.test(o.sub)) return null; return { uid: 'u' + o.sub.toLowerCase(), name: cleanName(o.name, 'Player', 20), admin: o.admin === true }; } catch { return null; }
}
function hello(c, m) {
  if (c.uid) return; const o = m && typeof m === 'object' ? m : {}; let who = readTicket(o.ticket);
  if (!who && GUESTS && typeof o.guest === 'string' && /^[\w-]{8,64}$/.test(o.guest)) { const h = crypto.createHash('sha256').update('guest:' + o.guest).digest('hex'); who = { uid: 'g' + h.slice(0, 32), name: cleanName(o.name, 'Guest ' + (parseInt(h.slice(0, 6), 16) % 9000 + 1000), 20), admin: false }; }
  if (!who) { say(c, 'bye', 'Please sign in again to play online.'); return c.ws.close(); }
  const old = people.get(who.uid); if (old) { say(old, 'bye', 'You are playing in another window.'); drop(old); old.ws.close(); } else if (people.size >= MAX_PEOPLE) { say(c, 'bye', 'The world server is full right now. Please try again in a while.'); return c.ws.close(); }
  Object.assign(c, who); clearTimeout(c.late); people.set(c.uid, c); say(c, 'ok', { uid: c.uid, name: c.name, admin: c.admin });
}

// ---- rooms: worlds and matches ----
const card = (r, c) => ({ code: r.info.code, name: r.info.name, owner: r.info.owner.name, players: r.sim ? r.sim.players.size : 0, max: r.info.max, mode: r.info.rules?.mode ?? 0, type: r.info.type, match: r.matchText ?? '', phase: r.match?.phase, pub: r.info.pub, mine: c ? r.info.owner.uid === c.uid : undefined, seen: r.info.seen });
const boss = (r, c) => c.admin || r.info.owner.uid === c.uid;
const roleOf = (r, c) => (r.match ? 'builder' : r.info.owner.uid === c.uid ? 'owner' : r.info.members[c.uid]?.role ?? (r.info.visit ? 'visitor' : 'builder'));
function lists(c) {
  const live = [...rooms.values()].filter((r) => r.sim && !r.closed && r.info.pub && !r.info.bans[c.uid]).sort((a, b) => b.sim.players.size - a.sim.players.size).slice(0, 60), seen = new Set(live.map((r) => r.info.code));
  const rest = [...store.index.values()].filter((w) => w.pub && !w.bans[c.uid] && !seen.has(w.code) && !rooms.has(w.code)).sort((a, b) => b.seen - a.seen).slice(0, 40).map((info) => ({ info })), mine = [...store.index.values()].filter((w) => w.owner.uid === c.uid || w.members[c.uid]).sort((a, b) => b.seen - a.seen).slice(0, 40).map((info) => rooms.get(info.code) ?? { info });
  say(c, 'worlds', { pub: [...live, ...rest].map((r) => card(r, c)), mine: mine.map((r) => card(r, c)) });
}
function roster(r) {
  if (r.closed) return; const on = new Set(), l = []; for (const p of r.sim.players.values()) { on.add(p.uid); const c = r.in.get(p.uid); l.push({ uid: p.uid, id: p.e.id, name: p.name, role: r.match && r.info.owner.uid === p.uid ? 'owner' : p.role, ping: Math.round(c?.ping ?? 0), on: !!c }); }
  if (!r.match) for (const [uid, m] of Object.entries(r.info.members)) if (!on.has(uid)) l.push({ uid, id: 0, name: m.name, role: uid === r.info.owner.uid ? 'owner' : m.role, ping: 0, on: false }); const bans = Object.entries(r.info.bans).map(([uid, name]) => ({ uid, name }));
  for (const c of r.in.values()) say(c, 'roster', l.slice(0, 200), boss(r, c) ? bans : []);
}
const tellRoom = (r) => { for (const c of r.in.values()) say(c, 'room', card(r, c)); };
function setUp(r) { r.sim.onChat = (p, t) => chat(r, p, t); r.in = new Map(); r.holds = new Map(); r.kicked = new Map(); r.log = []; r.saved = now(); r.emptyAt = now(); r.bad = 0; r.ready = new Set(); r.saving = null; return r; }
function roomFree() { if (rooms.size < MAX_ROOMS) return; const idle = [...rooms.values()].find((r) => r.sim && !r.in.size && !r.holds.size); if (idle) void close(idle); else throw new Oops('Every world on this server is in use right now. Please try again in a while.'); }
/** Finds a room by its code, waking a sleeping world from storage when needed. */
async function wake(code) {
  const r = rooms.get(code); if (r) { if (r.opening) return r.opening; if (!r.closed) return r; await r.closed; return wake(code); } const info = store.index.get(code); if (!info) throw new Oops('No world has that code.'); roomFree();
  const n = { info }; rooms.set(code, n); n.opening = (async () => { try { const d = await store.load(code); if (!store.index.has(code)) throw new Oops('That world has been deleted.'); if (!d) throw new Error('missing file'); n.sim = new Sim({ seed: info.seed, type: info.type, rules: info.rules, meta: d.meta, stores: openChunks(d.chunks), radius: 5, every: 2 }); n.players = d.players ?? {}; setUp(n); return n; } catch (e) { rooms.delete(code); if (e instanceof Oops) throw e; console.error('Opening', code, e.message); throw new Oops('That world could not be opened. Nothing in it has been changed. Please try again later.'); } finally { n.opening = null; } })(); return n.opening;
}
async function create(c, o) {
  if (!o || typeof o !== 'object') throw new Oops('Something was missing.'); if ([...store.index.values()].filter((w) => w.owner.uid === c.uid).length >= PER_OWNER) throw new Oops(`You already have ${PER_OWNER} online worlds. Delete one first.`); if (store.index.size >= MAX_WORLDS) throw new Oops('This server cannot hold any more worlds.'); roomFree();
  const R = o.rules && typeof o.rules === 'object' ? o.rules : {}, seed = Number.isSafeInteger(o.seed) ? o.seed | 0 : o.seed ? hashStr(String(o.seed).slice(0, 64)) : crypto.randomInt(2 ** 31), code = newCode(), type = ['classic', 'flat', 'towering', 'islands', 'frozen'].includes(o.type) ? o.type : 'classic';
  const rules = { mode: R.mode === 1 ? 1 : 0, difficulty: clamp(R.difficulty ?? 2, 0, 3), pvp: R.pvp !== false, keep: !!R.keep, cheats: !!R.cheats, mobs: R.mobs !== false, clock: R.clock !== false };
  const info = { code, name: cleanName(o.name, cleanName(`${c.name}'s world`, 'New world')), seed, type, rules, pub: !!o.pub, max: clamp(o.max ?? 8, 2, 20), visit: !!o.visit, owner: { uid: c.uid, name: c.name }, members: { [c.uid]: { name: c.name, role: 'owner' } }, bans: {}, made: Date.now(), seen: Date.now() };
  const r = setUp({ info, players: {}, sim: new Sim({ seed, type, rules, radius: 5, every: 2 }) }); rooms.set(code, r); store.index.set(code, info); await store.save(code, body(r)); await store.keepIndex(); return r;
}
const MODE = { duel: 'Duel', ffa: 'Free for all', last: 'Last one standing' };
function makeMatch(c, o) {
  roomFree(); const mode = MODE[o?.mode] ? o.mode : 'duel', map = Object.hasOwn(MAPS, o?.map) ? o.map : 'garden', kit = Object.hasOwn(KITS, o?.kit) ? o.kit : 'sword', code = newCode();
  const info = { code, name: `${c.name}'s ${mode === 'duel' ? 'duel' : 'arena'}`, seed: 1, type: 'arena', rules: { mode: 0 }, pub: o?.pub !== false, max: mode === 'duel' ? 2 : Math.min(MAPS[map].max, clamp(o?.max ?? 8, 2, 20)), owner: { uid: c.uid, name: c.name }, members: {}, bans: {}, seen: Date.now() };
  const r = setUp({ info, players: {}, sim: new Sim({ seed: 1, type: 'arena', rules: { mode: 0, difficulty: 2, pvp: true, keep: true, cheats: false, mobs: false, clock: false }, radius: 5, every: 2 }) }); r.match = new Match(r.sim, { mode, map, kit, goal: clamp(o?.goal ?? (mode === 'ffa' ? 15 : 3), 1, 50), minutes: clamp(o?.minutes ?? 5, 1, 20) }); r.sim.rules.pvp = true; r.matchText = `${MODE[mode]}, ${KITS[kit].name}, ${MAPS[map].name}`; r.startAt = 0; rooms.set(code, r); return r;
}
function quick(c, kind) {
  const mode = kind === 'ffa' ? 'ffa' : 'duel', open = [...rooms.values()].filter((r) => r.match && !r.closed && r.info.pub && r.match.o.mode === mode && r.sim.players.size < r.info.max && r.in.size && !r.info.bans[c.uid] && !(r.kicked.get(c.uid) > now()) && (mode === 'ffa' || r.match.phase === 'wait')).sort((a, b) => b.in.size - a.in.size)[0];
  if (open) return open; const maps = Object.keys(MAPS).filter((k) => mode === 'duel' || MAPS[k].max >= 8), kits = Object.keys(KITS), pick = (l) => l[crypto.randomInt(l.length)]; return makeMatch(c, { mode, map: pick(maps), kit: pick(kits), goal: mode === 'ffa' ? 15 : 3, minutes: 5, pub: true, max: 12 });
}
const connOf = (c) => ({ send: (m) => { if (c.ws.readyState === 1) { const s = JSON.stringify(m); c.out += s.length; c.ws.send(s); } }, bin: (b) => { if (c.ws.readyState === 1) { c.out += b.length; c.ws.send(b); } }, busy: () => { const n = c.ws.bufferedAmount; if (n > 6e6) c.ws.terminate(); return n > 300000; } });
function enter(c, r) {
  if (r.closed) throw new Oops('That world is just closing. Please try again.'); if (c.room === r) return; if (r.info.bans[c.uid] && !c.admin) throw new Oops('You have been banned from this world.'); if (r.kicked.get(c.uid) > now()) throw new Oops('You were removed from here. Wait a minute before you come back.');
  if (c.room) drop(c, true); const wait = r.sim.byUid(c.uid); if (!wait && r.sim.players.size >= r.info.max) throw new Oops('This world is full.'); const role = roleOf(r, c); say(c, 'joined', card(r, c)); c.room = r; r.in.set(c.uid, c);
  if (!r.match) { r.info.members[c.uid] = { name: c.name, role }; r.info.seen = Date.now(); r.touched = true; }
  if (wait) { r.holds.delete(c.uid); r.sim.attach(wait, connOf(c)); r.sim.setRole(wait, role); c.p = wait; for (const o of r.in.values()) if (o !== c) say(o, 'note', `${c.name} is back`); }
  else { c.p = r.sim.join(c.uid, c.name, connOf(c), r.match ? null : r.players[c.uid] ?? null, role); for (const o of r.in.values()) if (o !== c) say(o, 'note', `${c.name} joined`); if (r.match) seat(r, c.p); }
  if (r.match) r.match.tell(); roster(r); if (r.match && r.sim.players.size === 1) say(c, 'note', `Waiting for someone to fight. Your code is ${r.info.code}.`);
}
function seat(r, p) { const m = r.match; r.sim.rules.pvp = true; m.place(p); if (m.phase === 'wait' || m.phase === 'done') return; if (!m.score.has(p.uid)) m.score.set(p.uid, 0); if (m.o.mode === 'ffa') { p.grace = 40; return; } m.out.add(p.e.id); r.sim.setMode(p, 2); say(r.in.get(p.uid), 'note', 'You join in when the next round starts.'); }
/** Someone's line is gone. In a fight their body stays for a short while, so pulling the plug is never a way out. */
function drop(c, gone = false) {
  const r = c.room, p = c.p; c.room = c.p = null; if (!r || r.closed || !p || r.in.get(c.uid) !== c) return; r.in.delete(c.uid); r.ready.delete(c.uid); if (!r.sim.players.has(p.e.id)) return roster(r); const fighting = r.match ? r.match.phase !== 'wait' && r.match.phase !== 'done' : !p.dead && p.lastHurtBy && r.sim.players.has(p.lastHurtBy) && r.sim.time - p.lastHurtAt < 200;
  if (fighting && !(gone && r.match)) { p.conn = null; r.holds.set(c.uid, now() + HOLD_MS); for (const o of r.in.values()) say(o, 'note', gone ? `${c.name} is leaving` : `${c.name} lost connection`); } else { part(r, p); for (const o of r.in.values()) say(o, 'note', `${c.name} left`); } roster(r); if (!r.in.size) r.emptyAt = now();
}
function part(r, p) { const s = r.sim.leave(p); if (!r.match) { r.players[p.uid] = s; r.info.seen = Date.now(); r.touched = true; } }
function throwOut(r, uid, why) { const c = r.in.get(uid), p = r.sim.byUid(uid); r.in.delete(uid); r.holds.delete(uid); if (p) part(r, p); if (c) { c.room = c.p = null; say(c, 'left', why); } roster(r); if (!r.in.size) r.emptyAt = now(); }

// ---- keeping worlds ----
function body(r) { r.sim.collect(); const players = { ...r.players }; for (const p of r.sim.players.values()) players[p.uid] = r.sim.playerSave(p); r.info.rules = { ...r.sim.rules }; return { v: 1, info: r.info, meta: r.sim.meta0(), players, chunks: packChunks(r.sim.dims.map((d) => d.store)) }; }
function keep(r) { if (r.match || r.saving) return r.saving; r.saved = now(); r.touched = false; r.saving = store.save(r.info.code, body(r)).then(() => store.keepIndex()).catch((e) => { console.error('Saving', r.info.code, 'failed:', e.message); r.touched = true; r.lost = (r.lost ?? 0) + 1; }).finally(() => { r.saving = null; }); return r.saving; }
function close(r, why = '') {
  if (r.closed) return r.closed; let done; r.closed = new Promise((ok) => { done = ok; }); for (const c of [...r.in.values()]) { say(c, 'left', why); c.room = c.p = null; } for (const p of [...r.sim.players.values()]) part(r, p); r.in.clear(); r.holds.clear();
  void (async () => { if (!r.match && store.index.has(r.info.code)) { await r.saving; for (let k = 0; k < 4; k++) { const n = r.lost ?? 0; await keep(r); if ((r.lost ?? 0) === n) break; await new Promise((ok) => setTimeout(ok, 1500 * (k + 1))); } } rooms.delete(r.info.code); done(); })(); return r.closed;
}

// ---- talking and rules ----
function chat(r, p, t) {
  if (t[0] === '/') return false; const c = r.in.get(p.uid); if (!c) return true; const at = now(); if (c.mute > at) { r.sim.tell(p, ['chat', 'error', '', `Wait ${Math.ceil((c.mute - at) / 1000)} seconds before you write again.`]); return true; }
  c.talk = c.talk.filter((x) => at - x < 8000); const clean = tidyChat(t); if (!clean) return true; if (c.talk.length >= 5 || (c.said === clean && at - (c.talk.at(-1) ?? -1e9) < 6000)) { if (c.talk.length >= 5) c.mute = at + 15000; r.sim.tell(p, ['chat', 'error', '', 'Slow down a little.']); return true; }
  c.talk.push(at); c.said = clean; r.log.push([Date.now(), p.uid, p.name, clean]); if (r.log.length > 60) r.log.shift(); r.sim.tellAll(['chat', 'say', p.name, clean]); return true;
}
function admin(c, act, arg, extra) {
  const r = c.room; if (!r) return; if (!boss(r, c)) throw new Oops('Only the owner of this world can do that.'); const M = r.info.members;
  if (act === 'pub') { r.info.pub = !!arg; r.touched = true; tellRoom(r); return say(c, 'note', arg ? 'Everyone can find this world now.' : 'Only people with the code can come in now.'); }
  if (typeof arg !== 'string' || arg.length > 64) return; if (act === 'unban') { delete r.info.bans[arg]; r.touched = true; return roster(r); } if (arg === r.info.owner.uid || arg === c.uid) throw new Oops('That is not possible for the owner.'); const name = r.in.get(arg)?.name ?? r.sim.byUid(arg)?.name ?? (Object.hasOwn(M, arg) ? M[arg].name : null); if (!name) return;
  if (r.in.get(arg)?.admin && !c.admin) throw new Oops('The team of this site cannot be removed.');
  if (act === 'kick') { r.kicked.set(arg, now() + 60000); throwOut(r, arg, 'The owner asked you to leave.'); for (const o of r.in.values()) say(o, 'note', `${name} was removed`); }
  else if (act === 'ban') { if (Object.keys(r.info.bans).length >= 200) throw new Oops('The ban list is full.'); r.info.bans[arg] = name; delete M[arg]; r.touched = true; throwOut(r, arg, 'You have been banned from this world.'); for (const o of r.in.values()) say(o, 'note', `${name} was banned`); }
  else if (act === 'role' && !r.match && Object.hasOwn(M, arg) && (extra === 'builder' || extra === 'visitor')) { M[arg].role = extra; r.touched = true; const p = r.sim.byUid(arg); if (p) { r.sim.setRole(p, extra); r.sim.tell(p, ['chat', 'info', '', extra === 'visitor' ? 'You can only look around now.' : 'You can build here now.']); } roster(r); }
}
async function report(c, uid, why, text) {
  const r = c.room; if (!r || typeof uid !== 'string' || uid === c.uid) return; const name = r.sim.byUid(uid)?.name ?? r.info.members[uid]?.name; if (!name) return; const at = now(); c.reports = c.reports.filter((x) => at - x < 600000); if (c.reports.length >= 4) throw new Oops('You have sent several reports already. Thank you, they will be read.'); c.reports.push(at);
  await store.report({ at: Date.now(), room: r.info.code, by: c.name, byUid: c.uid, about: name, aboutUid: uid, why: ['chat', 'grief', 'cheat', 'other'].includes(why) ? why : 'other', text: tidyChat(text ?? '').slice(0, 200), chat: r.log.filter((l) => l[1] === uid).slice(-12).map((l) => l[3]) }); say(c, 'note', 'Thank you. Your report was sent to the team.');
}
async function lobby(c, m) {
  switch (m[0]) {
    case 'worlds': return lists(c); case 'leave': return drop(c, true);
    case 'create': { if (now() - c.made < 4000) throw new Oops('One moment, please.'); c.made = now(); const r = await create(c, m[1]); if (c.ws.readyState === 1) enter(c, r); return; }
    case 'match': { if (now() - c.made < 1500) throw new Oops('One moment, please.'); c.made = now(); return enter(c, makeMatch(c, m[1])); } case 'quick': return enter(c, quick(c, m[1]));
    case 'join': { const code = String(m[1] ?? '').toUpperCase(); if (!/^[A-Z0-9]{6}$/.test(code)) throw new Oops('A code has six letters and numbers.'); const at = now(); c.tries = c.tries.filter((x) => at - x < 60000); if (c.tries.length >= 15) throw new Oops('Too many tries. Wait a minute.'); c.tries.push(at); if (!rooms.has(code) && !store.index.has(code)) { if (m[2]) return say(c, 'left', 'That match is over.'); throw new Oops('No world has that code.'); } const r = await wake(code); if (c.ws.readyState === 1 && people.get(c.uid) === c) enter(c, r); return; }
    case 'delete': { const code = String(m[1] ?? ''), w = store.index.get(code); if (!w || (w.owner.uid !== c.uid && !c.admin)) throw new Oops('Only the owner can delete a world.'); const r = rooms.get(code); if (r?.opening) await r.opening.catch(() => {}); const live = rooms.get(code); store.index.delete(code); if (live?.sim) await close(live, 'The owner deleted this world.'); await store.drop(code); return lists(c); }
    case 'again': { const r = c.room; if (!r?.match || r.match.phase !== 'done') return; r.ready.add(c.uid); for (const o of r.in.values()) if (o !== c) say(o, 'note', `${c.name} is ready for another`); return; }
    case 'admin': return admin(c, m[1], m[2], m[3]); case 'report': return report(c, m[1], m[2], m[3]); case 'reports': if (c.admin) say(c, 'reports', store.reports.slice(-100).reverse()); return; case 'quit': return c.ws.close();
  }
}

// ---- time ----
function conduct(r) { const m = r.match, n = r.in.size, t = r.sim.time; if (m.phase === 'wait') { if (r.sim.players.size >= 2 && n >= 2) { if (!r.startAt) { r.startAt = t + (m.o.mode === 'duel' ? 30 : 160); if (m.o.mode !== 'duel') for (const c of r.in.values()) say(c, 'note', 'The fight starts in 8 seconds.'); } else if (t >= r.startAt) { r.startAt = 0; m.start(); } } else r.startAt = 0; } else if (m.phase === 'done') { if (n < 2) { if (t >= m.until) { r.ready.clear(); m.phase = 'wait'; r.startAt = 0; m.tell(); } } else if (r.ready.size >= n || (m.o.mode === 'ffa' && t >= m.until)) { r.ready.clear(); m.start(); } } }
function step(r) {
  try { if (r.match) conduct(r); r.sim.tick(); r.bad = 0; } catch (e) { if (r.bad++ < 3) console.error('World', r.info.code, e); if (r.bad > 100) return void close(r, 'This world had to stop. Everything was saved.'); }
  const t = now(); for (const [uid, at] of r.holds) if (t >= at) { r.holds.delete(uid); const p = r.sim.byUid(uid); if (p) { part(r, p); roster(r); } if (!r.in.size) r.emptyAt = t; }
  if (!r.in.size && !r.holds.size) { if (t - r.emptyAt > (r.match ? 2000 : EMPTY_MS)) void close(r); return; } if (!r.match && t - r.saved > SAVE_MS) void keep(r); if (r.sim.time % 100 === 0) roster(r);
}
let next = now() + 50; function loop() { if (stopping) return; let n = 0; while (now() >= next && n < 3) { const a = now(); for (const r of rooms.values()) if (r.sim && !r.closed && !r.opening) step(r); const d = now() - a; stats.ticks++; stats.ms = stats.ms * 0.98 + d * 0.02; if (d > stats.worst) stats.worst = d; next += 50; n++; } if (now() - next > 200) { stats.late++; next = now() + 50; } setTimeout(loop, Math.max(0, next - now())); }

// ---- the line ----
const server = http.createServer((q, s) => { if (q.url === '/health' || q.url === '/') { s.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store', 'access-control-allow-origin': '*' }); return s.end(JSON.stringify({ ok: !stopping, rooms: rooms.size, players: people.size, worlds: store.index.size, tickMs: +stats.ms.toFixed(2), worstMs: +stats.worst.toFixed(1), late: stats.late, storage: store.kind })); } s.writeHead(404); s.end(); });
const wss = new WebSocketServer({ noServer: true, maxPayload: 32768, perMessageDeflate: { threshold: 400, zlibDeflateOptions: { level: 4, memLevel: 7 }, concurrencyLimit: 8, serverNoContextTakeover: false } });
const addressOf = (q) => (PROXY && String(q.headers['x-forwarded-for'] || '').split(',').at(-1).trim()) || q.socket.remoteAddress || '';
server.on('upgrade', (q, sock, head) => { const o = String(q.headers.origin || '').replace(/\/+$/, ''), ip = addressOf(q), no = (t) => { sock.write(`HTTP/1.1 ${t}\r\nConnection: close\r\n\r\n`); sock.destroy(); }; if (stopping) return no('503 Service Unavailable'); if (ORIGINS.length && !ORIGINS.includes(o)) return no('403 Forbidden'); if ((addresses.get(ip) ?? 0) >= PER_IP) return no('429 Too Many Requests'); wss.handleUpgrade(q, sock, head, (ws) => { addresses.set(ip, (addresses.get(ip) ?? 0) + 1); ws.once('close', () => { const n = addresses.get(ip) - 1; if (n > 0) addresses.set(ip, n); else addresses.delete(ip); }); welcome(ws); }); });
function welcome(ws) {
  const c = { ws, uid: '', name: '', admin: false, room: null, p: null, alive: true, ping: 0, talk: [], tries: [], reports: [], mute: 0, said: '', made: -1e9, out: 0, words: 200, bytes: 200000, at: now(), chain: Promise.resolve(), pend: 0 }; c.late = setTimeout(() => { if (!c.uid) ws.close(); }, 15000);
  ws.on('pong', () => { c.alive = true; }); ws.on('error', () => {}); ws.on('close', () => { clearTimeout(c.late); if (people.get(c.uid) === c) people.delete(c.uid); drop(c); }); c.beat = setInterval(() => { if (!c.alive) return ws.terminate(); c.alive = false; if (ws.readyState === 1) ws.ping(); }, 10000); ws.on('close', () => clearInterval(c.beat));
  ws.on('message', (b, bin) => {
    const t = now(), d = (t - c.at) / 1000; c.at = t; c.words = Math.min(300, c.words + d * 90); c.bytes = Math.min(300000, c.bytes + d * 40000); c.words--; c.bytes -= b.length; if (c.words < 0 || c.bytes < 0) { say(c, 'bye', 'Too many messages were sent.'); return ws.close(); } if (bin) return; let m; try { m = JSON.parse(b.toString()); } catch { return; } if (!Array.isArray(m) || !m.length) return;
    if (typeof m[0] !== 'string') { if (!c.room || !c.p) return; if (m.length > 64) m.length = 64; for (const x of m) if (Array.isArray(x) && typeof x[0] === 'string' && c.room && c.p) try { c.room.sim.handle(c.p, x); } catch (e) { if ((c.oops = (c.oops ?? 0) + 1) < 4) console.error('Message', x[0], e.message); } return; }
    if (m[0] === 'ping') { c.ping = clamp(m[2], 0, 5000); if (c.p) c.p.ping = c.ping; return say(c, 'pong', Number(m[1]) || 0); } if (m[0] === 'hello') return hello(c, m[1]); if (!c.uid) return; if (++c.pend > 12) { c.pend--; return; } c.chain = c.chain.then(() => lobby(c, m)).catch((e) => { if (!(e instanceof Oops)) console.error('Lobby', m[0], e); say(c, 'err', e instanceof Oops ? e.message : 'Something went wrong. Please try again.'); }).finally(() => { c.pend--; });
  });
}
async function stop() { if (stopping) return; stopping = true; console.log('Saving every world before stopping'); const l = [...rooms.values()].filter((r) => r.sim); const late = setTimeout(() => process.exit(1), 25000); for (const r of l) for (const c of r.in.values()) say(c, 'note', 'The world server is restarting. You will be back in a moment.'); await Promise.all(l.map((r) => { r.in.clear(); return close(r); })); await store.settle(); for (const c of people.values()) c.ws.close(1012); server.close(); clearTimeout(late); process.exit(0); }
process.on('SIGTERM', stop); process.on('SIGINT', stop); process.on('unhandledRejection', (e) => console.error('Unhandled', e));
await store.init(); server.listen(PORT, () => { console.log(`World server ready on port ${server.address().port}. ${store.index.size} worlds, kept in ${store.kind === 'disk' ? 'a folder' : 'Supabase Storage'}.`); next = now() + 50; loop(); });
