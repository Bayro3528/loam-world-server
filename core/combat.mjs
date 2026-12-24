// Made from src/loam/core/combat.ts by scripts/loam/sync-core.mjs. Change that file, not this one.
/** Damage rules in the style of Java Edition 1.9: swings recharge, shields block, armour wears. Pure functions, used by the server only. */
import { bdef } from "./blocks.mjs";
import { ench, idef } from "./items.mjs";
/** Ticks for a full recharge of the held item. */
export const recharge = (s) => 20 / (s ? idef(s.i).speed : 4);
/** 0..1 strength of a swing `t` ticks after the last one. */
export const strength = (t, s) => Math.max(0, Math.min(1, (t + 0.5) / recharge(s)));
export function hitDamage(s, charge, o) {
    const base = (s ? idef(s.i).dmg : 1) + o.strong * 3, sh = ench(s, "sharpness"), extra = (sh ? 0.5 + sh * 0.5 : 0) + (o.foe === "undead" ? ench(s, "grave_bane") * 2.5 : 0) + (o.foe === "bug" ? ench(s, "bug_bane") * 2.5 : 0);
    return base * (0.2 + charge * charge * 0.8) * (o.crit ? 1.5 : 1) + extra * charge;
}
/** What armour lets through. */
export function afterArmour(dmg, points, tough) { const cut = Math.max(points * 0.2, Math.min(20, points - dmg / (2 + tough / 4))); return dmg * (1 - Math.min(20, cut) / 25); }
export function guardFactor(armour, c) {
    if (c === "void" || c === "starve")
        return 0;
    let f = 0;
    for (const a of armour) {
        f += ench(a, "protection");
        if (c === "fire" || c === "lava")
            f += ench(a, "fire_guard") * 2;
        if (c === "fall")
            f += ench(a, "soft_landing") * 3;
        if (c === "blast")
            f += ench(a, "blast_guard") * 2;
        if (c === "arrow")
            f += ench(a, "arrow_guard") * 2;
    }
    return Math.min(20, f);
}
export const armourOf = (a) => a.reduce((n, s) => n + (s ? idef(s.i).armour : 0), 0), toughOf = (a) => a.reduce((n, s) => n + (s ? idef(s.i).tough : 0), 0);
export const ignoresArmour = (c) => ["fall", "drown", "starve", "void", "magic", "suffocate", "fire"].includes(c);
/** Chance that a tool loses a use. */
export const wears = (s, armour, r) => { const u = ench(s, "unbreaking"); return !u || (armour ? r < 0.6 + 0.4 / (u + 1) : r < 1 / (u + 1)); };
export const canHarvest = (b, s) => { if (!b.need)
    return true; const d = s && idef(s.i); return !!d && d.tool === b.tool && d.tier >= b.tier; };
/** Ticks needed to break a block. 0 means at once. */
export function breakTicks(v, s, o) {
    const b = bdef(v);
    if (o.creative)
        return 0;
    if (b.hard < 0)
        return Infinity;
    if (b.hard === 0)
        return 0;
    const d = s && idef(s.i);
    let sp = d && d.tool && (d.tool === b.tool || (d.tool === "sword" && (b.mat === "leaf" || b.name === "melon"))) ? d.mine : 1;
    if (sp > 1 && ench(s, "efficiency"))
        sp += ench(s, "efficiency") ** 2 + 1;
    if (o.water)
        sp /= 5;
    if (o.air)
        sp /= 5;
    const per = sp / b.hard / (canHarvest(b, s) ? 30 : 100);
    return per >= 1 ? 0 : Math.ceil(1 / per);
}
/** Bow draw, 0..1 after `t` ticks. */
export const draw = (t) => { const f = t / 20; return Math.min(1, (f * f + f * 2) / 3); };
export const fallDamage = (d, leap = 0) => Math.max(0, Math.ceil(d - 3 - leap));
