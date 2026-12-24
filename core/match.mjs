// Made from src/loam/core/match.ts by scripts/loam/sync-core.mjs. Change that file, not this one.
/** Duels, free-for-all and last-one-standing, for real players online or against clearly labelled computer opponents offline. */
import { B, bv, WOODS } from "./blocks.mjs";
import { I, idef, st } from "./items.mjs";
import { BOT_NAMES, SKILLS, addBot, tickBot } from "./bots.mjs";
import { hash2 } from "./util.mjs";
import { posKey } from "./sim.mjs";
const e = (n, en, k = 1) => ({ ...st(n, k), e: en });
const suit = (m, en) => ["helmet", "chestplate", "leggings", "boots"].map((p) => (en ? e(`${m}_${p}`, en) : st(`${m}_${p}`)));
export const KITS = {
    sword: { name: "Sword & Shield", note: "Iron armour, diamond sword, shield and two golden apples.", bar: [st("diamond_sword"), st("iron_axe"), null, st("golden_apple", 2), st("steak", 16)], armour: suit("iron"), off: st("shield") },
    axe: { name: "Axe Duel", note: "Iron armour, diamond axe and shield. Break their guard!", bar: [st("diamond_axe"), st("stone_sword"), null, st("golden_apple", 1), st("steak", 16)], armour: suit("iron"), off: st("shield") },
    archer: { name: "Archer", note: "A strong bow, light armour and a short blade.", bar: [e("bow", { power: 2, unbreaking: 3 }), st("stone_sword"), null, st("golden_apple", 1), st("steak", 16)], armour: suit("chain"), off: null, bag: [st("arrow", 48)] },
    champion: { name: "Champion", note: "Enchanted diamond gear, bow, pearls and brews.", bar: [e("diamond_sword", { sharpness: 3, sweep_guard: 1, unbreaking: 3 }), e("diamond_axe", { sharpness: 1, unbreaking: 3 }), e("bow", { power: 2, unbreaking: 3 }), st("golden_apple", 5), st("blink_pearl", 4), st("healing_brew"), st("healing_brew"), st("strength_brew"), st("steak", 32)], armour: suit("diamond", { protection: 2, unbreaking: 3 }), off: st("shield"), bag: [st("arrow", 24)] },
    builder: { name: "Block Battle", note: "Iron gear plus blocks, water and a pickaxe. Build your own cover.", bar: [st("iron_sword"), st("oak_planks", 64), st("iron_axe"), st("golden_apple", 2), st("water_bucket"), st("iron_pickaxe"), st("oak_planks", 64), st("bow"), st("steak", 16)], armour: suit("iron"), off: st("shield"), bag: [st("arrow", 12)], build: true },
    basic: { name: "Bare Bones", note: "Stone sword, leather armour, nothing else.", bar: [st("stone_sword"), null, null, null, st("bread", 8)], armour: suit("leather"), off: null },
};
for (const k of Object.values(KITS))
    for (const s of k.bar)
        if (s?.e)
            delete s.e.sweep_guard;
const V = (n, m = 0) => bv(n, m), ring = (n, r, y) => Array.from({ length: n }, (_, k) => [Math.round(Math.cos((k / n) * 6.2832) * r) + 0.5, y, Math.round(Math.sin((k / n) * 6.2832) * r) + 0.5]);
/** Walls nobody can break or climb out of. */
const fence = (put, r, y0, y1, wall, round = false) => { for (let x = -r - 1; x <= r + 1; x++)
    for (let z = -r - 1; z <= r + 1; z++) {
        const d = round ? Math.sqrt(x * x + z * z) : Math.max(Math.abs(x), Math.abs(z));
        if (d <= r || d > r + (round ? 1.6 : 1))
            continue;
        for (let y = y0; y <= y1 + 14; y++)
            put(x, y, z, y <= y1 ? V(wall) : V("arena_barrier"));
    } };
const pillar = (put, x, z, y0, h, b) => { for (let y = 0; y < h; y++)
    put(x, y0 + y, z, V(b)); };
