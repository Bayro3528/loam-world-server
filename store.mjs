// Where worlds are kept: a folder on disk, or a private Supabase Storage bucket when that is set up. Everything is written whole and
// swapped in at the end, so a crash half-way never leaves a broken world behind.
import fs from 'node:fs/promises'; import path from 'node:path'; import { gzip, gunzip } from 'node:zlib'; import { promisify } from 'node:util';
const zip = promisify(gzip), unzip = promisify(gunzip), NAME = /^[A-Z0-9]{6}$/;
const b64 = (u) => Buffer.from(u.buffer, u.byteOffset, u.byteLength).toString('base64'), raw = (s) => new Uint8Array(Buffer.from(s, 'base64'));
export function packChunks(stores) { const out = []; stores.forEach((m, dim) => { for (const [k, c] of m) out.push([dim, k, b64(c.d), c.be ?? [], c.ents ?? []]); }); return out; }
export function openChunks(list) { const s = [new Map(), new Map()]; for (const [dim, k, d, be, ents] of list ?? []) s[dim === 1 ? 1 : 0].set(k, { d: raw(d), be, ents }); return s; }
class Disk {
  constructor(dir) { this.dir = dir; this.n = 0; }
  async init() { await fs.mkdir(path.join(this.dir, 'worlds'), { recursive: true }); }
  async read(f) { try { return await fs.readFile(path.join(this.dir, f)); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } }
  async write(f, b) { const p = path.join(this.dir, f), t = `${p}.${process.pid}.${++this.n}.tmp`; const h = await fs.open(t, 'w', 0o600); try { await h.writeFile(b); await h.sync(); } finally { await h.close(); } await fs.rename(t, p); }
  async remove(f) { await fs.rm(path.join(this.dir, f), { force: true }); }
  async list() { return (await fs.readdir(path.join(this.dir, 'worlds'))).filter((f) => f.endsWith('.gz')).map((f) => f.slice(0, 6)); }
}
class Bucket {
  constructor(url, key, bucket) { this.url = url.replace(/\/+$/, '') + '/storage/v1/'; this.key = key; this.bucket = bucket; }
  async call(p, o = {}) { for (let k = 0; ; k++) { try { const r = await fetch(this.url + p, { ...o, headers: { apikey: this.key, ...(this.key.startsWith('sb_') ? {} : { authorization: 'Bearer ' + this.key }), ...o.headers }, signal: AbortSignal.timeout(20000) }); if (r.status < 500 || k > 2) return r; await r.arrayBuffer().catch(() => {}); } catch (e) { if (k > 2) throw e; } await new Promise((ok) => setTimeout(ok, 400 * 2 ** k)); } }
  async init() { let r = await this.call('bucket/' + this.bucket); if (!r.ok) { await this.call('bucket', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: this.bucket, name: this.bucket, public: false }) }); r = await this.call('bucket/' + this.bucket); } if (!r.ok) throw new Error('World storage answered ' + r.status); if ((await r.json()).public !== false) throw new Error('The world storage bucket must be private.'); }
  async read(f) { const r = await this.call(`object/authenticated/${this.bucket}/${f}?t=${Date.now()}`); if (r.ok) return Buffer.from(await r.arrayBuffer()); const e = await r.json().catch(() => ({})); if (r.status === 404 || String(e.statusCode) === '404' || e.error === 'not_found') return null; throw new Error('World storage answered ' + r.status); }
  async write(f, b) { const r = await this.call(`object/${this.bucket}/${f}`, { method: 'POST', headers: { 'content-type': 'application/octet-stream', 'x-upsert': 'true', 'cache-control': 'no-cache' }, body: b }); if (!r.ok) throw new Error('World storage answered ' + r.status); }
  async remove(f) { await this.call(`object/${this.bucket}/${f}`, { method: 'DELETE' }); }
  async list() { const r = await this.call('object/list/' + this.bucket, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prefix: 'worlds/', limit: 1000 }) }); return r.ok ? (await r.json()).map((o) => o.name.slice(0, 6)) : []; }
}
export class Store {
  constructor(env = process.env) { this.index = new Map(); this.busy = new Map(); this.reports = []; this.kind = env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY ? 'supabase' : 'disk'; this.b = this.kind === 'supabase' ? new Bucket(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, env.WORLD_BUCKET || 'loam-worlds') : new Disk(env.WORLD_DATA_DIR || './data'); }
  async init() {
    await this.b.init(); let i = null; try { const b = await this.b.read('index.json'); i = b && JSON.parse(b.toString('utf8')); } catch (e) { console.warn('The list of worlds could not be read, so it is being made again:', e.message); }
    for (const w of i?.worlds ?? []) if (NAME.test(w.code)) this.index.set(w.code, w);
    for (const code of await this.b.list()) if (NAME.test(code) && !this.index.has(code)) try { const w = await this.load(code); if (w) this.index.set(code, w.info); } catch (e) { console.warn('World', code, 'could not be read:', e.message); }
    try { const b = await this.b.read('reports.json'); if (b) this.reports = JSON.parse(b.toString('utf8')).slice(-300); } catch { this.reports = []; }
  }
  /** One write at a time for each file, always in order. */
  turn(f, job) { const p = (this.busy.get(f) ?? Promise.resolve()).catch(() => {}).then(job); this.busy.set(f, p); const done = () => { if (this.busy.get(f) === p) this.busy.delete(f); }; p.then(done, done); return p; }
  async load(code) { if (!NAME.test(code)) return null; await this.busy.get(code)?.catch(() => {}); const b = await this.b.read(`worlds/${code}.gz`); return b ? JSON.parse((await unzip(b)).toString('utf8')) : null; }
  save(code, data) { const text = JSON.stringify(data); return this.turn(code, async () => { if (!this.index.has(code)) return; await this.b.write(`worlds/${code}.gz`, await zip(text)); }); }
  keepIndex() { return this.turn('index', () => this.b.write('index.json', Buffer.from(JSON.stringify({ v: 1, worlds: [...this.index.values()] })))); }
  async drop(code) { this.index.delete(code); await this.turn(code, () => this.b.remove(`worlds/${code}.gz`)); await this.keepIndex(); }
  report(r) { this.reports.push(r); if (this.reports.length > 300) this.reports.shift(); return this.turn('reports', () => this.b.write('reports.json', Buffer.from(JSON.stringify(this.reports)))); }
  async settle() { await Promise.allSettled([...this.busy.values()]); }
}
