// Made from src/loam/core/gen.ts by scripts/loam/sync-core.mjs. Change that file, not this one.
/** Builds chunks from a seed. The same code runs in the browser and on the server, so only changes made by players are ever sent or saved. */
import { CS, SEA, WH, B, bv, bdef, DIRX, DIRZ } from "./blocks.mjs";
import { Noise } from "./noise.mjs";
import { Rng, clamp, hash2, hash3, lerp, smooth, ckey } from "./util.mjs";
import { stampStructures } from "./structures.mjs";
export const WORLD_TYPES = [["classic", "Classic", "Every biome, caves, hamlets and mountains"], ["flat", "Flat", "Level grass all the way. Best for building"], ["towering", "Towering", "Enormous peaks and deep valleys"], ["islands", "Islands", "Scattered land in a big sea"], ["frozen", "Frozen", "Snow and ice from edge to edge"]];
const hex = (h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
export const BIOMES = [];
const bio = (name, top, fill, o = {}) => {
    BIOMES.push({ id: BIOMES.length, name, top: bv(top), fill: bv(fill), under: bv(o.under ?? "dirt"), grass: hex(o.g ?? "7dbb4d"), leaf: hex(o.l ?? "5fa339"), water: hex(o.w ?? "3f76e4"), sky: hex(o.s ?? "78a7ff"), cold: !!o.cold, dry: !!o.dry, trees: o.trees ?? [], density: o.d ?? 0, plants: o.p ?? 0, flowers: o.f ?? 0 });
    return BIOMES.length - 1;
};
export const BI = {
    ocean: bio("Ocean", "sand", "sand", { under: "gravel" }), deep: bio("Deep Ocean", "gravel", "gravel", { w: "3465cf" }), icesea: bio("Frozen Ocean", "gravel", "gravel", { cold: true, w: "3d57d6", g: "80b497" }),
    beach: bio("Beach", "sand", "sand"), river: bio("River", "sand", "dirt", { p: 2 }),
    plains: bio("Plains", "grass", "dirt", { g: "91bd59", l: "77ab2f", trees: [["oak", 1]], d: 0.12, p: 26, f: 3 }),
    meadow: bio("Flower Meadow", "grass", "dirt", { g: "86c55a", l: "6fb53a", trees: [["birch", 1], ["oak", 1]], d: 0.35, p: 18, f: 16 }),
    forest: bio("Forest", "grass", "dirt", { g: "79c05a", l: "59ae30", trees: [["oak", 5], ["birch", 2]], d: 7.5, p: 8, f: 3 }),
    birch: bio("Birch Forest", "grass", "dirt", { g: "88bb67", l: "6ba941", trees: [["birch", 1]], d: 7, p: 8, f: 4 }),
    dusk: bio("Dusk Forest", "grass", "dirt", { g: "507a32", l: "4d8f28", trees: [["duskwood", 8], ["oak", 2]], d: 13, p: 4, f: 1 }),
    jungle: bio("Jungle", "grass", "dirt", { g: "59c93c", l: "30bb0b", trees: [["kapok", 5], ["bigkapok", 1], ["bush", 5]], d: 15, p: 22, f: 3, s: "77a8ff" }),
    swamp: bio("Swamp", "grass", "dirt", { g: "6a7039", l: "6a7039", w: "617b64", trees: [["swampoak", 1]], d: 2.2, p: 12, f: 2 }),
    desert: bio("Desert", "sand", "sand", { g: "bfb755", l: "aea42a", dry: true, under: "sandstone", s: "6eb1ff" }),
    savanna: bio("Savanna", "grass", "dirt", { g: "bfb755", l: "aea42a", dry: true, trees: [["acacia", 1]], d: 1, p: 30, f: 1, s: "6eb1ff" }),
    taiga: bio("Pine Forest", "grass", "dirt", { g: "86b783", l: "68a464", trees: [["pine", 1]], d: 8, p: 9, f: 1, s: "7da2ff" }),
    oldpine: bio("Old Pine Forest", "podzol", "dirt", { g: "86b87f", l: "68a55f", trees: [["pine", 1], ["bigpine", 3]], d: 8, p: 12, f: 0, s: "7da2ff" }),
    snow: bio("Snowy Plains", "grass", "dirt", { g: "80b497", l: "60a17b", cold: true, trees: [["pine", 1]], d: 0.25, p: 2, w: "3d57d6", s: "7fa1ff" }),
    snowtaiga: bio("Snowy Pines", "grass", "dirt", { g: "80b497", l: "60a17b", cold: true, trees: [["pine", 1]], d: 6, p: 4, w: "3d57d6", s: "839eff" }),
    hills: bio("Highlands", "grass", "dirt", { g: "8ab689", l: "6da36b", trees: [["pine", 2], ["oak", 1]], d: 0.7, p: 6, f: 1, s: "7da2ff" }),
    peaks: bio("Snowy Peaks", "snow_block", "stone", { g: "80b497", l: "60a17b", cold: true, under: "stone", s: "859dff" }),
    stony: bio("Stony Peaks", "stone", "stone", { g: "8ab689", under: "stone" }),
    badlands: bio("Badlands", "red_sand", "terracotta", { g: "90814d", l: "9e814d", dry: true, under: "terracotta", s: "6eb1ff" }),
    cinder: bio("Cinderdeep", "cinderstone", "cinderstone", { g: "bfb755", l: "aea42a", dry: true, under: "cinderstone", s: "5a1808" }),
    ashen: bio("Ashen Dunes", "ember_sand", "ember_sand", { g: "bfb755", l: "aea42a", dry: true, under: "cinderstone", s: "3a3038" }),
};
const NF = 7; // fields per lattice point: height, roughness, temperature, humidity, land, mountain, river
const LY = WH / 8 + 1;
const spline = (pts, x) => { if (x <= pts[0][0])
    return pts[0][1]; for (let i = 1; i < pts.length; i++)
    if (x < pts[i][0]) {
        const [a, b] = pts[i - 1], [c, d] = pts[i];
        return b + (d - b) * smooth((x - a) / (c - a));
    } return pts[pts.length - 1][1]; };
const LAND = [[-1, SEA - 38], [-0.45, SEA - 30], [-0.24, SEA - 14], [-0.13, SEA - 3], [-0.09, SEA + 2], [0.05, SEA + 5], [0.3, SEA + 11], [1, SEA + 20]];
const idx = (x, y, z) => (y << 8) | (z << 4) | x;
const STONE = bv("stone"), AIRV = 0, WATERV = bv("water"), LAVAV = bv("lava"), SNOWL = bv("snow_layer"), ICE = bv("ice"), GRASS = bv("grass"), BED = bv("bedrock"), CINDER = bv("cinderstone");
const BANDS = ["terracotta", "orange_plaster", "terracotta", "yellow_plaster", "terracotta", "red_plaster", "white_plaster", "brown_plaster", "terracotta", "orange_plaster"].map((n) => bv(n));
export class Generator {
    seed;
    type;
    dim;
    nC;
    nM;
    nR;
    nT;
    nH;
    nD;
    nA;
    nB;
    nV;
    lats = new Map();
    constructor(seed, type = "classic", dim = 0) {
        this.seed = seed | 0;
        this.type = type;
        this.dim = dim;
        const s = (k) => new Noise(hash2(seed, k, dim * 77 + 5) | 0);
        this.nC = s(1);
        this.nM = s(2);
        this.nR = s(3);
        this.nT = s(4);
        this.nH = s(5);
        this.nD = s(6);
        this.nA = s(7);
        this.nB = s(8);
        this.nV = s(9);
    }
    fields(x, z, o, k) {
        const T = this.type, wx = x + this.nD.n2(x / 90, z / 90) * 18, wz = z + this.nD.n2(x / 90 + 40, z / 90) * 18;
        let c = this.nC.f2(wx / 460, wz / 460, 4) * 1.5 + 0.14;
        const m0 = this.nM.f2(wx / 520, wz / 520, 3) * 1.6, r0 = Math.abs(this.nR.f2(wx / 340, wz / 340, 3));
        let t = 0.5 + this.nT.f2(x / 640, z / 640, 2) * 1.15;
        const h = 0.5 + this.nH.f2(x / 520, z / 520, 2) * 1.15;
        if (T === "islands")
            c = this.nC.f2(wx / 210, wz / 210, 4) * 1.9 - 0.2;
        if (T === "frozen")
            t = -0.2 + t * 0.25;
        const land = clamp((c + 0.09) / 0.2, 0, 1), m = clamp((m0 - 0.16) / 0.42, 0, 1) * land;
        let H = spline(LAND, c), A = 1.5 + land * 2;
        const roll = this.nD.f2(x / 120, z / 120, 3);
        H += roll * (3 + land * 7);
        if (m > 0) {
            const ridge = 1 - Math.abs(this.nM.f2(x / 150 + 9, z / 150, 4)) * 2.1, peak = T === "towering" ? 88 : 60;
            H += smooth(m) * (12 + clamp(ridge, 0, 1) * peak);
            A += m * 20;
        }
        else if (T === "towering" && land > 0) {
            H += clamp(this.nM.f2(x / 110, z / 110, 3) + 0.1, 0, 1) * 70 * land;
            A += 14 * land;
        }
        const riv = clamp(1 - r0 / 0.045, 0, 1) * clamp((c + 0.07) / 0.08, 0, 1) * clamp(1 - m * 2.2, 0, 1);
        if (riv > 0) {
            H = lerp(H, Math.min(H, SEA - 5), smooth(clamp(riv * 1.6, 0, 1)));
            A *= 1 - riv * 0.8;
        }
        if (h > 0.62 && t > 0.35 && t < 0.78 && m === 0 && c > 0 && c < 0.24)
            H = lerp(H, SEA + 0.4, 0.85); // swamps lie low
        o[k] = Math.min(H, WH - 18);
        o[k + 1] = A;
        o[k + 2] = t;
        o[k + 3] = h;
        o[k + 4] = c;
        o[k + 5] = m;
        o[k + 6] = riv;
    }
    lat(cx, cz) {
        const key = ckey(cx, cz), hit = this.lats.get(key);
        if (hit)
            return hit;
        if (this.lats.size > 700) {
            let n = 0;
            for (const k of this.lats.keys()) {
                this.lats.delete(k);
                if (++n > 200)
                    break;
            }
        }
        const f = new Float32Array(25 * NF), d = new Float32Array(25 * LY);
        for (let j = 0; j < 5; j++)
            for (let i = 0; i < 5; i++) {
                const x = cx * 16 + i * 4, z = cz * 16 + j * 4, q = j * 5 + i;
                if (this.dim === 1) {
                    for (let y = 0; y < LY; y++) {
                        const wy = y * 8, n = this.nD.f3(x / 62, wy / 38, z / 62, 3) * 34, floorB = clamp((26 - wy) / 1, -4, 30), roof = clamp(wy - 96, -4, 40);
                        d[q * LY + y] = n - 5 + Math.max(floorB, 0) * 1.1 + Math.max(roof, 0) * 1.4;
                    }
                    f[q * NF + 2] = this.nT.f2(x / 260, z / 260, 2);
                    continue;
                }
                this.fields(x, z, f, q * NF);
                const H = f[q * NF], A = f[q * NF + 1];
                for (let y = 0; y < LY; y++) {
                    const wy = y * 8;
                    d[q * LY + y] = H - wy + (A > 3 ? this.nA.f3(x / 52, wy / 44, z / 52, 3) * A * 1.7 : 0);
                }
            }
        const l = { f, d };
        this.lats.set(key, l);
        return l;
    }
    field(l, lx, lz, k) { const i = lx >> 2, j = lz >> 2, u = (lx & 3) / 4, v = (lz & 3) / 4, q = (j * 5 + i) * NF + k, f = l.f; return lerp(lerp(f[q], f[q + NF], u), lerp(f[q + 5 * NF], f[q + 6 * NF], u), v); }
    column(l, lx, lz, out) {
        const i = lx >> 2, j = lz >> 2, u = (lx & 3) / 4, v = (lz & 3) / 4, a = (j * 5 + i) * LY, b = a + LY, c = a + 5 * LY, e = c + LY, d = l.d;
        for (let y = 0; y < LY; y++)
            out[y] = lerp(lerp(d[a + y], d[b + y], u), lerp(d[c + y], d[e + y], u), v);
    }
    biomeOf(t, h, c, m, riv, H, x, z) {
        const j = ((hash2(this.seed, x, z) & 255) / 255 - 0.5) * 0.02;
        t += j - Math.max(0, H - 92) * 0.007;
        h += j;
        if (this.type === "flat")
            return BI.plains;
        if (c < -0.13 && H < SEA - 1)
            return t < 0.16 ? BI.icesea : c < -0.42 ? BI.deep : BI.ocean;
        if (riv > 0.3 && H < SEA + 2)
            return t < 0.16 ? BI.icesea : BI.river;
        if (c < -0.03 && H < SEA + 3.2)
            return BI.beach;
        if (m > 0.32)
            return H > 104 ? (t < 0.62 ? BI.peaks : BI.stony) : t < 0.2 ? BI.snowtaiga : t > 0.76 && h < 0.4 ? BI.badlands : BI.hills;
        if (t < 0.16)
            return h > 0.5 ? BI.snowtaiga : BI.snow;
        if (t < 0.36)
            return h > 0.62 ? BI.oldpine : h > 0.36 ? BI.taiga : BI.hills;
        if (t > 0.72)
            return h < 0.42 ? (h < 0.2 && t > 0.8 ? BI.badlands : BI.desert) : h < 0.62 ? BI.savanna : BI.jungle;
        if (h > 0.62 && c > 0 && c < 0.24)
            return BI.swamp;
        if (h < 0.4)
            return t > 0.58 ? BI.savanna : BI.plains;
        if (h < 0.5)
            return t < 0.52 ? BI.meadow : BI.plains;
        if (h < 0.6)
            return t < 0.46 ? BI.birch : BI.forest;
        return t > 0.6 ? BI.jungle : BI.dusk;
    }
    /** Biome and natural ground height at a spot, without building its chunk. */
    at(x, z) {
        if (this.type === "flat")
            return { y: SEA + 1, biome: BI.plains };
        if (this.type === "arena")
            return { y: 40, biome: BI.plains };
        const l = this.lat(x >> 4, z >> 4), lx = x & 15, lz = z & 15, col = new Float32Array(LY);
        this.column(l, lx, lz, col);
        if (this.dim === 1) {
            let y = 34;
            const solid = (yy) => { const q = yy >> 3; return lerp(col[q], col[q + 1], (yy & 7) / 8) > 0; };
            while (y < 100 && !(solid(y) && !solid(y + 1) && !solid(y + 2) && !solid(y + 3)))
                y++;
            return { y: y >= 100 ? -1 : y, biome: l.f[2] > 0.18 ? BI.ashen : BI.cinder };
        }
        let y = WH - 2;
        for (let q = LY - 2; q >= 0; q--) {
            if (col[q] <= 0 && col[q + 1] <= 0) {
                y = q * 8;
                continue;
            }
            y = q * 8 + 7;
            while (y > q * 8 && lerp(col[q], col[q + 1], (y & 7) / 8) <= 0)
                y--;
            if (lerp(col[q], col[q + 1], (y & 7) / 8) > 0)
                break;
        }
        return { y, biome: this.biomeOf(this.field(l, lx, lz, 2), this.field(l, lx, lz, 3), this.field(l, lx, lz, 4), this.field(l, lx, lz, 5), this.field(l, lx, lz, 6), this.field(l, lx, lz, 0), x, z) };
    }
    chunk(cx, cz) {
        const b = new Uint16Array(CS * CS * WH), biome = new Uint8Array(256), loot = [];
        if (this.type === "arena")
            return { b, biome: biome.fill(BI.plains), loot };
        if (this.type === "flat" && this.dim === 0) {
            for (let i = 0; i < 256; i++) {
                biome[i] = BI.plains;
                b[i] = BED;
                for (let y = 1; y < SEA - 2; y++)
                    b[(y << 8) | i] = STONE;
                for (let y = SEA - 2; y <= SEA; y++)
                    b[(y << 8) | i] = bv("dirt");
                b[((SEA + 1) << 8) | i] = GRASS;
            }
            this.ores(cx, cz, b);
            stampStructures(this, cx, cz, b, loot);
            return { b, biome, loot };
        }
        if (this.dim === 1)
            return this.cinder(cx, cz, b, biome, loot);
        const l = this.lat(cx, cz), col = new Float32Array(LY), X0 = cx * 16, Z0 = cz * 16, top = new Int16Array(256);
        for (let z = 0; z < 16; z++)
            for (let x = 0; x < 16; x++) {
                const i = (z << 4) | x, H = this.field(l, x, z, 0);
                this.column(l, x, z, col);
                const bi = this.biomeOf(this.field(l, x, z, 2), this.field(l, x, z, 3), this.field(l, x, z, 4), this.field(l, x, z, 5), this.field(l, x, z, 6), H, X0 + x, Z0 + z);
                biome[i] = bi;
                let hi = 0;
                for (let q = 0; q < LY - 1; q++) {
                    const a = col[q], c = col[q + 1];
                    if (a <= 0 && c <= 0)
                        continue;
                    for (let k = 0; k < 8; k++)
                        if (a + ((c - a) * k) / 8 > 0) {
                            const y = q * 8 + k;
                            b[(y << 8) | i] = STONE;
                            hi = y;
                        }
                }
                for (let y = hi + 1; y <= SEA; y++)
                    b[(y << 8) | i] = WATERV;
                for (let y = hi; y > SEA - 24 && y > 0; y--)
                    if (b[(y << 8) | i] === AIRV && y <= SEA)
                        b[(y << 8) | i] = WATERV;
                top[i] = hi;
            }
        this.caves(cx, cz, b, top);
        // Surface first, so that ore and gravel pockets only ever replace the stone below it.
        for (let i = 0; i < 256; i++) {
            const bm = BIOMES[biome[i]], x = X0 + (i & 15), z = Z0 + (i >> 4), depth = 3 + (hash2(this.seed + 3, x, z) % 2);
            let run = 0;
            for (let y = Math.min(WH - 2, top[i]); y > 4; y--) {
                const v = b[(y << 8) | i];
                if (v === AIRV || v === WATERV || v === LAVAV) {
                    run = 0;
                    if (y < SEA - 26)
                        break;
                    continue;
                }
                if (v !== STONE) {
                    run++;
                    continue;
                }
                const above = b[((y + 1) << 8) | i], wet = above === WATERV;
                run++;
                if (run === 1) {
                    if (bm.id === BI.peaks && (hash2(this.seed + 9, x >> 1, z >> 1) & 7) === 0)
                        b[(y << 8) | i] = STONE;
                    else if (bm.id === BI.hills && top[i] > 100 + (hash2(this.seed, x >> 2, z >> 2) & 7))
                        b[(y << 8) | i] = STONE;
                    else if (wet || y < SEA)
                        b[(y << 8) | i] = bm.top === GRASS || bm.top === bv("podzol") ? (this.nV.n2(x / 18, z / 18) > 0.35 ? bv("clay") : this.nV.n2(x / 13 + 7, z / 13) > 0 ? bv("sand") : bv("dirt")) : bm.top;
                    else
                        b[(y << 8) | i] = bm.top;
                }
                else if (run <= depth)
                    b[(y << 8) | i] = bm.id === BI.badlands ? BANDS[(y + (hash2(this.seed, x >> 5, z >> 5) & 3)) % 10] : bm.fill;
                else if (bm.id === BI.badlands && y > SEA + 1)
                    b[(y << 8) | i] = BANDS[y % 10];
                else if (run <= depth + (bm.under === bv("sandstone") ? 4 : 0))
                    b[(y << 8) | i] = bm.under;
                else
                    break;
            }
            b[i] = BED;
            for (let y = 1; y < 4; y++)
                if ((hash3(this.seed, x, y, z) & 3) >= y)
                    b[(y << 8) | i] = BED;
        }
        this.ores(cx, cz, b);
        this.trees(cx, cz, b);
        this.plants(cx, cz, b, biome);
        stampStructures(this, cx, cz, b, loot);
        // Frost.
        for (let i = 0; i < 256; i++)
            if (BIOMES[biome[i]].cold) {
                let y = WH - 2;
                while (y > 0 && b[(y << 8) | i] === AIRV)
                    y--;
                const v = b[(y << 8) | i], d = bdef(v);
                if (v === WATERV) {
                    if (y === SEA)
                        b[(y << 8) | i] = ICE;
                }
                else if (d.opaque || d.name.endsWith("_leaves")) {
                    b[((y + 1) << 8) | i] = SNOWL;
                    if (v === GRASS)
                        b[(y << 8) | i] = GRASS | 1;
                }
            }
        return { b, biome, loot };
    }
    caves(cx, cz, b, top) {
        const N = WH / 4 + 1, X0 = cx * 16, Z0 = cz * 16;
        let maxTop = 0;
        for (let i = 0; i < 256; i++)
            maxTop = Math.max(maxTop, top[i]);
        const ny = Math.min(N, (maxTop >> 2) + 3);
        const a = new Float32Array(25 * N), c = new Float32Array(25 * N), g = new Float32Array(25 * N);
        for (let j = 0; j < 5; j++)
            for (let i = 0; i < 5; i++)
                for (let y = 0; y < ny; y++) {
                    const q = (j * 5 + i) * N + y, x = X0 + i * 4, z = Z0 + j * 4, wy = y * 4;
                    a[q] = this.nA.n3(x / 46 + 300, wy / 30, z / 46);
                    c[q] = this.nB.n3(x / 46, wy / 30, z / 46 + 300);
                    g[q] = wy < 52 ? this.nB.f3(x / 74 - 200, wy / 34, z / 74, 2) : -1;
                }
        for (let z = 0; z < 16; z++)
            for (let x = 0; x < 16; x++) {
                const i = (z << 4) | x, tp = top[i], wet = tp < SEA + 1, q0 = ((z >> 2) * 5 + (x >> 2)) * N, u = (x & 3) / 4, v = (z & 3) / 4, end = wet ? tp - 7 : tp;
                const at = (f, y) => { const q = q0 + (y >> 2), w = (y & 3) / 4; const s = (o) => f[q + o] + (f[q + o + 1] - f[q + o]) * w; return lerp(lerp(s(0), s(N), u), lerp(s(5 * N), s(6 * N), u), v); };
                for (let y = 4; y <= end; y++) {
                    const k = (y << 8) | i;
                    if (b[k] !== STONE)
                        continue;
                    const p = at(a, y), r = at(c, y), open = y > tp - 8 ? 0.6 : 1, tube = p * p + r * r < 0.0085 * open * (1 + clamp((40 - y) / 60, 0, 0.6)), hall = y < 50 && at(g, y) > 0.4 + Math.max(0, y - 34) * 0.02;
                    if (tube || hall)
                        b[k] = y < 11 ? LAVAV : AIRV;
                }
            }
    }
    ores(cx, cz, b) {
        const r = new Rng(hash2(this.seed + 101, cx, cz));
        const vein = (v, count, size, lo, hi, host = STONE) => { for (let n = 0; n < count; n++) {
            let x = r.int(16), y = r.range(lo, hi), z = r.int(16);
            const k = size > 1 ? r.range(Math.max(1, size >> 1), size) : 1;
            for (let s = 0; s < k; s++) {
                if (x >= 0 && x < 16 && z >= 0 && z < 16 && y > 0 && y < WH && b[idx(x, y, z)] === host)
                    b[idx(x, y, z)] = v;
                const d = r.int(6);
                if (d === 0)
                    x++;
                else if (d === 1)
                    x--;
                else if (d === 2)
                    y++;
                else if (d === 3)
                    y--;
                else if (d === 4)
                    z++;
                else
                    z--;
            }
        } };
        if (this.dim === 1) {
            vein(bv("quartz_ore"), 18, 12, 6, 118, CINDER);
            vein(bv("gold_ore"), 5, 7, 6, 118, CINDER);
            vein(bv("magma_rock"), 5, 26, 24, 40, CINDER);
            vein(bv("gravel"), 2, 30, 20, 90, CINDER);
            return;
        }
        const blob = (v, count, lo, hi) => { for (let n = 0; n < count; n++) {
            const x = r.int(16), y = r.range(lo, hi), z = r.int(16), R = r.range(2, 3);
            for (let dy = -R; dy <= R; dy++)
                for (let dz = -R; dz <= R; dz++)
                    for (let dx = -R; dx <= R; dx++) {
                        const X = x + dx, Y = y + dy, Z = z + dz;
                        if (X < 0 || X > 15 || Z < 0 || Z > 15 || Y < 1 || dx * dx + dy * dy + dz * dz > R * R + 1)
                            continue;
                        if (b[idx(X, Y, Z)] === STONE)
                            b[idx(X, Y, Z)] = v;
                    }
        } };
        blob(bv("granite"), 4, 6, 80);
        blob(bv("diorite"), 4, 6, 80);
        blob(bv("andesite"), 4, 6, 80);
        blob(bv("dirt"), 4, 8, 100);
        blob(bv("gravel"), 3, 8, 90);
        vein(bv("coal_ore"), 20, 16, 6, 120);
        vein(bv("iron_ore"), 20, 8, 5, 64);
        vein(bv("gold_ore"), 2, 8, 5, 32);
        vein(bv("spark_ore"), 8, 7, 4, 16);
        vein(bv("diamond_ore"), 1, 8, 4, 16);
        if (r.chance(0.6))
            vein(bv("diamond_ore"), 1, 4, 4, 14);
        vein(bv("lapis_ore"), 1, 7, 6, 30);
        vein(bv("emerald_ore"), 2, 1, 6, 32);
    }
    /** Trees may lean over chunk borders, so each chunk also draws the parts of its neighbours' trees that reach into it. */
    trees(cx, cz, b) {
        const X0 = cx * 16, Z0 = cz * 16;
        const put = (x, y, z, v, soft = true) => { x -= X0; z -= Z0; if (x < 0 || x > 15 || z < 0 || z > 15 || y < 1 || y >= WH)
            return; const k = idx(x, y, z), o = b[k]; if (o === AIRV || (!soft && !bdef(o).opaque) || (o >> 4 === SNOWL >> 4))
            b[k] = v; };
        for (let dz = -1; dz <= 1; dz++)
            for (let dx = -1; dx <= 1; dx++) {
                const nx = cx + dx, nz = cz + dz, r = new Rng(hash2(this.seed + 11, nx, nz)), mid = BIOMES[this.at(nx * 16 + 8, nz * 16 + 8).biome];
                let n = Math.floor(mid.density) + (r.next() < mid.density % 1 ? 1 : 0);
                if (!n)
                    continue;
                const used = [];
                while (n-- > 0) {
                    const x = nx * 16 + r.int(16), z = nz * 16 + r.int(16), seed = r.int(1e9), reach = 4;
                    let close = false;
                    for (let i = 0; i < used.length; i += 2)
                        if (Math.abs(used[i] - x) + Math.abs(used[i + 1] - z) < 3)
                            close = true;
                    if (close)
                        continue;
                    used.push(x, z);
                    if (x < X0 - reach || x > X0 + 15 + reach || z < Z0 - reach || z > Z0 + 15 + reach)
                        continue;
                    const g = this.at(x, z), bm = BIOMES[g.biome];
                    if (g.y < SEA || !bm.trees.length || (bm.top !== GRASS && bm.top !== bv("podzol")))
                        continue;
                    if (bm.id === BI.hills && g.y > 98)
                        continue;
                    const rr = new Rng(seed);
                    let w = 0;
                    for (const t of bm.trees)
                        w += t[1];
                    let p = rr.next() * w, kind = bm.trees[0][0];
                    for (const t of bm.trees) {
                        p -= t[1];
                        if (p <= 0) {
                            kind = t[0];
                            break;
                        }
                    }
                    if (dx === 0 && dz === 0) {
                        const under = b[idx(x - X0, g.y, z - Z0)];
                        if (under >> 4 !== GRASS >> 4 && under >> 4 !== B.podzol)
                            continue;
                    }
                    growTree(kind, x, g.y + 1, z, rr, put);
                }
            }
    }
    plants(cx, cz, b, biome) {
        const r = new Rng(hash2(this.seed + 21, cx, cz)), X0 = cx * 16, Z0 = cz * 16, surf = (x, z) => { let y = WH - 2; while (y > 1 && (b[idx(x, y, z)] === AIRV || bdef(b[idx(x, y, z)]).filter < 15) && b[idx(x, y, z)] !== WATERV)
            y--; return y; };
        const bm = BIOMES[biome[136]], g = (v) => v >> 4 === B.grass || v >> 4 === B.dirt || v >> 4 === B.podzol;
        const put = (x, y, z, v, on) => { if (x < 0 || x > 15 || z < 0 || z > 15)
            return false; if (b[idx(x, y + 1, z)] !== AIRV || !on(b[idx(x, y, z)]))
            return false; b[idx(x, y + 1, z)] = v; return true; };
        for (let n = 0; n < bm.plants * 2; n++) {
            const x = r.int(16), z = r.int(16), y = surf(x, z);
            put(x, y, z, bv(BIOMES[biome[(z << 4) | x]].cold || r.chance(bm.id === BI.taiga || bm.id === BI.oldpine ? 0.6 : 0.08) ? "fern" : "tall_grass"), g);
        }
        const F = { [BI.meadow]: ["daisy", "cornflower", "poppy", "tulip", "allium", "dandelion", "bluebell"], [BI.swamp]: ["bluebell"], [BI.forest]: ["dandelion", "poppy", "bluebell"], [BI.jungle]: ["moonpetal", "poppy"], [BI.dusk]: ["moonpetal"] };
        for (let n = 0; n < bm.flowers; n++) {
            const kind = r.pick(F[bm.id] ?? ["dandelion", "poppy", "daisy"]), x0 = r.int(16), z0 = r.int(16);
            for (let k = 0; k < 5; k++) {
                const x = x0 + r.range(-3, 3), z = z0 + r.range(-3, 3);
                if (x < 0 || x > 15 || z < 0 || z > 15)
                    continue;
                put(x, surf(x, z), z, bv(kind), g);
            }
        }
        if (bm.id === BI.desert || bm.id === BI.badlands) {
            for (let n = 0; n < 4; n++) {
                const x = r.range(1, 14), z = r.range(1, 14), y = surf(x, z), h = r.range(1, 3);
                if (r.chance(0.45)) {
                    let free = b[idx(x, y, z)] >> 4 === B.sand || b[idx(x, y, z)] >> 4 === B.red_sand;
                    for (let k = 1; k <= h; k++)
                        for (let d = 0; d < 4; d++)
                            if (b[idx(x + DIRX[d], y + k, z + DIRZ[d])] !== AIRV)
                                free = false;
                    if (free && b[idx(x, y + 1, z)] === AIRV)
                        for (let k = 1; k <= h; k++)
                            b[idx(x, y + k, z)] = bv("cactus");
                }
                else
                    put(x, y, z, bv("dead_bush"), (v) => bdef(v).name.includes("sand") || bdef(v).name === "terracotta");
            }
        }
        for (let n = 0; n < 10; n++) {
            const x = r.range(1, 14), z = r.range(1, 14), y = surf(x, z), u = b[idx(x, y, z)] >> 4;
            if (y !== SEA || !(u === B.sand || u === B.grass || u === B.dirt) || b[idx(x, y + 1, z)] !== AIRV)
                continue;
            let wet = false;
            for (let d = 0; d < 4; d++)
                if (b[idx(x + DIRX[d], y, z + DIRZ[d])] === WATERV)
                    wet = true;
            if (wet) {
                const h = r.range(1, 3);
                for (let k = 1; k <= h; k++)
                    b[idx(x, y + k, z)] = bv("sugar_cane");
            }
        }
        if (bm.id === BI.swamp || bm.id === BI.jungle)
            for (let n = 0; n < 8; n++) {
                const x = r.int(16), z = r.int(16);
                if (b[idx(x, SEA, z)] === WATERV && b[idx(x, SEA + 1, z)] === AIRV)
                    b[idx(x, SEA + 1, z)] = bv("lily_pad");
            }
        const patch = (kind, p) => { if (!r.chance(p))
            return; const x0 = r.int(16), z0 = r.int(16); for (let k = 0; k < 9; k++) {
            const x = x0 + r.range(-4, 4), z = z0 + r.range(-4, 4);
            if (x < 0 || x > 15 || z < 0 || z > 15)
                continue;
            put(x, surf(x, z), z, bv(kind, kind === "berry_bush" ? 1 : 0), g);
        } };
        if (!bm.dry) {
            patch("pumpkin", 0.03);
            if (bm.id === BI.jungle)
                patch("melon", 0.25);
        }
        if (bm.id === BI.taiga || bm.id === BI.oldpine || bm.id === BI.snowtaiga || bm.id === BI.forest)
            patch("berry_bush", 0.18);
        if (bm.id === BI.dusk || bm.id === BI.swamp || bm.id === BI.oldpine) {
            patch("red_mushroom", 0.4);
            patch("brown_mushroom", 0.4);
        }
        // Mushrooms in caves.
        for (let n = 0; n < 5; n++) {
            const x = r.int(16), z = r.int(16), y = r.range(12, 50);
            if (b[idx(x, y, z)] === AIRV && b[idx(x, y - 1, z)] === STONE)
                b[idx(x, y, z)] = bv(r.chance(0.5) ? "red_mushroom" : "brown_mushroom");
        }
        void X0;
        void Z0;
    }
    cinder(cx, cz, b, biome, loot) {
        const l = this.lat(cx, cz), col = new Float32Array(LY), r = new Rng(hash2(this.seed + 31, cx, cz)), TOP = 127;
        for (let z = 0; z < 16; z++)
            for (let x = 0; x < 16; x++) {
                const i = (z << 4) | x, ash = this.field(l, x, z, 2) > 0.18;
                biome[i] = ash ? BI.ashen : BI.cinder;
                this.column(l, x, z, col);
                for (let y = 0; y <= TOP; y++) {
                    const q = y >> 3, w = (y & 7) / 8;
                    b[(y << 8) | i] = col[q] + (col[q + 1] - col[q]) * w > 0 ? CINDER : y <= 31 ? LAVAV : AIRV;
                }
                for (let k = 0; k < 4; k++) {
                    if (r.int(4) >= k) {
                        b[(k << 8) | i] = BED;
                        b[((TOP - k) << 8) | i] = BED;
                    }
                }
                for (let y = 100; y > 30; y--)
                    if (b[(y << 8) | i] === CINDER && b[((y + 1) << 8) | i] === AIRV) {
                        const p = this.nV.n2((cx * 16 + x) / 24, (cz * 16 + z) / 24);
                        if (ash || (y < 36 && p > 0.3))
                            for (let k = 0; k < 3; k++)
                                if (b[((y - k) << 8) | i] === CINDER)
                                    b[((y - k) << 8) | i] = bv("ember_sand");
                    }
            }
        this.ores(cx, cz, b);
        for (let n = 0; n < 5; n++) {
            let x = r.range(2, 13), z = r.range(2, 13), y = r.range(50, 116);
            while (y < 118 && b[idx(x, y, z)] === AIRV)
                y++;
            if (b[idx(x, y, z)] !== CINDER || b[idx(x, y - 1, z)] !== AIRV)
                continue;
            y--;
            for (let k = 0; k < 40; k++) {
                const X = x + r.range(-2, 2), Y = y - r.int(4), Z = z + r.range(-2, 2);
                if (X < 0 || X > 15 || Z < 0 || Z > 15 || b[idx(X, Y, Z)] !== AIRV)
                    continue;
                if (k === 0 || [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([a, c, e]) => X + a >= 0 && X + a < 16 && Z + e >= 0 && Z + e < 16 && b[idx(X + a, Y + c, Z + e)] === bv("glowrock")))
                    b[idx(X, Y, Z)] = bv("glowrock");
            }
            x = z = 0;
        }
        for (let n = 0; n < 24; n++) {
            const x = r.int(16), z = r.int(16), y = r.range(32, 95);
            if (b[idx(x, y, z)] === AIRV && b[idx(x, y - 1, z)] === bv("ember_sand") && r.chance(0.6))
                b[idx(x, y, z)] = bv("ember_wart");
        }
        stampStructures(this, cx, cz, b, loot);
        return { b, biome, loot };
    }
    /** A dry, open place to start near the middle of the world. */
    spawn() {
        if (this.type === "arena")
            return [0, 42, 0];
        for (let r = 0; r < 140; r++)
            for (let k = 0; k < 8; k++) {
                const x = [0, 1, 1, 1, 0, -1, -1, -1][k] * r * 14, z = [1, 1, 0, -1, -1, -1, 0, 1][k] * r * 14, g = this.at(x, z);
                if (g.y > SEA && g.y < 92 && ![BI.ocean, BI.deep, BI.icesea, BI.river, BI.badlands, BI.desert].includes(g.biome))
                    return [x, g.y + 1, z];
            }
        return [0, SEA + 2, 0];
    }
}
/** Draws a tree. Also used when a sapling grows. */
export function growTree(kind, x, y, z, r, put) {
    const wood = kind === "swampoak" || kind === "bush" ? "oak" : kind.replace("big", ""), log = bv(wood + "_log"), leaf = bv(wood + "_leaves");
    const ball = (cx, cy, cz, R, flat = 1) => { const q = Math.ceil(R); for (let dy = -q; dy <= q; dy++)
        for (let dz = -q; dz <= q; dz++)
            for (let dx = -q; dx <= q; dx++) {
                const d = dx * dx + dy * dy * flat + dz * dz;
                if (d <= R * R + 0.4 && (d < R * R - 1.2 || r.chance(0.72)))
                    put(cx + dx, cy + dy, cz + dz, leaf);
            } };
    const trunk = (h) => { for (let k = 0; k < h; k++)
        put(x, y + k, z, log, false); };
    switch (kind) {
        case "oak":
        case "birch":
        case "swampoak": {
            if (kind === "oak" && r.chance(0.12)) {
                const h = r.range(7, 10);
                trunk(h);
                ball(x, y + h, z, 2.4);
                for (let k = 0; k < 4; k++) {
                    const d = r.int(4), l = r.range(1, 2), yy = y + h - r.range(2, 4);
                    for (let q = 1; q <= l; q++)
                        put(x + DIRX[d] * q, yy, z + DIRZ[d] * q, log | (d & 1 ? 1 : 2), false);
                    ball(x + DIRX[d] * l, yy + 1, z + DIRZ[d] * l, 1.8);
                }
                return;
            }
            const h = kind === "birch" ? r.range(5, 7) : r.range(4, 6), w = kind === "swampoak" ? 3 : 2;
            for (let k = h - 3; k <= h; k++) {
                const R = k >= h - 1 ? w - 1 : w;
                for (let dz = -R; dz <= R; dz++)
                    for (let dx = -R; dx <= R; dx++) {
                        const c = Math.abs(dx) === R && Math.abs(dz) === R;
                        if (c && (k === h || !r.chance(0.5)))
                            continue;
                        put(x + dx, y + k, z + dz, leaf);
                    }
            }
            trunk(h);
            return;
        }
        case "pine": {
            const h = r.range(6, 10), bare = r.range(1, 2);
            put(x, y + h, z, leaf);
            let R = 0, m = 1;
            for (let k = h - 1; k >= bare + 1; k--) {
                for (let dz = -R; dz <= R; dz++)
                    for (let dx = -R; dx <= R; dx++)
                        if (R < 1 || Math.abs(dx) !== R || Math.abs(dz) !== R)
                            put(x + dx, y + k, z + dz, leaf);
                if (R >= m) {
                    R = m > 1 ? 1 : 0;
                    m = Math.min(3, m + 1);
                }
                else
                    R++;
            }
            trunk(h);
            return;
        }
        case "bigpine": {
            const h = r.range(15, 21);
            for (let k = 5; k < h + 2; k++) {
                const t = 1 - (k - 5) / (h - 3), R = k % 3 === 0 ? 3.4 * t + 0.8 : 2.2 * t + 0.5;
                const q = Math.ceil(R);
                for (let dz = -q; dz <= q; dz++)
                    for (let dx = -q; dx <= q; dx++)
                        if (dx * dx + dz * dz <= R * R)
                            put(x + dx, y + k, z + dz, leaf);
            }
            for (let k = 0; k < h; k++) {
                put(x, y + k, z, log, false);
                if (k < h - 6) {
                    put(x + 1, y + k, z, log, false);
                    put(x, y + k, z + 1, log, false);
                    put(x + 1, y + k, z + 1, log, false);
                }
            }
            return;
        }
        case "acacia": {
            const h = r.range(4, 6), d = r.int(4), a = r.range(1, 2);
            for (let k = 0; k < h; k++) {
                const s = Math.max(0, k - (h - a - 1));
                put(x + DIRX[d] * s, y + k, z + DIRZ[d] * s, log, false);
            }
            const X = x + DIRX[d] * a, Z = z + DIRZ[d] * a;
            for (let dz = -3; dz <= 3; dz++)
                for (let dx = -3; dx <= 3; dx++) {
                    if (Math.abs(dx) + Math.abs(dz) < 5)
                        put(X + dx, y + h - 1, Z + dz, leaf);
                    if (Math.abs(dx) + Math.abs(dz) < 3)
                        put(X + dx, y + h, Z + dz, leaf);
                }
            return;
        }
        case "duskwood": {
            const h = r.range(6, 8);
            for (let k = h - 2; k <= h; k++) {
                const R = k === h ? 2.2 : 3.4, q = Math.ceil(R);
                for (let dz = -q; dz <= q + 1; dz++)
                    for (let dx = -q; dx <= q + 1; dx++) {
                        const a = dx - 0.5, c = dz - 0.5;
                        if (a * a + c * c <= R * R + 0.5)
                            put(x + dx, y + k, z + dz, leaf);
                    }
            }
            for (let k = 0; k < h; k++)
                for (let q = 0; q < 4; q++)
                    put(x + (q & 1), y + k, z + (q >> 1), log, false);
            return;
        }
        case "kapok": {
            const h = r.range(6, 11);
            trunk(h);
            ball(x, y + h - 1, z, 2.5, 2.2);
            return;
        }
        case "bigkapok": {
            const h = r.range(17, 24);
            for (let k = 0; k < h; k++)
                for (let q = 0; q < 4; q++)
                    put(x + (q & 1), y + k, z + (q >> 1), log, false);
            ball(x, y + h, z, 4, 2.6);
            for (let k = 0; k < 3; k++) {
                const d = r.int(4), yy = y + r.range(8, h - 5);
                for (let q = 1; q < 3; q++)
                    put(x + DIRX[d] * q, yy, z + DIRZ[d] * q, log | (d & 1 ? 1 : 2), false);
                ball(x + DIRX[d] * 3, yy + 1, z + DIRZ[d] * 3, 1.7, 1.5);
            }
            return;
        }
        case "bush":
            put(x, y, z, log, false);
            ball(x, y + 1, z, 1.8, 1.6);
            return;
    }
}
