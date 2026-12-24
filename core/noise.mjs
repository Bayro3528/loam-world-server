// Made from src/loam/core/noise.ts by scripts/loam/sync-core.mjs. Change that file, not this one.
import { Rng } from "./util.mjs";
const G3 = [1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1, 0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1];
/** Gradient noise, about -1..1, repeatable from its seed. */
export class Noise {
    p = new Uint8Array(512);
    constructor(seed) { const r = new Rng(seed), a = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) {
        const j = r.int(i + 1), t = a[i];
        a[i] = a[j];
        a[j] = t;
    } for (let i = 0; i < 512; i++)
        this.p[i] = a[i & 255]; }
    n2(x, z) {
        const X = Math.floor(x), Z = Math.floor(z), p = this.p;
        x -= X;
        z -= Z;
        const xi = X & 255, zi = Z & 255;
        const u = x * x * x * (x * (x * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10), A = p[xi] + zi, C = p[xi + 1] + zi;
        const g = (h, a, b) => { switch (h & 7) {
            case 0: return a + b;
            case 1: return a - b;
            case 2: return b - a;
            case 3: return -a - b;
            case 4: return 1.414 * a;
            case 5: return -1.414 * a;
            case 6: return 1.414 * b;
            default: return -1.414 * b;
        } };
        const a = g(p[A], x, z), b = g(p[C], x - 1, z), c = g(p[A + 1], x, z - 1), d = g(p[C + 1], x - 1, z - 1), e = a + (b - a) * u;
        return (e + (c + (d - c) * u - e) * w) * 0.95;
    }
    n3(x, y, z) {
        const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), p = this.p;
        x -= X;
        y -= Y;
        z -= Z;
        const xi = X & 255, yi = Y & 255, zi = Z & 255;
        const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
        const A = p[xi] + yi, AA = p[A] + zi, AB = p[A + 1] + zi, C = p[xi + 1] + yi, CA = p[C] + zi, CB = p[C + 1] + zi;
        const g = (h, a, b, c) => { const k = (h % 12) * 3; return G3[k] * a + G3[k + 1] * b + G3[k + 2] * c; };
        const l = (a, b, t) => a + (b - a) * t;
        return l(l(l(g(p[AA], x, y, z), g(p[CA], x - 1, y, z), u), l(g(p[AB], x, y - 1, z), g(p[CB], x - 1, y - 1, z), u), v), l(l(g(p[AA + 1], x, y, z - 1), g(p[CA + 1], x - 1, y, z - 1), u), l(g(p[AB + 1], x, y - 1, z - 1), g(p[CB + 1], x - 1, y - 1, z - 1), u), v), w);
    }
    f2(x, z, o) { let s = 0, a = 1, t = 0; for (let i = 0; i < o; i++) {
        s += this.n2(x + i * 17.3, z - i * 9.1) * a;
        t += a;
        a *= 0.5;
        x *= 2;
        z *= 2;
    } return s / t; }
    f3(x, y, z, o) { let s = 0, a = 1, t = 0; for (let i = 0; i < o; i++) {
        s += this.n3(x + i * 11.7, y, z + i * 5.3) * a;
        t += a;
        a *= 0.5;
        x *= 2;
        y *= 2;
        z *= 2;
    } return s / t; }
}
