// Made from src/loam/core/bots.ts by scripts/loam/sync-core.mjs. Change that file, not this one.
/** Computer opponents for offline practice. They use the same body, reach, cooldowns and damage rules as people, and are always labelled as computers. */
import { bdef } from "./blocks.mjs";
import { I, idef } from "./items.mjs";
import { angleTo, route, sees } from "./mobs.mjs";
import { lookDir, stepPlayer } from "./physics.mjs";
import { draw, strength } from "./combat.mjs";
import { OFF, count } from "./inv.mjs";
export const SKILLS = ["Easy", "Normal", "Hard", "Expert"];
const TURN = [0.1, 0.19, 0.34, 0.6], REACH = [2.3, 2.65, 2.85, 2.98], CHARGE = [0.55, 0.8, 0.92, 0.96], WOBBLE = [0.3, 0.16, 0.08, 0.035];
export const BOT_NAMES = ["Bramble", "Tansy", "Moss", "Juniper", "Sorrel", "Wren", "Thistle", "Alder", "Clover", "Rowan", "Hazel", "Fern", "Basil", "Marlow", "Quill", "Saffron", "Teasel", "Burdock", "Nettle", "Yarrow"];
export function addBot(sim, name, skill) { const p = sim.join("bot:" + name, name, null, null, "builder"); p.ai = { skill, foe: 0, look: 0, strafe: 1, until: 0, tap: 0, path: [], pathAt: 0, wantCrit: false, hold: 0, rest: 0, jx: 0, jy: 0, stuck: 0 }; return p; }
const wrap = (a) => { while (a > Math.PI)
    a -= Math.PI * 2; while (a < -Math.PI)
    a += Math.PI * 2; return a; };
