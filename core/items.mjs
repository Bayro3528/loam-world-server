// Made from src/loam/core/items.ts by scripts/loam/sync-core.mjs. Change that file, not this one.
/** Every item, weapon numbers (Java 1.9 style: damage, swings per second), food, armour and enchantments. */
import { BLOCKS, B, WOODS } from "./blocks.mjs";
export const ITEMS = [];
const names = new Map();
const title = (s) => s.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
const make = (id, name, o) => {
    const d = { id, name, label: title(name), max: 64, block: -1, cat: "materials", icon: name, dmg: 1, speed: 4, dur: 0, tool: "", tier: 0, mine: 1, ench: 0, armour: 0, tough: 0, part: -1, food: 0, sat: 0, always: false, eat: "", burn: 0, mat: "", use: "", ...o };
    ITEMS[id] = d;
    names.set(name, d);
    return d;
};
for (const b of BLOCKS)
    if (b.id)
        make(b.id, b.name, { label: b.label, block: b.id, cat: b.hidden ? "" : b.cat, burn: b.burn, max: b.name === "bed" ? 1 : 64 });
let next = 1024;
const item = (name, o = {}) => make(next++, name, o);
for (const n of ["stick", "coal", "charcoal", "iron_ingot", "gold_ingot", "gold_nugget", "diamond", "emerald", "lapis", "spark_dust", "quartz", "flint", "clay_ball", "brick", "cinder_brick", "glow_dust", "leather", "feather", "string", "bone", "bone_meal", "gunpowder", "slime_goo", "paper", "book", "wheat", "sugar", "egg", "snowball", "arrow", "bowl", "ember_rod", "ember_powder", "blink_pearl", "heartseed", "rabbit_foot"])
    item(n, { max: n === "egg" || n === "snowball" || n === "blink_pearl" ? 16 : 64, burn: n === "stick" ? 100 : n.endsWith("coal") ? 1600 : n === "ember_rod" ? 2400 : 0, ench: n === "book" ? 1 : 0, cat: ["arrow"].includes(n) ? "combat" : ["snowball", "egg", "blink_pearl"].includes(n) ? "tools" : "materials" });
export const DYES = { white: "bone_meal", orange: "orange_dye", magenta: "magenta_dye", light_blue: "light_blue_dye", yellow: "yellow_dye", lime: "lime_dye", pink: "pink_dye", gray: "gray_dye", silver: "silver_dye", cyan: "cyan_dye", purple: "purple_dye", blue: "lapis", brown: "brown_dye", green: "green_dye", red: "red_dye", black: "black_dye" };
for (const [c, d] of Object.entries(DYES))
    if (d.endsWith("_dye"))
        item(c + "_dye");
