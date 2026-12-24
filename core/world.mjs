// Made from src/loam/core/world.ts by scripts/loam/sync-core.mjs. Change that file, not this one.
/** The blocks of one dimension on the simulation side. Untouched chunks are rebuilt from the seed; only differences are kept. */
import { BLOCKS, B, FILTER, LIGHT, OPAQUE, WH, bdef } from "./blocks.mjs";
import { Generator } from "./gen.mjs";
import { Bytes, Reader, ckey, unkey } from "./util.mjs";
export function packDelta(m) {
    const keys = [...m.keys()].sort((a, b) => a - b), o = new Bytes(keys.length * 3 + 4);
    o.varint(keys.length);
    let last = -1, i = 0;
    while (i < keys.length) {
        const v = m.get(keys[i]);
        let n = 1;
        while (i + n < keys.length && keys[i + n] === keys[i] + n && m.get(keys[i + n]) === v)
            n++;
        o.varint(((keys[i] - last - 1) << 1) | (n > 1 ? 1 : 0));
        if (n > 1)
            o.varint(n);
        o.varint(v);
        last = keys[i] + n - 1;
        i += n;
    }
    return o.done();
}
export function readDelta(b, each) {
    const r = new Reader(b), total = r.varint();
    let last = -1, seen = 0;
    while (seen < total && r.left > 0) {
        const h = r.varint(), n = h & 1 ? r.varint() : 1, v = r.varint(), k = last + 1 + (h >>> 1);
        for (let q = 0; q < n && k + q < 256 * WH; q++)
            each(k + q, v);
        last = k + n - 1;
        seen += n;
        if (n < 1)
            break;
    }
}
export const MAXC = 31000;
export class Dim {
    id;
    gen;
    chunks = new Map();
    store;
    dirty = new Set();
    tick = 0;
    onLoad = () => { };
    onSet = () => { };
    lk = NaN;
    lc = null;
    constructor(seed, type, id, store) { this.id = id; this.gen = new Generator(seed, type, id); this.store = store; }
    peek(cx, cz) { return this.chunks.get(ckey(cx, cz)); }
    chunk(cx, cz) {
        const k = ckey(cx, cz);
        if (k === this.lk && this.lc)
            return this.lc;
        let c = this.chunks.get(k);
        if (!c) {
            const g = this.gen.chunk(cx, cz), s = this.store.get(k);
            c = { cx, cz, b: g.b, biome: g.biome, top: null, delta: new Map(), be: new Map(), fresh: !s, used: this.tick, marks: g.loot };
            if (s)
                readDelta(s.d, (i, v) => { c.b[i] = v; c.delta.set(i, v); });
            for (const l of g.loot) {
                if (l.t.startsWith("npc:"))
                    continue;
                const v = c.b[l.i] >> 4;
                if (l.t.startsWith("spawn:") ? v === B.spawner : v === B.chest)
                    c.be.set(l.i, l.t.startsWith("spawn:") ? { t: "spawner", mob: l.t.slice(6), wait: 40 } : { t: "chest", loot: l.t });
            }
            if (s)
                for (const [i, e] of s.be)
                    c.be.set(i, e);
            this.chunks.set(k, c);
            this.onLoad(c);
        }
        c.used = this.tick;
        this.lk = k;
        this.lc = c;
        return c;
    }
    forget(k) { this.chunks.delete(k); this.lk = NaN; this.lc = null; }
    /** Without `make`, unloaded places count as stone so nothing walks or flows into them. */
    get = (x, y, z) => { if (y < 0)
        return 0; if (y >= WH)
        return 0; const c = this.chunks.get(ckey(x >> 4, z >> 4)); return c ? c.b[(y << 8) | ((z & 15) << 4) | (x & 15)] : 16; };
    make = (x, y, z) => (y < 0 || y >= WH ? 0 : this.chunk(x >> 4, z >> 4).b[(y << 8) | ((z & 15) << 4) | (x & 15)]);
    loaded(x, z) { return this.chunks.has(ckey(x >> 4, z >> 4)); }
    set(x, y, z, v) {
        if (y < 0 || y >= WH)
            return false;
        const c = this.chunk(x >> 4, z >> 4), i = (y << 8) | ((z & 15) << 4) | (x & 15), old = c.b[i];
        if (old === v)
            return false;
        c.b[i] = v;
        c.delta.set(i, v);
        this.dirty.add(ckey(c.cx, c.cz));
        c.fresh = false;
        if (old >> 4 !== v >> 4 && c.be.has(i) && !(BLOCKS[old >> 4].name.startsWith("furnace") && BLOCKS[v >> 4]?.name.startsWith("furnace")))
            c.be.delete(i);
        if (c.top) {
            const k = i & 255;
            if (FILTER[v >> 4] && y > c.top[k])
                c.top[k] = y;
            else if (y === c.top[k] && !FILTER[v >> 4]) {
                let q = y;
                while (q > 0 && !FILTER[c.b[(q << 8) | k] >> 4])
                    q--;
                c.top[k] = q;
            }
        }
        this.onSet(x, y, z, v, old);
        return true;
    }
    be(x, y, z) { return this.chunk(x >> 4, z >> 4).be.get((y << 8) | ((z & 15) << 4) | (x & 15)); }
    setBe(x, y, z, e) { const c = this.chunk(x >> 4, z >> 4), i = (y << 8) | ((z & 15) << 4) | (x & 15); if (e)
        c.be.set(i, e);
    else
        c.be.delete(i); this.touch(x, z); }
    touch(x, z) { this.dirty.add(ckey(x >> 4, z >> 4)); }
    top(x, z) { const c = this.chunk(x >> 4, z >> 4); if (!c.top) {
        c.top = new Int16Array(256);
        for (let k = 0; k < 256; k++) {
            let y = WH - 1;
            while (y > 0 && !FILTER[c.b[(y << 8) | k] >> 4])
                y--;
            c.top[k] = y;
        }
    } return c.top[((z & 15) << 4) | (x & 15)]; }
    sky(x, y, z) { return y > this.top(x, z); }
    biome(x, z) { return this.chunk(x >> 4, z >> 4).biome[((z & 15) << 4) | (x & 15)]; }
    /** Light at a spot, up to `want` (at most 9): [block light, open sky light]. Searched outwards from the spot, so nothing has to be stored. */
    light(x, y, z, want = 8) {
        let bl = 0, sl = this.sky(x, y, z) ? 15 : 0;
        const seen = new Set(), q = [x, y, z, 0], R = 15 - want;
        seen.add(0);
        for (let h = 0; h < q.length; h += 4) {
            const X = q[h], Y = q[h + 1], Z = q[h + 2], d = q[h + 3], v = this.get(X, Y, Z);
            bl = Math.max(bl, LIGHT[v >> 4] - d);
            if (d && this.sky(X, Y, Z))
                sl = Math.max(sl, 15 - d);
            if ((bl >= want && sl >= want) || d >= R || (d && OPAQUE[v >> 4])) {
                if (bl >= want && sl >= want)
                    break;
                continue;
            }
            for (let f = 0; f < 6; f++) {
                const a = X + (f === 0 ? 1 : f === 1 ? -1 : 0), b = Y + (f === 2 ? 1 : f === 3 ? -1 : 0), c = Z + (f === 4 ? 1 : f === 5 ? -1 : 0), k = ((a - x + 16) << 12) | ((b - y + 16) << 6) | (c - z + 16);
                if (seen.has(k))
                    continue;
                seen.add(k);
                if (!OPAQUE[this.get(a, b, c) >> 4])
                    q.push(a, b, c, d + 1);
                else
                    bl = Math.max(bl, LIGHT[this.get(a, b, c) >> 4] - d - 1);
            }
        }
        return [bl, sl];
    }
    record(k) { const c = this.chunks.get(k); const old = this.store.get(k); return { d: packDelta(c.delta), be: [...c.be].filter(([, e]) => e.t !== "chest" || !e.loot || true).map(([i, e]) => [i, e]), ents: old?.ents }; }
    static at(k) { return unkey(k); }
}
export { bdef };
