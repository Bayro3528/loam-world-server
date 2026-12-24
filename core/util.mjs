// Made from src/loam/core/util.ts by scripts/loam/sync-core.mjs. Change that file, not this one.
/** Small helpers shared by the browser and the world server. Only + - * / and integer maths are used for anything that decides
 *  terrain, so every device builds exactly the same world from the same seed. */
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const floor = Math.floor;
export function hash2(seed, x, z) {
    let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(z | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return (h ^ (h >>> 16)) >>> 0;
}
export const hash3 = (seed, x, y, z) => hash2(hash2(seed, x, z), y, 0x5bd1);
/** A seed typed by a player: numbers are used as they are, words are hashed. */
export function seedFrom(text) {
    const t = text.trim();
    if (/^-?\d{1,10}$/.test(t))
        return Number(t) | 0;
    let h = 7;
    for (let i = 0; i < t.length; i++)
        h = (Math.imul(h, 31) + t.charCodeAt(i)) | 0;
    return h;
}
/** Small, fast, repeatable random numbers. */
export class Rng {
    s;
    constructor(seed) { this.s = seed | 0; }
    next() {
        this.s = (this.s + 0x6d2b79f5) | 0;
        let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    int(n) { return Math.floor(this.next() * n); }
    range(a, b) { return a + this.int(b - a + 1); }
    chance(p) { return this.next() < p; }
    pick(a) { return a[this.int(a.length)]; }
}
export class Bytes {
    b;
    n = 0;
    constructor(size = 256) { this.b = new Uint8Array(size); }
    room(k) { if (this.n + k > this.b.length) {
        const c = new Uint8Array(Math.max(this.b.length * 2, this.n + k));
        c.set(this.b);
        this.b = c;
    } }
    u8(v) { this.room(1); this.b[this.n++] = v; }
    u16(v) { this.room(2); this.b[this.n++] = v & 255; this.b[this.n++] = (v >> 8) & 255; }
    i16(v) { this.u16(v & 0xffff); }
    i32(v) { this.room(4); this.b[this.n++] = v & 255; this.b[this.n++] = (v >> 8) & 255; this.b[this.n++] = (v >> 16) & 255; this.b[this.n++] = (v >> 24) & 255; }
    varint(v) { this.room(5); v >>>= 0; while (v > 127) {
        this.b[this.n++] = (v & 127) | 128;
        v >>>= 7;
    } this.b[this.n++] = v; }
    done() { return this.b.slice(0, this.n); }
}
export class Reader {
    b;
    n = 0;
    constructor(b) { this.b = b; }
    get left() { return this.b.length - this.n; }
    u8() { return this.b[this.n++]; }
    u16() { const v = this.b[this.n] | (this.b[this.n + 1] << 8); this.n += 2; return v; }
    i16() { return (this.u16() << 16) >> 16; }
    i32() { const v = this.b[this.n] | (this.b[this.n + 1] << 8) | (this.b[this.n + 2] << 16) | (this.b[this.n + 3] << 24); this.n += 4; return v; }
    varint() { let v = 0, s = 0, c = 0; do {
        c = this.b[this.n++];
        v |= (c & 127) << s;
        s += 7;
    } while (c & 128 && s < 35); return v >>> 0; }
}
const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const UNB64 = (() => { const t = new Uint8Array(128); for (let i = 0; i < 64; i++)
    t[B64.charCodeAt(i)] = i; return t; })();
export function toB64(b) {
    const out = [];
    let s = "";
    for (let i = 0; i < b.length; i += 3) {
        const v = (b[i] << 16) | ((b[i + 1] || 0) << 8) | (b[i + 2] || 0);
        s += B64[v >> 18] + B64[(v >> 12) & 63] + (i + 1 < b.length ? B64[(v >> 6) & 63] : "=") + (i + 2 < b.length ? B64[v & 63] : "=");
        if (s.length > 8000) {
            out.push(s);
            s = "";
        }
    }
    return out.join("") + s;
}
export function fromB64(s) {
    const pad = s.endsWith("==") ? 2 : s.endsWith("=") ? 1 : 0, out = new Uint8Array((s.length >> 2) * 3 - pad);
    for (let i = 0, j = 0; i < s.length; i += 4) {
        const v = (UNB64[s.charCodeAt(i) & 127] << 18) | (UNB64[s.charCodeAt(i + 1) & 127] << 12) | (UNB64[s.charCodeAt(i + 2) & 127] << 6) | UNB64[s.charCodeAt(i + 3) & 127];
        if (j < out.length)
            out[j++] = v >> 16;
        if (j < out.length)
            out[j++] = (v >> 8) & 255;
        if (j < out.length)
            out[j++] = v & 255;
    }
    return out;
}
export const ckey = (cx, cz) => (cx + 32768) * 65536 + (cz + 32768);
export const unkey = (k) => [Math.floor(k / 65536) - 32768, (k % 65536) - 32768];
/** Turns any text into a whole number, for named seeds. */
export function hashStr(s) { let a = 0x811c9dc5; for (let i = 0; i < s.length; i++)
    a = Math.imul(a ^ s.charCodeAt(i), 16777619); return a | 0; }