// Tools: [level, uses, mining speed, enchantability, sword damage, axe damage, axe speed, hoe speed]
export const TIERS = {
    wooden: [0, 59, 2, 15, 4, 7, 0.8, 1], stone: [1, 131, 4, 5, 5, 9, 0.8, 2], iron: [2, 250, 6, 14, 6, 9, 0.9, 3], golden: [0, 32, 12, 22, 4, 7, 1, 1], diamond: [3, 1561, 8, 10, 7, 9, 1, 4],
};
export const TIER_MAT = { wooden: "", stone: "cobblestone", iron: "iron_ingot", golden: "gold_ingot", diamond: "diamond" };
for (const [t, [lv, dur, sp, en, sd, ad, as, hs]] of Object.entries(TIERS)) {
    const o = { max: 1, dur, ench: en, tier: lv, mat: t, burn: t === "wooden" ? 200 : 0 };
    item(t + "_sword", { ...o, tool: "sword", cat: "combat", dmg: sd, speed: 1.6, mine: 1.5 });
    item(t + "_pickaxe", { ...o, tool: "pickaxe", cat: "tools", dmg: sd - 2, speed: 1.2, mine: sp });
    item(t + "_axe", { ...o, tool: "axe", cat: "combat", dmg: ad, speed: as, mine: sp });
    item(t + "_shovel", { ...o, tool: "shovel", cat: "tools", dmg: sd - 1.5, speed: 1, mine: sp });
    item(t + "_hoe", { ...o, tool: "hoe", cat: "tools", dmg: 1, speed: hs, mine: sp });
}
item("bow", { max: 1, dur: 384, ench: 1, cat: "combat", use: "bow", burn: 300 });
item("shield", { max: 1, dur: 336, ench: 1, cat: "combat", use: "shield" });
item("shears", { max: 1, dur: 238, tool: "shears", mine: 5, cat: "tools" });
item("flint_and_steel", { max: 1, dur: 64, cat: "tools" });
item("fishing_rod", { max: 1, dur: 64, ench: 1, cat: "tools" });
item("bucket", { max: 16, cat: "tools" });
item("water_bucket", { max: 1, cat: "tools" });
item("lava_bucket", { max: 1, cat: "tools", burn: 20000 });
item("milk_bucket", { max: 1, cat: "food", use: "drink", always: true, eat: "cure" });
item("boat", { max: 1, cat: "tools", burn: 400 });
item("name_tag", { cat: "tools" });
item("compass", { cat: "tools" });
item("clock", { cat: "tools" });
export const ARMOUR = {
    leather: [[1, 3, 2, 1], 5, 15, 0], golden: [[2, 5, 3, 1], 7, 25, 0], chain: [[2, 5, 4, 1], 15, 12, 0], iron: [[2, 6, 5, 2], 15, 9, 0], diamond: [[3, 8, 6, 3], 33, 10, 2],
};
export const PARTS = ["helmet", "chestplate", "leggings", "boots"];
for (const [m, [pts, mul, en, to]] of Object.entries(ARMOUR))
    PARTS.forEach((p, k) => item(m + "_" + p, { max: 1, dur: [11, 16, 15, 13][k] * mul, ench: en, armour: pts[k], tough: to, part: k, cat: "combat", mat: m }));
item("wings", { max: 1, dur: 432, part: 1, cat: "tools", ench: 0 });
const food = (n, f, s, o = {}) => item(n, { food: f, sat: s, use: "eat", cat: "food", ...o });
food("apple", 4, 2.4);
food("bread", 5, 6);
food("cookie", 2, 0.4);
food("melon_slice", 2, 1.2);
food("pumpkin_pie", 8, 4.8);
food("carrot", 3, 3.6);
food("potato", 1, 0.6);
food("baked_potato", 5, 6);
food("beetroot", 1, 1.2);
food("berries", 2, 1.2);
food("raw_beef", 3, 1.8);
food("steak", 8, 12.8);
food("raw_pork", 3, 1.8);
food("cooked_pork", 8, 12.8);
food("raw_mutton", 2, 1.2);
food("cooked_mutton", 6, 9.6);
food("raw_drumstick", 2, 1.2, { eat: "queasy" });
food("cooked_drumstick", 6, 7.2);
food("raw_fish", 2, 0.4);
food("cooked_fish", 5, 6);
food("spoiled_meat", 4, 0.8, { eat: "rotten" });
food("spider_eye", 2, 3.2, { eat: "poison" });
food("mushroom_stew", 6, 7.2, { max: 1 });
food("beet_soup", 6, 7.2, { max: 1 });
food("golden_carrot", 6, 14.4);
food("golden_apple", 4, 9.6, { always: true, eat: "gold" });
food("sunburst_apple", 4, 9.6, { always: true, eat: "sun" });
item("wheat_seeds", { cat: "nature" });
item("beet_seeds", { cat: "nature" });
for (const c of ["speed", "strength", "healing", "fire_ward", "leaping", "night_eye", "water_lungs"])
    item(c + "_brew", { max: 1, cat: "food", use: "drink", always: true, eat: "brew:" + c, label: title(c) + " Brew" });
