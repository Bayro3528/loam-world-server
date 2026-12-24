// Made from src/loam/core/sim.ts by scripts/loam/sync-core.mjs. Change that file, not this one.
/** The living world: time, creatures, crops, fluids, fighting and every rule. It runs in a background worker for single-player and on the
 *  world server for online play. Browsers only send what a player tries to do; this decides what really happens. */
import { B, BLOCKS, DIRX, DIRZ, FLOWERS, LAVA, OPAQUE, SOLID, WATER, WH, WOODS, bdef, boxes, bv, yawFacing } from "./blocks.mjs";
import { ITEMS, I, ENCHANTS, PLACES, anvil, cleanStack, ench, enchantOffers, idef, rollEnchants, same, st, xpFor } from "./items.mjs";
import { SMELT, fuelOf, RECIPES } from "./recipes.mjs";
import { BI, BIOMES, growTree } from "./gen.mjs";
import { LOOT, KEEP_Y, locate } from "./structures.mjs";
import { Bytes, Reader, Rng, ckey, clamp, hash2, unkey } from "./util.mjs";
import { Dim, packDelta } from "./world.mjs";
import { FX, FY, FZ, blocked, lookDir, move, newMover, rayAabb, raycast, wetness, eyeHeight } from "./physics.mjs";
import { afterArmour, armourOf, breakTicks, canHarvest, draw, fallDamage, guardFactor, hitDamage, ignoresArmour, strength, toughOf, wears } from "./combat.mjs";
import { BOX, GRID, HEAD, OFF, RESULT, click, count, drag, fillRecipe, give, result, slotSum, take } from "./inv.mjs";
import { FIRE, GLIDE, MOBS, SNEAK, SPRINT, USING } from "./ents.mjs";
import { newMob, tickMob, blink, sees } from "./mobs.mjs";
export const RULES = { mode: 0, difficulty: 2, pvp: true, keep: false, cheats: false, mobs: true, clock: true };
const DAY = 24000;
const RIDER = 1e9;
export const posKey = (x, y, z) => ((x + 1048576) * 2097152 + (z + 1048576)) * 256 + y;
const LOGS = new Set(WOODS.map((w) => B[w + "_log"])), LEAVES = new Set(WOODS.map((w) => B[w + "_leaves"])), SAPS = new Map(WOODS.map((w) => [B[w + "_sapling"], w])), CROPS = new Set([B.wheat, B.carrots, B.potatoes, B.beetroots]);
export const MILESTONES = {
    wood: ["Timber", "Chop down a tree"], bench: ["Workspace", "Make a workbench"], tool: ["Dig In", "Make a pickaxe"], stone: ["Rock Bottom", "Mine some stone"], furnace: ["Hot Stuff", "Make a furnace"], food: ["Proper Meal", "Eat something cooked"], sword: ["En Garde", "Make a sword"], shield: ["Not Today", "Block a hit with a shield"], iron: ["Iron Willed", "Smelt an iron ingot"], armour: ["Suit Up", "Wear any armour"], bed: ["Sleep Tight", "Sleep through a night"], farm: ["Green Fingers", "Harvest ripe wheat"], breed: ["Baby Boom", "Raise a young creature"], tame: ["Best Friend", "Tame a fennick"], fish: ["Gone Fishing", "Catch something"], trade: ["Fair Deal", "Trade with a tinker"],
    gold: ["All That Glitters", "Smelt a gold ingot"], diamond: ["Shiny!", "Find a diamond"], obsidian: ["Black Glass", "Mine obsidian"], runes: ["Glowing Edges", "Enchant something"], gateway: ["Knock Knock", "Light a gateway"], cinder: ["Mind the Lava", "Enter the Cinderdeep"], keep: ["Room for One More", "Find the Ember Keep"], rod: ["Playing with Fire", "Take an ember rod"], boss: ["Crown Down", "Defeat the Ember Sovereign"], wings: ["Look, No Hands", "Fly with wings"], kill: ["Monster Hunter", "Defeat a hostile creature"], bullseye: ["Long Shot", "Hit something with an arrow from 30 blocks"],
};
export const EFFECTS = { speed: ["Speed", "#7dd3fc"], strength: ["Strength", "#f87171"], fire_ward: ["Fire Ward", "#fb923c"], leaping: ["Leaping", "#86efac"], night_eye: ["Night Eye", "#a78bfa"], water_lungs: ["Water Lungs", "#38bdf8"], regen: ["Regeneration", "#f472b6"], poison: ["Poison", "#84cc16"], hunger: ["Queasy", "#a3a34a"], guard: ["Resistance", "#cbd5e1"] };
export class Sim {
    seed;
    type;
    rules;
    time = 1000; /** Time of day in ticks, separate from the ever-growing tick count that timers use. */
    day = 1000;
    rain = 12000;
    raining = false;
    dims;
    ents = new Map();
    players = new Map();
    nextId = 1;
    r = new Rng(Date.now() | 0);
    rnd = () => this.r.next();
    grid = new Map();
    changes = [];
    sched = new Map();
    schedAt = new Map();
    portals = [];
    won = false;
    radius;
    every;
    local;
    spawnAt;
    active = [[], []];
    removedSaves = 0;
    /** Set by the host: a match, chat filtering and rights. */
    match = null;
    onChat = null;
    onAward = null;
    constructor(o) {
        this.seed = o.seed;
        this.type = o.type;
        this.rules = { ...RULES, ...o.rules, ...o.meta?.rules };
        this.radius = o.radius ?? 5;
        this.every = o.every ?? 1;
        this.local = !!o.local;
        const s = o.stores ?? [new Map(), new Map()];
        this.dims = [new Dim(o.seed, o.type, 0, s[0]), new Dim(o.seed, "classic", 1, s[1])];
        if (o.type === "arena")
            this.dims[1] = new Dim(o.seed, "arena", 1, s[1]);
        if (o.meta?.time !== undefined)
            this.time = o.meta.time;
        if (o.meta?.day !== undefined)
            this.day = o.meta.day;
        if (o.meta?.rain !== undefined) {
            this.rain = Math.abs(o.meta.rain);
            this.raining = o.meta.rain < 0;
        }
        this.portals = o.meta?.portals ?? [];
        this.won = !!o.meta?.won;
        this.nextId = Math.max(1, o.meta?.ids ?? 1);
        this.spawnAt = this.dims[0].gen.spawn();
        for (const d of this.dims) {
            d.onLoad = (c) => this.loaded(d, c);
            d.onSet = (x, y, z, v) => { this.changes.push([d.id, x, y, z, v]); this.wake(d, x, y, z); };
        }
    }
    meta0() { return { v: 1, time: this.time, day: this.day, rain: this.raining ? -this.rain : this.rain, rules: this.rules, portals: this.portals, won: this.won, ids: this.nextId }; }
    tod() { return this.day % DAY; }
    isDay() { const t = this.tod(); return t < 12600 || t > 23400; }
    /** How much weaker sky light is right now. */
    dusk() { const t = this.tod(); const night = t < 12000 ? 0 : t < 13800 ? (t - 12000) / 1800 : t < 22200 ? 1 : 1 - (t - 22200) / 1800; return Math.round(Math.max(night * 11, this.raining ? 3 : 0)); }
    // ---- finding things ----
    byUid(u) { for (const p of this.players.values())
        if (p.uid === u)
            return p; return null; }
    byEnt(id) { return this.players.get(id) ?? null; }
    huntable(e) { const p = this.players.get(e.id); return !!p && p.mode === 0 && !p.dead && p.grace <= 0; }
    held(p) { return p.inv[p.sel]; }
    around(dim, x, z, r = 1) { const cx = Math.floor(x) >> 4, cz = Math.floor(z) >> 4, out = []; for (let a = -r; a <= r; a++)
        for (let b = -r; b <= r; b++) {
            const l = this.grid.get(ckey(cx + a, cz + b) + dim * 2 ** 40);
            if (l)
                for (const e of l)
                    if (!e.dead)
                        out.push(e);
        } return out; }
    nearest(e, r) { let b = r, o = null; for (const p of this.players.values()) {
        if (p.e.dim !== e.dim || p.mode === 2 || p.dead)
            continue;
        const d = Math.hypot(p.e.x - e.x, p.e.y - e.y, p.e.z - e.z);
        if (d < b) {
            b = d;
            o = p;
        }
    } return o; }
    closest(e, r, f) { let b = r, q = null; for (const o of this.around(e.dim, e.x, e.z)) {
        if (o === e || !f(o))
            continue;
        const d = Math.hypot(o.x - e.x, o.y - e.y, o.z - e.z);
        if (d < b) {
            b = d;
            q = o;
        }
    } return q; }
    closestCount(e, r, type) { return this.around(e.dim, e.x, e.z, 2).filter((o) => o.m?.type === type && Math.hypot(o.x - e.x, o.z - e.z) < r).length; }
    // ---- telling players ----
    tell(p, m) { if (p.conn)
        p.out.push(m); }
    tellNear(dim, x, z, m, r = 64, skip = 0) { for (const p of this.players.values())
        if (p.conn && p.e.dim === dim && p.e.id !== skip && Math.abs(p.e.x - x) < r && Math.abs(p.e.z - z) < r)
            p.out.push(m); }
    tellSeen(e, m, self = true) { for (const p of this.players.values())
        if (p.conn && (p.near.has(e.id) || (self && p.e === e)))
            p.out.push(m); }
    tellAll(m) { for (const p of this.players.values())
        this.tell(p, m); }
    say(text, kind = "info") { this.tellAll(["chat", kind, "", text]); }
    sound(n, e, vol = 1) { this.tellNear(e.dim, e.x, e.z, ["snd", n, r2(e.x), r2(e.y), r2(e.z), vol], vol > 1 ? 90 : 28); }
    fx(k, dim, x, y, z, n = 8) { this.tellNear(dim, x, z, ["fx", k, r2(x), r2(y), r2(z), n], 48); }
    meta(e, m) { Object.assign(e.meta, m); this.tellSeen(e, ["em", e.id, m]); }
    award(p, k) { if (!MILESTONES[k] || p.adv.has(k) || p.ai || this.type === "arena")
        return; p.adv.add(k); this.tell(p, ["adv", k]); this.onAward?.(p, k); }
    // ---- entities ----
    ent(kind, dim, x, y, z, w, h, meta = {}) { const e = { id: this.nextId++, kind, dim, x, y, z, vx: 0, vy: 0, vz: 0, w, h, ground: false, hitX: false, hitY: false, hitZ: false, yaw: 0, pitch: 0, head: 0, age: 0, dead: false, fall: 0, hp: 1, maxHp: 1, hurt: 0, last: 0, burn: 0, meta, bits: 0 }; this.ents.set(e.id, e); const k = ckey(Math.floor(x) >> 4, Math.floor(z) >> 4) + dim * 2 ** 40, l = this.grid.get(k); if (l)
        l.push(e);
    else
        this.grid.set(k, [e]); return e; }
    remove(e) { e.dead = true; this.ents.delete(e.id); }
    spawnMob(type, dim, x, y, z) { const s = MOBS[type]; if (!s)
        return null; const e = this.ent("mob", dim, x, y, z, s.w, s.h, { t: type }); e.m = newMob(type, this.rnd); e.hp = e.maxHp = s.hp; e.yaw = e.head = this.rnd() * 6.28; if (type === "woolly") {
        const q = this.rnd();
        e.meta.colour = q < 0.8 ? 0 : q < 0.85 ? 8 : q < 0.9 ? 7 : q < 0.95 ? 15 : q < 0.99 ? 12 : 6;
    } if (type === "tinker") {
        e.meta.skin = this.r.int(4);
        e.m.home = [x, y, z];
    } this.sizeMob(e); return e; }
    sizeMob(e) { const m = e.m, s = m.s; let k = m.baby > 0 ? 0.5 : 1; if (m.type === "ooze") {
        k = m.size / 4;
        e.maxHp = m.size * m.size;
        e.hp = Math.min(e.hp, e.maxHp);
        e.meta.size = m.size;
    } e.w = s.w * k; e.h = s.h * k; }
    drop(dim, x, y, z, s, wait = 10, v) { if (!s || s.n <= 0)
        return null; const e = this.ent("item", dim, x, y, z, 0.25, 0.25, { s }); e.stack = { ...s }; e.wait = wait; if (v)
        [e.vx, e.vy, e.vz] = v;
    else {
        e.vx = (this.rnd() - 0.5) * 0.15;
        e.vy = 0.2;
        e.vz = (this.rnd() - 0.5) * 0.15;
    } return e; }
    orbs(dim, x, y, z, n) { while (n > 0) {
        const k = n > 60 ? 40 : n > 16 ? 11 : n > 6 ? 5 : n > 2 ? 3 : 1;
        n -= k;
        const e = this.ent("orb", dim, x, y + 0.3, z, 0.25, 0.25, { n: k });
        e.n = k;
        e.vx = (this.rnd() - 0.5) * 0.3;
        e.vy = this.rnd() * 0.3;
        e.vz = (this.rnd() - 0.5) * 0.3;
    } }
    toss(p, s) { const [dx, dy, dz] = lookDir(p.e.yaw, p.e.pitch), e = this.drop(p.e.dim, p.e.x, p.e.y + eyeHeight(p.mv) - 0.3, p.e.z, s, 40, [dx * 0.3, dy * 0.3 + 0.1, dz * 0.3]); if (e)
        e.own = p.e.id; }
    // ---- damage ----
    canHurt(a, b) { if (!b)
        return true; if (b.mode !== 0 || b.dead || b.grace > 0)
        return false; if (a && a !== b && !this.rules.pvp)
        return false; if (this.match?.canHurt && !this.match.canHurt(a, b))
        return false; return true; }
    /** Hurts anything alive. Returns false when it had no effect. */
    hurt(e, amount, cause, from, o = {}) {
        if (e.dead || amount <= 0)
            return false;
        const p = this.players.get(e.id);
        if (p) {
            if (p.dead || (p.mode !== 0 && cause !== "void"))
                return false;
            if (p.grace > 0 && cause !== "void")
                return false;
            if ((cause === "fire" || cause === "lava") && p.fxs.fire_ward)
                return false;
        }
        else if (e.kind !== "mob") {
            if (e.kind === "boat" && from) {
                this.remove(e);
                if (this.players.get(from.id)?.mode !== 1)
                    this.drop(e.dim, e.x, e.y + 0.3, e.z, st("boat"));
                return true;
            }
            return false;
        }
        if (e.m?.s.fireproof && (cause === "fire" || cause === "lava"))
            return false;
        if (e.m?.type === "tinker" && from && this.players.get(from.id)?.role === "visitor")
            return false;
        if (e.m?.type === "blinkling" && cause === "arrow") {
            blink(this, e, null);
            return false;
        }
        if (from && p && this.rules.difficulty !== 2 && from.kind === "mob")
            amount = this.rules.difficulty === 0 ? 0 : this.rules.difficulty === 1 ? Math.min(amount / 2 + 1, amount) : amount * 1.5;
        if (amount <= 0)
            return false;
        const src = o.via ?? from;
        if (p && src && this.blocking(p) && (cause === "melee" || cause === "arrow" || cause === "blast")) {
            const dx = src.x - e.x, dz = src.z - e.z, l = Math.hypot(dx, dz) || 1;
            if ((-Math.sin(e.yaw) * dx + Math.cos(e.yaw) * dz) / l > 0) {
                const s = p.use.item;
                if (amount >= 3)
                    this.wear(p, p.use.hand, 1 + Math.floor(amount));
                this.sound("shield", e);
                this.award(p, "shield");
                void s;
                this.tellSeen(e, ["ev", "block", e.id]);
                if (from && cause === "melee") {
                    if (from.kind === "mob" || this.players.get(from.id)?.ai)
                        this.kb(from, 0.5, e.x - from.x, e.z - from.z);
                    if (o.axe && this.rnd() < 0.25 + (o.sprint ? 0.75 : 0)) {
                        p.shieldOff = this.time + 100;
                        p.use = null;
                        this.tell(p, ["cool", I.shield, 100]);
                        this.sound("shield_break", e, 1);
                        this.tellSeen(e, ["ev", "stun", e.id]);
                    }
                }
                return false;
            }
        }
        if (e.hurt > 10 && cause !== "void") {
            if (amount <= e.last)
                return false;
            const d = amount - e.last;
            e.last = amount;
            amount = d;
        }
        else {
            e.last = amount;
            e.hurt = 20;
        }
        const arm = p ? p.inv.slice(HEAD, OFF) : [];
        if (p && !ignoresArmour(cause)) {
            const w = Math.max(1, Math.floor(amount / 4));
            for (let k = 0; k < 4; k++)
                if (p.inv[HEAD + k] && idef(p.inv[HEAD + k].i).armour)
                    this.wear(p, HEAD + k, w, true);
            amount = afterArmour(amount, armourOf(arm), toughOf(arm));
        }
        if (e.m && !ignoresArmour(cause) && e.m.type === "shambler")
            amount = afterArmour(amount, 2, 0);
        if (e.m?.type === "sovereign")
            amount = afterArmour(amount, 8, 0);
        if (p) {
            amount *= 1 - guardFactor(arm, cause) / 25;
            if (p.fxs.guard)
                amount *= 0.8;
            if (p.gold > 0) {
                const g = Math.min(p.gold, amount);
                p.gold -= g;
                amount -= g;
            }
            p.exh += 0.1;
            if (p.sleeping)
                this.wakeUp(p);
            p.lastHurtBy = from?.id ?? 0;
            p.lastHurtAt = this.time;
            if (from && from.id !== e.id)
                p.foe = from.id;
        }
        e.hp -= amount;
        if (from) {
            e.by = from.id;
            e.byAt = this.time;
            const a = this.players.get(from.id);
            if (a)
                a.foe = e.id;
            if (e.m && from.kind !== "item")
                this.anger(e, from);
        }
        this.tellSeen(e, ["ev", "hurt", e.id, cause]);
        this.sound(p ? "hurt" : "hurt_" + e.m.type, e);
        if (from && cause === "melee" && p)
            for (const a of arm)
                if (ench(a, "prickles") && this.rnd() < 0.15 * ench(a, "prickles")) {
                    this.hurt(from, 1 + this.r.int(4), "thorns", e);
                    break;
                }
        if (e.hp <= 0.001)
            this.die(e, cause, from);
        return true;
    }
    anger(e, from) { const m = e.m; const a = this.players.get(from.id); if (a && !this.huntable(from))
        return; if (m.s.hostile || (m.type === "fennick" && m.owner && a?.uid !== m.owner)) {
        m.target = from.id;
        m.angry = Math.max(m.angry, 600);
        if (m.type === "ashwalker")
            for (const o of this.around(e.dim, e.x, e.z, 2))
                if (o.m?.type === "ashwalker") {
                    o.m.angry = 800;
                    o.m.target = from.id;
                }
    } }
    /** Knockback: halves the current motion, then pushes away. */
    kb(e, power, dx, dz) { if (e.m?.s.kb && this.rnd() < e.m.s.kb)
        return; const l = Math.hypot(dx, dz); if (l < 1e-4) {
        dx = this.rnd() - 0.5;
        dz = this.rnd() - 0.5;
    } const n = Math.hypot(dx, dz) || 1, p = this.players.get(e.id); if (p && !p.ai) {
        const v = p.kv ?? [0, p.e.ground ? -0.08 : clamp(p.e.vy, -0.5, 0.4), 0];
        v[0] = v[0] / 2 - (dx / n) * power;
        v[2] = v[2] / 2 - (dz / n) * power;
        if (e.ground)
            v[1] = Math.min(0.4, v[1] / 2 + power);
        p.kv = v;
        p.budget += 8 * power;
        p.push = this.time;
        p.air0 = this.time;
        return;
    } const b = p ? p.mv : e; b.vx = b.vx / 2 - (dx / n) * power; b.vz = b.vz / 2 - (dz / n) * power; if (b.ground) {
        b.vy = Math.min(0.4, b.vy / 2 + power);
        b.ground = false;
    } }
    die(e, cause, from) {
        const killer = from ? this.players.get(from.id) ?? (from.own ? this.players.get(from.own) ?? null : null) : e.by && this.time - (e.byAt ?? 0) < 200 ? this.players.get(e.by) ?? null : null;
        const p = this.players.get(e.id);
        this.tellSeen(e, ["ev", "die", e.id]);
        if (p) {
            p.dead = true;
            e.hp = 0;
            p.use = null;
            p.dig = null;
            p.gold = 0;
            if (p.boatId)
                this.unride(p);
            this.closeWin(p);
            p.stats.deaths = (p.stats.deaths ?? 0) + 1;
            if (killer && killer !== p)
                killer.stats.kills = (killer.stats.kills ?? 0) + 1;
            const how = { fall: "fell too far", fire: "went up in smoke", lava: "went for a lava swim", drown: "ran out of air", blast: "was blown sky high", starve: "forgot to eat", cactus: "hugged a cactus", void: "fell out of the world", suffocate: "got stuck in a wall", magic: "drank something odd", thorns: "picked a prickly fight" };
            const who = from?.m ? `the ${from.m.name ?? from.m.s.label}` : killer && killer !== p ? killer.name : "";
            const text = who ? `${p.name} was ${cause === "arrow" ? "shot" : cause === "blast" ? "blown up" : "defeated"} by ${who}` : `${p.name} ${how[cause] ?? "met a sticky end"}`;
            const handled = this.match?.died?.(p, killer && killer !== p ? killer : null);
            if (!handled) {
                this.say(text, "death");
                if (!this.rules.keep) {
                    for (let k = 0; k < 41; k++) {
                        const s = p.inv[k];
                        if (s)
                            this.drop(e.dim, e.x, e.y + 0.8, e.z, s, 20, [(this.rnd() - 0.5) * 0.4, 0.25, (this.rnd() - 0.5) * 0.4]);
                        p.inv[k] = null;
                    }
                    this.orbs(e.dim, e.x, e.y, e.z, Math.min(100, p.lv * 7));
                    p.lv = 0;
                    p.xp = 0;
                }
            }
            p.fxs = {};
            e.burn = 0;
            p.invDirty = true;
            this.tell(p, ["die", text, handled ? 1 : 0]);
            return;
        }
        const m = e.m;
        this.remove(e);
        this.fx("poof", e.dim, e.x, e.y + e.h / 2, e.z, 14);
        this.sound("die_" + m.type, e);
        if (m.type === "ooze" && m.size > 1)
            for (let k = 0; k < 2 + this.r.int(3); k++) {
                const o = this.spawnMob("ooze", e.dim, e.x + (this.rnd() - 0.5) * e.w * 0.6, e.y + 0.3, e.z + (this.rnd() - 0.5) * e.w * 0.6);
                if (o) {
                    o.m.size = m.size >> 1;
                    o.hp = 99;
                    this.sizeMob(o);
                    o.hp = o.maxHp;
                }
            }
        if (m.baby > 0)
            return;
        const l = killer ? ench(this.held(killer), "looting") : 0;
        const hot = e.burn > 0;
        if (m.type !== "ooze" || m.size === 1)
            for (const [n, a, b, c] of m.s.drops) {
                if (c !== undefined && this.rnd() > c + l * 0.02)
                    continue;
                if ((n === "ember_rod" || n === "bow" || n === "iron_ingot" || n === "rabbit_foot") && !killer)
                    continue;
                let k = this.r.range(a, b + (c === undefined && !["heartseed", "ember_crown"].includes(n) ? this.r.int(l + 1) : 0));
                if (n === "heartseed" || n === "ember_crown")
                    k = 1;
                let id = I[n];
                if (hot && SMELT[id] && n.startsWith("raw_"))
                    id = SMELT[id][0];
                if (k > 0)
                    this.drop(e.dim, e.x, e.y + 0.4, e.z, { i: id, n: k });
            }
        if (m.type === "woolly" && m.wool)
            this.drop(e.dim, e.x, e.y + 0.5, e.z, { i: B.white_wool + e.meta.colour, n: 1 });
        if (killer || (e.by && this.time - (e.byAt ?? 0) < 100))
            this.orbs(e.dim, e.x, e.y, e.z, m.s.xp + (m.s.hostile ? 0 : this.r.int(2)));
        if (killer) {
            killer.stats.mobs = (killer.stats.mobs ?? 0) + 1;
            if (m.s.hostile)
                this.award(killer, "kill");
        }
        if (m.type === "sovereign") {
            this.bossGone(e);
            this.won = true;
            for (const q of this.players.values())
                if (q.e.dim === e.dim && Math.hypot(q.e.x - e.x, q.e.z - e.z) < 80) {
                    this.award(q, "boss");
                    this.tell(q, ["title", "The crown is yours", "You beat the Ember Sovereign. Craft wings with the Heartseed, or keep exploring."]);
                }
            this.say("The Ember Sovereign has fallen!", "gold");
        }
    }
    bossBar(e) { this.tellNear(e.dim, e.x, e.z, ["boss", e.m.s.label, Math.max(0, e.hp / e.maxHp)], 70); }
    bossGone(e) { this.tellNear(e.dim, e.x, e.z, ["boss", "", 0], 200); }
    mobHit(e, t, dmg = e.m.s.dmg) { this.tellSeen(e, ["ev", "swing", e.id]); const p = this.players.get(t.id); const own = e.m.owner ? this.byUid(e.m.owner) : null; if (own && p && !this.canHurt(own, p))
        return; if (this.hurt(t, dmg, "melee", e)) {
        this.kb(t, e.m.type === "sovereign" ? 0.9 : 0.4, e.x - t.x, e.z - t.z);
        if (e.burn > 0 && this.rnd() < 0.3)
            t.burn = Math.max(t.burn, 80);
        if (e.m.type === "emberling")
            t.burn = Math.max(t.burn, 100);
        if (e.m.type === "skitter" && this.rules.difficulty === 3 && p)
            this.effect(p, "poison", 140);
    } }
    shootAt(e, t) { const a = this.ent("arrow", e.dim, e.x, e.y + e.h * 0.85, e.z, 0.3, 0.3); const dx = t.x - e.x, dz = t.z - e.z, l = Math.hypot(dx, dz), dy = t.y + t.h * 0.4 - a.y + l * 0.2 * 0.9, n = Math.hypot(dx, dy, dz) || 1, sp = [10, 10, 6, 2][this.rules.difficulty] * 0.0075, g = () => (this.rnd() + this.rnd() + this.rnd() - 1.5) * sp; a.vx = (dx / n + g()) * 1.6; a.vy = (dy / n + g()) * 1.6; a.vz = (dz / n + g()) * 1.6; a.own = e.id; a.n = 2; a.noPick = true; this.sound("bow", e); }
    fireball(e, t, power, big) { const x = e.x, y = e.y + e.h * 0.7, z = e.z, dx = t.x - x + (this.rnd() - 0.5) * 1.2, dy = t.y + t.h * 0.5 - y, dz = t.z - z + (this.rnd() - 0.5) * 1.2, n = Math.hypot(dx, dy, dz) || 1, f = this.ent("fire", e.dim, x + (dx / n) * e.w, y, z + (dz / n) * e.w, big ? 0.6 : 0.35, big ? 0.6 : 0.35, { big: big ? 1 : 0 }); f.vx = (dx / n) * (0.45 + power * 0.3); f.vy = (dy / n) * (0.45 + power * 0.3); f.vz = (dz / n) * (0.45 + power * 0.3); f.own = e.id; f.n = big ? 7 : 5; this.sound("fireball", e); }
    // ---- blocks ----
    later(d, x, y, z, t) { const k = posKey(x, y, z) + d.id * 2 ** 51, w = this.time + t, old = this.schedAt.get(k); if (old !== undefined && old <= w)
        return; this.schedAt.set(k, w); let s = this.sched.get(w); if (!s)
        this.sched.set(w, (s = new Set())); s.add(k); }
    wake(d, x, y, z) { for (let f = -1; f < 6; f++) {
        const X = x + (f < 0 ? 0 : FX[f]), Y = y + (f < 0 ? 0 : FY[f]), Z = z + (f < 0 ? 0 : FZ[f]);
        const v = d.get(X, Y, Z);
        if (!v)
            continue;
        const b = BLOCKS[v >> 4];
        if (b.shape === "liquid")
            this.later(d, X, Y, Z, b.id === WATER ? 5 : d.id ? 10 : 30);
        else if (b.gravity)
            this.later(d, X, Y, Z, 2);
        else if (b.sup || b.shape === "door" || b.shape === "torch" || b.shape === "bed" || b.name === "farmland" || b.name === "sponge")
            this.later(d, X, Y, Z, 1);
        else if (b.name === "gateway")
            this.later(d, X, Y, Z, 1);
    } }
    /** Is a plant, torch or door still resting on something suitable? */
    supported(d, x, y, z, v) {
        const b = bdef(v), g = d.make, u = bdef(g(x, y - 1, z)), un = u.name, m = v & 15;
        switch (b.sup) {
            case "": return true;
            case "any": return u.shape !== "air" && u.shape !== "liquid";
            case "soil": return un === "grass" || un === "dirt" || un === "podzol" || un === "coarse_dirt" || un === "farmland";
            case "solid":
                if (b.shape === "door" && m & 8)
                    return bdef(g(x, y - 1, z)).id === b.id;
                return u.opaque || (u.shape === "slab" && (g(x, y - 1, z) & 9) > 0) || un === "glass" || un.endsWith("_leaves") || un === "snow_layer" && b.name === "snow_layer" || (u.shape === "stairs" && (g(x, y - 1, z) & 4) > 0);
            case "sand": return un.includes("sand") || un === "terracotta" || un === "dirt";
            case "ember": return un === "ember_sand";
            case "farmland": return un === "farmland";
            case "water": return un === "water" || un === "ice";
            case "cactus": {
                if (un !== "sand" && un !== "red_sand" && un !== "cactus")
                    return false;
                for (let k = 0; k < 4; k++)
                    if (bdef(g(x + DIRX[k], y, z + DIRZ[k])).solid)
                        return false;
                return true;
            }
            case "cane": {
                if (un === "sugar_cane")
                    return true;
                if (!["grass", "dirt", "sand", "red_sand", "podzol", "coarse_dirt"].includes(un))
                    return false;
                for (let k = 0; k < 4; k++) {
                    const o = bdef(g(x + DIRX[k], y - 1, z + DIRZ[k])).name;
                    if (o === "water" || o === "ice")
                        return true;
                }
                return false;
            }
            case "torch": {
                const w = m & 7;
                if (!w)
                    return u.opaque || u.shape === "fence" || un === "glass" || (u.shape === "slab" && (g(x, y - 1, z) & 9) > 0);
                return bdef(g(x - DIRX[w - 1], y, z - DIRZ[w - 1])).opaque;
            }
            case "wall": {
                const f = m & 3;
                return bdef(g(x - DIRX[f], y, z - DIRZ[f])).opaque;
            }
        }
        return true;
    }
    due(d, x, y, z) {
        if (!d.loaded(x, z))
            return;
        const v = d.get(x, y, z), b = bdef(v);
        if (!v)
            return;
        if (b.shape === "liquid")
            return this.liquid(d, x, y, z, v);
        if (b.gravity) {
            const u = d.get(x, y - 1, z), ub = bdef(u);
            if (y > 0 && (u === 0 || ub.shape === "liquid" || ub.replace)) {
                d.set(x, y, z, 0);
                const e = this.ent("falling", d.id, x + 0.5, y, z + 0.5, 0.98, 0.98, { v });
                e.n = v;
            }
            return;
        }
        if (b.name === "gateway") {
            const ax = v & 1;
            const ok = (X, Y, Z) => { const o = d.get(X, Y, Z) >> 4; return o === B.obsidian || o === b.id; };
            const s = ax ? [0, 0, 1] : [1, 0, 0];
            if (!ok(x, y - 1, z) || !ok(x, y + 1, z) || !ok(x + s[0], y, z + s[2]) || !ok(x - s[0], y, z - s[2]))
                d.set(x, y, z, 0);
            return;
        }
        if (b.name === "farmland") {
            if (bdef(d.get(x, y + 1, z)).opaque)
                d.set(x, y, z, bv("dirt"));
            return;
        }
        if (b.name === "sponge") {
            let n = 0;
            for (let a = -3; a <= 3; a++)
                for (let q = -3; q <= 3; q++)
                    for (let c = -3; c <= 3; c++)
                        if (Math.abs(a) + Math.abs(q) + Math.abs(c) < 6 && n < 65 && d.get(x + a, y + q, z + c) >> 4 === WATER) {
                            d.set(x + a, y + q, z + c, 0);
                            n++;
                        }
            return;
        }
        if (b.shape === "bed") {
            const f = v & 3;
            if (d.get(x + DIRX[f], y, z + DIRZ[f]) >> 4 !== b.id) {
                d.set(x, y, z, 0);
                return;
            }
        }
        if (b.shape === "door") {
            const o = d.get(x, y + (v & 8 ? -1 : 1), z);
            if (o >> 4 !== b.id) {
                d.set(x, y, z, 0);
                return;
            }
        }
        if (!this.supported(d, x, y, z, v)) {
            d.set(x, y, z, 0);
            if (!(b.shape === "door" && v & 8))
                for (const s of this.dropsFor(v, null))
                    this.drop(d.id, x + 0.5, y + 0.3, z + 0.5, s);
        }
    }
    liquid(d, x, y, z, v) {
        const id = v >> 4, water = id === WATER, step = water ? 1 : d.id ? 1 : 2, rate = water ? 5 : d.id ? 10 : 30, lv = (o) => (o >> 4 === id ? o & 15 : -1);
        let m = v & 15;
        if (!water)
            for (let f = 1; f < 6; f++) {
                const o = d.get(x + FX[f], y + FY[f], z + FZ[f]);
                if (o >> 4 === WATER) {
                    d.set(x, y, z, bv(m === 0 ? "obsidian" : "cobblestone"));
                    this.sound("fizz", { dim: d.id, x, y, z });
                    return;
                }
            }
        if (m > 0) {
            let best = 99, src = 0;
            for (let k = 0; k < 4; k++) {
                const o = lv(d.get(x + DIRX[k], y, z + DIRZ[k]));
                if (o < 0)
                    continue;
                if (o === 0)
                    src++;
                best = Math.min(best, o >= 8 ? 0 : o);
            }
            let n = best + step;
            if (n > 7)
                n = -1;
            if (lv(d.get(x, y + 1, z)) >= 0)
                n = 8;
            if (water && src >= 2) {
                const u = d.get(x, y - 1, z);
                if (bdef(u).solid || u >> 4 === WATER && (u & 15) === 0)
                    n = 0;
            }
            if (n !== m) {
                if (n < 0) {
                    d.set(x, y, z, 0);
                    return;
                }
                m = n;
                d.set(x, y, z, (id << 4) | n);
                this.later(d, x, y, z, rate);
            }
        }
        const flowInto = (X, Y, Z, lvl) => { if (Y < 0 || !d.loaded(X, Z))
            return false; const o = d.get(X, Y, Z), b = bdef(o); if (o >> 4 === id) {
            if ((o & 15) <= lvl || lvl >= 8 && (o & 15) === 0)
                return false;
        }
        else if (b.shape === "liquid") {
            if (!water && Y < y) {
                d.set(X, Y, Z, bv("stone"));
                this.sound("fizz", { dim: d.id, x, y, z });
            }
            return false;
        }
        else if (o !== 0) {
            if (b.solid || ["ladder", "door", "portal"].includes(b.shape) || b.name === "sugar_cane")
                return false;
            for (const s of this.dropsFor(o, null))
                this.drop(d.id, X + 0.5, Y + 0.3, Z + 0.5, s);
        } d.set(X, Y, Z, (id << 4) | lvl); return true; };
        const below = d.get(x, y - 1, z), bb = bdef(below), open = (o) => o === 0 || o >> 4 === id || (!bdef(o).solid && bdef(o).shape !== "liquid" && !["ladder", "door", "portal"].includes(bdef(o).shape));
        if (y > 0 && open(below) && !(below >> 4 === id && (below & 15) === 0)) {
            flowInto(x, y - 1, z, 8);
            if (m !== 0)
                return;
        }
        else if (bb.shape === "liquid" && below >> 4 !== id)
            flowInto(x, y - 1, z, 8);
        if (m !== 0 && below >> 4 === id)
            return;
        const next = (m >= 8 ? 0 : m) + step;
        if (next > 7)
            return;
        const pass = (X, Z) => { const o = d.get(X, y, Z); return open(o) && !(o >> 4 === id && (o & 15) === 0); };
        const cost = (X, Z, dep, from) => { if (open(d.get(X, y - 1, Z)))
            return dep; if (dep >= (water ? 4 : 2))
            return 99; let c = 99; for (let k = 0; k < 4; k++)
            if (k !== from && pass(X + DIRX[k], Z + DIRZ[k]))
                c = Math.min(c, cost(X + DIRX[k], Z + DIRZ[k], dep + 1, (k + 2) & 3)); return c; };
        const cs = [0, 1, 2, 3].map((k) => (pass(x + DIRX[k], z + DIRZ[k]) ? cost(x + DIRX[k], z + DIRZ[k], 0, (k + 2) & 3) : 100)), lo = Math.min(...cs);
        for (let k = 0; k < 4; k++)
            if (cs[k] === lo && cs[k] < 100)
                flowInto(x + DIRX[k], y, z + DIRZ[k], next);
    }
    dropsFor(v, tool) {
        const b = bdef(v), out = [], put = (n, k) => { if (k > 0)
            out.push(st(n, k)); }, m = v & 15;
        if (!canHarvest(b, tool))
            return out;
        if (ench(tool, "soft_touch") && b.opaque && b.hard > 0) {
            put(b.name === "furnace_lit" ? "furnace" : b.name, 1);
            return out;
        }
        if (ench(tool, "soft_touch") && ["ice", "glass", "glass_pane", "glowrock"].includes(b.name) || (ench(tool, "soft_touch") && b.name.endsWith("_glass"))) {
            put(b.name, 1);
            return out;
        }
        const shears = tool && idef(tool.i).tool === "shears";
        if (shears && (LEAVES.has(b.id) || b.name === "tall_grass" || b.name === "fern" || b.name === "dead_bush")) {
            put(b.name, 1);
            return out;
        }
        const f = ench(tool, "fortune");
        if (b.shape === "crop") {
            const ripe = m >= 7;
            if (b.name === "wheat") {
                if (ripe)
                    put("wheat", 1);
                put("wheat_seeds", ripe ? 1 + this.r.int(3 + f) : 1);
            }
            else if (b.name === "beetroots") {
                if (ripe)
                    put("beetroot", 1);
                put("beet_seeds", ripe ? 1 + this.r.int(3 + f) : 1);
            }
            else
                put(b.name === "carrots" ? "carrot" : "potato", ripe ? 1 + this.r.int(4 + f) : 1);
            return out;
        }
        if (b.name === "berry_bush") {
            put("berries", m >= 2 ? this.r.range(2, 3 + f) : 1);
            return out;
        }
        if (b.name === "snow_layer") {
            put("snowball", (m & 7) + 1);
            return out;
        }
        for (const d of b.drop ?? []) {
            if (d.chance !== undefined && this.rnd() > d.chance * (1 + f * (d.item === "flint" ? 3 : 0.3)))
                continue;
            let n = this.r.range(d.min ?? 1, d.max ?? d.min ?? 1);
            if (f && b.xp[1] > 0)
                n *= Math.max(1, this.r.int(f + 2));
            if (b.name === "melon")
                n = Math.min(9, n + this.r.int(f + 1));
            if (b.shape === "slab" && m & 1)
                n = 2;
            put(d.item, n);
            if (d.item === "flint")
                break;
        }
        return out;
    }
    spill(d, x, y, z) { const e = d.be(x, y, z); if (!e)
        return; if (e.loot)
        this.fillLoot(d, x, y, z, e); for (const s of e.items ?? [])
        if (s)
            this.drop(d.id, x + 0.5, y + 0.5, z + 0.5, s); for (const p of this.players.values())
        if (p.win.x === x && p.win.y === y && p.win.z === z && p.win.kind !== "bag" && p.e.dim === d.id) {
            p.win.items = [];
            this.closeWin(p);
        } d.setBe(x, y, z, null); }
    fillLoot(d, x, y, z, e) { const t = LOOT[e.loot ?? ""], r = new Rng(hash2(this.seed + d.id * 9, x * 31 + y, z)); e.items = Array(27).fill(null); e.loot = undefined; if (t) {
        let w = 0;
        for (const o of t.of)
            w += o[3];
        for (let n = r.range(...t.rolls); n > 0; n--) {
            let q = r.next() * w, pick = t.of[0];
            for (const o of t.of) {
                q -= o[3];
                if (q <= 0) {
                    pick = o;
                    break;
                }
            }
            const s = pick[0] === "@book" ? { i: I.book, n: 1 } : st(pick[0], r.range(pick[1], pick[2]));
            if (pick[0] === "@book")
                s.e = rollEnchants(r, s, r.range(10, 30), true);
            const dd = idef(s.i);
            if (dd.dur && r.chance(0.6))
                s.d = r.int(Math.floor(dd.dur * 0.6));
            if (dd.dur && r.chance(0.25))
                s.e = rollEnchants(r, s, r.range(5, 20));
            e.items[r.int(27)] = s;
        }
    } d.touch(x, z); }
    setBlock(d, x, y, z, v) { return d.set(x, y, z, v); }
    breakBlock(p, x, y, z) {
        const d = this.dims[p.e.dim], v = d.make(x, y, z), b = bdef(v), tool = this.held(p);
        if (!v || b.shape === "liquid" || (b.hard < 0 && p.mode !== 1) || (this.type === "arena" && b.hard < 0))
            return false;
        if (!this.mayBuild(p, x, y, z))
            return false;
        if (b.name === "gateway") {
            d.set(x, y, z, 0);
            return true;
        }
        const drops = p.mode === 1 ? [] : this.dropsFor(v, tool);
        this.tellNear(d.id, x, z, ["brk", x, y, z, v], 48, p.e.id);
        if (d.be(x, y, z))
            this.spill(d, x, y, z);
        if (b.shape === "bed") {
            const f = v & 3;
            if (d.get(x + DIRX[f], y, z + DIRZ[f]) >> 4 === b.id)
                d.set(x + DIRX[f], y, z + DIRZ[f], 0);
        }
        if (b.shape === "door") {
            const o = v & 8 ? -1 : 1;
            if (d.get(x, y + o, z) >> 4 === b.id)
                d.set(x, y + o, z, 0);
        }
        d.set(x, y, z, b.name === "ice" && p.mode === 0 && !ench(tool, "soft_touch") && d.get(x, y - 1, z) ? WATER << 4 : 0);
        if (p.mode === 0) {
            p.exh += 0.005;
            for (const s of drops)
                this.drop(d.id, x + 0.5, y + 0.4, z + 0.5, s);
            if (canHarvest(b, tool) && b.xp[1] && !ench(tool, "soft_touch"))
                this.orbs(d.id, x + 0.5, y + 0.5, z + 0.5, this.r.range(...b.xp));
            if (tool && b.hard > 0 && idef(tool.i).dur && idef(tool.i).tool)
                this.wear(p, p.sel, idef(tool.i).tool === "sword" ? 2 : 1);
            p.stats.mined = (p.stats.mined ?? 0) + 1;
            if (LOGS.has(b.id))
                this.award(p, "wood");
            if (b.name === "stone")
                this.award(p, "stone");
            if (b.name === "diamond_ore")
                this.award(p, "diamond");
            if (b.name === "obsidian")
                this.award(p, "obsidian");
            if (b.name === "wheat" && (v & 15) >= 7)
                this.award(p, "farm");
            if (b.name === "stone" || b.name === "stone_bricks")
                void 0;
        }
        return true;
    }
    mayBuild(p, x, y, z) { if (p.mode === 2 || p.role === "visitor" || p.dead)
        return false; return this.match?.canBuild ? this.match.canBuild(p, x, y, z) : true; }
    wear(p, slot, n, armour = false) { const s = p.inv[slot]; if (!s || p.mode === 1)
        return; const d = idef(s.i); if (!d.dur)
        return; let k = 0; for (let q = 0; q < Math.min(n, 200); q++)
        if (wears(s, armour, this.rnd()))
            k++; if (!k)
        return; const c = { ...s, d: (s.d ?? 0) + k }; p.invDirty = true; if (c.d > d.dur) {
        p.inv[slot] = null;
        this.sound("snap", p.e);
        this.tellSeen(p.e, ["ev", "snap", p.e.id, s.i]);
        if (p.use && slot === p.use.hand)
            p.use = null;
    }
    else
        p.inv[slot] = c; if (p.use && p.use.hand === slot && p.inv[slot])
        p.use.item = p.inv[slot]; }
    spend(p, slot, n = 1) { if (p.mode === 1)
        return; const s = p.inv[slot]; if (!s)
        return; p.inv[slot] = s.n > n ? { ...s, n: s.n - n } : null; p.invDirty = true; }
    gain(p, s) { const l = give(p, s); p.invDirty = true; if (l)
        this.toss(p, l); }
    boom(dim, x, y, z, power, from, breaks = true) {
        const d = this.dims[dim], hit = new Set(), list = [];
        this.tellNear(dim, x, z, ["boom", r2(x), r2(y), r2(z), power], 96);
        if (wetness(d.get, { x, y: y - 0.3, z, w: 0.1, h: 0.6 }, WATER))
            breaks = false;
        const owner = from ? this.players.get(from.id) ?? (from.own ? this.players.get(from.own) : undefined) : undefined;
        if (breaks && this.type !== "arena")
            for (let a = 0; a < 16; a++)
                for (let b = 0; b < 16; b++)
                    for (let c = 0; c < 16; c++) {
                        if (a && a < 15 && b && b < 15 && c && c < 15)
                            continue;
                        let dx = a / 7.5 - 1, dy = b / 7.5 - 1, dz = c / 7.5 - 1;
                        const l = Math.hypot(dx, dy, dz);
                        dx /= l;
                        dy /= l;
                        dz /= l;
                        let s = power * (0.7 + this.rnd() * 0.6), X = x, Y = y, Z = z;
                        while (s > 0) {
                            const bx = Math.floor(X), by = Math.floor(Y), bz = Math.floor(Z), v = d.get(bx, by, bz);
                            if (v) {
                                s -= (BLOCKS[v >> 4].blast / 5 + 0.3) * 0.3;
                                if (s > 0 && bdef(v).shape !== "liquid") {
                                    const k = posKey(bx, by, bz);
                                    if (!hit.has(k)) {
                                        hit.add(k);
                                        list.push([bx, by, bz]);
                                    }
                                }
                            }
                            X += dx * 0.3;
                            Y += dy * 0.3;
                            Z += dz * 0.3;
                            s -= 0.225;
                        }
                    }
        for (const e of [...this.around(dim, x, z), ...[...this.players.values()].filter((p) => p.e.dim === dim).map((p) => p.e)].filter((e, i, a) => a.indexOf(e) === i)) {
            const R = power * 2, q = Math.hypot(e.x - x, e.y + e.h / 2 - y, e.z - z) / R;
            if (q > 1 || e.dead)
                continue;
            const dx = e.x - x, dy = e.y + e.h * 0.8 - y, dz = e.z - z, l = Math.hypot(dx, dy, dz) || 1;
            const clear = !raycast(d.get, x, y, z, dx / l, dy / l, dz / l, l, "solid") ? 1 : 0.35, k = (1 - q) * clear;
            if (e.kind === "player" || e.kind === "mob") {
                const pl = this.players.get(e.id);
                if (pl && owner && pl !== owner && !this.canHurt(owner, pl))
                    continue;
                const src = { x, y, z };
                this.hurt(e, Math.floor(((k * k + k) / 2) * 7 * R + 1), "blast", from && from.id !== e.id ? from : undefined, { via: src });
                if (!e.dead)
                    this.kb(e, k * 1.2, -dx, -dz);
            }
            else if (e.kind !== "arrow") {
                e.vx += (dx / l) * k;
                e.vy += (dy / l) * k;
                e.vz += (dz / l) * k;
                if (e.kind === "item" && k > 0.3 && this.rnd() < 0.5)
                    this.remove(e);
            }
        }
        for (const [X, Y, Z] of list) {
            const v = d.get(X, Y, Z), b = bdef(v);
            if (!v)
                continue;
            if (b.name === "boomkeg") {
                d.set(X, Y, Z, 0);
                this.keg(d.id, X, Y, Z, 10 + this.r.int(20), owner);
                continue;
            }
            if (d.be(X, Y, Z))
                this.spill(d, X, Y, Z);
            if (this.rnd() < 1 / power)
                for (const s of this.dropsFor(v, st("diamond_pickaxe")))
                    this.drop(dim, X + 0.5, Y + 0.3, Z + 0.5, s);
            d.set(X, Y, Z, 0);
        }
    }
    keg(dim, x, y, z, fuse = 80, by) { const e = this.ent("keg", dim, x + 0.5, y, z + 0.5, 0.98, 0.98, { v: bv("boomkeg") }); e.fuse = fuse; e.own = by?.e.id; e.vy = 0.2; this.sound("fuse", e); }
    // ---- gateways ----
    /** Lights an obsidian frame with an empty space 2-10 wide and 3-10 high. */
    light(d, x, y, z) {
        if (this.type === "arena")
            return false;
        for (const ax of [0, 1]) {
            const sx = ax ? 0 : 1, sz = ax ? 1 : 0, ob = (X, Y, Z) => d.make(X, Y, Z) >> 4 === B.obsidian, em = (X, Y, Z) => { const v = d.make(X, Y, Z); return v === 0 || bdef(v).name === "gateway"; };
            let Y = y;
            while (Y > 1 && em(x, Y - 1, z) && y - Y < 12)
                Y--;
            if (!ob(x, Y - 1, z))
                continue;
            let a = 0;
            while (a < 12 && em(x - sx * (a + 1), Y, z - sz * (a + 1)))
                a++;
            let w = 1;
            while (w < 12 && em(x - sx * a + sx * w, Y, z - sz * a + sz * w))
                w++;
            const X0 = x - sx * a, Z0 = z - sz * a;
            if (w < 2 || w > 10)
                continue;
            let h = 0, ok = true;
            for (; h < 11; h++) {
                let all = true;
                for (let q = 0; q < w; q++)
                    if (!em(X0 + sx * q, Y + h, Z0 + sz * q))
                        all = false;
                if (!all)
                    break;
                if (!ob(X0 - sx, Y + h, Z0 - sz) || !ob(X0 + sx * w, Y + h, Z0 + sz * w)) {
                    ok = false;
                    break;
                }
            }
            if (!ok || h < 3 || h > 10)
                continue;
            for (let q = 0; q < w; q++)
                if (!ob(X0 + sx * q, Y - 1, Z0 + sz * q) || !ob(X0 + sx * q, Y + h, Z0 + sz * q))
                    ok = false;
            if (!ok)
                continue;
            for (let q = 0; q < w; q++)
                for (let k = 0; k < h; k++)
                    d.set(X0 + sx * q, Y + k, Z0 + sz * q, bv("gateway", ax));
            this.portals.push([d.id, X0, Y, Z0]);
            this.sound("gateway", { dim: d.id, x, y, z });
            return true;
        }
        return false;
    }
    travel(p) {
        const from = p.e.dim, to = from ? 0 : 1, k = from ? 8 : 1 / 8, D = this.dims[to], tx = Math.floor(p.e.x * k), tz = Math.floor(p.e.z * k);
        let best = null, bd = to ? 24 : 130;
        this.portals = this.portals.filter((q) => q[0] !== to || D.make(q[1], q[2], q[3]) >> 4 === B.gateway);
        for (const [dim, x, y, z] of this.portals)
            if (dim === to) {
                const q = Math.hypot(x - tx, z - tz);
                if (q < bd) {
                    bd = q;
                    best = [x, y, z];
                }
            }
        if (!best) {
            let y = -1, X = tx, Z = tz;
            for (let r = 0; r < 12 && y < 0; r++)
                for (let q = 0; q < 8 && y < 0; q++) {
                    X = tx + [1, 1, 0, -1, -1, -1, 0, 1][q] * r * 4;
                    Z = tz + [0, 1, 1, 1, 0, -1, -1, -1][q] * r * 4;
                    const g = D.gen.at(X, Z).y;
                    if (g > (to ? 32 : 61) && g < 110)
                        y = g + 1;
                }
            if (y < 0) {
                X = tx;
                Z = tz;
                y = 60;
            }
            for (let a = -1; a <= 2; a++)
                for (let b = -1; b <= 1; b++) {
                    for (let h = 0; h < 4; h++)
                        D.set(X + a, y + h, Z + b, 0);
                    if (!bdef(D.make(X + a, y - 1, Z + b)).opaque)
                        D.set(X + a, y - 1, Z + b, bv(to ? "cinderstone" : "stone"));
                }
            for (let a = -1; a <= 2; a++) {
                D.set(X + a, y - 1, Z, bv("obsidian"));
                D.set(X + a, y + 3, Z, bv("obsidian"));
            }
            for (let h = 0; h < 3; h++) {
                D.set(X - 1, y + h, Z, bv("obsidian"));
                D.set(X + 2, y + h, Z, bv("obsidian"));
                for (let a = 0; a < 2; a++)
                    D.set(X + a, y + h, Z, bv("gateway"));
            }
            best = [X, y, Z];
            this.portals.push([to, X, y, Z]);
        }
        p.portal = -100;
        this.teleport(p, best[0] + (bdef(D.make(best[0] + 1, best[1], best[2])).name === "gateway" ? 1 : 0.5), best[1], best[2] + 0.5, to);
        if (to)
            this.award(p, "cinder");
    }
    teleport(p, x, y, z, dim = p.e.dim, yaw = p.e.yaw) { if (p.boatId)
        this.unride(p); const change = dim !== p.e.dim; p.e.x = p.mv.x = x; p.e.y = p.mv.y = y; p.e.z = p.mv.z = z; p.e.yaw = p.mv.yaw = yaw; p.mv.vx = p.mv.vy = p.mv.vz = 0; p.e.fall = p.mv.fall = 0; p.e.dim = dim; p.budget = 6; p.air0 = this.time; p.hist = []; p.kv = null; p.tp++; if (change) {
        p.sent.clear();
        p.near.clear();
        p.queue = [];
    } this.tell(p, ["pos", r3(x), r3(y), r3(z), yaw, dim, p.tp]); this.dims[dim].chunk(Math.floor(x) >> 4, Math.floor(z) >> 4); }
    // ---- players ----
    join(uid, name, conn, save, role = "owner") {
        const s = this.spawnAt, side = save || this.type === "arena" || !this.players.size ? 0 : 1, x = save ? save.x : s[0] + 0.5 + side * this.r.int(5) - side * 2, y = save ? save.y : s[1], z = save ? save.z : s[2] + 0.5 + side * this.r.int(5) - side * 2, dim = save?.dim === 1 ? 1 : 0, e = this.ent("player", dim, x, y, z, 0.6, 1.8, { name });
        const inv = Array.from({ length: 41 }, (_, k) => cleanStack(save?.inv?.[k]));
        e.hp = save ? clamp(save.hp, 0, 20) : 20;
        e.maxHp = 20;
        e.yaw = save?.yaw ?? 0;
        const p = { e, mv: { ...newMover(x, y, z), yaw: e.yaw }, uid, name, conn, ai: null, inv, grid: Array(9).fill(null), cur: null, win: this.bag(), creative: false, mode: save?.mode ?? this.rules.mode, food: save?.food ?? 20, sat: save?.sat ?? 5, exh: 0, regen: 0, air: save?.air ?? 300, lv: save?.lv ?? 0, xp: save?.xp ?? 0, score: save?.score ?? 0, fxs: save?.fxs ?? {}, gold: 0, sel: 0, swingAt: this.time, use: null, dig: null, spawn: save?.spawn ?? null, adv: new Set(save?.adv ?? []), view: 6, sent: new Set(), queue: [], near: new Map(), out: [], inv0: [], hud: "", invDirty: true, role, foe: 0, portal: 0, budget: 10, push: -99, air0: this.time, warn: 0, kv: null, seed: save?.seed ?? this.r.int(1e9), sleeping: 0, stats: save?.stats ?? {}, hits: 0, hitAt: 0, hist: [], ping: 0, bob: 0, dead: false, tp: 0, tag: "", lastHurtBy: 0, lastHurtAt: 0, shieldOff: 0, grace: save ? 40 : 100, anvilName: "", boatId: 0, placeN: 0, placeAt: 0 };
        p.creative = p.mode === 1;
        this.players.set(e.id, p);
        const D = this.dims[dim];
        for (let a = -1; a <= 1; a++)
            for (let b = -1; b <= 1; b++)
                D.chunk((Math.floor(x) >> 4) + a, (Math.floor(z) >> 4) + b);
        if (!save || blocked(D.get, x, y, z, 0.6, 1.8))
            this.unstick(p);
        if (e.hp <= 0)
            this.revive(p);
        this.tell(p, ["hi", { id: e.id, seed: this.seed, type: this.type, dim, x: p.e.x, y: p.e.y, z: p.e.z, yaw: e.yaw, mode: p.mode, rules: this.rules, time: this.day, tick: this.time, rain: this.raining ? 1 : 0, role, adv: [...p.adv], spawn: this.spawnAt, radius: this.radius }]);
        return p;
    }
    /** Someone who dropped out comes back to the body that was waiting for them. Everything is told again from the start. */
    attach(p, conn) {
        this.closeWin(p);
        p.conn = conn;
        p.out = [];
        p.sent.clear();
        p.queue = [];
        p.axe = undefined;
        p.near.clear();
        p.inv0 = [];
        p.cur0 = undefined;
        p.hud = "";
        p.invDirty = true;
        p.use = null;
        p.dig = null;
        p.grace = 40;
        const e = p.e;
        this.tell(p, ["hi", { id: e.id, seed: this.seed, type: this.type, dim: e.dim, x: e.x, y: e.y, z: e.z, yaw: e.yaw, mode: p.mode, rules: this.rules, time: this.day, tick: this.time, rain: this.raining ? 1 : 0, role: p.role, adv: [...p.adv], spawn: this.spawnAt, radius: this.radius }]);
        this.tell(p, ["sel", p.sel]);
        if (p.dead)
            this.tell(p, ["die", "You fell while you were away", !!this.match]);
    }
    setRole(p, r) { if (p.role === r)
        return; p.role = r; if (r === "visitor")
        this.closeWin(p); this.tell(p, ["role", r]); }
    /** Finds free space straight up, or a fresh spawn point. */
    unstick(p) { const D = this.dims[p.e.dim]; let y = Math.floor(p.e.y); for (; y < WH - 3; y++)
        if (!blocked(D.get, p.e.x, y, p.e.z, 0.6, 1.8) && (SOLID[D.make(Math.floor(p.e.x), y - 1, Math.floor(p.e.z)) >> 4] || p.mode === 1))
            break; p.e.y = p.mv.y = y; }
    leave(p) { for (let k = 0; k < 9; k++)
        if (p.grid[k]) {
            this.gain(p, p.grid[k]);
            p.grid[k] = null;
        } this.closeWin(p); if (p.boatId)
        this.unride(p); if (p.bob) {
        const b = this.ents.get(p.bob);
        if (b)
            this.remove(b);
    } const s = this.playerSave(p); this.match?.left?.(p); this.players.delete(p.e.id); this.remove(p.e); return s; }
    playerSave(p) { const inv = p.inv.slice(); if (p.cur) {
        const k = inv.findIndex((s, i) => !s && i < 36);
        if (k >= 0)
            inv[k] = p.cur;
    } return { inv, x: r3(p.e.x), y: r3(p.e.y), z: r3(p.e.z), yaw: r3(p.e.yaw), dim: p.e.dim, hp: p.dead ? 0 : r2(p.e.hp), food: p.food, sat: r2(p.sat), lv: p.lv, xp: p.xp, mode: p.mode, spawn: p.spawn, adv: [...p.adv], stats: p.stats, air: p.air, seed: p.seed, score: p.score, fxs: p.fxs }; }
    bag() { return { kind: "bag", items: [], x: 0, y: 0, z: 0 }; }
    setMode(p, m) { p.mode = m; p.creative = m === 1; p.mv.flying = p.mv.flying && m !== 0; p.grace = 0; p.air0 = this.time; this.tell(p, ["mode", m]); p.hud = ""; }
    effect(p, k, t, a = 0) { const o = p.fxs[k]; if (!o || o.a < a || o.t < t)
        p.fxs[k] = { t, a }; p.hud = ""; }
    revive(p) {
        const e = p.e;
        let at = this.match?.respawn?.(p) ?? null, msg = "";
        if (!at && p.spawn) {
            const [x, y, z, d] = p.spawn, D = this.dims[d];
            if (D.make(x, y, z) >> 4 === B.bed) {
                for (let k = 0; k < 8 && !at; k++) {
                    const X = x + [1, -1, 0, 0, 1, -1, 1, -1][k], Z = z + [0, 0, 1, -1, 1, -1, -1, 1][k];
                    if (!blocked(D.make, X + 0.5, y, Z + 0.5, 0.6, 1.8) && SOLID[D.make(X, y - 1, Z) >> 4])
                        at = [X + 0.5, y, Z + 0.5, d];
                }
            }
            if (!at) {
                p.spawn = null;
                msg = "Your bed was missing or blocked";
            }
        }
        if (!at) {
            const [x, , z] = this.spawnAt, D = this.dims[0];
            const X = x + this.r.range(-5, 5), Z = z + this.r.range(-5, 5);
            D.chunk(X >> 4, Z >> 4);
            let y = D.top(X, Z) + 1;
            if (D.make(X, y - 1, Z) >> 4 === WATER || D.make(X, y - 1, Z) >> 4 === LAVA) {
                y = this.spawnAt[1];
                at = [x + 0.5, y, z + 0.5, 0];
            }
            else
                at = [X + 0.5, y, Z + 0.5, 0];
        }
        p.dead = false;
        e.dead = false;
        this.ents.set(e.id, e);
        e.hp = 20;
        e.hurt = 0;
        e.burn = 0;
        p.food = 20;
        p.sat = 5;
        p.exh = 0;
        p.air = 300;
        p.grace = this.type === "arena" ? 0 : 60;
        p.fxs = {};
        p.lastHurtBy = 0;
        for (const q of this.players.values())
            q.near.delete(e.id);
        this.teleport(p, at[0], at[1], at[2], at[3]);
        this.unstick(p);
        this.tell(p, ["pos", r3(e.x), r3(e.y), r3(e.z), e.yaw, e.dim, ++p.tp]);
        this.tell(p, ["alive"]);
        p.invDirty = true;
        p.hud = "";
        if (msg)
            this.tell(p, ["chat", "info", "", msg]);
    }
    blocking(p) { return !!p.use && idef(p.use.item.i).use === "shield" && this.time - p.use.t >= 5; }
    addXp(p, n) { p.score += n; p.xp += n; while (p.xp >= xpFor(p.lv)) {
        p.xp -= xpFor(p.lv);
        p.lv++;
        if (p.lv % 5 === 0)
            this.sound("level", p.e);
    } p.hud = ""; }
    feed(p, f, s) { p.food = Math.min(20, p.food + f); p.sat = Math.min(p.food, p.sat + s); }
    /** A player or computer opponent swings at something. */
    attack(p, t) {
        const e = p.e, w = this.held(p), wd = w ? idef(w.i) : null, charge = strength(this.time - p.swingAt, w);
        p.swingAt = this.time;
        this.tellSeen(e, ["ev", "swing", e.id], false);
        const tp = this.players.get(t.id);
        if (tp && !this.canHurt(p, tp))
            return;
        if (t.m?.owner && this.byUid(t.m.owner) && t.m.owner === p.uid && t.m.sit)
            return;
        if (t.kind === "fire") {
            const [x, y, z] = lookDir(e.yaw, e.pitch);
            t.vx = x * 0.9;
            t.vy = y * 0.9;
            t.vz = z * 0.9;
            t.own = e.id;
            this.sound("fireball", t);
            return;
        }
        const full = charge > 0.9, sprintHit = p.mv.sprint && full, crit = full && e.fall > 0 && !e.ground && !p.mv.climb && !p.mv.water && !p.mv.sprint && !p.mv.flying && (t.kind === "player" || t.kind === "mob"), still = Math.hypot(p.mv.vx, p.mv.vz) < 0.13, sweep = full && !crit && !sprintHit && e.ground && still && wd?.tool === "sword";
        const dmg = hitDamage(w, charge, { crit, strong: p.fxs.strength ? 1 : 0, foe: t.m?.s.foe ?? "" }), hp = t.hp, fe = ench(w, "fire_edge");
        if (fe && t.burn <= 0)
            t.burn = 20;
        const ok = this.hurt(t, dmg, "melee", e, { charge, axe: wd?.tool === "axe", sprint: sprintHit });
        if (ok) {
            const k = ench(w, "knockback") + (sprintHit ? 1 : 0);
            this.kb(t, 0.4, e.x - t.x, e.z - t.z);
            if (k) {
                this.kb(t, k * 0.5, Math.sin(e.yaw), -Math.cos(e.yaw));
                p.mv.sprint = false;
                this.tell(p, ["slow"]);
            }
            if (fe)
                t.burn = Math.max(t.burn, fe * 80);
            if (sweep) {
                for (const o of this.around(e.dim, e.x, e.z)) {
                    if (o === t || o === e || (o.kind !== "mob" && o.kind !== "player") || Math.abs(o.x - t.x) > t.w / 2 + 1 + o.w / 2 || Math.abs(o.z - t.z) > t.w / 2 + 1 + o.w / 2 || Math.abs(o.y - t.y) > 1.5 || Math.hypot(o.x - e.x, o.z - e.z) > 3)
                        continue;
                    const op = this.players.get(o.id);
                    if ((op && !this.canHurt(p, op)) || (o.m?.owner === p.uid && p.uid))
                        continue;
                    if (this.hurt(o, 1, "melee", e))
                        this.kb(o, 0.4, Math.sin(e.yaw), -Math.cos(e.yaw));
                }
                this.tellSeen(e, ["ev", "sweep", e.id]);
                this.sound("sweep", e);
            }
            if (crit) {
                this.tellSeen(t, ["ev", "crit", t.id]);
                this.sound("crit", e);
            }
            else if (!sweep)
                this.sound(full ? "hit_strong" : "hit_weak", e);
            this.tell(p, ["dmg", t.id, r2(Math.max(0, hp - t.hp))]);
            p.stats.dealt = Math.round((p.stats.dealt ?? 0) + Math.max(0, hp - Math.max(0, t.hp)));
        }
        else
            this.sound("hit_none", e);
        if (w && wd?.dur && wd.tool)
            this.wear(p, p.sel, wd.tool === "sword" ? 1 : 2);
        p.exh += 0.1;
    }
    tryAttack(p, id) {
        const t = this.ents.get(id), e = p.e;
        if (p.dead || p.mode === 2 || p.role === "visitor" || p.sleeping || p.frozen)
            return;
        if (this.time - p.hitAt >= 20) {
            p.hitAt = this.time;
            p.hits = 0;
        }
        if (++p.hits > 20)
            return;
        if (!t || t.dead || t === e || t.dim !== e.dim || ["item", "orb", "arrow", "ball", "falling", "keg", "bob"].includes(t.kind))
            return;
        const reach = (p.mode === 1 ? 5 : 3) + 0.35, ey = e.y + eyeHeight(p.mv), D = this.dims[e.dim], dist = (x, y, z) => { const dx = Math.max(0, Math.abs(x - e.x) - t.w / 2), dz = Math.max(0, Math.abs(z - e.z) - t.w / 2), dy = Math.max(0, y - ey, ey - y - t.h); return Math.hypot(dx, dy, dz); };
        let best = dist(t.x, t.y, t.z);
        const tp = this.players.get(id), back = Math.min(10, 3 + Math.ceil((p.ping + (tp?.ping ?? 0)) / 50));
        const hist = tp ? tp.hist : t.hist;
        if (hist)
            for (let k = Math.max(0, hist.length - back); k < hist.length; k++)
                best = Math.min(best, dist(...hist[k]));
        if (best > reach)
            return;
        const see = [0.9, 0.5, 0.1].some((q) => { const dx = t.x - e.x, dy = t.y + t.h * q - ey, dz = t.z - e.z, l = Math.hypot(dx, dy, dz) || 1; return !raycast(D.get, e.x, ey, e.z, dx / l, dy / l, dz / l, l, "solid"); });
        if (!see)
            return;
        if (p.use)
            p.use = null;
        this.attack(p, t);
    }
    /** Loose an arrow. `f` is how far the bow is drawn. */
    shoot(p, bow, f, slot, dir = lookDir(p.e.yaw, p.e.pitch)) { const a = this.ent("arrow", p.e.dim, p.e.x, p.e.y + eyeHeight(p.mv) - 0.1, p.e.z, 0.3, 0.3), g = () => (this.rnd() + this.rnd() + this.rnd() - 1.5) * 0.0075, v = f * 3; a.vx = (dir[0] + g()) * v; a.vy = (dir[1] + g()) * v; a.vz = (dir[2] + g()) * v; a.own = p.e.id; const pw = ench(bow, "power"); a.n = 2 + (pw ? pw * 0.5 + 0.5 : 0); a.crit = f >= 1; if (f >= 1)
        a.meta.crit = 1; a.ench = { punch: ench(bow, "punch"), flame: ench(bow, "flame") > 0 }; if (a.ench.flame) {
        a.burn = 2000;
        a.bits |= FIRE;
    } a.px = p.e.x; a.pz = p.e.z; if (ench(bow, "endless") || p.mode === 1)
        a.noPick = true;
    else {
        const k = p.inv.findIndex((s) => s?.i === I.arrow);
        if (k >= 0)
            this.spend(p, k);
    } this.sound("bow", p.e); this.wear(p, slot, 1); }
    /** Everything a player's own computer may ask for. Unknown or impossible requests are ignored. */
    handle(p, m) {
        if (!Array.isArray(m))
            return;
        const N = (k) => { const v = Number(m[k]); return Number.isFinite(v) ? v : 0; }, J = (k) => Math.floor(N(k));
        switch (m[0]) {
            case "mv": return this.moved(p, N(1), N(2), N(3), N(4), N(5), J(6), J(7));
            case "view":
                p.view = clamp(J(1), 2, this.local ? 16 : 10);
                p.queue = [];
                p.axe = NaN;
                return;
            case "respawn":
                if (p.dead && !this.match)
                    this.revive(p);
                return;
            case "chat": {
                const t = String(m[1] ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 160);
                if (!t)
                    return;
                if (this.onChat?.(p, t))
                    return;
                if (t[0] === "/")
                    return this.command(p, t.slice(1));
                this.tellAll(["chat", "say", p.name, t]);
                return;
            }
        }
        if (p.dead)
            return;
        switch (m[0]) {
            case "sel": {
                const s = J(1);
                if (s >= 0 && s < 9 && s !== p.sel) {
                    p.sel = s;
                    p.swingAt = this.time;
                    p.dig = null;
                    if (p.use && p.use.hand !== OFF)
                        p.use = null;
                    p.near.size;
                    this.equip(p);
                }
                return;
            }
            case "swing":
                if (this.time - p.swingAt > 1)
                    this.tellSeen(p.e, ["ev", "swing", p.e.id], false);
                if (J(1))
                    p.swingAt = this.time;
                return;
            case "atk": return this.tryAttack(p, J(1));
            case "dig": return this.digging(p, J(1), J(2), J(3), J(4), J(5));
            case "use": return this.useOn(p, J(1), J(2), J(3), J(4), clamp(N(5), 0, 1), clamp(N(6), 0, 1), clamp(N(7), 0, 1), J(8) ? OFF : p.sel);
            case "item": return this.useItem(p, J(1) ? OFF : p.sel);
            case "rel": return this.release(p);
            case "ent": return this.useEnt(p, J(1), J(2) ? OFF : p.sel);
            case "click": {
                if (p.role === "visitor" && p.win.kind !== "bag")
                    return;
                click(p, J(1), J(2), J(3), this.hooks(p));
                this.winChanged(p);
                return this.flushInv(p, J(4));
            }
            case "drag":
                if (Array.isArray(m[1])) {
                    drag(p, m[1].map((x) => Math.floor(Number(x)) || 0), J(2), this.hooks(p));
                    this.winChanged(p);
                    this.flushInv(p, J(3));
                }
                return;
            case "fill":
                fillRecipe(p, J(1), !!J(2), this.hooks(p));
                return this.flushInv(p, J(3));
            case "resync":
                p.inv0 = [];
                p.invDirty = true;
                return this.flushInv(p, J(1));
            case "look": {
                const n = clamp(J(1), 0, 11);
                if (p.e.meta.look !== n)
                    this.meta(p.e, { look: n });
                return;
            }
            case "open":
                if (p.win.kind === "bag")
                    this.tell(p, ["win", "bag"]);
                return;
            case "close": return this.closeWin(p);
            case "toss": {
                const s = p.inv[p.sel];
                if (!s || p.mode === 2)
                    return;
                const n = J(1) ? s.n : 1;
                this.toss(p, { ...s, n });
                p.inv[p.sel] = s.n > n ? { ...s, n: s.n - n } : null;
                p.invDirty = true;
                return;
            }
            case "swap": {
                const a = p.inv[p.sel];
                p.inv[p.sel] = p.inv[OFF];
                p.inv[OFF] = a;
                p.use = null;
                p.swingAt = this.time;
                p.invDirty = true;
                return;
            }
            case "make": {
                if (p.mode !== 1)
                    return;
                const s = cleanStack(m[2]), k = J(1);
                if (s && !idef(s.i).cat && idef(s.i).block >= 0)
                    return;
                if (k === -1)
                    p.cur = s;
                else if (k >= 0 && k < 41)
                    p.inv[k] = s;
                else if (k === -2 && s)
                    this.toss(p, s);
                p.invDirty = true;
                return;
            }
            case "fly":
                if (p.mode !== 0) {
                    p.mv.flying = !!J(1);
                    p.air0 = this.time;
                }
                return;
            case "glide":
                if (p.inv[HEAD + 1]?.i === I.wings && !p.e.ground && (p.inv[HEAD + 1].d ?? 0) < 431) {
                    p.mv.gliding = true;
                    this.award(p, "wings");
                }
                return;
            case "rune": return this.enchantNow(p, J(1));
            case "name":
                p.anvilName = String(m[1] ?? "").replace(/[^\p{L}\p{N} '!?.&-]/gu, "").slice(0, 24);
                this.winChanged(p);
                return;
            case "wakeup":
                if (p.sleeping)
                    this.wakeUp(p);
                return;
            case "off":
                if (p.boatId)
                    this.unride(p);
                return;
            case "rule": {
                if (p.role !== "owner" || this.type === "arena")
                    return;
                const k = String(m[1]), v = m[2];
                if (k === "difficulty")
                    this.rules.difficulty = clamp(Math.floor(J(2)), 0, 3);
                else if (k === "pvp" || k === "keep" || k === "cheats" || k === "mobs" || k === "clock")
                    this.rules[k] = !!v;
                else if (k === "mode")
                    this.rules.mode = (J(2) === 1 ? 1 : 0);
                else
                    return;
                this.tellAll(["rules", this.rules]);
                return;
            }
            case "setmode": {
                if (p.role !== "owner" || this.type === "arena")
                    return;
                const q = this.byEnt(J(1)) ?? p;
                this.setMode(q, clamp(Math.floor(J(2)), 0, 2));
                if (q !== p)
                    this.tell(q, ["chat", "info", "", `${p.name} switched you to ${["Survival", "Creative", "Spectator"][q.mode]}.`]);
                return;
            }
            case "sort": {
                if (p.win.kind === "chest" || p.win.kind === "bag") {
                    const a = p.win.kind === "chest" ? p.win.items : p.inv.slice(9, 36);
                    const l = [];
                    for (const s of a) {
                        if (!s)
                            continue;
                        let q = { ...s };
                        for (const o of l)
                            if (same(o, q)) {
                                const k = Math.min(q.n, idef(o.i).max - o.n);
                                o.n += k;
                                q = { ...q, n: q.n - k };
                            }
                        if (q.n > 0)
                            l.push(q);
                    }
                    l.sort((x, y) => x.i - y.i || y.n - x.n);
                    for (let k = 0; k < 27; k++) {
                        if (p.win.kind === "chest")
                            p.win.items[k] = l[k] ?? null;
                        else
                            p.inv[9 + k] = l[k] ?? null;
                    }
                    p.invDirty = true;
                    this.winChanged(p);
                }
                return;
            }
        }
    }
    hooks(p) { return { crafted: (s) => { const n = idef(s.i).name; if (n === "workbench")
            this.award(p, "bench"); if (n.endsWith("_pickaxe"))
            this.award(p, "tool"); if (n.endsWith("_sword"))
            this.award(p, "sword"); if (n === "furnace")
            this.award(p, "furnace"); p.stats.crafted = (p.stats.crafted ?? 0) + s.n; }, tookOutput: (s, o) => this.takeOutput(p, s, o), toss: (s) => this.toss(p, s), changed: () => { p.invDirty = true; } }; }
    takeOutput(p, slot, o) {
        if (slot === RESULT)
            return true;
        const w = p.win;
        if (w.kind === "furnace") {
            const f = this.dims[p.e.dim].be(w.x, w.y, w.z);
            if (f?.xp) {
                this.orbs(p.e.dim, p.e.x, p.e.y + 0.5, p.e.z, Math.floor(f.xp) + (this.rnd() < f.xp % 1 ? 1 : 0));
                f.xp = 0;
            }
            const n = idef(o.i).name;
            if (n === "iron_ingot")
                this.award(p, "iron");
            if (n === "gold_ingot")
                this.award(p, "gold");
            return true;
        }
        if (w.kind === "anvil") {
            const c = w.cost ?? 0;
            if (p.mode !== 1 && (p.lv < c || c >= 40))
                return false;
            const r = anvil(w.items[0], w.items[1], p.anvilName);
            if (!r)
                return false;
            if (p.mode !== 1) {
                p.lv -= c;
                p.hud = "";
            }
            w.items[0] = null;
            const b = w.items[1];
            w.items[1] = b && b.n > r.use ? { ...b, n: b.n - r.use } : null;
            p.anvilName = "";
            this.sound("anvil", p.e);
            return true;
        }
        if (w.kind === "trade") {
            const t = w.trades?.find((q) => this.pays(w, q) && same({ ...q.get, n: 1 }, { ...o, n: 1 }));
            if (!t)
                return false;
            const eat = (g) => { if (!g)
                return; let n = g.n; for (const k of [0, 1]) {
                const s = w.items[k];
                if (s && s.i === g.i && n > 0) {
                    const q = Math.min(n, s.n);
                    n -= q;
                    w.items[k] = s.n > q ? { ...s, n: s.n - q } : null;
                }
            } };
            eat(t.give);
            eat(t.give2);
            t.left--;
            this.award(p, "trade");
            this.addXp(p, 3);
            const e = this.ents.get(w.ent ?? 0);
            if (e) {
                this.fx("heart", e.dim, e.x, e.y + 2, e.z, 4);
                this.sound("say_tinker", e);
            }
            this.tell(p, ["trades", w.trades]);
            return true;
        }
        return false;
    }
    pays(w, t) { const has = (g) => w.items.slice(0, 2).reduce((n, s) => n + (s?.i === g.i ? s.n : 0), 0) >= g.n; return t.left > 0 && has(t.give) && (!t.give2 || has(t.give2)); }
    winChanged(p) {
        const w = p.win;
        p.invDirty = true;
        const d = this.dims[p.e.dim];
        if (w.kind === "chest" || w.kind === "furnace") {
            d.touch(w.x, w.z);
            for (const q of this.players.values())
                if (q !== p && q.win.items === w.items)
                    q.invDirty = true;
        }
        if (w.kind === "anvil") {
            const r = anvil(w.items[0], w.items[1], p.anvilName || w.items[0]?.nm || "");
            w.items[2] = r?.out ?? null;
            w.cost = r?.cost ?? 0;
            this.tell(p, ["cost", w.cost]);
        }
        if (w.kind === "trade") {
            const t = w.trades?.find((q) => this.pays(w, q));
            w.items[2] = t ? { ...t.get } : null;
        }
        if (w.kind === "runes") {
            const s = w.items[0];
            let o = [];
            if (s && !s.e && idef(s.i).ench) {
                const r = new Rng(p.seed + s.i * 7);
                w.offers = enchantOffers(r, this.shelves(d, w.x, w.y, w.z));
                o = w.offers.map((lv, k) => { const e = rollEnchants(new Rng(p.seed + k * 977 + s.i), s, lv), q = Object.entries(e)[0]; return [lv, q ? q[0] : "", q ? q[1] : 0]; });
            }
            else
                w.offers = undefined;
            this.tell(p, ["offers", o]);
        }
    }
    shelves(d, x, y, z) { let n = 0; for (let a = -2; a <= 2; a++)
        for (let b = -2; b <= 2; b++) {
            if (Math.max(Math.abs(a), Math.abs(b)) !== 2)
                continue;
            for (let h = 0; h < 2; h++)
                if (d.make(x + a, y + h, z + b) >> 4 === B.bookshelf && !bdef(d.make(x + Math.sign(a) * (Math.abs(a) > 1 ? 1 : 0), y + h, z + Math.sign(b) * (Math.abs(b) > 1 ? 1 : 0))).solid)
                    n++;
        } return Math.min(15, n); }
    enchantNow(p, k) { const w = p.win, s = w.items[0]; if (w.kind !== "runes" || !s || !w.offers || k < 0 || k > 2)
        return; const lv = w.offers[k], cost = k + 1, lap = w.items[1]; if (p.mode !== 1 && (p.lv < lv || !lap || lap.n < cost))
        return; const e = rollEnchants(new Rng(p.seed + k * 977 + s.i), s, lv); if (!Object.keys(e).length)
        return; if (s.n > 1) {
        this.gain(p, { ...s, n: s.n - 1 });
    } w.items[0] = { ...s, n: 1, e }; if (p.mode !== 1) {
        p.lv -= cost;
        w.items[1] = lap.n > cost ? { ...lap, n: lap.n - cost } : null;
    } p.seed = this.r.int(1e9); p.hud = ""; this.award(p, "runes"); this.sound("enchant", p.e); this.winChanged(p); }
    openWin(p, kind, items, x, y, z, more = {}) { this.closeWin(p, true); p.win = { kind, items, x, y, z, ...more }; p.anvilName = ""; this.tell(p, ["win", kind, items.length, more.name ?? "", more.trades ?? null]); p.inv0 = p.inv0.slice(0, 51); p.invDirty = true; this.winChanged(p); if (kind === "chest") {
        this.sound("chest", { dim: p.e.dim, x, y, z });
        this.tellNear(p.e.dim, x, z, ["lid", x, y, z, 1]);
    } }
    closeWin(p, quiet = false) {
        const w = p.win;
        for (let k = 0; k < 9; k++)
            if (p.grid[k]) {
                const s = p.grid[k];
                p.grid[k] = null;
                this.back(p, s);
            }
        if (w.kind === "runes" || w.kind === "anvil" || w.kind === "trade")
            for (let k = 0; k < 2; k++)
                if (w.items[k])
                    this.back(p, w.items[k]);
        if (p.cur) {
            const c = p.cur;
            p.cur = null;
            this.back(p, c);
        }
        if (w.kind === "chest") {
            this.tellNear(p.e.dim, w.x, w.z, ["lid", w.x, w.y, w.z, 0]);
            this.sound("chest_shut", { dim: p.e.dim, x: w.x, y: w.y, z: w.z });
        }
        if (w.kind !== "bag") {
            p.win = this.bag();
            if (!quiet)
                this.tell(p, ["shut"]);
        }
        p.invDirty = true;
    }
    back(p, s) { if (p.dead)
        this.drop(p.e.dim, p.e.x, p.e.y + 1, p.e.z, s);
    else
        this.gain(p, s); }
    /** Checks a reported position against what a body can really do. */
    moved(p, x, y, z, yaw, pitch, bits, tp) {
        const e = p.e, mv = p.mv;
        if (tp !== p.tp || p.dead)
            return;
        if (p.sleeping)
            return;
        e.yaw = mv.yaw = yaw;
        e.head = yaw;
        e.pitch = mv.pitch = clamp(pitch, -1.571, 1.571);
        mv.sneak = !!(bits & 1) && !p.mv.flying;
        mv.sprint = !!(bits & 2) && (p.food > 6 || p.mode === 1);
        const dx = x - e.x, dy = y - e.y, dz = z - e.z, h = Math.hypot(dx, dz), D = this.dims[e.dim];
        if (!dx && !dy && !dz) {
            this.ground(p, D, 0);
            mv.vx = mv.vz = 0;
            return;
        }
        if (Math.abs(x) > 30000 || Math.abs(z) > 30000 || y > WH + 60 || y < -80)
            return this.back0(p);
        if (p.frozen && h > 0.01)
            return this.back0(p);
        if (p.boatId) {
            const b = this.ents.get(p.boatId);
            if (!b) {
                p.boatId = 0;
            }
            else {
                if (h > 1.2 || Math.abs(dy) > 1.6 || !D.loaded(Math.floor(x), Math.floor(z)))
                    return this.back0(p);
                b.x = x;
                b.y = y - 0.1;
                b.z = z;
                b.yaw = N0(bits >> 8) / 40;
                e.x = x;
                e.y = y;
                e.z = z;
                mv.x = x;
                mv.y = y;
                mv.z = z;
                e.fall = 0;
                return;
            }
        }
        const free = p.mode === 2 || mv.flying;
        const D0 = D.make(Math.floor(x), Math.floor(clamp(y, 0, WH - 1)), Math.floor(z));
        void D0;
        // Saved-up allowance is there for late messages; no single step may be longer than a real one.
        if (!this.local && (h > (free || mv.gliding ? 5 : this.time - p.push < 40 ? 3 : 1.6) || dy < -4.5)) {
            p.warn++;
            return this.back0(p);
        }
        p.budget -= h;
        if (p.budget < 0) {
            p.warn += 1;
            return this.back0(p);
        }
        const up = dy > 0 ? dy : 0;
        if (!free && !mv.gliding && up > 1.3 + (p.fxs.leaping ? 0.5 : 0) + (p.kv ? 1 : 0)) {
            p.warn++;
            return this.back0(p);
        }
        if (p.mode !== 2 && blocked(D.make, x, y, z, 0.6, mv.gliding ? 0.6 : 1.8, 0.06) && !blocked(D.make, e.x, e.y, e.z, 0.6, 1.8, 0.06)) {
            p.warn += 0.2;
            return this.back0(p);
        }
        if (p.mode !== 2 && h > 0.9) {
            const n = Math.ceil(h / 0.5);
            for (let k = 1; k < n; k++)
                if (blocked(D.make, e.x + (dx * k) / n, Math.max(e.y, y) + 0.1, e.z + (dz * k) / n, 0.3, 1.2, 0.02)) {
                    p.warn++;
                    return this.back0(p);
                }
        }
        mv.vx = dx;
        mv.vy = dy;
        mv.vz = dz;
        e.vx = dx;
        e.vy = dy;
        e.vz = dz;
        e.x = mv.x = x;
        e.y = mv.y = y;
        e.z = mv.z = z;
        this.ground(p, D, dy);
        if (!free && !e.ground && !mv.climb && !mv.water && !mv.lava && !mv.gliding) {
            if (dy > -0.02 && this.time - p.air0 > 26 && y > -10) {
                p.warn++;
                return this.back0(p, true);
            }
        }
        else
            p.air0 = this.time;
        if (mv.sprint && h > 0)
            p.exh += h * 0.1;
        if (mv.water && h > 0)
            p.exh += h * 0.01;
        if (dy > 0.3 && !free && !mv.climb && !mv.water)
            p.exh += mv.sprint ? 0.2 : 0.05;
        this.match?.moved?.(p);
    }
    back0(p, down = false) { const D = this.dims[p.e.dim]; if (down) {
        let y = p.e.y;
        for (let k = 0; k < 40 && !blocked(D.make, p.e.x, y - 0.25, p.e.z, 0.6, 0.3); k++)
            y -= 0.25;
        p.e.y = p.mv.y = y;
        p.air0 = this.time;
        p.warn = 0;
    } p.tp++; p.budget = Math.max(p.budget, 1); this.tell(p, ["pos", r3(p.e.x), r3(p.e.y), r3(p.e.z), p.e.yaw, p.e.dim, p.tp, 1]); }
    ground(p, D, dy) {
        const e = p.e, mv = p.mv;
        mv.water = wetness(D.make, e, WATER);
        mv.lava = wetness(D.make, e, LAVA);
        const here = bdef(D.make(Math.floor(e.x), Math.floor(e.y + 0.01), Math.floor(e.z)));
        mv.climb = here.climb;
        const g = blocked(D.make, e.x, e.y - 0.06, e.z, 0.6, 0.06, 0.001);
        if (dy < 0)
            e.fall -= dy;
        if (mv.water || mv.climb || mv.flying || p.mode !== 0)
            e.fall = 0;
        if (mv.lava)
            e.fall *= 0.5;
        if (mv.gliding && (g || mv.water))
            mv.gliding = false;
        if (mv.gliding && dy > -0.5)
            e.fall = 1;
        if (g) {
            if (e.fall > 3) {
                const u = bdef(D.make(Math.floor(e.x), Math.floor(e.y - 0.2), Math.floor(e.z)));
                let d = fallDamage(e.fall, p.fxs.leaping ? 1 : 0);
                if (u.name === "hay_bale")
                    d = Math.floor(d * 0.2);
                if (u.name === "farmland" && this.mayBuild(p, 0, 0, 0))
                    D.set(Math.floor(e.x), Math.floor(e.y - 0.2), Math.floor(e.z), bv("dirt"));
                if (d > 0 && this.rules.difficulty >= 0) {
                    this.hurt(e, d, "fall");
                    this.sound("thud", e);
                }
            }
            e.fall = 0;
        }
        e.ground = mv.ground = g;
    }
    digging(p, k, x, y, z, face) {
        void face;
        const D = this.dims[p.e.dim];
        if (k === 1) {
            if (p.dig)
                this.tellSeen(p.e, ["crack", p.e.id, p.dig.x, p.dig.y, p.dig.z, 0], false);
            p.dig = null;
            return;
        }
        const v = D.make(x, y, z), far = Math.hypot(x + 0.5 - p.e.x, y + 0.5 - p.e.y - 1.6, z + 0.5 - p.e.z) > (p.mode === 1 ? 7 : 6.2);
        if (far || !v || p.dead || !this.mayBuild(p, x, y, z)) {
            p.dig = null;
            return this.fixBlock(p, x, y, z);
        }
        const t = breakTicks(v, this.held(p), { creative: p.mode === 1, water: p.mv.water === 2 && !ench(p.inv[HEAD], "water_hands"), air: !p.e.ground && !p.mv.flying && !p.mv.water && !p.boatId });
        if (k === 0) {
            if (this.time - p.placeAt > 20) {
                p.placeAt = this.time;
                p.placeN = 0;
            }
            if (t === 0) {
                if (++p.placeN > 24)
                    return this.fixBlock(p, x, y, z);
                this.breakBlock(p, x, y, z);
                return this.fixBlock(p, x, y, z);
            }
            p.dig = { x, y, z, t: this.time };
            this.tellSeen(p.e, ["crack", p.e.id, x, y, z, Number.isFinite(t) ? t : 0], false);
            return;
        }
        const g = p.dig;
        p.dig = null;
        if (!g || g.x !== x || g.y !== y || g.z !== z)
            return this.fixBlock(p, x, y, z);
        const best = breakTicks(v, this.held(p), { creative: false, water: p.mv.water === 2 && !ench(p.inv[HEAD], "water_hands"), air: false });
        if (this.time - g.t < best * 0.8 - 3) {
            p.warn += 0.5;
            return this.fixBlock(p, x, y, z);
        }
        this.breakBlock(p, x, y, z);
        this.fixBlock(p, x, y, z);
    }
    /** Sends the true block after a request, in case the player's screen guessed wrong. */
    fixBlock(p, x, y, z) { this.tell(p, ["b", p.e.dim, x, y, z, this.dims[p.e.dim].make(x, y, z)]); }
    useOn(p, x, y, z, face, px, py, pz, hand) {
        const D = this.dims[p.e.dim], v = D.make(x, y, z), b = bdef(v), s = p.inv[hand], d = s && idef(s.i);
        if (face < 0 || face > 5 || p.mode === 2 || p.dead || Math.hypot(x + 0.5 - p.e.x, y + 0.5 - p.e.y - 1.6, z + 0.5 - p.e.z) > 7)
            return this.fixBlock(p, x, y, z);
        const X = x + FX[face], Y = y + FY[face], Z = z + FZ[face], fix = () => { this.fixBlock(p, x, y, z); this.fixBlock(p, X, Y, Z); p.invDirty = true; p.inv0 = []; };
        if (!p.mv.sneak || !s)
            if (this.interact(p, D, x, y, z, v))
                return;
        if (!s || !d)
            return fix();
        if (!this.mayBuild(p, X, Y, Z))
            return fix();
        const swing = () => this.tellSeen(p.e, ["ev", "swing", p.e.id], false), n = d.name, above = D.make(x, y + 1, z);
        if (d.tool === "hoe" && ["grass", "dirt", "coarse_dirt", "dirt_path"].includes(b.name) && face !== 0 && above === 0) {
            D.set(x, y, z, bv(b.name === "coarse_dirt" ? "dirt" : "farmland"));
            this.wear(p, hand, 1);
            this.sound("till", { dim: D.id, x, y, z });
            return swing();
        }
        if (d.tool === "shovel" && b.name === "grass" && face !== 0 && above === 0) {
            D.set(x, y, z, bv("dirt_path"));
            this.wear(p, hand, 1);
            this.sound("till", { dim: D.id, x, y, z });
            return swing();
        }
        if (n === "flint_and_steel") {
            swing();
            this.sound("spark", { dim: D.id, x, y, z });
            if (b.name === "boomkeg") {
                D.set(x, y, z, 0);
                this.keg(D.id, x, y, z, 80, p);
                this.wear(p, hand, 1);
                return;
            }
            if (D.make(X, Y, Z) === 0 && this.light(D, X, Y, Z)) {
                this.wear(p, hand, 1);
                this.award(p, "gateway");
            }
            return;
        }
        if (n === "bone_meal" && this.boost(D, x, y, z, v)) {
            this.spend(p, hand);
            this.fx("grow", D.id, x + 0.5, y + 0.6, z + 0.5, 12);
            return swing();
        }
        if (n.endsWith("_egg") && d.cat === "creatures") {
            const e = this.spawnMob(n.slice(0, -4), D.id, X + 0.5, Y, Z + 0.5);
            if (e)
                e.m.keep = true;
            this.spend(p, hand);
            return swing();
        }
        if (n === "bucket" || n.endsWith("_bucket")) {
            if (n === "milk_bucket")
                return this.useItem(p, hand);
            return this.bucket(p, D, hand, x, y, z, X, Y, Z);
        }
        if (n === "boat") {
            const h = raycast(D.get, p.e.x, p.e.y + eyeHeight(p.mv), p.e.z, ...lookDir(p.e.yaw, p.e.pitch), 5, "liquid");
            const e = this.ent("boat", D.id, X + 0.5, h && bdef(h.v).shape === "liquid" ? h.y + 0.9 : Y, Z + 0.5, 1.375, 0.56);
            e.yaw = p.e.yaw;
            this.spend(p, hand);
            return swing();
        }
        let bn = PLACES[n] ?? (d.block >= 0 ? BLOCKS[d.block].name : "");
        if (n === "berries" && !["grass", "dirt", "podzol"].includes(b.name))
            bn = "";
        if (!bn) {
            this.useItem(p, hand);
            return;
        }
        if ((bn === "wheat" || bn === "beetroots" || bn === "carrots" || bn === "potatoes") && b.name !== "farmland") {
            if (d.food)
                this.useItem(p, hand);
            return;
        }
        if (this.time - p.placeAt > 20) {
            p.placeAt = this.time;
            p.placeN = 0;
        }
        if (++p.placeN > 24)
            return fix();
        const nb = BLOCKS[B[bn]];
        let tx = X, ty = Y, tz = Z;
        if (b.replace && b.id !== nb.id && b.shape !== "liquid") {
            tx = x;
            ty = y;
            tz = z;
        }
        if (nb.name === "snow_layer" && b.name === "snow_layer" && (v & 7) < 7) {
            D.set(x, y, z, (v & 7) === 6 ? bv("snow_block") : v + 1);
            this.spend(p, hand);
            return swing();
        }
        if (nb.shape === "slab") {
            const t = D.make(X, Y, Z);
            if (b.id === nb.id && !(v & 1) && ((face === 1 && !(v & 8)) || (face === 0 && v & 8))) {
                if (this.free(D, x, y, z, FULL1, p)) {
                    D.set(x, y, z, (nb.id << 4) | 1);
                    this.spend(p, hand);
                    this.placed(p, nb.id, x, y, z);
                    return swing();
                }
                return fix();
            }
            if (t >> 4 === nb.id && !(t & 1)) {
                if (this.free(D, X, Y, Z, FULL1, p)) {
                    D.set(X, Y, Z, (nb.id << 4) | 1);
                    this.spend(p, hand);
                    this.placed(p, nb.id, X, Y, Z);
                    return swing();
                }
                return fix();
            }
        }
        const o = D.make(tx, ty, tz);
        if (ty < 1 || ty >= WH - 1 || !bdef(o).replace || Math.abs(tx) > 30000 || Math.abs(tz) > 30000)
            return fix();
        const f = yawFacing(p.e.yaw), to = (f + 2) & 3;
        let m = 0;
        switch (nb.shape) {
            case "slab":
                m = face === 0 || (face > 1 && py > 0.5) ? 8 : 0;
                break;
            case "stairs":
                m = f | (face === 0 || (face > 1 && py > 0.5) ? 4 : 0);
                break;
            case "torch": {
                const w = face === 3 ? 1 : face === 4 ? 2 : face === 2 ? 3 : face === 5 ? 4 : 0;
                m = w && b.opaque ? w : 0;
                if (!this.supported(D, tx, ty, tz, (nb.id << 4) | m)) {
                    for (let k = 0; k <= 4; k++)
                        if (this.supported(D, tx, ty, tz, (nb.id << 4) | k)) {
                            m = k;
                            break;
                        }
                }
                break;
            }
            case "ladder": {
                m = face === 3 ? 0 : face === 4 ? 1 : face === 2 ? 2 : face === 5 ? 3 : to;
                break;
            }
            case "trapdoor":
                m = to | (face === 0 || (face > 1 && py > 0.5) ? 8 : 0);
                break;
            case "door":
                m = to;
                break;
            case "bed":
                m = f;
                break;
            case "gate":
                m = f;
                break;
            case "anvil":
                m = (f + 1) & 1;
                break;
            default:
                if (nb.face)
                    m = to;
                if (nb.axis)
                    m = face < 2 ? 0 : face < 4 ? 2 : 1;
        }
        const nv = (nb.id << 4) | m;
        if (!this.supported(D, tx, ty, tz, nv) || (nb.solid && !this.free(D, tx, ty, tz, boxes(nv), p)))
            return fix();
        if (nb.shape === "door") {
            if (!bdef(D.make(tx, ty + 1, tz)).replace || !bdef(D.make(tx, ty - 1, tz)).opaque)
                return fix();
            D.set(tx, ty, tz, nv);
            D.set(tx, ty + 1, tz, nv | 8);
        }
        else if (nb.shape === "bed") {
            const hx = tx + DIRX[f], hz = tz + DIRZ[f];
            if (!bdef(D.make(hx, ty, hz)).replace || !bdef(D.make(hx, ty - 1, hz)).solid)
                return fix();
            D.set(tx, ty, tz, nv);
            D.set(hx, ty, hz, (nb.id << 4) | ((f + 2) & 3) | 8);
        }
        else
            D.set(tx, ty, tz, nv);
        if (nb.name === "chest")
            D.setBe(tx, ty, tz, { t: "chest", items: Array(27).fill(null) });
        if (nb.name === "furnace")
            D.setBe(tx, ty, tz, { t: "furnace", items: [null, null, null], burn: 0, burnMax: 0, cook: 0, xp: 0 });
        this.spend(p, hand);
        this.placed(p, nb.id, tx, ty, tz);
        swing();
        void px;
        void pz;
    }
    placed(p, id, x, y, z) { this.tellNear(p.e.dim, x, z, ["put", x, y, z, id << 4], 32, p.e.id); p.stats.placed = (p.stats.placed ?? 0) + 1; }
    free(D, x, y, z, bx, who) { for (const e of [...this.around(D.id, x, z), ...[...this.players.values()].map((p) => p.e)]) {
        if ((e.kind !== "player" && e.kind !== "mob" && e.kind !== "boat" && e.kind !== "keg") || e.dead || e.dim !== D.id)
            continue;
        const q = this.players.get(e.id);
        if (q && (q.mode === 2 || q.dead))
            continue;
        const r = e.w / 2 - 0.01, lag = q && q !== who ? 0.04 : 0.03;
        for (const b of bx)
            if (e.x + r - lag > x + b[0] && e.x - r + lag < x + b[3] && e.y + e.h > y + b[1] && e.y + lag < y + b[4] && e.z + r - lag > z + b[2] && e.z - r + lag < z + b[5])
                return false;
    } return true; }
    interact(p, D, x, y, z, v) {
        const b = bdef(v), at = { dim: D.id, x, y, z }, locked = p.role === "visitor";
        const need = () => { let e = D.be(x, y, z); if (!e) {
            e = b.name === "chest" ? { t: "chest", items: Array(27).fill(null) } : { t: "furnace", items: [null, null, null], burn: 0, burnMax: 0, cook: 0, xp: 0 };
            D.setBe(x, y, z, e);
        } if (e.loot)
            this.fillLoot(D, x, y, z, e); return e; };
        switch (b.name) {
            case "workbench":
                this.openWin(p, "bench", [], x, y, z);
                return true;
            case "furnace":
            case "furnace_lit":
                if (locked)
                    return true;
                this.openWin(p, "furnace", need().items, x, y, z);
                return true;
            case "chest":
                if (locked || bdef(D.make(x, y + 1, z)).opaque)
                    return true;
                this.openWin(p, "chest", need().items, x, y, z);
                return true;
            case "rune_table":
                this.openWin(p, "runes", [null, null], x, y, z);
                return true;
            case "anvil":
                this.openWin(p, "anvil", [null, null, null], x, y, z);
                return true;
            case "boomkeg": return false;
            case "berry_bush": {
                if ((v & 15) < 2 || locked)
                    return false;
                const n = this.r.range(1, 2) + ((v & 15) >= 3 ? 1 : 0);
                D.set(x, y, z, bv("berry_bush", 1));
                this.drop(D.id, x + 0.5, y + 0.5, z + 0.5, st("berries", n));
                this.sound("pop", at);
                return true;
            }
            case "crown_altar": {
                const h = this.held(p);
                if (h?.i !== I.blink_pearl) {
                    this.tell(p, ["chat", "info", "", "The altar waits for a Blink Pearl."]);
                    return true;
                }
                for (const e of this.ents.values())
                    if (e.m?.type === "sovereign")
                        return true;
                this.spend(p, p.sel);
                const e = this.spawnMob("sovereign", D.id, x + 0.5, y + 4, z + 0.5);
                if (e) {
                    e.m.home = [x + 0.5, y, z + 0.5];
                    e.m.keep = false;
                    this.sound("boss_roar", e, 2);
                    this.fx("flame", D.id, e.x, e.y, e.z, 60);
                    this.bossBar(e);
                    this.say(`${p.name} has woken the Ember Sovereign!`, "gold");
                }
                return true;
            }
            case "bed": {
                if (locked)
                    return true;
                const f = v & 3, hx = v & 8 ? x : x + DIRX[f], hz = v & 8 ? z : z + DIRZ[f];
                if (D.id === 1) {
                    D.set(x, y, z, 0);
                    this.boom(1, x + 0.5, y + 0.5, z + 0.5, 5);
                    return true;
                }
                p.spawn = [x, y, z, 0];
                if (this.isDay()) {
                    this.tell(p, ["chat", "info", "", "Spawn point set. You can only sleep at night."]);
                    return true;
                }
                if (this.around(0, x, z).some((e) => e.m?.s.hostile && Math.abs(e.x - x) < 8 && Math.abs(e.y - y) < 5 && Math.abs(e.z - z) < 8)) {
                    this.tell(p, ["chat", "info", "", "You cannot rest now, there are monsters nearby."]);
                    return true;
                }
                if ([...this.players.values()].some((q) => q.sleeping && Math.hypot(q.e.x - hx, q.e.z - hz) < 1.5))
                    return true;
                p.sleeping = 1;
                p.e.x = p.mv.x = hx + 0.5;
                p.e.y = p.mv.y = y + 0.6;
                p.e.z = p.mv.z = hz + 0.5;
                p.e.fall = 0;
                this.tell(p, ["sleep", hx, y, hz, (f + (v & 8 ? 0 : 2)) & 3]);
                this.tellSeen(p.e, ["em", p.e.id, { bed: 1 + ((f + (v & 8 ? 0 : 2)) & 3) }], false);
                const n = [...this.players.values()].filter((q) => !q.ai && q.mode !== 2);
                if (n.length > 1)
                    this.say(`${p.name} is sleeping (${n.filter((q) => q.sleeping).length}/${n.length})`);
                return true;
            }
        }
        if (b.shape === "door") {
            if (b.name.startsWith("iron"))
                return false;
            const y0 = v & 8 ? y - 1 : y, lo = D.make(x, y0, z), hi = D.make(x, y0 + 1, z);
            D.set(x, y0, z, lo ^ 4);
            if (hi >> 4 === b.id)
                D.set(x, y0 + 1, z, hi ^ 4);
            this.sound(lo & 4 ? "door_shut" : "door", at);
            return true;
        }
        if (b.shape === "gate") {
            let m = v ^ 4;
            if (m & 4) {
                const f = yawFacing(p.e.yaw);
                if ((f & 1) === (v & 1))
                    m = (m & ~3) | f;
            }
            D.set(x, y, z, m);
            this.sound(v & 4 ? "door_shut" : "door", at);
            return true;
        }
        if (b.shape === "trapdoor") {
            D.set(x, y, z, v ^ 4);
            this.sound(v & 4 ? "door_shut" : "door", at);
            return true;
        }
        return false;
    }
    bucket(p, D, hand, x, y, z, X, Y, Z) {
        const s = p.inv[hand], n = idef(s.i).name;
        const h = raycast(D.get, p.e.x, p.e.y + eyeHeight(p.mv), p.e.z, ...lookDir(p.e.yaw, p.e.pitch), 5.5, "liquid");
        if (n === "bucket") {
            if (!h || bdef(h.v).shape !== "liquid")
                return;
            if (!this.mayBuild(p, h.x, h.y, h.z))
                return;
            const w = h.v >> 4 === WATER;
            D.set(h.x, h.y, h.z, 0);
            this.sound(w ? "splash" : "lava_pop", { dim: D.id, x: h.x, y: h.y, z: h.z });
            if (p.mode !== 1) {
                this.spend(p, hand);
                this.gain(p, st(w ? "water_bucket" : "lava_bucket"));
            }
            return;
        }
        const v = D.make(x, y, z);
        if (bdef(v).replace && bdef(v).shape !== "liquid") {
            X = x;
            Y = y;
            Z = z;
        }
        const o = D.make(X, Y, Z), b = bdef(o);
        if (!(b.replace || (!b.solid && b.shape !== "portal")) || !this.mayBuild(p, X, Y, Z))
            return this.fixBlock(p, X, Y, Z);
        if (D.id === 1 && n === "water_bucket") {
            this.sound("fizz", { dim: 1, x: X, y: Y, z: Z });
            this.fx("smoke", 1, X + 0.5, Y + 0.5, Z + 0.5, 10);
        }
        else {
            if (o && b.shape !== "liquid")
                for (const q of this.dropsFor(o, null))
                    this.drop(D.id, X + 0.5, Y + 0.3, Z + 0.5, q);
            D.set(X, Y, Z, (n === "water_bucket" ? WATER : LAVA) << 4);
            this.sound("splash", { dim: D.id, x: X, y: Y, z: Z });
        }
        if (p.mode !== 1)
            p.inv[hand] = st("bucket");
        p.invDirty = true;
    }
    boost(D, x, y, z, v) { const b = bdef(v), m = v & 15; if (b.shape === "crop") {
        if (m >= 7)
            return false;
        D.set(x, y, z, (b.id << 4) | Math.min(7, m + this.r.range(2, 5)));
        return true;
    } if (b.name === "berry_bush") {
        if (m >= 3)
            return false;
        D.set(x, y, z, v + 1);
        return true;
    } if (SAPS.has(b.id)) {
        if (this.rnd() < 0.45)
            this.sprout(D, x, y, z);
        return true;
    } if (b.name === "grass") {
        for (let k = 0; k < 40; k++) {
            const X = x + this.r.range(-3, 3), Z = z + this.r.range(-3, 3), Y = y + this.r.range(-1, 1);
            if (D.get(X, Y, Z) >> 4 === B.grass && D.get(X, Y + 1, Z) === 0)
                D.set(X, Y + 1, Z, bv(this.rnd() < 0.85 ? "tall_grass" : this.r.pick(FLOWERS.filter((f) => f !== "moonpetal"))));
        }
        return true;
    } return false; }
    sprout(D, x, y, z) { const w = SAPS.get(D.get(x, y, z) >> 4); if (!w)
        return; const id = B[w + "_sapling"]; let kind = w, sx = x, sz = z; const sq = (a, b) => [[0, 0], [1, 0], [0, 1], [1, 1]].every(([p, q]) => D.get(a + p, y, b + q) >> 4 === id); let four = false; for (const [a, b] of [[0, 0], [-1, 0], [0, -1], [-1, -1]])
        if (!four && sq(x + a, z + b)) {
            four = true;
            sx = x + a;
            sz = z + b;
        } if (w === "duskwood" && !four)
        return; if (four && w === "pine")
        kind = "bigpine"; if (four && w === "kapok")
        kind = "bigkapok"; for (let k = 1; k < 5; k++)
        if (bdef(D.get(x, y + k, z)).opaque)
            return; if (four)
        for (const [p, q] of [[0, 0], [1, 0], [0, 1], [1, 1]])
            D.set(sx + p, y, sz + q, 0);
    else
        D.set(x, y, z, 0); growTree(kind, sx, y, sz, this.r, (a, b, c, v, soft = true) => { if (!D.loaded(a, c))
        return; const o = D.get(a, b, c), d = bdef(o); if (o === 0 || d.replace || (!soft && (LEAVES.has(d.id) || SAPS.has(d.id))))
        D.set(a, b, c, v); }); }
    useItem(p, hand) {
        const s = p.inv[hand];
        if (!s || p.dead || p.mode === 2 || p.use || p.frozen)
            return;
        const d = idef(s.i), e = p.e, D = this.dims[e.dim], dir = lookDir(e.yaw, e.pitch), ey = e.y + eyeHeight(p.mv);
        const begin = () => { p.use = { hand, t: this.time, item: s }; };
        if (d.use === "eat") {
            if (p.food < 20 || d.always || p.mode === 1)
                begin();
            return;
        }
        if (d.use === "drink")
            return begin();
        if (d.use === "shield") {
            if (this.time >= p.shieldOff)
                begin();
            return;
        }
        if (d.use === "bow") {
            if (p.mode === 1 || ench(s, "endless") && count(p, I.arrow) || count(p, I.arrow))
                begin();
            return;
        }
        const toss = (kind, v) => { const b = this.ent("ball", e.dim, e.x, ey - 0.1, e.z, 0.25, 0.25, { k: kind }); b.vx = dir[0] * v; b.vy = dir[1] * v + 0.05; b.vz = dir[2] * v; b.own = e.id; this.spend(p, hand); this.sound("throw", e); this.tellSeen(e, ["ev", "swing", e.id], false); };
        switch (d.name) {
            case "snowball":
            case "egg": return toss(d.name, 1.5);
            case "blink_pearl":
                if (p.portal > this.time)
                    return;
                toss("blink_pearl", 1.5);
                this.tell(p, ["cool", s.i, 20]);
                return;
            case "bucket":
            case "water_bucket":
            case "lava_bucket": {
                const h = raycast(D.get, e.x, ey, e.z, ...dir, 5, "liquid");
                if (h)
                    this.bucket(p, D, hand, h.x, h.y, h.z, h.x + FX[h.face], h.y + FY[h.face], h.z + FZ[h.face]);
                return;
            }
            case "boat": {
                const h = raycast(D.get, e.x, ey, e.z, ...dir, 5, "liquid");
                if (!h)
                    return;
                const b = this.ent("boat", e.dim, h.x + 0.5, h.y + 0.9, h.z + 0.5, 1.375, 0.56);
                b.yaw = e.yaw;
                this.spend(p, hand);
                return;
            }
            case "lily_pad": {
                const h = raycast(D.get, e.x, ey, e.z, ...dir, 5, "liquid");
                if (h && h.v === WATER << 4 && D.get(h.x, h.y + 1, h.z) === 0 && this.mayBuild(p, h.x, h.y, h.z)) {
                    D.set(h.x, h.y + 1, h.z, bv("lily_pad"));
                    this.spend(p, hand);
                }
                return;
            }
            case "fishing_rod": {
                const old = this.ents.get(p.bob);
                if (old && !old.dead) {
                    if ((old.fuse ?? 0) > 0) {
                        this.catchFish(p, old, s);
                        this.wear(p, hand, 1);
                    }
                    else if (old.n) {
                        const t = this.ents.get(old.n);
                        if (t) {
                            t.vx += (e.x - t.x) * 0.1;
                            t.vy += 0.25;
                            t.vz += (e.z - t.z) * 0.1;
                        }
                    }
                    this.remove(old);
                    p.bob = 0;
                    this.sound("reel", e);
                    return;
                }
                const b = this.ent("bob", e.dim, e.x + dir[0] * 0.4, ey, e.z + dir[2] * 0.4, 0.25, 0.25, { own: e.id });
                b.vx = dir[0] * 0.75;
                b.vy = dir[1] * 0.75 + 0.15;
                b.vz = dir[2] * 0.75;
                b.own = e.id;
                b.wait = 100 + this.r.int(400) - ench(s, "lure") * 80;
                b.fuse = 0;
                p.bob = b.id;
                this.sound("throw", e);
                return;
            }
            case "whistle": {
                this.sound("whistle", e);
                for (const o of this.ents.values())
                    if (o.m?.type === "fennick" && o.m.owner === p.uid && p.uid && o.dim === e.dim) {
                        o.m.sit = false;
                        o.x = e.x + (this.rnd() - 0.5) * 2;
                        o.y = e.y;
                        o.z = e.z + (this.rnd() - 0.5) * 2;
                    }
                return;
            }
        }
        if (d.part >= 0) {
            const o = p.inv[HEAD + d.part];
            p.inv[HEAD + d.part] = s;
            p.inv[hand] = o;
            p.invDirty = true;
            this.sound("equip", e);
        }
    }
    catchFish(p, b, rod) { const q = this.rnd(); let s; if (q < 0.85)
        s = st("raw_fish", 1);
    else if (q < 0.93)
        s = this.r.pick([st("stick", 2), st("string"), st("leather"), st("bowl"), st("bone"), st("lily_pad")]);
    else {
        s = this.r.pick([st("bow"), { i: I.book, n: 1 }, st("name_tag"), st("fishing_rod"), st("emerald")]);
        if (idef(s.i).ench)
            s.e = rollEnchants(this.r, s, 22, true);
    } void rod; const e = this.drop(b.dim, b.x, b.y + 0.3, b.z, s, 5, [(p.e.x - b.x) * 0.1, (p.e.y - b.y) * 0.1 + 0.32, (p.e.z - b.z) * 0.1]); void e; this.orbs(p.e.dim, p.e.x, p.e.y, p.e.z, this.r.range(1, 6)); this.award(p, "fish"); }
    release(p) { const u = p.use; p.use = null; if (!u)
        return; const s = p.inv[u.hand]; if (s && idef(s.i).use === "bow") {
        const f = draw(this.time - u.t + 1);
        if (f >= 0.1 && (p.mode === 1 || count(p, I.arrow)))
            this.shoot(p, s, f, u.hand);
    } }
    finishUse(p) {
        const u = p.use, s = p.inv[u.hand];
        p.use = null;
        if (!s || s.i !== u.item.i)
            return;
        const d = idef(s.i);
        this.spend(p, u.hand);
        if (d.food) {
            this.feed(p, d.food, d.sat);
            if (d.name.startsWith("cooked") || d.name === "steak" || d.name === "bread" || d.name === "baked_potato")
                this.award(p, "food");
            this.sound("burp", p.e);
        }
        const put = (n) => { if (p.mode !== 1)
            this.gain(p, st(n)); };
        if (d.name.endsWith("_stew") || d.name.endsWith("_soup"))
            put("bowl");
        if (d.eat === "gold") {
            this.effect(p, "regen", 100, 1);
            p.gold = Math.max(p.gold, 4);
        }
        else if (d.eat === "sun") {
            this.effect(p, "regen", 600, 4);
            this.effect(p, "guard", 6000);
            this.effect(p, "fire_ward", 6000);
            p.gold = 4;
        }
        else if (d.eat === "rotten") {
            if (this.rnd() < 0.8)
                this.effect(p, "hunger", 600);
        }
        else if (d.eat === "queasy") {
            if (this.rnd() < 0.3)
                this.effect(p, "hunger", 600);
        }
        else if (d.eat === "poison")
            this.effect(p, "poison", 100);
        else if (d.eat === "cure") {
            p.fxs = {};
            put("bucket");
        }
        else if (d.eat.startsWith("brew:")) {
            const k = d.eat.slice(5);
            if (k === "healing")
                p.e.hp = Math.min(20, p.e.hp + 8);
            else
                this.effect(p, k, 3600);
            put("glass_flask");
        }
        p.hud = "";
    }
    useEnt(p, id, hand) {
        const t = this.ents.get(id), s = p.inv[hand], e = p.e;
        if (!t || t.dead || t.dim !== e.dim || p.mode === 2 || Math.hypot(t.x - e.x, t.y - e.y, t.z - e.z) > 6)
            return;
        const swing = () => this.tellSeen(e, ["ev", "swing", e.id], false);
        if (t.kind === "boat") {
            if (!t.rider && !p.mv.sneak) {
                t.rider = e.id;
                p.boatId = t.id;
                p.e.x = p.mv.x = t.x;
                p.e.y = p.mv.y = t.y + 0.1;
                p.e.z = p.mv.z = t.z;
                this.tell(p, ["ride", t.id, t.x, t.y + 0.1, t.z, t.yaw]);
                this.meta(t, { rider: e.id });
            }
            return;
        }
        const m = t.m;
        if (!m || p.role === "visitor")
            return;
        const d = s && idef(s.i);
        if (d?.name === "name_tag" && s?.nm) {
            m.name = s.nm;
            m.keep = true;
            this.meta(t, { name: s.nm });
            this.spend(p, hand);
            return swing();
        }
        if (m.type === "tinker") {
            if (!m.trades)
                m.trades = this.makeTrades(t);
            this.openWin(p, "trade", [null, null, null], 0, 0, 0, { ent: t.id, trades: m.trades, name: m.name ?? "Tinker" });
            return;
        }
        if (m.type === "woolly" && d?.tool === "shears" && m.wool && !m.baby) {
            m.wool = false;
            this.meta(t, { bare: 1 });
            for (let k = this.r.range(1, 3); k > 0; k--)
                this.drop(t.dim, t.x, t.y + 1, t.z, { i: B.white_wool + t.meta.colour, n: 1 });
            this.wear(p, hand, 1);
            this.sound("shear", t);
            return swing();
        }
        if (m.type === "woolly" && d) {
            const c = ["bone_meal", "orange_dye", "magenta_dye", "light_blue_dye", "yellow_dye", "lime_dye", "pink_dye", "gray_dye", "silver_dye", "cyan_dye", "purple_dye", "lapis", "brown_dye", "green_dye", "red_dye", "black_dye"].indexOf(d.name);
            if (c >= 0) {
                this.meta(t, { colour: c });
                this.spend(p, hand);
                return swing();
            }
        }
        if (m.type === "moobull" && d?.name === "bucket" && !m.baby) {
            this.spend(p, hand);
            this.gain(p, st("milk_bucket"));
            this.sound("milk", t);
            return swing();
        }
        if (m.type === "fennick" && !m.owner && d?.name === "berries") {
            this.spend(p, hand);
            swing();
            if (this.rnd() < 0.34) {
                m.owner = p.uid;
                m.sit = true;
                t.maxHp = 20;
                t.hp = 20;
                m.keep = true;
                this.meta(t, { tame: 1 });
                this.fx("heart", t.dim, t.x, t.y + 0.8, t.z, 7);
                this.award(p, "tame");
            }
            else
                this.fx("smoke", t.dim, t.x, t.y + 0.8, t.z, 5);
            return;
        }
        if (d && m.s.eat?.includes(d.name)) {
            if (t.hp < t.maxHp && m.owner) {
                t.hp = Math.min(t.maxHp, t.hp + 4);
                this.spend(p, hand);
                this.fx("heart", t.dim, t.x, t.y + t.h, t.z, 3);
                return swing();
            }
            if (m.baby > 0) {
                m.baby = Math.max(1, Math.floor(m.baby * 0.9));
                this.spend(p, hand);
                this.fx("grow", t.dim, t.x, t.y + t.h, t.z, 5);
                return swing();
            }
            if (m.love <= 0 && m.phase < this.time) {
                m.love = 600;
                m.keep = true;
                this.spend(p, hand);
                this.fx("heart", t.dim, t.x, t.y + t.h, t.z, 6);
                return swing();
            }
        }
        if (m.type === "fennick" && m.owner === p.uid && p.uid) {
            m.sit = !m.sit;
            m.path = [];
            m.target = 0;
        }
    }
    makeTrades(e) { const r = new Rng(hash2(this.seed, Math.floor(e.m.home?.[0] ?? e.x), Math.floor(e.m.home?.[2] ?? e.z))), em = (n) => st("emerald", n), sets = [[[st("wheat", 20), em(1)], [st("carrot", 16), em(1)], [em(1), st("bread", 6)], [em(4), st("golden_carrot", 4)], [em(3), st("wheat_seeds", 16)]], [[st("coal", 16), em(1)], [st("iron_ingot", 5), em(1)], [em(7), st("iron_chestplate")], [em(5), st("shield")], [em(14), { ...st("diamond_axe"), e: { efficiency: 2 } }], [em(12), { ...st("diamond_sword"), e: { sharpness: 2 } }]], [[st("paper", 24), em(1)], [st("book", 4), em(1)], [em(9), { ...st("book"), e: rollEnchants(r, st("book"), 25, true) }], [em(9), { ...st("book"), e: rollEnchants(r, st("book"), 15, true) }], [em(1), st("glass", 6)], [em(12), st("name_tag")]], [[st("string", 16), em(1)], [st("raw_fish", 8), em(1)], [em(1), st("arrow", 16)], [em(3), st("bow")], [em(8), { ...st("bow"), e: { power: 2 } }], [em(5), st("blink_pearl", 1)]]], l = sets[e.meta.skin & 3], out = []; for (const [a, b] of l)
        out.push({ give: a, get: b, left: 12 }); return out; }
    unride(p) { const b = this.ents.get(p.boatId); p.boatId = 0; if (b) {
        b.rider = 0;
        this.meta(b, { rider: 0 });
    } p.tp++; const D = this.dims[p.e.dim]; let y = p.e.y + 0.7; if (blocked(D.get, p.e.x, y, p.e.z, 0.6, 1.8))
        y = p.e.y; p.e.y = p.mv.y = y; p.e.fall = 0; this.tell(p, ["ride", 0]); this.tell(p, ["pos", r3(p.e.x), r3(y), r3(p.e.z), p.e.yaw, p.e.dim, p.tp]); }
    wakeUp(p) { p.sleeping = 0; const D = this.dims[0], x = Math.floor(p.e.x), z = Math.floor(p.e.z), y = Math.floor(p.e.y); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]])
        if (!blocked(D.make, x + a + 0.5, y, z + b + 0.5, 0.6, 1.8)) {
            p.e.x = x + a + 0.5;
            p.e.y = y;
            p.e.z = z + b + 0.5;
            break;
        } this.teleport(p, p.e.x, p.e.y, p.e.z); this.tell(p, ["awake"]); this.tellSeen(p.e, ["em", p.e.id, { bed: 0 }], false); }
    equip(p) { const w = (s) => (s ? [s.i, s.e ? 1 : 0] : 0), eq = [w(p.inv[p.sel]), w(p.inv[OFF]), w(p.inv[36]), w(p.inv[37]), w(p.inv[38]), w(p.inv[39])], k = JSON.stringify(eq); if (p.e.meta.eqk !== k) {
        p.e.meta.eqk = k;
        p.e.meta.eq = eq;
        this.tellSeen(p.e, ["em", p.e.id, { eq }], false);
        if (p.inv.slice(36, 40).some(Boolean))
            this.award(p, "armour");
    } }
    // ---- commands ----
    command(p, line) {
        const a = line.trim().split(/\s+/), c = (a[0] || "").toLowerCase(), no = (t) => this.tell(p, ["chat", "error", "", t]), ok = (t) => this.tell(p, ["chat", "info", "", t]);
        if (c === "help")
            return ok("Commands: /help /seed /spawn /home /time day|night|<number> /weather clear|rain /mode survival|creative|spectator /give <item> [count] /tp <x> <y> <z> /difficulty 0-3 /keep on|off /locate <hamlet|mine|shrine|tower|wreck|keep> /summon <creature> /xp <levels> /kill");
        if (c === "seed")
            return ok("Seed: " + this.seed);
        if (c === "kill") {
            this.hurt(p.e, 1e6, "void");
            return;
        }
        if (!this.rules.cheats && p.mode !== 1)
            return no("Cheats are switched off in this world.");
        if (p.role !== "owner")
            return no("Only the world owner can do that.");
        switch (c) {
            case "time": {
                const v = a[1] === "set" ? a[2] : a[1], t = v === "day" ? 1000 : v === "noon" ? 6000 : v === "night" ? 13800 : v === "midnight" ? 18000 : Number(v);
                if (!Number.isFinite(t))
                    return no("Try /time day");
                this.day += (((t - this.tod()) % DAY) + DAY) % DAY;
                this.tellAll(["time", this.day]);
                return ok("Time set.");
            }
            case "weather":
                this.raining = a[1] === "rain" || a[1] === "snow" || a[1] === "storm";
                this.rain = 12000;
                this.tellAll(["wx", this.raining ? 1 : 0]);
                return ok(this.raining ? "Rain it is." : "Clear skies.");
            case "mode":
            case "gamemode": {
                const m = { survival: 0, s: 0, "0": 0, creative: 1, c: 1, "1": 1, spectator: 2, sp: 2, "3": 2 }[(a[1] || "").toLowerCase()];
                if (m === undefined)
                    return no("Try /mode creative");
                this.setMode(p, m);
                return ok("Mode changed.");
            }
            case "give": {
                const n = (a[1] || "").toLowerCase().replace(/^.*:/, ""), id = I[n];
                if (!id)
                    return no("Unknown item.");
                let k = clamp(Math.floor(Number(a[2]) || 1), 1, 640);
                while (k > 0) {
                    const q = Math.min(k, idef(id).max);
                    this.gain(p, { i: id, n: q });
                    k -= q;
                }
                return ok("Here you go.");
            }
            case "tp": {
                const q = [a[1], a[2], a[3]].map((s, i) => (s?.[0] === "~" ? [p.e.x, p.e.y, p.e.z][i] + (Number(s.slice(1)) || 0) : Number(s)));
                if (q.some((v) => !Number.isFinite(v) || Math.abs(v) > 29000))
                    return no("Try /tp 100 80 -20");
                this.teleport(p, q[0], q[1], q[2]);
                return;
            }
            case "spawn": return this.teleport(p, this.spawnAt[0] + 0.5, this.spawnAt[1], this.spawnAt[2] + 0.5, 0);
            case "home":
                if (p.spawn)
                    this.teleport(p, p.spawn[0] + 0.5, p.spawn[1] + 1, p.spawn[2] + 0.5, p.spawn[3]);
                else
                    no("Sleep in a bed first.");
                return;
            case "difficulty":
                this.rules.difficulty = clamp(Math.floor(Number(a[1]) || 0), 0, 3);
                this.tellAll(["rules", this.rules]);
                return ok("Difficulty set.");
            case "keep":
                this.rules.keep = a[1] === "on";
                this.tellAll(["rules", this.rules]);
                return ok("Keep items: " + (this.rules.keep ? "on" : "off"));
            case "xp":
                this.addLevels(p, Math.floor(Number(a[1]) || 1));
                return;
            case "locate": {
                const k = a[1] || "hamlet", q = locate(this.dims[k === "keep" ? 1 : 0].gen, k, k === "keep" && !p.e.dim ? p.e.x / 8 : p.e.x, k === "keep" && !p.e.dim ? p.e.z / 8 : p.e.z);
                return q ? ok(`Nearest ${k}: ${q[0]}, ${q[1]}${k === "keep" ? ` (Cinderdeep, height ${KEEP_Y})` : ""}`) : no("None found nearby.");
            }
            case "summon": {
                const [dx, , dz] = lookDir(p.e.yaw, 0), e = this.spawnMob(a[1] || "", p.e.dim, p.e.x + dx * 3, p.e.y + 0.5, p.e.z + dz * 3);
                if (e)
                    e.m.keep = true;
                return e ? undefined : no("Unknown creature.");
            }
        }
        no("Unknown command. Try /help");
    }
    addLevels(p, n) { p.lv = clamp(p.lv + n, 0, 1000); p.hud = ""; }
    // ---- every tick ----
    loaded(d, c) {
        const s = d.store.get(ckey(c.cx, c.cz));
        if (s?.ents)
            for (const o of s.ents)
                this.reviveEnt(d.id, o);
        // Water or lava that was still spreading when the world was last saved carries on.
        for (const [i, v] of c.delta)
            if (bdef(v).shape === "liquid")
                this.later(d, (c.cx << 4) + (i & 15), i >> 8, (c.cz << 4) + ((i >> 4) & 15), 10);
        for (const [i, e] of c.be)
            if (e.t === "furnace" && !e.items)
                e.items = [null, null, null];
        if (!c.fresh || !this.rules.mobs || this.type === "arena")
            return;
        const r = new Rng(hash2(this.seed + 77 + d.id, c.cx, c.cz));
        let n = 0;
        const X = c.cx * 16, Z = c.cz * 16, top = (x, z) => { let y = WH - 2; while (y > 0 && !SOLID[c.b[(y << 8) | (z << 4) | x] >> 4])
            y--; return y; };
        for (const l of c.marks)
            if (l.t.startsWith("npc:")) {
                const e = this.spawnMob("tinker", d.id, X + (l.i & 15) + 0.5, l.i >> 8, Z + ((l.i >> 4) & 15) + 0.5);
                if (e) {
                    e.meta.skin = r.int(4);
                    n++;
                }
            }
        if (d.id === 0) {
            const b = c.biome[136], wet = b === BI.ocean || b === BI.deep || b === BI.river;
            if (wet) {
                if (r.chance(0.12))
                    for (let k = 0; k < 2; k++)
                        if (c.b[(56 << 8) | 136] >> 4 === WATER) {
                            this.spawnMob("gloomfin", 0, X + 8.5 + k, 56, Z + 8.5);
                            n++;
                        }
            }
            else if (r.chance(BIOMES[b].dry ? 0.04 : 0.13)) {
                const cold = BIOMES[b].cold, type = b === BI.desert ? "hopkin" : r.pick(cold || b === BI.taiga || b === BI.oldpine ? ["hopkin", "fennick", "woolly", "hopkin"] : b === BI.forest || b === BI.meadow ? ["snorf", "clucket", "hopkin", "fennick", "woolly", "moobull"] : ["woolly", "moobull", "snorf", "clucket"]);
                const x0 = r.range(3, 12), z0 = r.range(3, 12);
                for (let k = r.range(2, 4); k > 0; k--) {
                    const x = x0 + r.range(-3, 3), z = z0 + r.range(-3, 3), y = top(x, z), g = bdef(c.b[(y << 8) | (z << 4) | x]).name;
                    if (!["grass", "sand", "podzol", "snow_block"].includes(g))
                        continue;
                    const e = this.spawnMob(type, 0, X + x + 0.5, y + 1, Z + z + 0.5);
                    n++;
                    if (e && r.chance(0.08) && type !== "fennick") {
                        e.m.baby = 24000;
                        e.meta.baby = 1;
                        this.sizeMob(e);
                    }
                }
            }
        }
        if (n) {
            c.fresh = false;
            d.dirty.add(ckey(c.cx, c.cz));
        }
    }
    saveEnt(e) { const b = { k: e.kind, x: r2(e.x), y: r2(e.y), z: r2(e.z), yaw: r2(e.yaw) }; if (e.kind === "mob") {
        const m = e.m;
        if (!m.keep && !m.name)
            return null;
        if (m.type === "sovereign")
            return null;
        return { ...b, t: m.type, hp: r2(e.hp), meta: e.meta, baby: m.baby, owner: m.owner, sit: m.sit, wool: m.wool, size: m.size, name: m.name, home: m.home, trades: m.trades };
    } if (e.kind === "item")
        return { ...b, s: e.stack, age: e.age }; if (e.kind === "boat")
        return b; return null; }
    reviveEnt(dim, o) { const x = Number(o.x), y = Number(o.y), z = Number(o.z); if (![x, y, z].every(Number.isFinite))
        return; if (o.k === "mob") {
        const e = this.spawnMob(String(o.t), dim, x, y, z);
        if (!e)
            return;
        const m = e.m;
        e.meta = { ...o.meta, t: m.type };
        m.baby = Number(o.baby) || 0;
        m.owner = String(o.owner || "");
        m.sit = !!o.sit;
        m.wool = o.wool !== false;
        m.size = Number(o.size) || 4;
        m.keep = true;
        m.name = o.name;
        m.home = o.home ?? m.home;
        m.trades = o.trades;
        if (m.owner)
            e.maxHp = 20;
        this.sizeMob(e);
        e.hp = Number(o.hp) || e.maxHp;
        e.yaw = Number(o.yaw) || 0;
    }
    else if (o.k === "item") {
        const s = cleanStack(o.s);
        if (s) {
            const e = this.drop(dim, x, y, z, s, 10, [0, 0, 0]);
            if (e)
                e.age = Number(o.age) || 0;
        }
    }
    else if (o.k === "boat") {
        const e = this.ent("boat", dim, x, y, z, 1.375, 0.56);
        e.yaw = Number(o.yaw) || 0;
    } }
    /** Writes one chunk's changes, with the creatures standing in it, into the store. */
    stash(d, k, c, ents) { const list = ents.map((e) => this.saveEnt(e)).filter(Boolean); const old = d.store.get(k); if (!list.length && !c.delta.size && !old && !d.dirty.has(k))
        return false; const was = old?.ents?.length ?? 0; if (!d.dirty.has(k) && !list.length && !was)
        return false; d.store.set(k, { d: packDelta(c.delta), be: [...c.be], ents: list }); return true; }
    /** Everything that changed since the last call, ready to be written to disk. */
    collect() { const out = []; for (const d of this.dims) {
        const by = this.byChunk(d.id);
        for (const [k, c] of d.chunks)
            if (this.stash(d, k, c, by.get(k) ?? []))
                out.push({ dim: d.id, k, s: d.store.get(k) });
        for (const k of d.dirty)
            if (!d.chunks.has(k) && d.store.has(k))
                out.push({ dim: d.id, k, s: d.store.get(k) });
        d.dirty.clear();
    } return out; }
    byChunk(dim) { const m = new Map(); for (const e of this.ents.values()) {
        if (e.dim !== dim || e.kind === "player")
            continue;
        const k = ckey(Math.floor(e.x) >> 4, Math.floor(e.z) >> 4), l = m.get(k);
        if (l)
            l.push(e);
        else
            m.set(k, [e]);
    } return m; }
    tick() {
        this.time++;
        const t = this.time;
        if (this.rules.clock)
            this.day++;
        this.match?.tick?.();
        for (const d of this.dims)
            d.tick = t;
        if (this.rules.clock) {
            if (--this.rain <= 0 && this.type !== "arena") {
                this.raining = !this.raining;
                this.rain = this.raining ? this.r.range(6000, 14000) : this.r.range(14000, 90000);
                this.tellAll(["wx", this.raining ? 1 : 0]);
            }
        }
        if (t % 200 === 0)
            this.tellAll(["time", this.day]);
        this.grid.clear();
        for (const e of this.ents.values()) {
            const k = ckey(Math.floor(e.x) >> 4, Math.floor(e.z) >> 4) + e.dim * 2 ** 40, l = this.grid.get(k);
            if (l)
                l.push(e);
            else
                this.grid.set(k, [e]);
        }
        if (t % 10 === 0 || !this.active[0].length)
            this.refresh();
        else
            this.stream(3);
        for (const p of this.players.values())
            this.tickPlayer(p);
        const s = this.sched.get(t);
        if (s) {
            this.sched.delete(t);
            for (const k of s) {
                if (this.schedAt.get(k) !== t)
                    continue;
                this.schedAt.delete(k);
                const dim = k >= 2 ** 51 ? 1 : 0, q = k - dim * 2 ** 51, y = q % 256, r = Math.floor(q / 256), z = (r % 2097152) - 1048576, x = Math.floor(r / 2097152) - 1048576;
                this.due(this.dims[dim], x, y, z);
            }
        }
        for (const d of this.dims)
            for (const c of this.active[d.id])
                this.tickChunk(d, c);
        for (const e of [...this.ents.values()]) {
            if (e.dead || e.kind === "player")
                continue;
            if (!this.dims[e.dim].loaded(Math.floor(e.x), Math.floor(e.z)) || !this.live(e))
                continue;
            if (e.kind === "mob") {
                tickMob(this, e);
                if (t % 2 === 0 && !e.dead) {
                    const h = (e.hist ??= []);
                    h.push([e.x, e.y, e.z]);
                    if (h.length > 6)
                        h.shift();
                }
            }
            else
                this.tickThing(e);
        }
        if (this.rules.mobs && this.type !== "arena" && t % 5 === 0)
            this.spawnWild();
        const nap = [...this.players.values()].filter((p) => !p.ai && p.mode !== 2 && !p.dead);
        if (nap.length && nap.every((p) => p.sleeping > 100)) {
            this.day += DAY - this.tod() + 10;
            this.raining = false;
            this.rain = 24000;
            this.tellAll(["wx", 0]);
            this.tellAll(["time", this.day]);
            for (const p of nap) {
                this.wakeUp(p);
                this.award(p, "bed");
            }
        }
        this.send();
    }
    liveSet = new Set();
    live(e) { return this.liveSet.has(ckey(Math.floor(e.x) >> 4, Math.floor(e.z) >> 4) + e.dim * 2 ** 40); }
    wants = [];
    /** Works out which chunks are near somebody, asks for missing ones and lets go of the rest. */
    refresh() {
        const seen = new Set();
        this.wants = [];
        const R = this.radius;
        for (const p of this.players.values()) {
            const cx = Math.floor(p.e.x) >> 4, cz = Math.floor(p.e.z) >> 4, d = this.dims[p.e.dim];
            for (let a = -R; a <= R; a++)
                for (let b = -R; b <= R; b++) {
                    const k = ckey(cx + a, cz + b);
                    seen.add(k + p.e.dim * 2 ** 40);
                    if (!d.chunks.has(k))
                        this.wants.push([d, cx + a, cz + b]);
                    else
                        d.chunks.get(k).used = this.time;
                }
        }
        this.liveSet = seen;
        this.wants.sort((a, b) => this.gap(a) - this.gap(b));
        this.stream(6);
        for (const d of this.dims) {
            this.active[d.id] = [];
            for (const [k, c] of d.chunks)
                if (seen.has(k + d.id * 2 ** 40))
                    this.active[d.id].push(c);
                else if (this.time - c.used > 200)
                    this.unload(d, k, c);
        }
    }
    gap(w) { let b = 1e9; for (const p of this.players.values())
        if (p.e.dim === w[0].id)
            b = Math.min(b, Math.abs((p.e.x / 16) - w[1]) + Math.abs(p.e.z / 16 - w[2])); return b; }
    stream(n) { while (n-- > 0 && this.wants.length) {
        const [d, x, z] = this.wants.shift();
        if (!d.peek(x, z))
            d.chunk(x, z);
    } }
    unload(d, k, c) { const [cx, cz] = unkey(k), l = [...this.ents.values()].filter((e) => e.dim === d.id && e.kind !== "player" && Math.floor(e.x) >> 4 === cx && Math.floor(e.z) >> 4 === cz); if (this.stash(d, k, c, l))
        d.dirty.add(k); for (const e of l)
        this.remove(e); d.forget(k); }
    tickPlayer(p) {
        const e = p.e;
        if (p.conn || p.ai) {
            p.budget = Math.min(p.budget + (p.mode === 2 ? 3 : p.mv.gliding ? 2.6 : p.mv.flying ? 1.35 : 0.42 * (p.fxs.speed ? 1.25 : 1) + (bdef(this.dims[e.dim].get(Math.floor(e.x), Math.floor(e.y - 0.5), Math.floor(e.z))).slip > 0.9 ? 0.35 : 0)), this.local ? 40 : 14);
            if (p.warn > 0)
                p.warn -= 0.01;
            if (p.grace > 0)
                p.grace--;
            p.hist.push([e.x, e.y, e.z]);
            if (p.hist.length > 12)
                p.hist.shift();
        }
        if (p.dead)
            return;
        e.age++;
        const D = this.dims[e.dim], surv = p.mode === 0;
        if (e.hurt > 0)
            e.hurt--;
        if (e.y < (this.type === "arena" ? -8 : -30))
            this.hurt(e, this.type === "arena" ? 1000 : 8, "void");
        if (e.dead || p.dead)
            return;
        for (const k of Object.keys(p.fxs)) {
            const f = p.fxs[k];
            if (k === "regen" && f.t % (50 >> f.a || 1) === 0)
                e.hp = Math.min(20, e.hp + 1);
            if (k === "poison" && f.t % 25 === 0 && e.hp > 1)
                this.hurt(e, 1, "magic");
            if (k === "hunger")
                p.exh += 0.005;
            if (--f.t <= 0) {
                delete p.fxs[k];
                p.hud = "";
            }
        }
        if (p.dead)
            return;
        if (surv) {
            if (p.exh > 4) {
                p.exh -= 4;
                if (p.sat > 0)
                    p.sat = Math.max(0, p.sat - 1);
                else if (this.rules.difficulty > 0)
                    p.food = Math.max(0, p.food - 1);
            }
            if (this.rules.difficulty === 0) {
                if (e.age % 20 === 0) {
                    p.food = Math.min(20, p.food + 1);
                    e.hp = Math.min(20, e.hp + 1);
                }
            }
            if (e.hp < 20 && p.food >= 20 && p.sat > 0) {
                if (++p.regen >= 10) {
                    const f = Math.min(p.sat, 4);
                    e.hp = Math.min(20, e.hp + f / 4);
                    p.exh += f;
                    p.regen = 0;
                }
            }
            else if (e.hp < 20 && p.food >= 18) {
                if (++p.regen >= 80) {
                    e.hp = Math.min(20, e.hp + 1);
                    p.exh += 4;
                    p.regen = 0;
                }
            }
            else if (p.food <= 0) {
                if (++p.regen >= 80) {
                    p.regen = 0;
                    if (e.hp > 10 || this.rules.difficulty === 3 || (e.hp > 1 && this.rules.difficulty === 2))
                        this.hurt(e, 1, "starve");
                }
            }
            else
                p.regen = 0;
            const eye = wetness(D.get, e, WATER) === 2;
            if (eye && !p.fxs.water_lungs) {
                const b = ench(p.inv[HEAD], "deep_breath");
                if (!b || this.r.int(b + 1) === 0)
                    p.air--;
                if (p.air <= -20) {
                    p.air = 0;
                    this.hurt(e, 2, "drown");
                }
            }
            else
                p.air = Math.min(300, p.air + 6);
            if (wetness(D.get, e, LAVA)) {
                this.hurt(e, 4, "lava");
                e.burn = Math.max(e.burn, 300);
            }
            const x0 = Math.floor(e.x - 0.3), x1 = Math.floor(e.x + 0.3), z0 = Math.floor(e.z - 0.3), z1 = Math.floor(e.z + 0.3), y0 = Math.floor(e.y);
            for (let x = x0 - 1; x <= x1 + 1; x++)
                for (let z = z0 - 1; z <= z1 + 1; z++)
                    for (let y = y0 - 1; y <= y0 + 1; y++) {
                        const v = D.get(x, y, z) >> 4;
                        if (v === B.cactus && e.x + 0.32 > x + 0.06 && e.x - 0.32 < x + 0.94 && e.z + 0.32 > z + 0.06 && e.z - 0.32 < z + 0.94 && y <= e.y + 1.8 && y + 0.95 >= e.y)
                            this.hurt(e, 1, "cactus");
                        if (v === B.magma_rock && y === Math.floor(e.y - 0.1) && x === Math.floor(e.x) && z === Math.floor(e.z) && !p.mv.sneak && e.ground)
                            this.hurt(e, 1, "fire");
                    }
            if (blocked(D.get, e.x, e.y + 1.5, e.z, 0.3, 0.15) && e.age % 10 === 0)
                this.hurt(e, 1, "suffocate");
            if (e.burn > 0) {
                if (p.mv.water || (this.raining && !e.dim && D.sky(Math.floor(e.x), Math.floor(e.y + 1), Math.floor(e.z)) && e.age % 3 === 0))
                    e.burn = 0;
                else {
                    e.burn--;
                    if (e.burn % 20 === 0)
                        this.hurt(e, 1, "fire");
                }
            }
        }
        else
            e.burn = 0;
        if (p.dead)
            return;
        if (p.sleeping) {
            p.sleeping++;
            if (this.isDay())
                this.wakeUp(p);
        }
        if (p.use) {
            const d = idef(p.use.item.i), now = p.inv[p.use.hand];
            if (!now || now.i !== p.use.item.i)
                p.use = null;
            else if ((d.use === "eat" || d.use === "drink") && this.time - p.use.t >= 32)
                this.finishUse(p);
            else if (d.use === "eat" && (this.time - p.use.t) % 4 === 0)
                this.sound("munch", e, 0.6);
        }
        const foot = D.get(Math.floor(e.x), Math.floor(e.y + 0.2), Math.floor(e.z)) >> 4;
        if (foot === B.gateway) {
            if (p.portal >= 0) {
                if (++p.portal > (p.mode ? 4 : 70))
                    this.travel(p);
                else if (p.portal === 2)
                    this.tell(p, ["warp"]);
            }
        }
        else if (p.portal < 0)
            p.portal++;
        else
            p.portal = 0;
        if (e.dim === 1 && e.age % 40 === 0 && !p.adv.has("keep") && bdef(D.get(Math.floor(e.x), Math.floor(e.y - 0.5), Math.floor(e.z))).name === "cinder_bricks")
            this.award(p, "keep");
        if (p.mv.gliding && e.age % 20 === 0)
            this.wear(p, HEAD + 1, 1);
        if (p.mode !== 2)
            for (const o of this.around(e.dim, e.x, e.z)) {
                if (o.kind === "item") {
                    if (o.wait > 0 || Math.abs(o.x - e.x) > 1.3 || Math.abs(o.z - e.z) > 1.3 || o.y > e.y + 2 || o.y < e.y - 1.15)
                        continue;
                    const n = o.stack.n, l = give(p, o.stack);
                    if (l && l.n === n)
                        continue;
                    p.invDirty = true;
                    this.tellSeen(o, ["ev", "pick", o.id, e.id]);
                    this.sound("pick", e, 0.5);
                    if (o.stack.i === I.ember_rod)
                        this.award(p, "rod");
                    if (o.stack.i === I.diamond)
                        this.award(p, "diamond");
                    if (l) {
                        o.stack = l;
                        this.meta(o, { s: l });
                    }
                    else
                        this.remove(o);
                }
                else if (o.kind === "orb" && o.age > 8) {
                    const dx = e.x - o.x, dy = e.y + 0.9 - o.y, dz = e.z - o.z, l = Math.hypot(dx, dy, dz);
                    if (l < 1.1) {
                        this.remove(o);
                        this.sound("orb", e, 0.4);
                        let n = o.n;
                        for (let k = 0; k < 41 && n > 0; k++) {
                            const s = p.inv[k];
                            if (s?.d && ench(s, "mending") && (k >= 36 || k === p.sel)) {
                                const q = Math.min(n * 2, s.d);
                                const d = s.d - q;
                                p.inv[k] = { ...s, d: d || undefined };
                                if (!d)
                                    delete p.inv[k].d;
                                n -= Math.ceil(q / 2);
                                p.invDirty = true;
                            }
                        }
                        if (n > 0)
                            this.addXp(p, n);
                    }
                    else if (l < 7) {
                        const k = (1 - l / 8) ** 2 * 0.12;
                        o.vx += (dx / l) * k;
                        o.vy += (dy / l) * k;
                        o.vz += (dz / l) * k;
                    }
                }
            }
        e.bits = (p.mv.sneak ? SNEAK : 0) | (p.mv.sprint ? SPRINT : 0) | (e.burn > 0 && !p.fxs.fire_ward ? FIRE : 0) | (p.use ? USING : 0) | (p.mv.gliding ? GLIDE : 0);
    }
    tickThing(e) {
        const D = this.dims[e.dim];
        e.age++;
        if (e.y < -40)
            return this.remove(e);
        switch (e.kind) {
            case "item":
            case "orb": {
                if (e.wait > 0)
                    e.wait--;
                if (e.age > 6000)
                    return this.remove(e);
                const w = wetness(D.get, e, WATER, 0.5);
                if (wetness(D.get, e, LAVA, 0.5)) {
                    this.fx("smoke", e.dim, e.x, e.y, e.z, 4);
                    this.sound("fizz", e, 0.4);
                    return this.remove(e);
                }
                if (e.kind === "item" && e.age % 20 === 0)
                    for (const o of this.around(e.dim, e.x, e.z, 0))
                        if (o !== e && o.kind === "item" && same(o.stack, e.stack) && o.stack.n + e.stack.n <= idef(e.stack.i).max && Math.abs(o.x - e.x) < 0.7 && Math.abs(o.z - e.z) < 0.7 && Math.abs(o.y - e.y) < 0.5) {
                            e.stack.n += o.stack.n;
                            this.meta(e, { s: e.stack });
                            this.remove(o);
                            break;
                        }
                if (e.ground && Math.abs(e.vx) + Math.abs(e.vz) < 0.004 && !w && e.age % 8)
                    return;
                e.vy -= 0.04;
                if (w) {
                    e.vy += 0.05;
                    e.vy = Math.min(e.vy, 0.06);
                    e.vx *= 0.95;
                    e.vz *= 0.95;
                }
                if (blocked(D.get, e.x, e.y, e.z, 0.2, 0.2)) {
                    e.vy = 0.1;
                    e.y += 0.1;
                }
                move(D.get, e, e.vx, e.vy, e.vz);
                const f = e.ground ? bdef(D.get(Math.floor(e.x), Math.floor(e.y - 0.3), Math.floor(e.z))).slip * 0.98 : 0.98;
                e.vx *= f;
                e.vz *= f;
                e.vy *= 0.98;
                if (e.ground)
                    e.vy *= -0.4;
                if (e.ground && Math.abs(e.vy) < 0.05)
                    e.vy = 0;
                return;
            }
            case "arrow":
            case "ball":
            case "fire": return this.fly(e, D);
            case "keg":
            case "falling": {
                e.vy -= 0.04;
                move(D.get, e, e.vx, e.vy, e.vz);
                e.vx *= 0.98;
                e.vy *= 0.98;
                e.vz *= 0.98;
                if (e.ground) {
                    e.vx *= 0.7;
                    e.vz *= 0.7;
                    e.vy *= -0.3;
                }
                if (e.kind === "keg") {
                    if (--e.fuse <= 0) {
                        this.remove(e);
                        this.boom(e.dim, e.x, e.y + 0.5, e.z, 4, e);
                    }
                    return;
                }
                if (e.ground || e.age > 600) {
                    this.remove(e);
                    const x = Math.floor(e.x), y = Math.floor(e.y + 0.1), z = Math.floor(e.z), o = D.get(x, y, z);
                    if (bdef(o).replace && e.ground) {
                        D.set(x, y, z, e.n);
                        this.sound("land", e);
                        if (e.n >> 4 === B.anvil) {
                            this.sound("anvil", e);
                            for (const t of this.around(e.dim, x, z, 0))
                                if ((t.kind === "mob" || t.kind === "player") && Math.abs(t.x - e.x) < 0.9 && Math.abs(t.z - e.z) < 0.9 && Math.abs(t.y - y) < 1)
                                    this.hurt(t, 8, "suffocate");
                        }
                    }
                    else
                        this.drop(e.dim, e.x, e.y + 0.3, e.z, { i: e.n >> 4, n: 1 });
                }
                return;
            }
            case "boat": {
                if (e.rider) {
                    const p = this.players.get(e.rider);
                    if (!p || p.boatId !== e.id)
                        e.rider = 0;
                    return;
                }
                const w = wetness(D.get, { ...e, y: e.y - 0.1 }, WATER, 0.4);
                e.vy += w === 2 ? 0.03 : w === 1 ? -e.vy * 0.4 : -0.04;
                if (w)
                    e.vy = clamp(e.vy, -0.05, 0.06);
                move(D.get, e, e.vx, e.vy, e.vz);
                e.vx *= 0.9;
                e.vz *= 0.9;
                if (e.ground)
                    e.vy = 0;
                return;
            }
            case "bob": {
                const p = this.players.get(e.own);
                if (!p || p.bob !== e.id || p.dead || p.e.dim !== e.dim || Math.hypot(p.e.x - e.x, p.e.z - e.z) > 32 || (this.held(p)?.i !== I.fishing_rod && p.inv[OFF]?.i !== I.fishing_rod)) {
                    if (p?.bob === e.id)
                        p.bob = 0;
                    return this.remove(e);
                }
                const w = wetness(D.get, { ...e, y: e.y - 0.1 }, WATER, 0.6);
                if (w) {
                    e.vx *= 0.8;
                    e.vz *= 0.8;
                    e.vy = e.fuse > 0 ? -0.06 : (w === 2 ? 0.05 : 0.0) - 0.004;
                    if (e.fuse > 0) {
                        e.fuse--;
                        if (!e.fuse)
                            e.wait = 100 + this.r.int(300);
                    }
                    else if (--e.wait <= 0) {
                        e.fuse = 26;
                        this.sound("splash", e);
                        this.fx("splash", e.dim, e.x, e.y + 0.2, e.z, 14);
                        this.tell(p, ["bite"]);
                    }
                    else if (e.wait < 60 && e.age % 6 === 0)
                        this.fx("bubble", e.dim, e.x + (this.rnd() - 0.5) * e.wait * 0.06, e.y + 0.1, e.z + (this.rnd() - 0.5) * e.wait * 0.06, 2);
                }
                else
                    e.vy -= 0.04;
                for (const t of this.around(e.dim, e.x, e.z, 0))
                    if (!w && !e.n && t.kind === "mob" && Math.abs(t.x - e.x) < t.w / 2 + 0.2 && Math.abs(t.z - e.z) < t.w / 2 + 0.2 && e.y > t.y && e.y < t.y + t.h)
                        e.n = t.id;
                const h = e.n ? this.ents.get(e.n) : null;
                if (h) {
                    e.x = h.x;
                    e.y = h.y + h.h * 0.8;
                    e.z = h.z;
                    return;
                }
                move(D.get, e, e.vx, e.vy, e.vz);
                if (e.ground) {
                    e.vx *= 0.5;
                    e.vz *= 0.5;
                    e.vy = 0;
                }
                return;
            }
        }
    }
    fly(e, D) {
        if (e.stuck) {
            if (e.age > 1200)
                return this.remove(e);
            if (e.age % 5 === 0 && !raycast(D.get, e.x - e.vx * 0.2, e.y - e.vy * 0.2, e.z - e.vz * 0.2, e.vx, e.vy, e.vz, 0.6, "solid")) {
                e.stuck = false;
                e.vx = e.vy = e.vz = 0;
            }
            if (!e.noPick)
                for (const p of this.players.values())
                    if (p.e.dim === e.dim && !p.dead && p.mode !== 2 && Math.abs(p.e.x - e.x) < 1.2 && Math.abs(p.e.z - e.z) < 1.2 && e.y > p.e.y - 0.8 && e.y < p.e.y + 2.2) {
                        const l = give(p, st("arrow"));
                        if (!l) {
                            p.invDirty = true;
                            this.tellSeen(e, ["ev", "pick", e.id, p.e.id]);
                            this.sound("pick", p.e, 0.5);
                            return this.remove(e);
                        }
                    }
            return;
        }
        const v = Math.hypot(e.vx, e.vy, e.vz) || 1e-6, dx = e.vx / v, dy = e.vy / v, dz = e.vz / v, hit = raycast(D.get, e.x, e.y, e.z, dx, dy, dz, v, "solid");
        let max = hit ? hit.t : v, tgt = null;
        const own = this.ents.get(e.own ?? 0), op = this.players.get(e.own ?? 0) ?? null;
        for (const o of [...this.around(e.dim, e.x, e.z), ...[...this.players.values()].map((p) => p.e)]) {
            if (o === e || o.dead || o.dim !== e.dim || (o.kind !== "mob" && o.kind !== "player" && !(o.kind === "boat" && e.kind === "arrow")) || (o.id === e.own && e.age < 5))
                continue;
            const pl = this.players.get(o.id);
            if (pl && (pl.mode === 2 || pl.dead || (op && pl !== op && !this.canHurt(op, pl))))
                continue;
            const g = 0.3 - (e.kind === "fire" ? 0 : 0.05), r = o.w / 2 + g;
            const h = rayAabb(e.x, e.y, e.z, dx, dy, dz, o.x - r, o.y - g, o.z - r, o.x + r, o.y + o.h + g, o.z + r);
            if (h && h[0] <= max) {
                max = h[0];
                tgt = o;
            }
        }
        const at = () => { e.x += dx * max; e.y += dy * max; e.z += dz * max; };
        if (tgt) {
            at();
            if (e.kind === "arrow") {
                let n = Math.ceil(v * e.n);
                if (e.crit)
                    n += this.r.int((n >> 1) + 2);
                if (e.burn > 0)
                    tgt.burn = Math.max(tgt.burn, 100);
                const ok = this.hurt(tgt, n, "arrow", own ?? e, { via: { ...e, x: e.x - dx * 2, z: e.z - dz * 2 } });
                if (ok) {
                    if (e.ench?.punch)
                        this.kb(tgt, e.ench.punch * 0.6, -dx, -dz);
                    else
                        this.kb(tgt, 0.4, -dx, -dz);
                    if (op) {
                        this.tell(op, ["ding"]);
                        if (e.px !== undefined && Math.hypot(tgt.x - e.px, tgt.z - e.pz) > 30)
                            this.award(op, "bullseye");
                    }
                    this.sound("arrow_hit", e);
                    return this.remove(e);
                }
                e.vx *= -0.1;
                e.vy *= -0.1;
                e.vz *= -0.1;
                if (e.age > 100)
                    this.remove(e);
                return;
            }
            if (e.kind === "fire") {
                if (this.hurt(tgt, e.n, "fire", own ?? undefined, { via: e }) && !tgt.m?.s.fireproof)
                    tgt.burn = Math.max(tgt.burn, 100);
                if (tgt.m?.type === "sovereign" && op)
                    this.hurt(tgt, 14, "melee", op.e);
                if (e.meta.big)
                    this.boom(e.dim, e.x, e.y, e.z, 1, e, false);
                return this.remove(e);
            }
        }
        if (tgt || hit) {
            if (e.kind === "arrow") {
                at();
                e.stuck = true;
                this.sound("arrow_land", e);
                const b = hit && bdef(hit.v);
                if (b?.name === "boomkeg" && e.burn > 0) {
                    D.set(hit.x, hit.y, hit.z, 0);
                    this.keg(e.dim, hit.x, hit.y, hit.z, 40, op ?? undefined);
                }
                return;
            }
            at();
            if (e.kind === "fire") {
                this.fx("flame", e.dim, e.x, e.y, e.z, 12);
                if (e.meta.big)
                    this.boom(e.dim, e.x, e.y, e.z, 1, e, false);
                return this.remove(e);
            }
            const k = e.meta.k;
            this.fx(k === "snowball" ? "snow" : k === "egg" ? "egg" : "blink", e.dim, e.x, e.y, e.z, 10);
            if (tgt && k !== "blink_pearl") {
                const p = this.players.get(tgt.id);
                if (tgt.m?.type === "emberling" && k === "snowball")
                    this.hurt(tgt, 3, "melee", own ?? undefined);
                else if (!p || this.canHurt(op, p)) {
                    this.kb(tgt, 0.4, -dx, -dz);
                    this.tellSeen(tgt, ["ev", "hurt", tgt.id, "melee"]);
                    if (op && tgt.m)
                        this.anger(tgt, op.e);
                }
            }
            if (k === "egg" && this.rnd() < 0.125) {
                const c = this.spawnMob("clucket", e.dim, e.x - dx * 0.4, e.y + 0.1, e.z - dz * 0.4);
                if (c) {
                    c.m.baby = 24000;
                    c.meta.baby = 1;
                    this.sizeMob(c);
                }
            }
            if (k === "blink_pearl" && op && !op.dead && op.e.dim === e.dim) {
                let y = e.y;
                const X = e.x - dx * 0.4, Z = e.z - dz * 0.4;
                for (let q = 0; q < 6 && blocked(D.make, X, y, Z, 0.6, 1.8); q++)
                    y += 0.5;
                if (!blocked(D.make, X, y, Z, 0.6, 1.8)) {
                    this.sound("blink", op.e);
                    this.teleport(op, X, y, Z);
                    this.sound("blink", op.e);
                    this.hurt(op.e, 5, "fall");
                }
            }
            return this.remove(e);
        }
        e.x += e.vx;
        e.y += e.vy;
        e.z += e.vz;
        if (e.age > 400)
            return this.remove(e);
        if (e.kind === "fire") {
            if (e.age % 2 === 0)
                this.fx("smoke", e.dim, e.x, e.y, e.z, 1);
            return;
        }
        const w = wetness(D.get, { x: e.x, y: e.y, z: e.z, w: 0.1, h: 0.1 }, WATER, 0.5), f = w ? (e.kind === "arrow" ? 0.6 : 0.8) : 0.99;
        if (w && e.burn) {
            e.burn = 0;
            e.bits = 0;
        }
        e.vx *= f;
        e.vy *= f;
        e.vz *= f;
        e.vy -= e.kind === "arrow" ? 0.05 : 0.03;
        const h = Math.hypot(e.vx, e.vz);
        e.yaw = Math.atan2(-e.vx, e.vz);
        e.pitch = -Math.atan2(e.vy, h);
    }
    tickChunk(d, c) {
        const X = c.cx * 16, Z = c.cz * 16;
        for (const [i, e] of c.be) {
            if (e.t === "furnace")
                this.cook(d, X + (i & 15), i >> 8, Z + ((i >> 4) & 15), e);
            else if (e.t === "spawner" && (this.time + i) % 5 === 0)
                this.spawner(d, X + (i & 15), i >> 8, Z + ((i >> 4) & 15), e);
        }
        for (let n = 0; n < 18; n++) {
            const i = Math.floor(this.rnd() * 32768), v = c.b[i];
            if (v === 0 || v === 16)
                continue;
            const id = v >> 4;
            if (LAZY[id])
                continue;
            this.grow(d, X + (i & 15), i >> 8, Z + ((i >> 4) & 15), v);
        }
        if (this.raining && d.id === 0 && this.rnd() < 1 / 32) {
            const x = X + this.r.int(16), z = Z + this.r.int(16), y = d.top(x, z);
            if (BIOMES[d.biome(x, z)].cold || y > 100) {
                const v = d.get(x, y, z);
                if (v === WATER << 4 && y === 62)
                    d.set(x, y, z, bv("ice"));
                else if (d.get(x, y + 1, z) === 0 && this.supported(d, x, y + 1, z, bv("snow_layer")))
                    d.set(x, y + 1, z, bv("snow_layer"));
            }
        }
    }
    cook(d, x, y, z, f) {
        const it = f.items, r = it[0] && SMELT[it[0].i], out = it[2], can = !!r && (!out || (out.i === r[0] && out.n < idef(r[0]).max));
        let lit = (f.burn ?? 0) > 0;
        if (!lit && !can) {
            if (f.cook)
                f.cook = Math.max(0, f.cook - 2);
            return;
        }
        if (lit)
            f.burn--;
        if (!f.burn && can && it[1]) {
            const t = fuelOf(it[1]);
            if (t) {
                f.burn = f.burnMax = t;
                it[1] = idef(it[1].i).name === "lava_bucket" ? st("bucket") : it[1].n > 1 ? { ...it[1], n: it[1].n - 1 } : null;
            }
        }
        if (f.burn > 0 && can) {
            if (++f.cook >= 200) {
                f.cook = 0;
                it[2] = out ? { ...out, n: out.n + 1 } : { i: r[0], n: 1 };
                it[0] = it[0].n > 1 ? { ...it[0], n: it[0].n - 1 } : null;
                f.xp = (f.xp ?? 0) + r[1];
            }
        }
        else if (f.cook)
            f.cook = Math.max(0, f.cook - 2);
        const was = lit;
        lit = f.burn > 0;
        if (was !== lit) {
            const v = d.get(x, y, z);
            d.set(x, y, z, bv(lit ? "furnace_lit" : "furnace", v & 15));
        }
        d.touch(x, z);
        for (const p of this.players.values())
            if (p.win.items === it) {
                if (this.time % 4 === 0)
                    this.tell(p, ["cook", f.burn, f.burnMax, f.cook]);
                p.invDirty = true;
            }
    }
    spawner(d, x, y, z, e) { const p = this.nearest({ dim: d.id, x: x + 0.5, y, z: z + 0.5 }, 16); if (!p || !this.rules.mobs || !this.rules.difficulty)
        return; e.wait = (e.wait ?? 40) - 5; if (e.wait > 0)
        return; e.wait = this.r.range(200, 800); const l = this.around(d.id, x, z).filter((o) => o.m?.type === e.mob && Math.hypot(o.x - x, o.z - z) < 9).length; if (l >= 6)
        return; for (let k = 0; k < 4; k++) {
        const X = x + 0.5 + (this.rnd() - this.rnd()) * 4, Y = y + this.r.range(-1, 1), Z = z + 0.5 + (this.rnd() - this.rnd()) * 4, s = MOBS[e.mob];
        if (!blocked(d.get, X, Y, Z, s.w, s.h) && d.light(Math.floor(X), Math.floor(Y), Math.floor(Z), 8)[0] < (e.mob === "emberling" ? 12 : 8)) {
            const o = this.spawnMob(e.mob, d.id, X, Y, Z);
            if (o)
                this.fx("flame", d.id, o.x, o.y + 0.5, o.z, 8);
        }
    } this.fx("flame", d.id, x + 0.5, y + 0.5, z + 0.5, 10); }
    grow(d, x, y, z, v) {
        const b = bdef(v), m = v & 15, id = b.id;
        if (b.shape === "crop") {
            if (m >= 7 || Math.max(...d.light(x, y + 1, z, 9)) < 9)
                return;
            let f = 1;
            for (let a = -1; a <= 1; a++)
                for (let c = -1; c <= 1; c++) {
                    const u = d.get(x + a, y - 1, z + c);
                    if (u >> 4 === B.farmland)
                        f += (u & 7 ? 3 : 1) / (a || c ? 4 : 1);
                }
            if (this.rnd() < 1 / (Math.floor(25 / f) + 1))
                d.set(x, y, z, v + 1);
            return;
        }
        if (id === B.farmland) {
            let wet = this.raining && d.sky(x, y, z);
            for (let a = -4; a <= 4 && !wet; a++)
                for (let c = -4; c <= 4 && !wet; c++)
                    for (let q = 0; q < 2; q++)
                        if (d.get(x + a, y + q, z + c) >> 4 === WATER)
                            wet = true;
            if (wet) {
                if (m !== 7)
                    d.set(x, y, z, (id << 4) | 7);
            }
            else if (m > 0)
                d.set(x, y, z, v - 1);
            else if (bdef(d.get(x, y + 1, z)).shape !== "crop")
                d.set(x, y, z, bv("dirt"));
            return;
        }
        if (id === B.grass) {
            const up = d.get(x, y + 1, z), snow = up >> 4 === B.snow_layer ? 1 : 0;
            if (OPAQUE[up >> 4] || bdef(up).shape === "liquid") {
                d.set(x, y, z, bv("dirt"));
                return;
            }
            if (m !== snow)
                d.set(x, y, z, bv("grass", snow));
            if (Math.max(...d.light(x, y + 1, z, 9)) >= 9)
                for (let k = 0; k < 4; k++) {
                    const X = x + this.r.range(-1, 1), Y = y + this.r.range(-3, 1), Z = z + this.r.range(-1, 1);
                    if (d.get(X, Y, Z) === bv("dirt") && !OPAQUE[d.get(X, Y + 1, Z) >> 4] && bdef(d.get(X, Y + 1, Z)).shape !== "liquid")
                        d.set(X, Y, Z, bv("grass"));
                }
            return;
        }
        if (SAPS.has(id)) {
            if (Math.max(...d.light(x, y + 1, z, 9)) >= 9 && this.rnd() < 1 / 7) {
                if (m < 1)
                    d.set(x, y, z, v + 1);
                else
                    this.sprout(d, x, y, z);
            }
            return;
        }
        if (LEAVES.has(id)) {
            if (m & 1)
                return;
            const q = [x, y, z, 0], seen = new Set([posKey(x, y, z)]);
            for (let h = 0; h < q.length; h += 4) {
                for (let f = 0; f < 6; f++) {
                    const X = q[h] + FX[f], Y = q[h + 1] + FY[f], Z = q[h + 2] + FZ[f], o = d.get(X, Y, Z) >> 4;
                    if (LOGS.has(o) || !d.loaded(X, Z))
                        return;
                    const k = posKey(X, Y, Z);
                    if (!LEAVES.has(o) || seen.has(k) || q[h + 3] >= 5)
                        continue;
                    seen.add(k);
                    q.push(X, Y, Z, q[h + 3] + 1);
                }
            }
            d.set(x, y, z, 0);
            for (const s of this.dropsFor(v, null))
                this.drop(d.id, x + 0.5, y + 0.5, z + 0.5, s);
            return;
        }
        if (id === B.sugar_cane || id === B.cactus) {
            if (d.get(x, y + 1, z) !== 0)
                return;
            let h = 1;
            while (d.get(x, y - h, z) >> 4 === id)
                h++;
            if (h < 3) {
                if (m >= 15) {
                    d.set(x, y + 1, z, id << 4);
                    d.set(x, y, z, id << 4);
                }
                else
                    d.set(x, y, z, v + 1);
            }
            return;
        }
        if (id === B.berry_bush) {
            if (m < 3 && this.rnd() < 0.2)
                d.set(x, y, z, v + 1);
            return;
        }
        if (id === B.ice || id === B.snow_layer) {
            if (d.light(x, y + (id === B.ice ? 1 : 0), z, 9)[0] >= 9)
                d.set(x, y, z, id === B.ice ? WATER << 4 : 0);
        }
    }
    spawnWild() {
        if (!this.players.size)
            return;
        const per = this.local ? 34 : 24;
        const counts = new Map();
        let hostile = 0, calm = 0;
        for (const e of this.ents.values())
            if (e.m) {
                if (e.m.s.hostile)
                    hostile++;
                else
                    calm++;
            }
        void counts;
        const n = [...this.players.values()].filter((p) => !p.ai).length || 1, cap = Math.min(180, per * Math.min(n, 1 + n * 0.6)), sub = this.dusk();
        for (const p of this.players.values()) {
            if (p.ai || p.mode === 2)
                continue;
            const d = this.dims[p.e.dim];
            if (hostile < cap && this.rules.difficulty)
                for (let q = 0; q < 3; q++) {
                    const a = this.rnd() * 6.28, r = 24 + this.rnd() * (this.radius * 16 - 28), x = Math.floor(p.e.x + Math.cos(a) * r), z = Math.floor(p.e.z + Math.sin(a) * r);
                    if (!d.loaded(x, z))
                        continue;
                    const top = d.id ? 110 : d.top(x, z) + 1;
                    let y = this.rnd() < 0.5 && !d.id ? top : this.r.range(2, Math.max(3, top));
                    while (y > 2 && !SOLID[d.get(x, y - 1, z) >> 4])
                        y--;
                    if (y < 3 || !bdef(d.get(x, y - 1, z)).opaque || bdef(d.get(x, y - 1, z)).name === "bedrock" || bdef(d.get(x, y, z)).shape === "liquid")
                        continue;
                    let type;
                    const f = this.rnd(), bi = d.biome(x, z);
                    if (d.id)
                        type = Math.abs(y - KEEP_Y) < 6 && bdef(d.get(x, y - 1, z)).name === "cinder_bricks" ? (f < 0.5 ? "rattlebow" : "emberling") : f < 0.8 ? "ashwalker" : f < 0.93 ? "ooze" : "blinkling";
                    else {
                        const [bl, sl] = d.light(x, y, z, 8), L = Math.max(bl, sl - sub);
                        if (L > this.r.int(8))
                            continue;
                        type = f < 0.3 ? "shambler" : f < 0.52 ? "rattlebow" : f < 0.73 ? "skitter" : f < 0.93 ? "fizzwick" : f < 0.97 ? "blinkling" : "ooze";
                        if (type === "ooze" && !(bi === BI.swamp || y < 40))
                            type = "shambler";
                    }
                    const s = MOBS[type], k = type === "ashwalker" ? this.r.range(1, 3) : f < 0.2 ? 2 : 1;
                    for (let c = 0; c < k; c++) {
                        const X = x + 0.5 + (c ? this.r.range(-2, 2) : 0), Z = z + 0.5 + (c ? this.r.range(-2, 2) : 0);
                        if (blocked(d.get, X, y, Z, s.w, s.h) || [...this.players.values()].some((o) => o.e.dim === d.id && Math.hypot(o.e.x - X, o.e.y - y, o.e.z - Z) < 24))
                            continue;
                        const e = this.spawnMob(type, d.id, X, y, Z);
                        if (e) {
                            hostile++;
                            if (type === "ooze") {
                                e.m.size = this.r.pick([1, 2, 4]);
                                e.hp = 99;
                                this.sizeMob(e);
                                e.hp = e.maxHp;
                            }
                        }
                    }
                }
            if (!d.id && calm < 26 * Math.min(4, n) && this.rnd() < 0.004) {
                const a = this.rnd() * 6.28, r = 26 + this.rnd() * 30, x = Math.floor(p.e.x + Math.cos(a) * r), z = Math.floor(p.e.z + Math.sin(a) * r);
                if (!d.loaded(x, z))
                    continue;
                const y = d.top(x, z);
                if (d.get(x, y, z) >> 4 === B.grass && this.isDay()) {
                    const t = this.r.pick(["woolly", "moobull", "snorf", "clucket", "hopkin"]);
                    for (let k = 0; k < 2; k++)
                        this.spawnMob(t, 0, x + 0.5 + k, y + 1, z + 0.5);
                }
            }
        }
    }
    // ---- sending ----
    send() {
        for (const p of this.players.values()) {
            if (!p.conn) {
                if (p.invDirty) {
                    p.invDirty = false;
                    this.equip(p);
                }
                continue;
            }
            this.sendChunks(p);
            if (!p.conn.busy?.())
                this.sendEnts(p);
            if (p.kv) {
                p.out.push(["kv", r3(p.kv[0]), r3(p.kv[1]), r3(p.kv[2])]);
                p.kv = null;
            }
            if (p.invDirty)
                this.sendInv(p);
            const h = JSON.stringify([Math.ceil(Math.max(0, p.e.hp) * 2) / 2, p.food, Math.round(p.sat * 2) / 2, p.lv, Math.round((p.xp / xpFor(p.lv)) * 100), Math.ceil(p.air / 30), armourOf(p.inv.slice(36, 40)), Math.ceil(p.gold), p.e.burn > 0 ? 1 : 0, Object.entries(p.fxs).map(([k, f]) => [k, f.a, Math.ceil(f.t / 20)])]);
            if (h !== p.hud) {
                p.hud = h;
                p.out.push(["hud", ...JSON.parse(h)]);
            }
            if (p.out.length) {
                p.conn.send(p.out);
                p.out = [];
            }
        }
        this.changes.length = 0;
    }
    /** Answers a click at once, with a fingerprint the browser compares against its own guess. */
    flushInv(p, n) { if (!p.conn)
        return; this.sendInv(p); p.out.push(["ic", n, slotSum(p)]); p.conn.send(p.out); p.out = []; }
    sendInv(p) { p.invDirty = false; this.equip(p); if (!p.conn)
        return; const all = [...p.inv, ...p.grid, result(p), ...p.win.items], out = []; for (let k = 0; k < all.length; k++) {
        const j = all[k] ? JSON.stringify(all[k]) : "";
        if (p.inv0[k] !== j) {
            p.inv0[k] = j;
            out.push([k > 50 ? BOX + k - 51 : k, all[k] ?? null]);
        }
    } p.inv0.length = all.length; const c = p.cur ? JSON.stringify(p.cur) : ""; const o = p; if (o.cur0 !== c) {
        o.cur0 = c;
        out.push([-1, p.cur]);
    } if (out.length)
        p.out.push(["inv", out]); }
    /** Tells a player which nearby chunks differ from the seed, nearest first. Chunks nobody changed cost two or three bytes. */
    sendChunks(p) {
        if (p.out.length) {
            p.conn.send(p.out);
            p.out = [];
        } // words first: a new world or place must be known before its chunks arrive
        const cx = Math.floor(p.e.x) >> 4, cz = Math.floor(p.e.z) >> 4, k0 = ckey(cx, cz), d = this.dims[p.e.dim];
        if (p.axe !== k0) {
            p.axe = k0;
            const R = p.view + 1, q = [];
            for (let a = -R; a <= R; a++)
                for (let b = -R; b <= R; b++) {
                    const l = a * a + b * b;
                    if (l > (R + 0.5) * (R + 0.5))
                        continue;
                    const k = ckey(cx + a, cz + b);
                    if (!p.sent.has(k))
                        q.push([l, k]);
                }
            q.sort((a, b) => a[0] - b[0]);
            p.queue = q.map((o) => o[1]);
            for (const k of p.sent) {
                const [x, z] = unkey(k);
                if (Math.abs(x - cx) > R + 2 || Math.abs(z - cz) > R + 2)
                    p.sent.delete(k);
            }
        }
        if (this.changes.length) {
            const b = new Bytes(64);
            let n = 0;
            const list = [];
            for (const [dim, x, y, z, v] of this.changes)
                if (dim === p.e.dim && p.sent.has(ckey(x >> 4, z >> 4))) {
                    list.push([x, y, z, v]);
                    n++;
                }
            if (n) {
                b.u8(2);
                b.u8(p.e.dim);
                b.varint(n);
                for (const [x, y, z, v] of list) {
                    b.i16(x);
                    b.u8(y);
                    b.i16(z);
                    b.u16(v);
                }
                p.conn.bin(b.done());
            }
        }
        if (!p.queue.length || p.conn.busy?.())
            return;
        const b = new Bytes(512), max = this.local ? 40 : 24, take = p.queue.splice(0, max);
        b.u8(1);
        b.u8(p.e.dim);
        b.varint(take.length);
        for (const k of take) {
            const [x, z] = unkey(k), c = d.chunks.get(k), s = d.store.get(k);
            p.sent.add(k);
            b.i16(x);
            b.i16(z);
            const body = c ? (c.delta.size ? packDelta(c.delta) : null) : s?.d && s.d.length > 1 ? s.d : null;
            b.varint(body?.length ?? 0);
            if (body)
                for (const u of body)
                    b.u8(u);
        }
        p.conn.bin(b.done());
    }
    describe(e) { const m = { ...e.meta }; delete m.eqk; if (e.kind === "player") {
        const p = this.players.get(e.id);
        m.name = p?.name;
        if (p?.ai)
            m.bot = 1;
    } if (e.kind === "mob" && e.m.name)
        m.name = e.m.name; return ["es", e.id, e.kind, r2(e.x), r2(e.y), r2(e.z), r2(e.yaw), m]; }
    sendEnts(p) {
        const e0 = p.e, ox = Math.floor(e0.x), oz = Math.floor(e0.z), gone = [];
        const near = p.near, slow = (this.time + e0.id) % this.every !== 0, seen = new Set(), b = new Bytes(256);
        b.u8(3);
        b.varint(this.time);
        b.i16(ox);
        b.i16(oz);
        const at = b.n;
        let n = 0;
        const R = Math.min(5, Math.max(2, Math.ceil((p.view * 16) / 16))), list = this.around(e0.dim, e0.x, e0.z, R);
        for (const q of this.players.values())
            if (q.e.dim === e0.dim && !list.includes(q.e) && Math.hypot(q.e.x - e0.x, q.e.z - e0.z) < 128)
                list.push(q.e);
        const body = new Bytes(1024);
        for (const e of list) {
            if (e === e0 || e.dead || !this.ents.has(e.id))
                continue;
            const pl = this.players.get(e.id);
            if (pl && (pl.dead || (pl.mode === 2 && p.mode !== 2)))
                continue;
            seen.add(e.id);
            const s = [Math.round((e.x - 0) * 64), Math.round(e.y * 64), Math.round(e.z * 64), Math.round((e.yaw / 6.2831853) * 256) & 255, Math.round((e.pitch / 1.5708) * 127) & 255, Math.round((e.head / 6.2831853) * 256) & 255, e.bits];
            let o = near.get(e.id);
            if (!o) {
                near.set(e.id, s);
                p.out.push(this.describe(e));
                o = [];
            }
            else if (slow && !pl)
                continue;
            let mask = 0;
            if (o[0] !== s[0] || o[1] !== s[1] || o[2] !== s[2])
                mask |= 1;
            if (o[3] !== s[3] || o[4] !== s[4] || o[5] !== s[5])
                mask |= 2;
            if (o[6] !== s[6])
                mask |= 4;
            if (!mask)
                continue;
            near.set(e.id, s);
            n++;
            body.varint(e.id);
            body.u8(mask);
            if (mask & 1) {
                body.i16(s[0] - ox * 64);
                body.i16(s[1]);
                body.i16(s[2] - oz * 64);
            }
            if (mask & 2) {
                body.u8(s[3]);
                body.u8(s[4]);
                body.u8(s[5]);
            }
            if (mask & 4)
                body.u8(s[6]);
        }
        for (const id of near.keys())
            if (!seen.has(id)) {
                gone.push(id);
                near.delete(id);
            }
        if (gone.length)
            p.out.push(["er", gone]);
        if (n) {
            b.varint(n);
            void at;
            const o = body.done();
            const f = new Uint8Array(b.n + o.length);
            f.set(b.done());
            f.set(o, b.n);
            p.conn.bin(f);
        }
    }
}
const N0 = (v) => (v > 32767 ? v - 65536 : v), FULL1 = [[0, 0, 0, 1, 1, 1]], r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 10000) / 10000;
const LAZY = Uint8Array.from(BLOCKS, (b) => (b.shape === "crop" || ["farmland", "grass", "sugar_cane", "cactus", "berry_bush", "ice", "snow_layer"].includes(b.name) || SAPS.has(b.id) || LEAVES.has(b.id) ? 0 : 1));
export { RIDER, ITEMS, ENCHANTS, RECIPES, take, sees, Reader, GRID };
