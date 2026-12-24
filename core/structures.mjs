// Made from src/loam/core/structures.ts by scripts/loam/sync-core.mjs. Change that file, not this one.
/** Buildings: hamlets, dungeons, mines, desert shrines, watchtowers, sunken wrecks and the keep of the Cinderdeep. */
import { B, SEA, WH, bv, bdef, DIRX, DIRZ } from "./blocks.mjs";
import { Rng, hash2 } from "./util.mjs";
import { BI, BIOMES } from "./gen.mjs";
const V = (n, m = 0) => bv(n, m);
const fill = (c, x0, y0, z0, x1, y1, z1, v) => { for (let y = y0; y <= y1; y++)
    for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++)
            c.set(x, y, z, v); };
const chest = (c, x, y, z, f, t) => { c.set(x, y, z, V("chest", f)); c.mark(x, y, z, t); };
const footing = (c, x0, z0, x1, z1, y, v, depth = 9) => { for (let z = z0; z <= z1; z++)
    for (let x = x0; x <= x1; x++)
        for (let k = 1; k <= depth; k++) {
            const o = c.get(x, y - k, z);
            if (o < 0)
                continue;
            if (bdef(o).opaque)
                break;
            c.set(x, y - k, z, v);
        } };
const styleFor = (b) => b === BI.desert || b === BI.badlands ? { log: V("cut_sandstone"), plank: V("sandstone"), wall: V("sandstone"), roof: "sandstone", path: V("sandstone"), door: "acacia", fence: "acacia" }
    : b === BI.savanna ? { log: V("acacia_log"), plank: V("acacia_planks"), wall: V("orange_plaster"), roof: "acacia", path: V("dirt_path"), door: "acacia", fence: "acacia" }
        : BIOMES[b]?.cold || b === BI.taiga || b === BI.oldpine ? { log: V("pine_log"), plank: V("pine_planks"), wall: V("cobblestone"), roof: "pine", path: V("dirt_path"), door: "pine", fence: "pine" }
            : { log: V("oak_log"), plank: V("oak_planks"), wall: V("white_plaster"), roof: "duskwood", path: V("dirt_path"), door: "oak", fence: "oak" };