item("glass_flask", {});
item("whistle", { max: 1, cat: "tools" });
export const MOBS_WITH_EGGS = ["woolly", "moobull", "snorf", "clucket", "hopkin", "fennick", "shambler", "rattlebow", "skitter", "fizzwick", "blinkling", "ooze", "emberling", "ashwalker", "gloomfin"];
for (const m of MOBS_WITH_EGGS)
    item(m + "_egg", { label: title(m) + " Hatcher", cat: "creatures", icon: "egg_" + m });
item("ember_crown", { max: 1, cat: "materials", label: "Ember Crown" });
export const I = Object.fromEntries([...names].map(([n, d]) => [n, d.id]));
export const idef = (id) => ITEMS[id] ?? ITEMS[1];
export const itemByName = (n) => names.get(n);
export const st = (name, n = 1) => { const d = names.get(name); if (!d)
    throw new Error("No item " + name); return { i: d.id, n }; };
/** Placing these puts down a differently named block. */
export const PLACES = { wheat_seeds: "wheat", beet_seeds: "beetroots", carrot: "carrots", potato: "potatoes", berries: "berry_bush", spark_dust: "" };
export const same = (a, b) => !!a && !!b && a.i === b.i && (a.d ?? 0) === (b.d ?? 0) && (a.nm ?? "") === (b.nm ?? "") && JSON.stringify(a.e ?? 0) === JSON.stringify(b.e ?? 0);
export const maxOf = (s) => idef(s.i).max;
/** Checks a stack that came from a save file or another computer. */
export function cleanStack(x) {
    if (!x || typeof x !== "object")
        return null;
    const o = x, d = ITEMS[Number(o.i)];
    if (!d)
        return null;
    const n = Math.floor(Number(o.n));
    if (!(n > 0))
        return null;
    const s = { i: d.id, n: Math.min(n, d.max) };
    if (d.dur && Number(o.d) > 0)
        s.d = Math.min(d.dur, Math.floor(Number(o.d)));
    if (o.e && typeof o.e === "object") {
        const e = {};
        for (const [k, v] of Object.entries(o.e))
            if (ENCHANTS[k])
                e[k] = Math.max(1, Math.min(ENCHANTS[k].max, Math.floor(Number(v)) || 1));
        if (Object.keys(e).length)
            s.e = e;
    }
    if (typeof o.nm === "string" && o.nm)
        s.nm = o.nm.slice(0, 24);
    if (Number(o.w) > 0)
        s.w = Math.min(40, Math.floor(Number(o.w)));
    return s;
}
const lin = (a, b) => (l) => a + b * (l - 1);
export const ENCHANTS = {
    protection: { label: "Protection", max: 4, weight: 10, kind: "armour", min: lin(1, 11), span: 20, group: "prot" },
    fire_guard: { label: "Fire Guard", max: 4, weight: 5, kind: "armour", min: lin(10, 8), span: 12, group: "prot" },
    soft_landing: { label: "Soft Landing", max: 4, weight: 5, kind: "feet", min: lin(5, 6), span: 10 },
    blast_guard: { label: "Blast Guard", max: 4, weight: 2, kind: "armour", min: lin(5, 8), span: 12, group: "prot" },
    arrow_guard: { label: "Arrow Guard", max: 4, weight: 5, kind: "armour", min: lin(3, 6), span: 15, group: "prot" },
    deep_breath: { label: "Deep Breath", max: 3, weight: 2, kind: "head", min: lin(10, 10), span: 30 },
    water_hands: { label: "Water Hands", max: 1, weight: 2, kind: "head", min: lin(1, 0), span: 40 },
    prickles: { label: "Prickles", max: 3, weight: 1, kind: "chest", min: lin(10, 20), span: 50 },
    sea_legs: { label: "Sea Legs", max: 3, weight: 2, kind: "feet", min: lin(10, 10), span: 15 },
    sharpness: { label: "Sharpness", max: 5, weight: 10, kind: "sword", min: lin(1, 11), span: 20, group: "dmg", also: ["axe"] },
    grave_bane: { label: "Grave Bane", max: 5, weight: 5, kind: "sword", min: lin(5, 8), span: 20, group: "dmg", also: ["axe"] },
    bug_bane: { label: "Bug Bane", max: 5, weight: 5, kind: "sword", min: lin(5, 8), span: 20, group: "dmg", also: ["axe"] },
    knockback: { label: "Knockback", max: 2, weight: 5, kind: "sword", min: lin(5, 20), span: 50 },
    fire_edge: { label: "Fire Edge", max: 2, weight: 2, kind: "sword", min: lin(10, 20), span: 50 },
    looting: { label: "Looting", max: 3, weight: 2, kind: "sword", min: lin(15, 9), span: 50 },
    efficiency: { label: "Efficiency", max: 5, weight: 10, kind: "tool", min: lin(1, 10), span: 50 },
    soft_touch: { label: "Soft Touch", max: 1, weight: 1, kind: "tool", min: lin(15, 0), span: 50, group: "yield" },
    unbreaking: { label: "Unbreaking", max: 3, weight: 5, kind: "any", min: lin(5, 8), span: 50 },
    fortune: { label: "Fortune", max: 3, weight: 2, kind: "tool", min: lin(15, 9), span: 50, group: "yield" },
    power: { label: "Power", max: 5, weight: 10, kind: "bow", min: lin(1, 10), span: 15 },
    punch: { label: "Punch", max: 2, weight: 2, kind: "bow", min: lin(12, 20), span: 25 },
    flame: { label: "Flame", max: 1, weight: 2, kind: "bow", min: lin(20, 0), span: 30 },
    endless: { label: "Endless Quiver", max: 1, weight: 1, kind: "bow", min: lin(20, 0), span: 30, group: "mend" },
    mending: { label: "Mending", max: 1, weight: 2, kind: "any", min: lin(25, 25), span: 50, group: "mend", treasure: true },
    lure: { label: "Lure", max: 3, weight: 2, kind: "rod", min: lin(15, 9), span: 50 },
};
export const ench = (s, k) => s?.e?.[k] ?? 0;
export function canEnchant(d, k, book = true) {
    if (book && d.name === "book")
        return true;
    const e = ENCHANTS[k];
    if (!e || !d.dur)
        return false;
    switch (e.kind) {
        case "any": return true;
        case "armour": return d.armour > 0;
        case "head": return d.part === 0 && d.armour > 0;
        case "chest": return d.part === 1 && d.armour > 0;
        case "feet": return d.part === 3;
        case "sword": return d.tool === "sword" || !!e.also?.includes(d.tool);
        case "tool": return ["pickaxe", "axe", "shovel", "shears"].includes(d.tool);
        case "bow": return d.name === "bow";
        case "rod": return d.name === "fishing_rod";
    }
}
const clash = (a, b) => a === b || (!!ENCHANTS[a].group && ENCHANTS[a].group === ENCHANTS[b].group);
/** The three offers of a rune table with `shelves` bookshelves around it. */
export function enchantOffers(rng, shelves) {
    const b = Math.min(15, shelves), base = rng.range(1, 8) + (b >> 1) + rng.range(0, b);
    return [Math.max(1, Math.floor(base / 3)), Math.floor((base * 2) / 3) + 1, Math.max(base, b * 2)];
}
export function rollEnchants(rng, s, level, treasure = false) {
    const d = idef(s.i), en = d.ench || 1;
    let lv = level + 1 + rng.int((en >> 2) + 1) + rng.int((en >> 2) + 1);
    lv = Math.max(1, Math.round(lv * (1 + (rng.next() + rng.next() - 1) * 0.15)));
    const options = () => { const r = []; for (const k of Object.keys(ENCHANTS)) {
        const e = ENCHANTS[k];
        if ((e.treasure && !treasure) || !canEnchant(d, k))
            continue;
        for (let l = e.max; l > 0; l--)
            if (lv >= e.min(l) && lv <= e.min(l) + e.span) {
                r.push([k, l]);
                break;
            }
    } return r; };
    const out = {};
    let pool = options();
    const take = () => { let w = 0; for (const [k] of pool)
        w += ENCHANTS[k].weight; let t = rng.next() * w; for (const [k, l] of pool) {
        t -= ENCHANTS[k].weight;
        if (t <= 0) {
            out[k] = l;
            return;
        }
    } };
    if (!pool.length) {
        const all = Object.keys(ENCHANTS).filter((k) => canEnchant(d, k) && !ENCHANTS[k].treasure);
        if (all.length)
            out[rng.pick(all)] = 1;
        return out;
    }
    take();
    while (rng.int(50) <= lv) {
        pool = pool.filter(([k]) => !Object.keys(out).some((o) => clash(o, k)));
        if (!pool.length)
            break;
        take();
        lv = lv >> 1;
    }
    return out;
}
/** Combining two items (or an item and an enchanted book) on an anvil. */
export function anvil(a, b, name) {
    if (!a)
        return null;
    const d = idef(a.i), out = { ...a, e: a.e ? { ...a.e } : undefined };
    let cost = 0, use = 0;
    if (b) {
        const bd = idef(b.i), book = bd.name === "book" && !!b.e;
        const mat = d.dur && (d.name === "shield" ? bd.name.endsWith("_planks") : d.mat === "wooden" ? bd.name.endsWith("_planks") : bd.name === (TIER_MAT[d.mat] || (d.mat === "leather" ? "leather" : d.mat === "chain" ? "iron_ingot" : d.name === "wings" ? "leather" : "?")));
        if (mat && a.d) {
            let left = a.d;
            while (left > 0 && use < b.n && use < 4) {
                left -= Math.ceil(d.dur / 4);
                use++;
                cost++;
            }
            out.d = Math.max(0, left) || undefined;
        }
        else if (book || (b.i === a.i && (d.dur || d.name === "book"))) {
            if (!book && d.dur) {
                const left = d.dur - (a.d ?? 0) + (d.dur - (b.d ?? 0)) + Math.floor(d.dur * 0.12);
                out.d = Math.max(0, d.dur - left) || undefined;
                cost += 2;
            }
            let good = !b.e;
            for (const [k, l] of Object.entries(b.e ?? {})) {
                if (!canEnchant(d, k))
                    continue;
                if (Object.keys(out.e ?? {}).some((o) => o !== k && clash(o, k))) {
                    cost++;
                    continue;
                }
                const cur = out.e?.[k] ?? 0, nl = Math.min(ENCHANTS[k].max, cur === l ? l + 1 : Math.max(cur, l));
                (out.e ??= {})[k] = nl;
                cost += nl * (ENCHANTS[k].weight >= 10 ? 1 : ENCHANTS[k].weight >= 5 ? 2 : 4) * (book ? 0.5 : 1);
                good = true;
            }
            if (!good)
                return null;
            use = 1;
        }
        else
            return null;
    }
    const nm = name.trim().slice(0, 24);
    if (nm !== (a.nm ?? "")) {
        cost += 1;
        out.nm = nm || undefined;
    }
    if (!cost)
        return null;
    const w = Math.max(a.w ?? 0, b?.w ?? 0);
    cost += w;
    if (b)
        out.w = Math.min(31, w * 2 + 1);
    for (const k of Object.keys(out))
        if (out[k] === undefined)
            delete out[k];
    return { out, cost: Math.max(1, Math.ceil(cost)), use };
}
/** Total experience needed to reach a level, and to finish the current one. */
export const xpFor = (l) => (l >= 30 ? 112 + (l - 30) * 9 : l >= 15 ? 37 + (l - 15) * 5 : 7 + l * 2);
export { B, WOODS };
