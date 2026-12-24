// Made from src/loam/core/mobs.ts by scripts/loam/sync-core.mjs. Change that file, not this one.
/** How creatures think and move. */
import { B, BLOCKS, DIRX, DIRZ, LAVA, SEA, SOLID, WATER, bdef, bv } from "./blocks.mjs";
import { ANGRY, BABY, FIRE, MOBS, SIT } from "./ents.mjs";
import { blocked, move, raycast, wetness } from "./physics.mjs";
import { I } from "./items.mjs";
export function newMob(type, r) {
    return { type, s: MOBS[type], target: 0, path: [], pathAt: 0, goalX: 0, goalY: 0, goalZ: 0, think: Math.floor(r() * 40), cool: 0, love: 0, baby: 0, owner: "", sit: false, fuse: 0, wool: true, size: 4, angry: 0, seen: 0, keep: !MOBS[type].hostile, phase: 0, egg: 6000 + Math.floor(r() * 6000), strafe: 0, jumpy: 0 };
}
const walk = (d, x, y, z, tall, burn) => {
    const free = (Y) => { const v = d.get(x, Y, z), b = BLOCKS[v >> 4]; return !SOLID[v >> 4] || (b.shape === "layer") || (b.shape === "door" && (v & 4) > 0) || (b.shape === "gate" && (v & 4) > 0); };
    const top = (Y) => { const v = d.get(x, Y, z); return SOLID[v >> 4] && bdef(v).shape !== "door" && bdef(v).shape !== "fence" && bdef(v).shape !== "gate" && bdef(v).shape !== "cactus"; };
    if (v0(d, x, y, z) === LAVA || (v0(d, x, y - 1, z) === LAVA && !burn))
        return -1;
    for (const dy of [0, 1, -1, -2, -3]) {
        const Y = y + dy;
        if (dy > 0 && !free(y + tall))
            continue;
        if (dy < 0 && !free(y))
            return -1;
        if ((top(Y - 1) || v0(d, x, Y - 1, z) === WATER) && free(Y) && (tall < 2 || free(Y + 1)) && v0(d, x, Y, z) !== LAVA)
            return Y;
    }
    return -1;
};
const v0 = (d, x, y, z) => d.get(x, y, z) >> 4;
/** Short-range route finding. Returns waypoints, or an empty list. */
export function route(d, x, y, z, tx, ty, tz, tall, limit = 220, burn = false) {
    const key = (a, b, c) => ((a - x + 64) << 16) | ((b - y + 64) << 8) | (c - z + 64), open = [[0, x, y, z, 0]], g = new Map([[key(x, y, z), 0]]), from = new Map();
    const H = (a, b, c) => Math.abs(a - tx) + Math.abs(c - tz) + Math.abs(b - ty) * 0.6;
    let best = [x, y, z], bh = H(x, y, z), n = 0;
    while (open.length && n++ < limit) {
        let m = 0;
        for (let i = 1; i < open.length; i++)
            if (open[i][0] < open[m][0])
                m = i;
        const [, a, b, c, gc] = open[m];
        open[m] = open[open.length - 1];
        open.pop();
        const h = H(a, b, c);
        if (h < bh) {
            bh = h;
            best = [a, b, c];
        }
        if (h < 1.2)
            break;
        if (gc > (g.get(key(a, b, c)) ?? 1e9))
            continue;
        for (let k = 0; k < 8; k++) {
            const dx = k < 4 ? DIRX[k] : k === 4 || k === 5 ? 1 : -1, dz = k < 4 ? DIRZ[k] : k === 4 || k === 6 ? 1 : -1, X = a + dx, Z = c + dz;
            if (Math.abs(X - x) > 50 || Math.abs(Z - z) > 50)
                continue;
            const Y = walk(d, X, b, Z, tall, burn);
            if (Y < 0 || Math.abs(Y - y) > 50)
                continue;
            if (k > 3 && (Y !== b || SOLID[v0(d, a + dx, b, c)] || SOLID[v0(d, a, b, c + dz)] || SOLID[v0(d, a + dx, b + 1, c)] || SOLID[v0(d, a, b + 1, c + dz)]))
                continue;
            const ng = gc + (k < 4 ? 1 : 1.41) + (Y > b ? 0.6 : 0) + (v0(d, X, Y, Z) === WATER || v0(d, X, Y - 1, Z) === WATER ? 3 : 0), q = key(X, Y, Z);
            if (ng >= (g.get(q) ?? 1e9))
                continue;
            g.set(q, ng);
            from.set(q, [a, b, c]);
            open.push([ng + H(X, Y, Z), X, Y, Z, ng]);
        }
    }
    const out = [];
    let c = best;
    while (c && (c[0] !== x || c[1] !== y || c[2] !== z) && out.length < 60) {
        out.push(c);
        c = from.get(key(c[0], c[1], c[2]));
    }
    return out.reverse();
}
export const angleTo = (dx, dz) => Math.atan2(-dx, dz);
const near = (a, b) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);
export const sees = (d, a, b) => { const ay = a.y + a.h * 0.85, by = b.y + b.h * 0.85, dx = b.x - a.x, dy = by - ay, dz = b.z - a.z, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; return !raycast(d.get, a.x, ay, a.z, dx / l, dy / l, dz / l, l, "solid"); };
export function tickMob(sim, e) {
    const m = e.m, s = m.s, d = sim.dims[e.dim], rnd = sim.rnd;
    e.age++;
    if (e.hurt > 0)
        e.hurt--;
    if (m.cool > 0)
        m.cool--;
    if (m.love > 0)
        m.love--;
    if (m.angry > 0)
        m.angry--;
    if (m.baby > 0 && --m.baby === 0) {
        sim.sizeMob(e);
        sim.meta(e, { baby: 0 });
    }
    const water = wetness(d.get, e, WATER, 0.7), lava = wetness(d.get, e, LAVA);
    if (lava && !s.fireproof) {
        sim.hurt(e, 4, "lava");
        e.burn = 200;
    }
    if (e.burn > 0) {
        if (water)
            e.burn = 0;
        else {
            e.burn--;
            if (e.burn % 20 === 0 && !s.fireproof)
                sim.hurt(e, 1, "fire");
        }
    }
    if (e.dead)
        return;
    if (e.y < -20) {
        sim.hurt(e, 1000, "void");
        return;
    }
    if (blocked(d.get, e.x, e.y + e.h * 0.8, e.z, 0.2, 0.1) && e.age % 10 === 0)
        sim.hurt(e, 1, "suffocate");
    if (s.burns && sim.isDay() && e.age % 20 === 0 && !water && d.sky(Math.floor(e.x), Math.floor(e.y + e.h), Math.floor(e.z)) && !sim.raining && e.dim === 0)
        e.burn = Math.max(e.burn, 160);
    // Pick someone to chase.
    let t = m.target ? sim.ents.get(m.target) : undefined;
    if (t && (t.dead || t.dim !== e.dim || near(e, t) > (s.follow ?? 24) * 1.6 || (t.kind === "player" && !sim.huntable(t)))) {
        t = undefined;
        m.target = 0;
    }
    if (e.age % 10 === e.id % 10) {
        const wild = m.type === "fennick" && !!m.owner;
        if (!t && s.hostile && sim.rules.difficulty > 0 && (m.type !== "ashwalker" || m.angry) && (m.type !== "blinkling" || m.angry) && (m.type !== "skitter" || !sim.isDay() || m.angry || d.light(Math.floor(e.x), Math.floor(e.y), Math.floor(e.z), 9)[1] < 9)) {
            let b = s.follow ?? 16;
            for (const p of sim.players.values()) {
                if (p.e.dim !== e.dim || !sim.huntable(p.e))
                    continue;
                const q = near(e, p.e) * (p.e.bits & 1 ? 1.25 : 1);
                if (q < b && sees(d, e, p.e)) {
                    b = q;
                    t = p.e;
                }
            }
            if (t)
                m.target = t.id;
        }
        if (m.type === "blinkling" && !m.angry)
            for (const p of sim.players.values()) {
                if (p.e.dim !== e.dim || !sim.huntable(p.e))
                    continue;
                const q = near(e, p.e);
                if (q > 30 || q < 1)
                    continue;
                const c = Math.cos(p.e.pitch), lx = -Math.sin(p.e.yaw) * c, ly = -Math.sin(p.e.pitch), lz = Math.cos(p.e.yaw) * c;
                const dx = e.x - p.e.x, dy = e.y + 2.3 - p.e.y - 1.62, dz = e.z - p.e.z;
                if ((lx * dx + ly * dy + lz * dz) / q > 1 - 0.025 / q * 4 && sees(d, e, p.e)) {
                    m.angry = 600;
                    m.target = p.e.id;
                    sim.sound("blink_angry", e);
                }
            }
        if (wild && !m.sit && !t) {
            const own = sim.byUid(m.owner);
            if (own && own.e.dim === e.dim) {
                const foe = sim.ents.get(own.foe);
                if (foe && !foe.dead && foe.id !== e.id && foe.dim === e.dim && near(own.e, foe) < 16 && !(foe.m?.owner === m.owner) && foe.m?.type !== "tinker" && (foe.kind !== "player" || sim.canHurt(own, sim.byEnt(foe.id)))) {
                    t = foe;
                    m.target = foe.id;
                }
            }
        }
    }
    const bits = (e.burn > 0 ? FIRE : 0) | (m.baby > 0 ? BABY : 0) | (m.sit ? SIT : 0) | (m.angry || (t && s.hostile) ? ANGRY : 0);
    e.bits = bits;
    if (m.type === "sovereign")
        return boss(sim, e, m, d, t);
    if (s.swim)
        return swim(sim, e, water);
    if (m.type === "ooze")
        return ooze(sim, e, m, t, water);
    let wx = 0, wz = 0, sp = s.hostile ? s.speed * 0.64 : s.speed * 0.42, face = NaN;
    const dist = t ? near(e, t) : 1e9;
    const goto = (x, y, z, every = 20) => {
        const now = sim.time;
        if (now >= m.pathAt) {
            m.pathAt = now + every + Math.floor(rnd() * 10);
            m.path = route(d, Math.floor(e.x), Math.floor(e.y + 0.3), Math.floor(e.z), Math.floor(x), Math.floor(y), Math.floor(z), e.h > 1 ? 2 : 1, 220, !!s.fireproof);
        }
        let n = m.path[0];
        while (n && Math.abs(n[0] + 0.5 - e.x) < 0.45 && Math.abs(n[2] + 0.5 - e.z) < 0.45 && Math.abs(n[1] - e.y) < 1.2) {
            m.path.shift();
            n = m.path[0];
        }
        let gx = x - e.x, gz = z - e.z;
        if (n) {
            gx = n[0] + 0.5 - e.x;
            gz = n[2] + 0.5 - e.z;
        }
        const l = Math.sqrt(gx * gx + gz * gz);
        if (l > 0.05) {
            wx = gx / l;
            wz = gz / l;
        }
        if (n && n[1] > e.y + 0.6 && e.ground && l < 1.3)
            e.vy = 0.42;
    };
    if (t && s.hostile || (t && m.type === "fennick")) {
        const T = t;
        face = angleTo(T.x - e.x, T.z - e.z);
        e.pitch = -Math.atan2(T.y + T.h * 0.7 - e.y - e.h * 0.8, Math.sqrt((T.x - e.x) ** 2 + (T.z - e.z) ** 2));
        const see = e.age % 5 === 0 ? sees(d, e, T) : m.seen > 0;
        m.seen = see ? 5 : Math.max(0, m.seen - 1);
        if (m.type === "rattlebow") {
            if (dist < 13 && see) {
                if (m.strafe-- < -30)
                    m.strafe = 20 + Math.floor(rnd() * 40);
                const q = m.strafe > 0 ? 1 : -1, back = dist < 5 ? -0.8 : dist > 10 ? 0.6 : 0;
                const dx = (T.x - e.x) / dist, dz = (T.z - e.z) / dist;
                wx = dx * back - dz * q * 0.6;
                wz = dz * back + dx * q * 0.6;
                sp *= 0.8;
                if (m.fuse < 30)
                    m.fuse++;
                else if (m.cool <= 0) {
                    m.fuse = 0;
                    m.cool = [60, 60, 40, 25][sim.rules.difficulty];
                    sim.shootAt(e, T);
                }
                e.bits |= 8;
            }
            else {
                goto(T.x, T.y, T.z);
                m.fuse = 0;
            }
        }
        else if (m.type === "fizzwick") {
            if (dist < 3 && see)
                m.fuse++;
            else if (dist > 7 || !see)
                m.fuse = Math.max(0, m.fuse - 1);
            else if (m.fuse)
                m.fuse++;
            if (m.fuse === 1 && dist < 3) {
                sim.sound("fuse", e);
            }
            if (m.fuse > 0 && m.fuse % 3 === 1)
                sim.meta(e, { fuse: m.fuse });
            if (m.fuse >= 30) {
                e.dead = true;
                sim.remove(e);
                sim.boom(e.dim, e.x, e.y + 0.8, e.z, 3, e);
                return;
            }
            if (m.fuse < 2)
                goto(T.x, T.y, T.z);
            if (m.fuse === 0 && e.age % 40 === 0)
                sim.meta(e, { fuse: 0 });
        }
        else if (m.type === "emberling") {
            if (dist < 20 && see) {
                m.phase++;
                if (m.phase > 60 && m.phase % 8 === 0 && m.phase < 85)
                    sim.fireball(e, T, 0.5, false);
                if (m.phase > 160)
                    m.phase = 0;
                if (dist < 1.8 && m.cool <= 0) {
                    m.cool = 20;
                    sim.mobHit(e, T);
                }
            }
            if (dist > 6) {
                wx = (T.x - e.x) / dist;
                wz = (T.z - e.z) / dist;
            }
            if (T.y + 2.5 > e.y && e.vy < 0.15)
                e.vy += 0.09;
            e.bits |= m.phase > 40 && m.phase < 90 ? FIRE : 0;
        }
        else {
            goto(T.x, T.y, T.z, dist < 8 ? 8 : 20);
            if (dist < 2.6) {
                wx = (T.x - e.x) / dist;
                wz = (T.z - e.z) / dist;
            }
            const reach = Math.max(e.w * 2 * (e.w * 2) + T.w, 1.9);
            const hd = (T.x - e.x) ** 2 + (T.z - e.z) ** 2 + Math.max(0, Math.abs(T.y - e.y) - 1) ** 2 * 2;
            if (hd < reach && m.cool <= 0 && see) {
                m.cool = 20;
                sim.mobHit(e, T);
            }
            if (m.type === "skitter" && e.ground && dist > 2 && dist < 5 && rnd() < 0.1) {
                e.vy = 0.4;
                e.vx = ((T.x - e.x) / dist) * 0.4;
                e.vz = ((T.z - e.z) / dist) * 0.4;
            }
            if (m.type === "blinkling" && (dist > 14 || (e.age % 80 === 0 && rnd() < 0.3)))
                blink(sim, e, T);
        }
    }
    else {
        // Peaceful behaviour: flee, follow food, breed, follow the owner, wander.
        const P = e.age % 5 === 0 || m.goalY ? sim.nearest(e, 10) : null, held = P && sim.held(P), likes = held && s.eat?.some((n) => I[n] === held.i);
        const scared = e.hurt > 0 || m.jumpy > 0;
        if (e.hurt === 19)
            m.jumpy = 80;
        if (m.jumpy > 0)
            m.jumpy--;
        if (m.sit) { /* stays */ }
        else if (m.type === "fennick" && m.owner) {
            const o = sim.byUid(m.owner);
            if (o && o.e.dim === e.dim) {
                const q = near(e, o.e);
                if (q > 18 && o.e.ground) {
                    for (let k = 0; k < 10; k++) {
                        const x = Math.floor(o.e.x) + Math.floor(rnd() * 5) - 2, z = Math.floor(o.e.z) + Math.floor(rnd() * 5) - 2, y = Math.floor(o.e.y);
                        if (!blocked(d.get, x + 0.5, y, z + 0.5, e.w, e.h) && SOLID[v0(d, x, y - 1, z)]) {
                            e.x = x + 0.5;
                            e.y = y;
                            e.z = z + 0.5;
                            m.path = [];
                            break;
                        }
                    }
                }
                else if (q > 4) {
                    goto(o.e.x, o.e.y, o.e.z, 12);
                    sp = s.speed * 0.8;
                }
                else
                    face = angleTo(o.e.x - e.x, o.e.z - e.z);
            }
        }
        else if (scared && !s.hostile && m.type !== "tinker") {
            if (e.age % 20 === 0 || !m.path.length) {
                m.goalX = e.x + (rnd() - 0.5) * 16;
                m.goalZ = e.z + (rnd() - 0.5) * 16;
                m.pathAt = 0;
            }
            goto(m.goalX, e.y, m.goalZ, 30);
            sp = s.speed * 0.8;
        }
        else if (m.love > 0 && !m.baby) {
            const mate = sim.closest(e, 8, (o) => o.m?.type === m.type && o.m.love > 0 && !o.m.baby);
            if (mate) {
                goto(mate.x, mate.y, mate.z, 10);
                sp = s.speed * 0.5;
                if (m.love < 540 && near(e, mate) < 1.6 + e.w) {
                    m.love = 0;
                    mate.m.love = 0;
                    m.cool = mate.m.cool = 0;
                    m.phase = mate.m.phase = sim.time + 6000;
                    const b = sim.spawnMob(m.type, e.dim, e.x, e.y, e.z);
                    if (b) {
                        b.m.baby = 24000;
                        b.m.owner = m.owner;
                        if (m.type === "woolly")
                            b.meta.colour = rnd() < 0.5 ? e.meta.colour : mate.meta.colour;
                        sim.sizeMob(b);
                        b.meta.baby = 1;
                        if (m.owner)
                            b.meta.tame = 1;
                    }
                    sim.orbs(e.dim, e.x, e.y, e.z, 1 + Math.floor(rnd() * 7));
                    const who = sim.nearest(e, 12);
                    if (who)
                        sim.award(who, "breed");
                }
            }
        }
        else if (likes && P && near(e, P.e) > 1.8) {
            goto(P.e.x, P.e.y, P.e.z, 10);
            sp = s.speed * 0.55;
        }
        else {
            if (--m.think <= 0) {
                m.think = 60 + Math.floor(rnd() * 140);
                if (rnd() < 0.6) {
                    const h = m.home && near(e, { x: m.home[0], y: m.home[1], z: m.home[2] }) > 14 ? m.home : null;
                    m.goalX = h ? h[0] : e.x + (rnd() - 0.5) * 14;
                    m.goalZ = h ? h[2] : e.z + (rnd() - 0.5) * 14;
                    m.goalY = 1;
                    m.pathAt = 0;
                    m.path = route(d, Math.floor(e.x), Math.floor(e.y + 0.3), Math.floor(e.z), Math.floor(m.goalX), Math.floor(e.y), Math.floor(m.goalZ), e.h > 1 ? 2 : 1, 90);
                    m.pathAt = sim.time + 1e6;
                }
                else {
                    m.goalY = 0;
                    m.path = [];
                    e.head = e.yaw + (rnd() - 0.5) * 1.6;
                }
            }
            if (m.path.length)
                goto(m.goalX, e.y, m.goalZ, 1e6);
            sp *= s.hostile ? 0.6 : 0.75;
            if (P && near(e, P.e) < 6 && !m.path.length)
                e.head = angleTo(P.e.x - e.x, P.e.z - e.z);
        }
        if (m.type === "clucket" && !m.baby && --m.egg <= 0) {
            m.egg = 6000 + Math.floor(rnd() * 6000);
            sim.drop(e.dim, e.x, e.y + 0.2, e.z, { i: I.egg, n: 1 });
            sim.sound("pop", e);
        }
        if (m.type === "woolly" && !m.wool && rnd() < 0.001) {
            const bx = Math.floor(e.x), by = Math.floor(e.y) - 1, bz = Math.floor(e.z);
            if (v0(d, bx, by, bz) === B.grass) {
                d.set(bx, by, bz, bv("dirt"));
                m.wool = true;
                sim.meta(e, { bare: 0 });
            }
        }
        if (m.type === "blinkling" && (water || (e.hurt > 0 && rnd() < 0.2)))
            blink(sim, e, null);
        if (s.hostile && m.type !== "ashwalker" && e.age > 600) {
            const q = sim.nearest(e, 1e9);
            const dd = q ? near(e, q.e) : 1e9;
            if (!m.keep && !m.name && (dd > 100 || (dd > 32 && rnd() < 0.00125 * 10 && e.age % 10 === 0))) {
                sim.remove(e);
                return;
            }
        }
        if (rnd() < 0.0012)
            sim.sound("say_" + m.type, e);
    }
    // Move.
    const l = Math.sqrt(wx * wx + wz * wz);
    if (l > 0.01) {
        if (l > 1) {
            wx /= l;
            wz /= l;
        }
        if (Number.isNaN(face)) {
            face = angleTo(wx, wz);
            e.head = face;
        }
    }
    if (!Number.isNaN(face)) {
        let q = (face - e.yaw) % (Math.PI * 2);
        if (q > Math.PI)
            q -= Math.PI * 2;
        if (q < -Math.PI)
            q += Math.PI * 2;
        e.yaw += Math.max(-0.5, Math.min(0.5, q));
        if (t)
            e.head = face;
    }
    if (m.baby)
        sp *= 1.3;
    if (e.hurt < 11) {
        const a = e.ground ? 0.4 : water ? 0.12 : 0.08;
        e.vx += (wx * sp - e.vx) * a;
        e.vz += (wz * sp - e.vz) * a;
    }
    if (water && !(s.fly)) {
        e.vy = Math.min(0.12, e.vy + 0.05);
        e.vx *= 0.9;
        e.vz *= 0.9;
    }
    if (lava)
        e.vy = Math.min(0.1, e.vy + 0.05);
    const y0 = e.y, vy = e.vy;
    move(d.get, e, e.vx, e.vy, e.vz, 0.6);
    if ((e.hitX || e.hitZ) && l > 0.01) {
        if (m.type === "skitter")
            e.vy = 0.2;
        else if (e.ground && e.hurt < 11) {
            const nx = e.x + Math.sign(wx) * (e.w / 2 + 0.3), nz = e.z + Math.sign(wz) * (e.w / 2 + 0.3);
            if (!blocked(d.get, nx, e.y + 1.05, nz, Math.min(0.5, e.w), e.h - 0.1))
                e.vy = 0.42;
        }
    }
    if (e.hitX)
        e.vx = 0;
    if (e.hitZ)
        e.vz = 0;
    if (e.ground) {
        if (e.fall > 3 && !s.fly && m.type !== "clucket" && !water)
            sim.hurt(e, Math.ceil(e.fall - 3), "fall");
        e.fall = 0;
        if (vy < 0)
            e.vy = 0;
        const drag = 0.6;
        if (l < 0.01) {
            e.vx *= drag;
            e.vz *= drag;
        }
    }
    else {
        if (e.y < y0)
            e.fall += y0 - e.y;
    }
    if (!e.ground || e.vy > 0)
        e.vy = (e.vy - 0.08) * 0.98;
    else
        e.vy = -0.08;
    if ((s.fly || m.type === "clucket") && e.vy < -0.1)
        e.vy *= 0.6;
    crowd(sim, e);
    if (BLOCKS[v0(d, Math.floor(e.x), Math.floor(e.y), Math.floor(e.z))]?.shape === "cactus" && e.age % 10 === 0)
        sim.hurt(e, 1, "cactus");
}
function crowd(sim, e) { if ((e.age + e.id) % 2)
    return; for (const o of sim.around(e.dim, e.x, e.z)) {
    if (o === e || (o.kind !== "mob" && o.kind !== "player") || o.dead)
        continue;
    const dx = e.x - o.x, dz = e.z - o.z, r = (e.w + o.w) / 2;
    if (Math.abs(dx) > r || Math.abs(dz) > r || o.y > e.y + e.h || o.y + o.h < e.y)
        continue;
    const l = Math.max(0.1, Math.sqrt(dx * dx + dz * dz));
    e.vx += (dx / l) * 0.05;
    e.vz += (dz / l) * 0.05;
} }
export function blink(sim, e, t) { const d = sim.dims[e.dim]; for (let k = 0; k < 16; k++) {
    const x = Math.floor(t ? t.x + (sim.rnd() - 0.5) * 12 : e.x + (sim.rnd() - 0.5) * 40), z = Math.floor(t ? t.z + (sim.rnd() - 0.5) * 12 : e.z + (sim.rnd() - 0.5) * 40);
    if (!d.loaded(x, z))
        continue;
    let y = Math.floor(t ? t.y : e.y) + 6;
    const lo = y - 14;
    while (y > lo && !SOLID[v0(d, x, y - 1, z)])
        y--;
    if (y <= lo || v0(d, x, y, z) === WATER || blocked(d.get, x + 0.5, y, z + 0.5, e.w, e.h))
        continue;
    sim.fx("blink", e.dim, e.x, e.y + 1, e.z, 20);
    sim.sound("blink", e);
    e.x = x + 0.5;
    e.y = y;
    e.z = z + 0.5;
    e.vx = e.vz = 0;
    e.m.path = [];
    sim.fx("blink", e.dim, e.x, e.y + 1, e.z, 20);
    sim.sound("blink", e);
    return true;
} return false; }
function swim(sim, e, water) {
    const m = e.m, d = sim.dims[e.dim];
    if (water) {
        if (--m.think <= 0) {
            m.think = 20 + Math.floor(sim.rnd() * 50);
            const a = sim.rnd() * 6.28;
            m.goalX = Math.cos(a) * 0.07;
            m.goalZ = Math.sin(a) * 0.07;
            m.goalY = (sim.rnd() - 0.55) * 0.06;
        }
        if (e.hurt > 0) {
            m.goalX *= 1.02;
            m.goalZ *= 1.02;
        }
        e.vx += (m.goalX - e.vx) * 0.1;
        e.vz += (m.goalZ - e.vz) * 0.1;
        e.vy += (m.goalY - e.vy) * 0.1;
        if (water < 2 && e.vy > -0.02)
            e.vy = -0.02;
    }
    else {
        e.vy -= 0.08;
        e.vx *= 0.9;
        e.vz *= 0.9;
        if (e.age % 20 === 0)
            sim.hurt(e, 1, "drown");
    }
    move(d.get, e, e.vx, e.vy, e.vz);
    if (e.hitX || e.hitZ)
        m.think = 0;
    if (e.ground)
        e.vy = 0;
    e.yaw = angleTo(e.vx, e.vz);
    e.head = e.yaw;
    const q = sim.nearest(e, 1e9);
    if (!m.name && (!q || near(e, q.e) > 90))
        sim.remove(e);
}
function ooze(sim, e, m, t, water) {
    const d = sim.dims[e.dim];
    if (t)
        e.yaw = e.head = angleTo(t.x - e.x, t.z - e.z);
    if (e.ground) {
        e.vx *= 0.5;
        e.vz *= 0.5;
        if (--m.think <= 0) {
            m.think = (t ? 8 : 20) + Math.floor(sim.rnd() * 20);
            if (!t)
                e.yaw = e.head = sim.rnd() * 6.28;
            e.vy = 0.42;
            const v = 0.12 + m.size * 0.03;
            e.vx = -Math.sin(e.yaw) * v;
            e.vz = Math.cos(e.yaw) * v;
            sim.sound("squish", e);
            sim.meta(e, { hop: sim.time });
        }
    }
    if (water)
        e.vy = Math.min(0.12, e.vy + 0.06);
    if (t && m.size > 1 && m.cool <= 0 && Math.abs(t.x - e.x) < e.w / 2 + 0.4 && Math.abs(t.z - e.z) < e.w / 2 + 0.4 && t.y < e.y + e.h && t.y + t.h > e.y) {
        m.cool = 12;
        sim.mobHit(e, t, m.size);
    }
    move(d.get, e, e.vx, e.vy, e.vz);
    e.fall = 0;
    e.vy = e.ground && e.vy <= 0 ? -0.08 : (e.vy - 0.08) * 0.98;
    if (e.hitX)
        e.vx = 0;
    if (e.hitZ)
        e.vz = 0;
    crowd(sim, e);
    const q = sim.nearest(e, 1e9);
    if (!m.name && !t && e.age > 600 && (!q || near(e, q.e) > 64))
        sim.remove(e);
}
function boss(sim, e, m, d, t) {
    if (!t) {
        let b = 60;
        for (const p of sim.players.values())
            if (p.e.dim === e.dim && sim.huntable(p.e)) {
                const q = near(e, p.e);
                if (q < b) {
                    b = q;
                    t = p.e;
                }
            }
        if (t)
            m.target = t.id;
    }
    m.phase++;
    const angry = e.hp < e.maxHp / 2;
    const home = m.home ?? [e.x, e.y, e.z];
    if (!t) {
        if (m.phase % 20 === 0)
            e.hp = Math.min(e.maxHp, e.hp + 2);
        e.vx *= 0.8;
        e.vz *= 0.8;
        e.vy += (home[1] + 1 - e.y) * 0.01;
        e.vy *= 0.8;
        move(d.get, e, e.vx, e.vy, e.vz);
        if (m.phase > 2400) {
            sim.remove(e);
            sim.bossGone(e);
        }
        return;
    }
    const dx = t.x - e.x, dz = t.z - e.z, dist = Math.sqrt(dx * dx + dz * dz) || 1, turn = m.phase % (angry ? 220 : 300);
    e.yaw = e.head = angleTo(dx, dz);
    let wx = 0, wz = 0, wy = home[1] + 1.5;
    e.bits |= ANGRY;
    if (turn < 120) {
        const o = turn < 60 ? 1 : -1;
        const k = dist > 11 ? 0.8 : dist < 7 ? -0.6 : 0;
        wx = (dx / dist) * k - (dz / dist) * o * 0.7;
        wz = (dz / dist) * k + (dx / dist) * o * 0.7;
        wy += 1.5;
        if (turn % (angry ? 14 : 22) === 10)
            sim.fireball(e, t, angry ? 1 : 0.7, true);
    }
    else if (turn < 135) {
        e.bits |= FIRE;
        if (turn === 121)
            sim.sound("boss_roar", e, 1.5);
    }
    else if (turn < 200) {
        const v = angry ? 2.6 : 2.1;
        wx = (dx / dist) * v;
        wz = (dz / dist) * v;
        wy = t.y + 0.2;
        if (dist < 2.4 && Math.abs(t.y - e.y) < 3 && m.cool <= 0) {
            m.cool = 24;
            sim.mobHit(e, t);
        }
    }
    else if (turn === 205) {
        sim.sound("boss_slam", e, 1.5);
        sim.fx("ring", e.dim, e.x, e.y + 0.2, e.z, 60);
        for (const p of sim.players.values())
            if (p.e.dim === e.dim && near(p.e, e) < 6 && p.e.ground) {
                sim.hurt(p.e, 6, "melee", e);
                sim.kb(p.e, 1, e.x - p.e.x, e.z - p.e.z);
            }
    }
    else if (turn === 215 && angry && sim.closestCount(e, 24, "ashwalker") < 4)
        for (let k = 0; k < 2; k++) {
            const a = sim.spawnMob("ashwalker", e.dim, home[0] + (sim.rnd() - 0.5) * 14, home[1], home[2] + (sim.rnd() - 0.5) * 14);
            if (a) {
                a.m.angry = 1e6;
                a.m.target = t.id;
                sim.fx("flame", e.dim, a.x, a.y + 1, a.z, 20);
            }
        }
    e.vx += (wx * m.s.speed * 0.6 - e.vx) * 0.12;
    e.vz += (wz * m.s.speed * 0.6 - e.vz) * 0.12;
    e.vy += (wy - e.y) * 0.02;
    e.vy *= 0.8;
    move(d.get, e, e.vx, e.vy, e.vz, 1.1);
    if (m.phase % 10 === 0)
        sim.bossBar(e);
}
export const SPAWN_SEA = SEA;