/** A cottage with a pitched roof. `f` is the side with the door. */
function house(c, X, Z, y, f, s, kind) {
    const w = kind === "forge" ? 4 : 3, d = kind === "hall" ? 5 : 3, across = f % 2 === 0;
    const at = (a, h, b, v) => (across ? c.set(X + a, y + h, Z + (f === 0 ? b : -b), v) : c.set(X + (f === 3 ? b : -b), y + h, Z + a, v));
    const turn = (q) => (q + f) & 3; // q: 0 faces the door side
    for (let b = -d - 1; b <= d + 1; b++)
        for (let a = -w - 1; a <= w + 1; a++) {
            for (let h = 0; h < 8; h++)
                at(a, h, b, 0);
        }
    for (let b = -d; b <= d; b++)
        for (let a = -w; a <= w; a++) {
            const px = across ? X + a : X + (f === 3 ? b : -b), pz = across ? Z + (f === 0 ? b : -b) : Z + a;
            footing(c, px, pz, px, pz, y, V("cobblestone"));
            at(a, -1, b, V("cobblestone"));
            const edge = Math.abs(a) === w || Math.abs(b) === d, corner = Math.abs(a) === w && Math.abs(b) === d;
            if (!edge)
                at(a, -1, b, s.plank);
            else
                for (let h = 0; h < 3; h++)
                    at(a, h, b, corner ? s.log : h === 0 ? V("cobblestone") : s.wall);
        }
    for (const [a, b] of [[-w, 0], [w, 0], [0, -d]])
        at(a, 1, b, V("glass_pane"));
    at(-2, 1, d, V("glass_pane"));
    at(2, 1, d, V("glass_pane"));
    at(0, 0, d, V(s.door + "_door", turn(0)));
    at(0, 1, d, V(s.door + "_door", turn(0) | 8));
    const stair = (q) => V(s.roof + "_stairs", q);
    for (let k = 0; k <= w + 1; k++)
        for (let b = -d - 1; b <= d + 1; b++) {
            const a = w + 1 - k, h = 2 + k;
            if (a === 0) {
                at(0, h, b, V(s.roof + "_slab"));
                break;
            }
        }
    for (let b = -d - 1; b <= d + 1; b++)
        for (let k = 0; k <= w; k++) {
            const a = w + 1 - k, h = 2 + k, L = across ? 3 : 0, R = across ? 1 : 2;
            at(-a, h, b, stair(L));
            at(a, h, b, stair(R));
            if (Math.abs(b) === d && k > 0)
                for (let q = -a + 1; q < a; q++)
                    if (h > 2)
                        at(q, h, b, s.plank);
        }
    for (let b = -d - 1; b <= d + 1; b++)
        at(0, 3 + w, b, V(s.roof + "_slab"));
    at(1, 2, d + 1, 0);
    at(w - 1, 2, 0, V("torch", 0) && 0);
    at(0, 2, -d + 1, V("torch", 1 + turn(0)));
    if (kind === "forge") {
        at(-w + 1, 0, -d + 1, V("furnace", turn(0)));
        at(-w + 2, 0, -d + 1, V("furnace", turn(0)));
        at(w - 1, 0, -d + 1, V("anvil", turn(1) & 1));
        const p = across ? [X + (w - 2), Z + (f === 0 ? -d + 1 : d - 1)] : [X + (f === 3 ? -d + 1 : d - 1), Z + w - 2];
        chest(c, p[0], y, p[1], turn(0), "forge");
    }
    else if (kind === "library") {
        for (let a = -w + 1; a < w; a++)
            if (a)
                for (let h = 0; h < 2; h++)
                    at(a, h, -d + 1, V("bookshelf"));
        at(w - 1, 0, 0, V("workbench", turn(0)));
    }
    else {
        const p = across ? [X + w - 1, Z + (f === 0 ? -d + 1 : d - 1)] : [X + (f === 3 ? -d + 1 : d - 1), Z + w - 1];
        chest(c, p[0], y, p[1], turn(0), "cottage");
        at(-w + 1, 0, 0, V("workbench", turn(0)));
        const bx = -w + 1;
        at(bx, 0, -d + 2, V("bed", turn(0)));
        at(bx, 0, -d + 1, V("bed", turn(2) | 8));
        at(bx, 0, -d + 2, V("bed", turn(2)));
    }
    const m = across ? [X, Z] : [X, Z];
    c.mark(m[0], y, m[1], "npc:tinker");
}
function farm(c, X, Z, y, s) {
    footing(c, X - 4, Z - 3, X + 4, Z + 3, y, V("dirt"));
    fill(c, X - 4, y, Z - 3, X + 4, y + 4, Z + 3, 0);
    const kind = c.r.pick(["wheat", "carrots", "potatoes", "beetroots"]);
    for (let z = -3; z <= 3; z++)
        for (let x = -4; x <= 4; x++) {
            const e = Math.abs(x) === 4 || Math.abs(z) === 3;
            c.set(X + x, y - 1, Z + z, e ? s.log : x === 0 ? V("water") : V("farmland", 7));
            if (!e && x)
                c.set(X + x, y, Z + z, V(kind, c.r.range(2, 7)));
        }
}
function well(c, X, Z, y, s) {
    footing(c, X - 2, Z - 2, X + 2, Z + 2, y, V("cobblestone"));
    fill(c, X - 2, y, Z - 2, X + 2, y + 5, Z + 2, 0);
    for (let z = -2; z <= 2; z++)
        for (let x = -2; x <= 2; x++) {
            const i = Math.abs(x) < 2 && Math.abs(z) < 2;
            c.set(X + x, y - 1, Z + z, V("cobblestone"));
            if (i && !(x || z)) {
                for (let k = 1; k < 5; k++)
                    c.set(X, y - k, Z, V("water"));
                c.set(X, y - 5, Z, V("cobblestone"));
            }
            if (i && (x || z))
                c.set(X + x, y, Z + z, V("cobblestone"));
            if (Math.abs(x) === 1 && Math.abs(z) === 1) {
                c.set(X + x, y + 1, Z + z, V(s.fence + "_fence"));
                c.set(X + x, y + 2, Z + z, V(s.fence + "_fence"));
            }
            if (i)
                c.set(X + x, y + 3, Z + z, V("cobblestone_slab"));
        }
    c.set(X, y + 2, Z, V("lantern_pumpkin", 0));
}
function hamlet(c, X, Z, box) {
    const g = c.g.at(X, Z), s = styleFor(g.biome), plots = [[0, 0, "well"]], ring = [[13, 0], [-13, 0], [0, 13], [0, -13], [13, 14], [-13, 14], [14, -13], [-14, -13], [27, 2], [-27, -2]];
    const kinds = ["cottage", "forge", "farm", "library", "cottage", "hall", "farm", "cottage", "cottage", "farm"], n = c.r.range(5, 10);
    for (let i = 0; i < n; i++)
        plots.push([ring[i][0] + c.r.range(-1, 1), ring[i][1] + c.r.range(-1, 1), kinds[i]]);
    for (const [dx, dz, k] of plots) {
        const seed = c.r.int(1e9), x = X + dx, z = Z + dz, h = c.g.at(x, z);
        if (h.y < SEA || h.y > 100)
            continue;
        if (dx || dz) {
            const steps = Math.max(Math.abs(dx), Math.abs(dz));
            for (let q = 3; q < steps - 3; q++) {
                const px = X + Math.round((dx * q) / steps), pz = Z + Math.round((dz * q) / steps);
                for (const [ox, oz] of [[0, 0], [1, 0], [0, 1]]) {
                    if (!box(px + ox, pz + oz, 1))
                        continue;
                    const gy = c.g.at(px + ox, pz + oz).y;
                    if (gy >= SEA) {
                        c.set(px + ox, gy, pz + oz, s.path);
                        c.set(px + ox, gy + 1, pz + oz, 0);
                        c.set(px + ox, gy + 2, pz + oz, 0);
                    }
                    else
                        c.set(px + ox, SEA, pz + oz, s.plank);
                }
            }
        }
        if (!box(x, z, 8))
            continue;
        const cc = { ...c, r: new Rng(seed) };
        if (k === "well")
            well(cc, x, z, h.y + 1, s);
        else if (k === "farm")
            farm(cc, x, z, h.y + 1, s);
        else {
            const f = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0;
            house(cc, x, z, h.y + 1, f, s, k);
        }
    }
}
function dungeon(c, X, Y, Z) {
    const w = c.r.range(2, 3), d = c.r.range(2, 3), mob = c.r.pick(["shambler", "shambler", "rattlebow", "skitter"]);
    let open = 0;
    for (let a = -w; a <= w; a++)
        for (const z of [-d - 1, d + 1]) {
            const v = c.get(X + a, Y, Z + z);
            if (v === 0)
                open++;
        }
    if (c.get(X, Y - 1, Z) === 0 && open > 6)
        return;
    for (let y = -1; y <= 4; y++)
        for (let z = -d - 1; z <= d + 1; z++)
            for (let x = -w - 1; x <= w + 1; x++) {
                const e = y === -1 || y === 4 || Math.abs(x) === w + 1 || Math.abs(z) === d + 1;
                if (e) {
                    const o = c.get(X + x, Y + y, Z + z);
                    if (o > 0 || y === -1)
                        c.set(X + x, Y + y, Z + z, V(c.r.chance(0.35) ? "mossy_cobblestone" : "cobblestone"));
                }
                else
                    c.set(X + x, Y + y, Z + z, 0);
            }
    c.set(X, Y, Z, V("spawner"));
    c.mark(X, Y, Z, "spawn:" + mob);
    chest(c, X - w, Y, Z, 3, "dungeon");
    if (c.r.chance(0.6))
        chest(c, X + w, Y, Z, 1, "dungeon");
}
function mine(c, X, Z, box) {
    const Y = c.r.range(18, 36), arms = [[X, Z, 0, 40], [X, Z, 1, 40], [X, Z, 2, 36], [X, Z, 3, 36]];
    for (let k = 0; k < 7; k++) {
        const d = c.r.int(4), o = c.r.range(8, 30);
        arms.push([X + DIRX[d] * o, Z + DIRZ[d] * o, (d + (c.r.chance(0.5) ? 1 : 3)) & 3, c.r.range(16, 30)]);
    }
    if (box(X, Z, 6)) {
        for (let y = 0; y < 6; y++)
            for (let z = -5; z <= 5; z++)
                for (let x = -5; x <= 5; x++)
                    if (x * x + z * z < 28)
                        c.set(X + x, Y + y, Z + z, y ? 0 : V("dirt"));
    }
    for (const [ax, az, d, len] of arms) {
        const rr = new Rng(c.r.int(1e9)), sx = DIRX[d], sz = DIRZ[d], ox = sz ? 1 : 0, oz = sx ? 1 : 0;
        let wet = false;
        for (let q = 0; q < len && !wet; q++) {
            const x = ax + sx * q, z = az + sz * q, web = rr.next(), crate = rr.chance(0.02), lamp = rr.chance(0.25), hole = rr.next();
            if (!box(x, z, 2))
                continue;
            if (c.get(x, Y + 3, z) >> 4 === B.water) {
                wet = true;
                break;
            }
            for (let a = -1; a <= 1; a++) {
                for (let y = 1; y <= 3; y++)
                    c.set(x + ox * a, Y + y, z + oz * a, 0);
                const u = c.get(x + ox * a, Y, z + oz * a);
                if (u >= 0 && !bdef(u).opaque)
                    c.set(x + ox * a, Y, z + oz * a, V("oak_planks"));
            }
            if (q % 5 === 2) {
                for (const a of [-1, 1]) {
                    c.set(x + ox * a, Y + 1, z + oz * a, V("oak_fence"));
                    c.set(x + ox * a, Y + 2, z + oz * a, V("oak_fence"));
                }
                for (let a = -1; a <= 1; a++)
                    c.set(x + ox * a, Y + 3, z + oz * a, V("oak_planks"));
                if (lamp)
                    c.set(x + sx, Y + 3, z + sz, V("torch", 1 + d));
            }
            else if (crate)
                chest(c, x + ox, Y + 1, z + oz, (d + 1) & 3, "mine");
            else if (web < 0.008) {
                c.set(x + ox, Y + 1, z + oz, V("spawner"));
                c.mark(x + ox, Y + 1, z + oz, "spawn:skitter");
            }
            else if (hole < 0.05)
                c.set(x - ox, Y + 1, z - oz, V("brown_mushroom"));
        }
    }
}
function shrine(c, X, Z) {
    const y = c.g.at(X, Z).y - 1;
    footing(c, X - 9, Z - 9, X + 9, Z + 9, y, V("sandstone"));
    for (let k = 0; k < 10; k++) {
        const R = 9 - k;
        for (let z = -R; z <= R; z++)
            for (let x = -R; x <= R; x++) {
                const e = Math.max(Math.abs(x), Math.abs(z)) === R;
                c.set(X + x, y + k, Z + z, e || k === 0 ? (k % 3 === 1 ? V("cut_sandstone") : V("sandstone")) : 0);
            }
    }
    for (let h = 1; h < 4; h++)
        for (let q = 5; q <= 9; q++)
            c.set(X, y + h, Z + q, 0);
    for (const [a, b] of [[-3, -3], [3, -3], [-3, 3], [3, 3]])
        for (let h = 1; h < 5; h++)
            c.set(X + a, y + h, Z + b, V("carved_sandstone"));
    c.set(X, y, Z, V("blue_plaster"));
    for (let d = 0; d < 4; d++)
        c.set(X + DIRX[d], y, Z + DIRZ[d], V("orange_plaster"));
    for (let k = 1; k < 9; k++)
        for (let z = -1; z <= 1; z++)
            for (let x = -1; x <= 1; x++)
                c.set(X + x, y - k, Z + z, k === 8 ? V("sandstone") : 0);
    for (let z = -2; z <= 2; z++)
        for (let x = -2; x <= 2; x++)
            for (let k = 1; k < 9; k++)
                if (Math.max(Math.abs(x), Math.abs(z)) === 2)
                    c.set(X + x, y - k, Z + z, V("cut_sandstone"));
    chest(c, X - 1, y - 7, Z, 3, "shrine");
    chest(c, X + 1, y - 7, Z, 1, "shrine");
    c.set(X, y - 8, Z, V("boomkeg"));
    for (let k = 1; k < 8; k++)
        c.set(X, y - k, Z + 1, V("ladder", 2));
}
function tower(c, X, Z) {
    const y = c.g.at(X, Z).y + 1, h = c.r.range(9, 13);
    footing(c, X - 3, Z - 3, X + 3, Z + 3, y, V("cobblestone"), 14);
    for (let k = -1; k <= h; k++)
        for (let z = -3; z <= 3; z++)
            for (let x = -3; x <= 3; x++) {
                const e = Math.max(Math.abs(x), Math.abs(z)) === 3, cr = Math.abs(x) === 3 && Math.abs(z) === 3;
                if (k === h) {
                    if (e && (x + z) % 2 === 0)
                        c.set(X + x, y + k, Z + z, V("stone_bricks"));
                    else
                        c.set(X + x, y + k, Z + z, 0);
                    continue;
                }
                if (e) {
                    if (k > 2 && c.r.chance(0.05))
                        c.set(X + x, y + k, Z + z, 0);
                    else
                        c.set(X + x, y + k, Z + z, V(cr ? "stone_bricks" : c.r.chance(0.3) ? "mossy_stone_bricks" : c.r.chance(0.2) ? "cracked_stone_bricks" : "stone_bricks"));
                }
                else
                    c.set(X + x, y + k, Z + z, k === -1 || k === 5 || k === h - 1 ? V("oak_planks") : 0);
            }
    c.set(X, y, Z + 3, 0);
    c.set(X, y + 1, Z + 3, 0);
    for (let k = 0; k < h; k++)
        c.set(X - 2, y + k, Z, V("ladder", 3));
    c.set(X + 2, y + 2, Z, V("torch", 2));
    c.set(X + 2, y + 8, Z, V("torch", 2));
    chest(c, X + 2, y + 6, Z + 2, 1, "tower");
    c.set(X, y + h, Z, V("spawner"));
    c.mark(X, y + h, Z, "spawn:rattlebow");
}
function wreck(c, X, Z) {
    const y = c.g.at(X, Z).y + 1;
    for (let q = -7; q <= 7; q++) {
        const w = q > 5 ? 1 : q < -5 ? 2 : 3;
        for (let x = -w; x <= w; x++) {
            c.set(X + x, y, Z + q, V("duskwood_planks"));
            const e = Math.abs(x) === w;
            for (let k = 1; k <= (q < -3 ? 5 : 3); k++)
                if (e) {
                    if (!c.r.chance(0.18))
                        c.set(X + x, y + k, Z + q, V(k === 3 ? "duskwood_log" : "duskwood_planks", k === 3 ? 2 : 0));
                }
            if (!e && !c.r.chance(0.3))
                c.set(X + x, y + 3, Z + q, V("oak_planks"));
        }
    }
    for (let k = 1; k < 9; k++)
        c.set(X, y + k, Z + 1, V("duskwood_log"));
    chest(c, X, y + 1, Z - 5, 0, "wreck");
    if (c.r.chance(0.5))
        chest(c, X + 1, y + 1, Z + 3, 0, "wreck");
}
/** The Ember Keep: bridges around a walled hall where the Ember Sovereign can be called. */
export const KEEP_Y = 64;
function keep(c, X, Z, box) {
    const Y = KEEP_Y, br = V("cinder_bricks"), fe = V("cinder_brick_fence");
    for (let d = 0; d < 4; d++) {
        const sx = DIRX[d], sz = DIRZ[d];
        for (let q = 14; q <= 52; q++) {
            const x = X + sx * q, z = Z + sz * q;
            if (!box(x, z, 4))
                continue;
            for (let a = -2; a <= 2; a++) {
                const bx = x + (sz ? a : 0), bz = z + (sx ? a : 0);
                c.set(bx, Y, bz, br);
                for (let k = 1; k <= 5; k++)
                    c.set(bx, Y + k, bz, k === 1 && Math.abs(a) === 2 ? fe : 0);
                if (q % 9 === 0 && Math.abs(a) === 2)
                    for (let k = 1; k < 60; k++) {
                        const o = c.get(bx, Y - k, bz);
                        if (o < 0 || (bdef(o).opaque && k > 3))
                            break;
                        c.set(bx, Y - k, bz, br);
                    }
            }
            if (q === 34) {
                for (let a = -4; a <= 4; a++)
                    for (let b = -4; b <= 4; b++) {
                        const e = Math.max(Math.abs(a), Math.abs(b)) === 4;
                        for (let k = 0; k <= 6; k++) {
                            const hole = k > 0 && k < 4 && (Math.abs(a) < 2 || Math.abs(b) < 2);
                            c.set(x + a, Y + k, z + b, k === 0 || k === 6 || (e && !hole) ? br : 0);
                        }
                    }
                c.set(x, Y + 1, z, V("spawner"));
                c.mark(x, Y + 1, z, "spawn:emberling");
                chest(c, x + 3, Y + 1, z + 3, 2, "keep");
                c.set(x - 3, Y + 1, z - 3, V("ember_sand"));
                c.set(x - 3, Y + 2, z - 3, V("ember_wart"));
            }
        }
    }
    for (let z = -14; z <= 14; z++)
        for (let x = -14; x <= 14; x++) {
            if (!box(X + x, Z + z, 0))
                continue;
            const m = Math.max(Math.abs(x), Math.abs(z)), door = Math.min(Math.abs(x), Math.abs(z)) < 2;
            for (let k = -1; k <= 14; k++)
                c.set(X + x, Y + k, Z + z, k <= 0 ? br : m === 14 && !(door && k < 5) ? (k % 4 === 3 ? V("magma_rock") : br) : k === 14 ? (m > 10 ? br : 0) : 0);
            if (Math.abs(x) === 9 && Math.abs(z) === 9)
                for (let k = 1; k < 14; k++)
                    c.set(X + x, Y + k, Z + z, k === 5 ? V("glowrock") : V("quartz_pillar"));
            if (m === 6 || m === 11)
                c.set(X + x, Y, Z + z, V("quartz_block"));
        }
    if (box(X, Z, 3)) {
        for (let z = -2; z <= 2; z++)
            for (let x = -2; x <= 2; x++)
                c.set(X + x, Y + 1, Z + z, Math.max(Math.abs(x), Math.abs(z)) === 2 ? V("cinder_brick_slab") : V("obsidian"));
        c.set(X, Y + 2, Z, V("crown_altar"));
    }
    if (box(X + 12, Z + 12, 1))
        chest(c, X + 12, Y + 1, Z + 12, 2, "keep");
    if (box(X - 12, Z - 12, 1))
        chest(c, X - 12, Y + 1, Z - 12, 0, "keep");
}
/** One structure per square of `size` chunks. Returns its centre, or null when this square has none. */
export function regionSpot(g, kind, size, chance, rx, rz) {
    const r = new Rng(hash2(g.seed + 7000 + kind * 131, rx, rz));
    if (!r.chance(chance))
        return null;
    const m = Math.min(5, size >> 2);
    return [(rx * size + m + r.int(size - m * 2)) * 16 + 8, (rz * size + m + r.int(size - m * 2)) * 16 + 8, r];
}
const REGION = [["hamlet", 1, 18, 0.75, 3], ["mine", 2, 16, 0.55, 4], ["shrine", 3, 16, 0.8, 1], ["tower", 4, 14, 0.6, 1], ["wreck", 5, 12, 0.7, 1]];
const okHere = (g, k, x, z) => { const a = g.at(x, z), b = a.biome; switch (k) {
    case "hamlet": return a.y >= SEA && a.y < 90 && [BI.plains, BI.meadow, BI.desert, BI.savanna, BI.taiga, BI.snow, BI.forest, BI.hills].includes(b);
    case "mine": return a.y > SEA;
    case "shrine": return b === BI.desert && a.y > SEA;
    case "tower": return a.y > SEA && a.y < 105 && ![BI.desert, BI.river, BI.beach].includes(b);
    case "wreck": return (b === BI.ocean || b === BI.deep) && a.y < SEA - 9;
} return false; };
/** The nearest structure of a kind, for compasses, tests and pictures. */
export function locate(g, kind, x, z, reach = 12) {
    let best = null, bd = 1e18;
    if (kind === "keep") {
        for (let rz = -3; rz <= 3; rz++)
            for (let rx = -3; rx <= 3; rx++) {
                const p = keepSpot(g, Math.floor(x / 320) + rx, Math.floor(z / 320) + rz), d = (p[0] - x) ** 2 + (p[1] - z) ** 2;
                if (d < bd) {
                    bd = d;
                    best = p;
                }
            }
        return best;
    }
    const R = REGION.find((r) => r[0] === kind);
    if (!R)
        return null;
    const s = R[2] * 16, cx = Math.floor(x / s), cz = Math.floor(z / s);
    for (let rz = -reach; rz <= reach; rz++)
        for (let rx = -reach; rx <= reach; rx++) {
            const p = regionSpot(g, R[1], R[2], R[3], cx + rx, cz + rz);
            if (!p)
                continue;
            const d = (p[0] - x) ** 2 + (p[1] - z) ** 2;
            if (d < bd && okHere(g, kind, p[0], p[1])) {
                bd = d;
                best = [p[0], p[1]];
            }
        }
    return best;
}
const keepSpot = (g, rx, rz) => { const r = new Rng(hash2(g.seed + 9001, rx, rz)); return [(rx * 20 + 6 + r.int(8)) * 16 + 8, (rz * 20 + 6 + r.int(8)) * 16 + 8]; };
export function stampStructures(g, cx, cz, b, loot) {
    const X0 = cx * 16, Z0 = cz * 16, k = (x, y, z) => (y << 8) | ((z - Z0) << 4) | (x - X0), inside = (x, z) => x >= X0 && x < X0 + 16 && z >= Z0 && z < Z0 + 16;
    const set = (x, y, z, v) => { if (inside(x, z) && y > 0 && y < WH)
        b[k(x, y, z)] = v; }, get = (x, y, z) => (inside(x, z) && y >= 0 && y < WH ? b[k(x, y, z)] : -1);
    const mark = (x, y, z, t) => { if (inside(x, z))
        loot.push({ i: k(x, y, z), t }); }, box = (x, z, r) => x + r >= X0 && x - r < X0 + 16 && z + r >= Z0 && z - r < Z0 + 16;
    if (g.dim === 1) {
        const rx = Math.floor(cx / 20), rz = Math.floor(cz / 20);
        for (let a = -1; a <= 1; a++)
            for (let d = -1; d <= 1; d++) {
                const p = keepSpot(g, rx + a, rz + d);
                if (box(p[0], p[1], 58))
                    keep({ set, get, mark, r: new Rng(hash2(g.seed + 9002, p[0], p[1])), g }, p[0], p[1], box);
            }
        return;
    }
    const flat = g.type === "flat";
    for (const [name, kind, size, chance, reach] of REGION) {
        if (flat && name !== "hamlet" && name !== "mine")
            continue;
        const R = reach * 16;
        for (let rz = Math.floor((Z0 - R) / 16 / size); rz <= Math.floor((Z0 + 16 + R) / 16 / size); rz++)
            for (let rx = Math.floor((X0 - R) / 16 / size); rx <= Math.floor((X0 + 16 + R) / 16 / size); rx++) {
                const p = regionSpot(g, kind, size, chance, rx, rz);
                if (!p || !box(p[0], p[1], R) || !okHere(g, name, p[0], p[1]))
                    continue;
                const c = { set, get, mark, r: p[2], g };
                if (name === "hamlet")
                    hamlet(c, p[0], p[1], box);
                else if (name === "mine")
                    mine(c, p[0], p[1], box);
                else if (name === "shrine")
                    shrine(c, p[0], p[1]);
                else if (name === "tower")
                    tower(c, p[0], p[1]);
                else
                    wreck(c, p[0], p[1]);
            }
    }
    const r = new Rng(hash2(g.seed + 41, cx, cz));
    if (r.chance(0.11))
        dungeon({ set, get, mark, r, g }, X0 + 8, r.range(12, 46), Z0 + 8);
}
/** What chests in each place hold: [item, min, max, weight]. */
export const LOOT = {
    cottage: { rolls: [3, 6], of: [["bread", 1, 4, 10], ["apple", 1, 5, 10], ["carrot", 1, 5, 6], ["potato", 1, 5, 6], ["wheat_seeds", 1, 5, 8], ["string", 1, 4, 5], ["stick", 1, 6, 5], ["oak_sapling", 1, 3, 5], ["emerald", 1, 2, 2], ["torch", 2, 8, 6], ["paper", 1, 4, 4]] },
    forge: { rolls: [4, 8], of: [["iron_ingot", 1, 5, 12], ["gold_ingot", 1, 3, 5], ["diamond", 1, 3, 2], ["apple", 1, 3, 10], ["bread", 1, 3, 10], ["iron_pickaxe", 1, 1, 5], ["iron_sword", 1, 1, 5], ["iron_chestplate", 1, 1, 4], ["iron_helmet", 1, 1, 4], ["iron_boots", 1, 1, 4], ["obsidian", 3, 7, 5], ["coal", 2, 8, 10]] },
    dungeon: { rolls: [4, 8], of: [["bone", 1, 8, 10], ["gunpowder", 1, 8, 10], ["string", 1, 8, 10], ["spoiled_meat", 1, 8, 10], ["bread", 1, 2, 8], ["iron_ingot", 1, 4, 8], ["gold_ingot", 1, 4, 5], ["spark_dust", 1, 4, 6], ["name_tag", 1, 1, 6], ["golden_apple", 1, 1, 4], ["@book", 1, 1, 6], ["bucket", 1, 1, 6], ["chain_chestplate", 1, 1, 3], ["chain_helmet", 1, 1, 3], ["sunburst_apple", 1, 1, 1]] },
    mine: { rolls: [3, 7], of: [["coal", 3, 8, 10], ["iron_ingot", 1, 5, 9], ["gold_ingot", 1, 3, 5], ["spark_dust", 4, 9, 6], ["lapis", 4, 9, 6], ["diamond", 1, 2, 3], ["torch", 4, 16, 10], ["bread", 1, 3, 10], ["melon_slice", 1, 4, 6], ["iron_pickaxe", 1, 1, 3], ["name_tag", 1, 1, 5], ["@book", 1, 1, 5], ["golden_apple", 1, 1, 2]] },
    shrine: { rolls: [4, 7], of: [["gold_ingot", 2, 7, 12], ["iron_ingot", 1, 5, 10], ["emerald", 1, 3, 8], ["diamond", 1, 3, 4], ["bone", 4, 6, 10], ["spoiled_meat", 3, 7, 10], ["golden_apple", 1, 1, 5], ["@book", 1, 1, 7], ["sunburst_apple", 1, 1, 1], ["golden_sword", 1, 1, 4]] },
    tower: { rolls: [3, 6], of: [["arrow", 6, 20, 12], ["bow", 1, 1, 5], ["bone", 2, 6, 8], ["iron_ingot", 1, 4, 8], ["bread", 1, 3, 8], ["chain_boots", 1, 1, 4], ["chain_leggings", 1, 1, 4], ["emerald", 1, 3, 5], ["@book", 1, 1, 5], ["shield", 1, 1, 4]] },
    wreck: { rolls: [4, 7], of: [["raw_fish", 1, 6, 8], ["gold_nugget", 3, 12, 10], ["iron_ingot", 1, 5, 9], ["emerald", 1, 4, 6], ["diamond", 1, 2, 3], ["lapis", 1, 10, 7], ["compass", 1, 1, 5], ["fishing_rod", 1, 1, 5], ["paper", 1, 9, 6], ["@book", 1, 1, 5], ["sponge", 1, 3, 4]] },
    keep: { rolls: [4, 8], of: [["gold_ingot", 2, 6, 12], ["iron_ingot", 1, 5, 8], ["diamond", 1, 3, 6], ["ember_wart", 3, 7, 8], ["golden_sword", 1, 1, 5], ["golden_chestplate", 1, 1, 5], ["obsidian", 2, 4, 5], ["golden_apple", 1, 2, 5], ["@book", 1, 1, 8], ["quartz", 4, 12, 8]] },
};