const find = (p, f) => p.inv.slice(0, 9).findIndex((s) => !!s && f(s));
export function tickBot(sim, p) {
    const a = p.ai, e = p.e, mv = p.mv, d = sim.dims[e.dim], k = a.skill, t0 = sim.time;
    if (p.dead)
        return;
    let foe = sim.ents.get(a.foe);
    const ok = (q) => q !== p && q.e.dim === e.dim && !q.dead && q.mode === 0 && sim.canHurt(p, q);
    const fp = foe && sim.players.get(foe.id);
    if (!fp || !ok(fp) || (t0 + e.id) % 40 === 0) {
        let b = 1e9;
        foe = undefined;
        for (const q of sim.players.values())
            if (ok(q)) {
                const l = Math.hypot(q.e.x - e.x, q.e.z - e.z) + Math.abs(q.e.y - e.y) * 2 - (p.lastHurtBy === q.e.id && t0 - p.lastHurtAt < 100 ? 6 : 0);
                if (l < b) {
                    b = l;
                    foe = q.e;
                }
            }
        a.foe = foe?.id ?? 0;
    }
    const i = { f: 0, s: 0, jump: false, sneak: false, sprint: false, slow: !!p.use, speed: p.fxs.speed ? 1.2 : 1, leap: 0, sea: 0 };
    const pick = (s) => { if (s >= 0 && s !== p.sel) {
        p.sel = s;
        p.swingAt = t0;
        p.use = null;
        sim.equip(p);
    } };
    if (foe && !p.frozen) {
        const q = sim.players.get(foe.id), dx = foe.x - e.x, dz = foe.z - e.z, dy = foe.y - e.y, h = Math.hypot(dx, dz), gap = Math.hypot(Math.max(0, h - 0.3), Math.max(0, Math.abs(dy) - 1)), see = sees(d, e, foe);
        if (t0 % 7 === 0) {
            a.jx = (sim.rnd() - 0.5) * 2 * WOBBLE[k];
            a.jy = (sim.rnd() - 0.5) * WOBBLE[k];
        }
        if (t0 >= a.until) {
            a.until = t0 + 8 + Math.floor(sim.rnd() * 26);
            a.strafe = sim.rnd() < 0.5 ? -1 : 1;
            if (k < 2 && sim.rnd() < 0.4)
                a.strafe = 0;
            a.wantCrit = k > 0 && sim.rnd() < [0, 0.2, 0.5, 0.65][k];
        }
        const weapon = find(p, (s) => idef(s.i).tool === "sword"), axe = find(p, (s) => idef(s.i).tool === "axe"), bow = find(p, (s) => s.i === I.bow), heal = find(p, (s) => s.i === I.golden_apple || s.i === I.sunburst_apple || s.i === I.healing_brew);
        const guarding = sim.blocking(q), charge = strength(t0 - p.swingAt, p.inv[p.sel]);
        // Aim: straight at the target, or up and ahead of it for arrows.
        const shooting = p.use?.item.i === I.bow;
        let ty = foe.y + 1.1, tx = foe.x, tz = foe.z;
        if (shooting) {
            const v = draw(t0 - p.use.t + 1) * 3 || 1, time = h / (v * 0.92);
            tx += foe.vx * time * (k / 3);
            tz += foe.vz * time * (k / 3);
            ty = foe.y + 1 + 0.025 * time * time;
        }
        let yaw = angleTo(tx - e.x, tz - e.z) + a.jx, pitch = -Math.atan2(ty - e.y - 1.62, Math.hypot(tx - e.x, tz - e.z)) + a.jy;
        let onPath = false;
        if ((!see || Math.abs(dy) > 1.3) && h > 1.5) {
            if (t0 >= a.pathAt) {
                a.pathAt = t0 + 15;
                a.path = route(d, Math.floor(e.x), Math.floor(e.y + 0.3), Math.floor(e.z), Math.floor(foe.x), Math.floor(foe.y + 0.3), Math.floor(foe.z), 2, 400);
            }
            while (a.path[0] && Math.hypot(a.path[0][0] + 0.5 - e.x, a.path[0][2] + 0.5 - e.z) < 0.5)
                a.path.shift();
            const n = a.path[0];
            if (n) {
                yaw = angleTo(n[0] + 0.5 - e.x, n[2] + 0.5 - e.z);
                pitch = 0;
                onPath = true;
                if (n[1] > e.y + 0.6)
                    i.jump = e.ground;
            }
        }
        else
            a.path = [];
        const turn = wrap(yaw - e.yaw), lim = TURN[k] * (onPath ? 1.6 : 1);
        e.yaw = mv.yaw = e.yaw + Math.max(-lim, Math.min(lim, turn));
        e.head = e.yaw;
        e.pitch = mv.pitch = e.pitch + Math.max(-lim, Math.min(lim, pitch - e.pitch));
        const hurtBad = e.hp < [5, 7, 9, 10][k] && p.gold <= 0 && heal >= 0;
        if (p.use && p.use.hand !== OFF && !shooting) {
            i.f = h < 6 ? -1 : 0;
            i.s = a.strafe;
        } // eating: back away
        else if (hurtBad && t0 > a.rest && (gap > 3 || e.hp < 6)) {
            pick(heal);
            sim.useItem(p, p.sel);
            a.rest = t0 + 120;
        }
        else if (shooting) {
            i.s = a.strafe;
            if (!see || gap < 4)
                p.use = null;
            else if (t0 - p.use.t >= [30, 25, 21, 20][k] && Math.abs(wrap(yaw - e.yaw)) < 0.12) {
                const u = p.use;
                p.use = null;
                sim.shoot(p, u.item, draw(t0 - u.t + 1), u.hand, lookDir(e.yaw, e.pitch));
                a.rest = t0 + 20;
            }
        }
        else if (bow >= 0 && see && gap > [8, 9, 9, 8][k] && count(p, I.arrow) > 0 && t0 > a.hold && sim.rnd() < 0.08) {
            pick(bow);
            sim.useItem(p, p.sel);
            a.hold = t0 + 60;
        }
        else {
            if (p.use && p.use.hand === OFF && (charge > 0.93 || gap > 5))
                p.use = null;
            const want = guarding && axe >= 0 && k > 0 ? axe : weapon >= 0 ? weapon : axe;
            if (!p.use)
                pick(want);
            const reach = REACH[k], aimed = Math.abs(turn) < 0.35;
            i.f = onPath ? 1 : gap > reach - 0.35 ? 1 : gap < 1.6 && charge < 0.8 ? -1 : 0;
            if (a.tap > 0) {
                a.tap--;
                i.f = 0;
            }
            if (gap < 5 && !onPath)
                i.s = a.strafe * (k > 0 ? 1 : 0.5);
            i.sprint = i.f > 0 && (gap > 3.4 || (!a.wantCrit && k > 0));
            if (!p.use && see && gap < reach + 0.6 && aimed) {
                if (a.wantCrit && e.ground && charge > 0.55 && gap < reach + 0.3) {
                    i.jump = true;
                    i.sprint = false;
                }
                const falling = !e.ground && e.fall > 0;
                if (gap < reach && charge > CHARGE[k] && (!a.wantCrit || falling || (e.ground && charge >= 1 && sim.rnd() < 0.08))) {
                    mv.sprint = i.sprint && !a.wantCrit;
                    sim.attack(p, foe);
                    a.tap = k > 1 ? 2 : 0;
                    a.until = Math.min(a.until, t0 + 4);
                    if (guarding && k < 2)
                        a.rest = t0 + 10;
                }
            }
            if (!p.use && p.inv[OFF]?.i === I.shield && k > 0 && gap < 4.2 && charge < 0.5 && strength(t0 - q.swingAt, q.inv[q.sel]) > 0.75 && sim.rnd() < [0, 0.05, 0.18, 0.35][k])
                sim.useItem(p, OFF);
        }
        if ((mv.hitX || mv.hitZ) && e.ground && i.f) {
            i.jump = true;
            if (++a.stuck > 30) {
                a.strafe *= -1;
                a.stuck = 0;
            }
        }
        // Never walk off an edge.
        const wx = -Math.sin(e.yaw) * i.f + Math.cos(e.yaw) * i.s, wz = Math.cos(e.yaw) * i.f + Math.sin(e.yaw) * i.s, l = Math.hypot(wx, wz);
        if (l > 0 && e.ground) {
            const X = Math.floor(e.x + (wx / l) * 1.3), Z = Math.floor(e.z + (wz / l) * 1.3);
            let safe = false;
            for (let y = 0; y < 5 && !safe; y++) {
                const b = bdef(d.get(X, Math.floor(e.y) - y, Z));
                if (b.name === "lava")
                    break;
                safe = b.solid || b.name === "water";
            }
            if (!safe) {
                i.f = -i.f * 0.4;
                i.s = -i.s;
                a.strafe *= -1;
                i.jump = false;
            }
        }
    }
    else if (p.use)
        p.use = null;
    if (mv.water)
        i.jump = true;
    const y = e.y;
    stepPlayer(d.get, mv, i);
    e.vx = mv.x - e.x;
    e.vz = mv.z - e.z;
    e.vy = mv.y - y;
    e.x = mv.x;
    e.y = mv.y;
    e.z = mv.z;
    sim.ground(p, d, e.y - y);
    mv.ground = e.ground;
}