export const MAPS = {
    garden: { name: "Walled Garden", note: "A neat courtyard with hedges to duck behind.", r: 19, top: 58, max: 8, spawns: [[0.5, 41, -13.5], [0.5, 41, 14.5], [-13.5, 41, 0.5], [14.5, 41, 0.5], [-11.5, 41, -11.5], [12.5, 41, 12.5], [12.5, 41, -11.5], [-11.5, 41, 12.5]], build(put) {
            for (let x = -19; x <= 19; x++)
                for (let z = -19; z <= 19; z++) {
                    const d = Math.max(Math.abs(x), Math.abs(z)), path = Math.abs(x) < 2 || Math.abs(z) < 2 || d === 18;
                    put(x, 38, z, V("stone"));
                    put(x, 39, z, V("dirt"));
                    put(x, 40, z, path ? V((x * 7 + z * 13) % 5 ? "stone_bricks" : "mossy_stone_bricks") : V("grass"));
                    const h = hash2(5, x, z) % 100;
                    if (!path && d < 17 && h < 9 && Math.hypot(x, z) > 5)
                        put(x, 41, z, V(h < 5 ? "tall_grass" : h < 7 ? "dandelion" : "poppy" in B ? "poppy" : "tall_grass"));
                }
            fence(put, 19, 41, 45, "arena_wall");
            for (const [a, b] of [[-9, -6], [6, 9]])
                for (const [c, d] of [[-9, -6], [6, 9]])
                    for (let x = a; x <= b; x++)
                        for (let z = c; z <= d; z++) {
                            const edge = x === a || x === b || z === c || z === d;
                            if (edge && !(x === (a < 0 ? b : a) && z === (c < 0 ? d : c))) {
                                put(x, 41, z, V("oak_leaves", 1));
                                if ((x === a || x === b) && (z === c || z === d))
                                    put(x, 42, z, V("oak_leaves", 1));
                            }
                        }
            for (let x = -3; x <= 3; x++)
                for (let z = -3; z <= 3; z++) {
                    const d = Math.max(Math.abs(x), Math.abs(z));
                    if (d === 3 && Math.abs(x) !== Math.abs(z))
                        put(x, 41, z, V("stone_brick_slab"));
                    else if (d === 3)
                        put(x, 41, z, V("stone_bricks"));
                }
            for (const [x, z] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) {
                pillar(put, x, z, 41, 4, "stone_bricks");
                put(x, 45, z, V("glowrock"));
            }
            for (const s of [-1, 1]) {
                pillar(put, s * 16, 6, 41, 3, "oak_log");
                pillar(put, s * 16, -6, 41, 3, "oak_log");
                for (let z = -6; z <= 6; z++)
                    put(s * 16, 44, z, V("oak_planks"));
            }
        } },
    causeway: { name: "Skybridge", note: "Two towers, one bridge and a very long drop.", r: 26, top: 62, max: 4, spawns: [[0.5, 45, -20.5], [0.5, 45, 21.5], [4.5, 45, -20.5], [4.5, 45, 21.5]], build(put) {
            for (const s of [-1, 1])
                for (let x = -7; x <= 7; x++)
                    for (let z = 14; z <= 25; z++) {
                        const d = Math.sqrt(x * x + (z - 19.5) ** 2);
                        if (d > 7.6)
                            continue;
                        const deep = Math.floor((7.6 - d) * 1.6) + (hash2(3, x, z * s) % 2);
                        for (let y = 44 - deep; y < 44; y++)
                            put(x, y, z * s, V(y > 41 ? "dirt" : "stone"));
                        put(x, 44, z * s, V(d < 3.2 ? "stone_bricks" : "grass"));
                    }
            for (let z = -14; z <= 14; z++)
                for (let x = -2; x <= 2; x++) {
                    if (Math.abs(z) < 11 && Math.abs(x) === 2 && hash2(8, x, z) % 4 === 0)
                        continue;
                    put(x, 44, z, V(Math.abs(x) === 2 ? "spruce_planks" in B ? "spruce_planks" : "oak_planks" : "oak_planks"));
                    if (Math.abs(x) === 2 && Math.abs(z) % 5 === 0 && Math.abs(z) > 4)
                        put(x, 45, z, V("oak_fence"));
                }
            for (let x = -5; x <= 5; x++)
                for (let z = -5; z <= 5; z++) {
                    const d = Math.sqrt(x * x + z * z);
                    if (d > 5.4)
                        continue;
                    put(x, 44, z, V(d < 2 ? "chiseled_stone_bricks" in B ? "chiseled_stone_bricks" : "stone_bricks" : "stone_bricks"));
                    if (d < 4)
                        put(x, 43, z, V("stone"));
                    if (d < 2)
                        put(x, 42, z, V("stone"));
                }
            pillar(put, 3, 3, 45, 3, "stone_bricks");
            pillar(put, -3, -3, 45, 3, "stone_bricks");
            put(3, 48, 3, V("glowrock"));
            put(-3, 48, -3, V("glowrock"));
            fence(put, 27, 60, 59, "arena_barrier");
        } },
    frost: { name: "Frostyard", note: "Slippery ice, snow walls and little cover.", r: 22, top: 58, max: 12, spawns: ring(12, 17, 41), build(put) {
            for (let x = -22; x <= 22; x++)
                for (let z = -22; z <= 22; z++) {
                    const d = Math.sqrt(x * x + z * z);
                    if (d > 22)
                        continue;
                    put(x, 38, z, V("stone"));
                    put(x, 39, z, V("packed_ice" in B ? "packed_ice" : "ice"));
                    put(x, 40, z, V(d < 8 || (Math.abs(d - 14) < 1.5 && (x * z) % 3) ? ("packed_ice" in B ? "packed_ice" : "ice") : "snow_block"));
                }
            fence(put, 22, 40, 44, "arena_wall", true);
            for (let k = 0; k < 8; k++) {
                const a = (k / 8) * 6.2832 + 0.39, x = Math.round(Math.cos(a) * 11), z = Math.round(Math.sin(a) * 11), h = 2 + (k % 3);
                for (let q = -1; q <= 1; q++)
                    pillar(put, x + (k % 2 ? q : 0), z + (k % 2 ? 0 : q), 41, h - (q ? 1 : 0), "snow_block");
            }
            pillar(put, 0, 0, 41, 5, "ice");
            for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
                pillar(put, x, z, 41, 2, "ice");
            put(0, 46, 0, V("glowrock"));
        } },
    caldera: { name: "Old Caldera", note: "A big ruin around a lava pit. Made for crowds.", r: 34, top: 66, max: 20, spawns: ring(20, 28, 42), build(put) {
            for (let x = -34; x <= 34; x++)
                for (let z = -34; z <= 34; z++) {
                    const d = Math.sqrt(x * x + z * z);
                    if (d > 34)
                        continue;
                    const g = d < 5 ? 38 : d < 9 ? 39 + Math.floor((d - 5) / 2) : d < 24 ? 41 : 41;
                    for (let y = 34; y <= g; y++)
                        put(x, y, z, V(y < g - 1 ? "stone" : d > 24 ? (hash2(4, x, z) % 6 ? "grass" : "coarse_dirt") : hash2(2, x, z) % 4 ? "stone_bricks" : hash2(2, x, z) % 3 ? "cobblestone" : "mossy_cobblestone"));
                    if (d < 4.2) {
                        put(x, 38, z, V("lava"));
                    }
                }
            fence(put, 34, 41, 47, "arena_wall", true);
            for (let k = 0; k < 6; k++) {
                const a = (k / 6) * 6.2832, cx = Math.round(Math.cos(a) * 17), cz = Math.round(Math.sin(a) * 17);
                for (let x = -3; x <= 3; x++)
                    for (let z = -3; z <= 3; z++) {
                        const w = Math.max(Math.abs(x), Math.abs(z)) === 3, h = hash2(6 + k, x, z) % 4;
                        if (w && Math.abs(x) > 1 && Math.abs(z) > 0)
                            pillar(put, cx + x, cz + z, 42, 1 + h, h === 2 ? "mossy_stone_bricks" : "stone_bricks");
                        if (!w && k % 2 === 0 && x > -2)
                            put(cx + x, 45, cz + z, V("oak_planks"));
                    }
                if (k % 2 === 0)
                    for (let q = 0; q < 3; q++)
                        for (let z = -1; z <= 1; z++)
                            put(cx - 4 + q, 42 + q, cz + z, V("stone_brick_stairs", 3));
                put(cx, 42, cz, V("torch"));
            }
            for (let k = 0; k < 10; k++) {
                const a = (k / 10) * 6.2832 + 0.2;
                pillar(put, Math.round(Math.cos(a) * 11), Math.round(Math.sin(a) * 11), 42, 2 + (k % 3), "stone_bricks");
            }
            for (let k = 0; k < 7; k++) {
                const a = (k / 7) * 6.2832 + 0.5, x = Math.round(Math.cos(a) * 25), z = Math.round(Math.sin(a) * 25), w = WOODS[0];
                pillar(put, x, z, 42, 4, w + "_log");
                for (let p = -2; p <= 2; p++)
                    for (let q = -2; q <= 2; q++)
                        for (let y = 45; y <= 47; y++)
                            if ((p || q || y > 45) && Math.abs(p) + Math.abs(q) + (y - 45) < 4)
                                put(x + p, y, z + q, V(w + "_leaves", 1));
            }
        } },
};
export class Match {
    sim;
    o;
    phase = "wait";
    until = 0;
    round = 0;
    score = new Map();
    out = new Set();
    base = new Map();
    placed = new Set();
    map;
    winner = "";
    turn = 0;
    back = new Map();
    onDone = null;
    constructor(sim, o) { this.sim = sim; this.o = { ...o, map: MAPS[o.map] ? o.map : "garden", kit: KITS[o.kit] ? o.kit : "sword" }; this.map = MAPS[this.o.map]; sim.day = 6000; this.build(); sim.match = this; }
    get kit() { return KITS[this.o.kit]; }
    /** Starting spots, each as far as possible from the ones before it, so two players always begin on opposite sides. */
    spots = [];
    spread() { const left = [...this.map.spawns], o = [left.shift()]; while (left.length) {
        let b = 0, bd = -1;
        left.forEach((s, i) => { const d = Math.min(...o.map((q) => Math.hypot(q[0] - s[0], q[2] - s[2]))); if (d > bd + 0.01) {
            bd = d;
            b = i;
        } });
        o.push(left.splice(b, 1)[0]);
    } this.spots = o; }
    build() { this.spread(); const d = this.sim.dims[0]; this.map.build((x, y, z, v) => { this.base.set(posKey(x, y, z), v); }); for (const [k, v] of this.base) {
        const y = k % 256, r = Math.floor(k / 256);
        d.set(Math.floor(r / 2097152) - 1048576, y, (r % 2097152) - 1048576, v);
    } this.sim.spawnAt = [Math.floor(this.map.spawns[0][0]), this.map.spawns[0][1], Math.floor(this.map.spawns[0][2])]; }
    /** Puts every block back as it was. */
    tidy() { const d = this.sim.dims[0]; for (const c of d.chunks.values())
        for (const [i, v] of [...c.delta]) {
            const x = (c.cx << 4) + (i & 15), z = (c.cz << 4) + ((i >> 4) & 15), y = i >> 8, b = this.base.get(posKey(x, y, z)) ?? 0;
            if (v !== b)
                d.set(x, y, z, b);
        } this.sim.sched.clear(); this.sim.schedAt.clear(); this.placed.clear(); for (const o of [...this.sim.ents.values()])
        if (o.kind !== "player")
            this.sim.remove(o); }
    setup(o) { if (this.phase !== "wait" && this.phase !== "done")
        return; const map = o.map && MAPS[o.map] ? o.map : this.o.map; const move = map !== this.o.map; this.o = { ...this.o, ...o, map, kit: o.kit && KITS[o.kit] ? o.kit : this.o.kit }; if (move) {
        this.map = MAPS[map];
        this.base.clear();
        this.map.build((x, y, z, v) => this.base.set(posKey(x, y, z), v));
        this.tidy();
        const d = this.sim.dims[0];
        for (const [k, v] of this.base) {
            const y = k % 256, r = Math.floor(k / 256);
            d.set(Math.floor(r / 2097152) - 1048576, y, (r % 2097152) - 1048576, v);
        }
        for (const p of this.sim.players.values())
            this.place(p);
    } this.tell(); }
    // What the simulation asks.
    canBuild = (p, x, y, z) => { if (!this.kit.build || this.phase !== "fight" || Math.abs(x) > this.map.r || Math.abs(z) > this.map.r || y > this.map.top)
        return false; const k = posKey(x, y, z); if (this.sim.dims[0].get(x, y, z) === 0 || this.placed.has(k)) {
        this.placed.add(k);
        return true;
    } return false; };
    canHurt = (a, b) => this.phase === "fight" && !this.out.has(b.e.id) && (!a || !this.out.has(a.e.id));
    respawn = (p) => { let best = this.map.spawns[0], bd = -1; const live = [...this.sim.players.values()].filter((q) => q !== p && !q.dead && q.mode === 0); for (const s of this.map.spawns) {
        const d = live.length ? Math.min(...live.map((q) => Math.hypot(q.e.x - s[0], q.e.z - s[2]))) + this.sim.rnd() * 3 : this.sim.rnd();
        if (d > bd) {
            bd = d;
            best = s;
        }
    } return [best[0], best[1], best[2], 0]; };
    died = (p, by) => {
        if (this.phase !== "fight") {
            this.back.set(p.e.id, this.sim.time + 20);
            return true;
        }
        this.sim.tellAll(["kill", by?.name ?? "", p.name, by ? by.inv[by.sel]?.i ?? 0 : 0]);
        if (this.o.mode === "ffa") {
            if (by)
                this.add(by);
            else
                this.score.set(p.uid, (this.score.get(p.uid) ?? 0) - 1);
            this.back.set(p.e.id, this.sim.time + 50);
            if (by && (this.score.get(by.uid) ?? 0) >= this.o.goal)
                this.finish(by.name);
            else
                this.tell();
            return true;
        }
        this.out.add(p.e.id);
        const left = this.fighters().filter((q) => !this.out.has(q.e.id));
        if (left.length <= 1) {
            const w = left[0];
            if (w)
                this.add(w);
            this.winner = w?.name ?? "";
            if (w && (this.score.get(w.uid) ?? 0) >= this.o.goal)
                this.finish(w.name);
            else {
                this.phase = "over";
                this.until = this.sim.time + 60;
            }
        }
        else
            this.back.set(p.e.id, this.sim.time + 30);
        this.tell();
        return true;
    };
    left = (p) => { this.out.delete(p.e.id); this.back.delete(p.e.id); if (this.phase === "wait" || this.phase === "done")
        return; const rest = this.fighters().filter((q) => q !== p); if (rest.length < 2 || !rest.some((q) => !q.ai)) {
        this.finish(rest.length === 1 ? rest[0].name : "");
        return;
    } if (this.o.mode !== "ffa" && this.phase === "fight") {
        const alive = rest.filter((q) => !this.out.has(q.e.id));
        if (alive.length === 1) {
            this.add(alive[0]);
            this.winner = alive[0].name;
            this.phase = "over";
            this.until = this.sim.time + 60;
        }
    } this.tell(); };
    add(p) { this.score.set(p.uid, (this.score.get(p.uid) ?? 0) + 1); }
    fighters() { return [...this.sim.players.values()]; }
    bots(n, skill) { const used = new Set([...this.sim.players.values()].map((p) => p.name)); const l = BOT_NAMES.filter((x) => !used.has(x)); for (let k = 0; k < n && l.length; k++) {
        const p = addBot(this.sim, l.splice(this.sim.r.int(l.length), 1)[0], Math.max(0, Math.min(3, skill)));
        this.place(p);
    } }
    /** Puts a player at a starting spot with a fresh kit. */
    place(p, k = [...this.sim.players.values()].indexOf(p)) { const s = this.spots[(k + this.turn) % (this.o.mode === "duel" ? 2 : this.spots.length)], sim = this.sim; if (p.dead)
        sim.revive(p); if (p.mode !== 0)
        sim.setMode(p, 0); sim.teleport(p, s[0], s[1], s[2], 0, Math.atan2(s[0], -s[2])); this.arm(p); }
    arm(p) { const k = this.kit, c = (s) => (s ? { ...s, e: s.e ? { ...s.e } : undefined } : null); p.inv = Array(41).fill(null); k.bar.forEach((s, i) => { p.inv[i] = c(s); }); k.bag?.forEach((s, i) => { p.inv[9 + i] = c(s); }); k.armour.forEach((s, i) => { p.inv[36 + i] = c(s); }); p.inv[40] = c(k.off); p.grid = Array(9).fill(null); p.cur = null; p.sel = 0; p.e.hp = 20; p.food = 20; p.sat = 8; p.exh = 0; p.gold = 0; p.fxs = {}; p.e.burn = 0; p.shieldOff = 0; p.swingAt = this.sim.time; p.use = null; p.grace = 0; p.hud = ""; p.invDirty = true; this.sim.tell(p, ["sel", 0]); }
    start() { if (this.sim.players.size < 2)
        return false; this.score.clear(); this.round = 0; for (const p of this.sim.players.values()) {
        p.stats = {};
        this.score.set(p.uid, 0);
    } this.begin(); return true; }
    begin() { this.round++; this.turn = this.o.mode === "duel" ? this.round - 1 : this.turn + 1; this.out.clear(); this.back.clear(); this.tidy(); [...this.sim.players.values()].forEach((p, k) => { this.place(p, k); p.frozen = true; }); this.phase = "count"; this.until = this.sim.time + 70; this.tell(); }
    finish(name) { this.phase = "done"; this.winner = name; this.until = this.sim.time + 200; for (const p of this.sim.players.values())
        p.frozen = false; this.tell(); this.onDone?.(this); }
    tick = () => {
        const t = this.sim.time;
        for (const p of this.sim.players.values())
            if (p.ai && this.phase !== "wait")
                tickBot(this.sim, p);
        if (this.sim.rules.pvp && t % 20 === 0 && this.phase !== "fight")
            for (const p of this.sim.players.values())
                if (p.e.y < 10 && !p.dead)
                    this.place(p);
        for (const [id, at] of this.back)
            if (t >= at) {
                this.back.delete(id);
                const p = this.sim.byEnt(id);
                if (!p || !p.dead)
                    continue;
                if (this.o.mode !== "ffa" && this.phase === "fight") {
                    this.sim.revive(p);
                    this.sim.setMode(p, 2);
                }
                else {
                    this.sim.revive(p);
                    this.arm(p);
                    p.grace = 30;
                }
            }
        if (this.phase === "count" && t >= this.until) {
            this.phase = "fight";
            this.until = t + this.o.minutes * 1200;
            for (const p of this.sim.players.values()) {
                p.frozen = false;
                p.air0 = t;
            }
            this.tell();
        }
        else if (this.phase === "fight" && t >= this.until) {
            const l = [...this.score].sort((a, b) => b[1] - a[1]);
            if (this.o.mode === "ffa")
                this.finish(l[1] && l[0][1] === l[1][1] ? "" : this.sim.byUid(l[0]?.[0] ?? "")?.name ?? "");
            else {
                const alive = this.fighters().filter((q) => !this.out.has(q.e.id)).sort((a, b) => b.e.hp - a.e.hp);
                if (alive[0] && (!alive[1] || alive[0].e.hp > alive[1].e.hp))
                    this.add(alive[0]);
                this.winner = alive[0]?.name ?? "";
                if (alive[0] && (this.score.get(alive[0].uid) ?? 0) >= this.o.goal)
                    this.finish(alive[0].name);
                else {
                    this.phase = "over";
                    this.until = t + 60;
                    this.tell();
                }
            }
        }
        else if (this.phase === "over" && t >= this.until) {
            if (this.round >= 25)
                this.finish("");
            else
                this.begin();
        }
    };
    state() { const s = this.sim; return { phase: this.phase, left: Math.max(0, this.until - s.time), round: this.round, mode: this.o.mode, map: this.o.map, kit: this.o.kit, goal: this.o.goal, minutes: this.o.minutes, winner: this.winner, rows: [...s.players.values()].map((p) => [p.e.id, p.name, this.score.get(p.uid) ?? 0, p.ai ? 1 : 0, p.dead || this.out.has(p.e.id) ? 0 : 1, Math.round(p.stats.dealt ?? 0), p.stats.kills ?? 0, p.stats.deaths ?? 0]).sort((a, b) => b[2] - a[2]) }; }
    tell() { this.sim.tellAll(["match", this.state()]); }
}
export { SKILLS, idef, I };
