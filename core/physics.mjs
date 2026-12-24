// Made from src/loam/core/physics.ts by scripts/loam/sync-core.mjs. Change that file, not this one.
/** Movement and collisions, one step per game tick (20 a second). The player's own screen, computer opponents and the server's checks all use this. */
import { BLOCKS, DIRX, DIRZ, LAVA, WATER, bdef, boxes } from "./blocks.mjs";
const tmp = [];
function gather(get, x0, y0, z0, x1, y1, z1) {
    tmp.length = 0;
    const ax = Math.floor(x0), bx = Math.floor(x1), az = Math.floor(z0), bz = Math.floor(z1), ay = Math.floor(y0) - 1, by = Math.floor(y1);
    for (let y = ay; y <= by; y++)
        for (let z = az; z <= bz; z++)
            for (let x = ax; x <= bx; x++) {
                const v = get(x, y, z);
                if (!v)
                    continue;
                const d = BLOCKS[v >> 4];
                if (!d || !d.solid)
                    continue;
                if (d.shape === "cube") {
                    if (y >= ay + 1 || y + 1 > y0)
                        tmp.push(x, y, z, x + 1, y + 1, z + 1);
                    continue;
                }
                for (const b of boxes(v, d.shape === "fence" || d.shape === "pane" ? (k) => get(x + DIRX[k], y, z + DIRZ[k]) : undefined))
                    tmp.push(x + b[0], y + b[1], z + b[2], x + b[3], y + b[4], z + b[5]);
            }
    return tmp;
}
const E = 1e-7;
function slide(c, b, axis, d) {
    const u = (axis + 1) % 3, w = (axis + 2) % 3;
    for (let i = 0; i < c.length; i += 6) {
        if (b[u + 3] <= c[i + u] + E || b[u] >= c[i + u + 3] - E || b[w + 3] <= c[i + w] + E || b[w] >= c[i + w + 3] - E)
            continue;
        if (d > 0 && b[axis + 3] <= c[i + axis] + E)
            d = Math.min(d, c[i + axis] - b[axis + 3]);
        else if (d < 0 && b[axis] >= c[i + axis + 3] - E)
            d = Math.max(d, c[i + axis + 3] - b[axis]);
    }
    return Math.abs(d) < E ? 0 : d;
}
const shift = (b, a, d) => { b[a] += d; b[a + 3] += d; };
/** Moves a body through the world, stopping at walls and stepping up small ledges. */
export function move(get, e, dx, dy, dz, step = 0) {
    const r = e.w / 2, b = [e.x - r, e.y, e.z - r, e.x + r, e.y + e.h, e.z + r], ox = dx, oy = dy, oz = dz;
    const c = gather(get, Math.min(b[0], b[0] + dx), Math.min(b[1], b[1] + dy), Math.min(b[2], b[2] + dz), Math.max(b[3], b[3] + dx), Math.max(b[4], b[4] + dy) + step, Math.max(b[5], b[5] + dz)).slice();
    dy = slide(c, b, 1, dy);
    shift(b, 1, dy);
    dx = slide(c, b, 0, dx);
    shift(b, 0, dx);
    dz = slide(c, b, 2, dz);
    shift(b, 2, dz);
    const landed = e.ground || (oy !== dy && oy < 0);
    if (step > 0 && landed && (ox !== dx || oz !== dz)) {
        const s = [e.x - r, e.y, e.z - r, e.x + r, e.y + e.h, e.z + r];
        const up = slide(c, s, 1, step);
        shift(s, 1, up);
        const sx = slide(c, s, 0, ox);
        shift(s, 0, sx);
        const sz = slide(c, s, 2, oz);
        shift(s, 2, sz);
        const down = slide(c, s, 1, -up);
        shift(s, 1, down);
        if (sx * sx + sz * sz > dx * dx + dz * dz + 1e-9) {
            for (let i = 0; i < 6; i++)
                b[i] = s[i];
            dx = sx;
            dz = sz;
            dy = up + down;
            if (oy < 0)
                e.ground = true;
        }
    }
    e.x = (b[0] + b[3]) / 2;
    e.y = b[1];
    e.z = (b[2] + b[5]) / 2;
    e.hitX = ox !== dx;
    e.hitZ = oz !== dz;
    e.hitY = oy !== dy && Math.abs(oy - dy) > 1e-9;
    if (oy !== 0)
        e.ground = oy < 0 && e.hitY;
}
export function blocked(get, x, y, z, w, h, slack = 0.002) {
    const r = w / 2 - slack, c = gather(get, x - r, y + slack, z - r, x + r, y + h - slack, z + r);
    for (let i = 0; i < c.length; i += 6)
        if (x + r > c[i] && x - r < c[i + 3] && y + h - slack > c[i + 1] && y + slack < c[i + 4] && z + r > c[i + 2] && z - r < c[i + 5])
            return true;
    return false;
}
/** How deep a body is in water or lava: 0 none, 1 feet, 2 eyes. */
export function wetness(get, e, id, eye = 0.85) {
    const at = (y) => { const by = Math.floor(y), v = get(Math.floor(e.x), by, Math.floor(e.z)); if (v >> 4 !== id)
        return false; const m = v & 15, top = m >= 8 || get(Math.floor(e.x), by + 1, Math.floor(e.z)) >> 4 === id ? 1 : 1 - (m + 1) / 9; return y < by + top; };
    return at(e.y + e.h * eye) ? 2 : at(e.y + 0.3) ? 1 : 0;
}
/** Which way flowing water pushes. */
export function flow(get, x, y, z) {
    const v = get(x, y, z), id = v >> 4;
    if (id !== WATER && id !== LAVA)
        return [0, 0];
    const lv = (o) => (o >> 4 === id ? ((o & 15) >= 8 ? 0 : o & 15) : -1), me = lv(v);
    let fx = 0, fz = 0;
    for (let d = 0; d < 4; d++) {
        const o = get(x + DIRX[d], y, z + DIRZ[d]);
        let l = lv(o);
        if (l < 0) {
            if (bdef(o).solid)
                continue;
            l = lv(get(x + DIRX[d], y - 1, z + DIRZ[d]));
            if (l < 0)
                continue;
            l += 8;
        }
        fx += DIRX[d] * (l - me);
        fz += DIRZ[d] * (l - me);
    }
    const n = Math.sqrt(fx * fx + fz * fz);
    return n ? [fx / n, fz / n] : [0, 0];
}
export const newMover = (x = 0, y = 0, z = 0) => ({ x, y, z, vx: 0, vy: 0, vz: 0, w: 0.6, h: 1.8, ground: false, hitX: false, hitZ: false, hitY: false, yaw: 0, pitch: 0, sneak: false, sprint: false, flying: false, gliding: false, water: 0, lava: 0, climb: false, fall: 0 });
export const eyeHeight = (m) => (m.gliding ? 0.6 : m.sneak ? 1.54 : 1.62);
/** One tick of player movement, following the feel of Java Edition 1.9. */
export function stepPlayer(get, p, i) {
    const bx = Math.floor(p.x), bz = Math.floor(p.z), sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    p.water = wetness(get, p, WATER);
    p.lava = wetness(get, p, LAVA);
    const here = bdef(get(bx, Math.floor(p.y + 0.01), bz));
    p.climb = here.climb || (here.shape === "trapdoor" && (get(bx, Math.floor(p.y + 0.01), bz) & 4) > 0 && bdef(get(bx, Math.floor(p.y - 0.99), bz)).climb);
    p.sneak = i.sneak && !p.flying;
    p.sprint = i.sprint && i.f > 0 && !p.sneak && !i.slow && !(p.hitX && p.hitZ);
    let f = i.f * 0.98, s = i.s * 0.98;
    if (p.sneak) {
        f *= 0.3;
        s *= 0.3;
    }
    if (i.slow) {
        f *= 0.2;
        s *= 0.2;
    }
    if (Math.abs(p.vx) < 0.003)
        p.vx = 0;
    if (Math.abs(p.vy) < 0.003)
        p.vy = 0;
    if (Math.abs(p.vz) < 0.003)
        p.vz = 0;
    const push = (a) => { let l = f * f + s * s; if (l < 1e-4)
        return; l = Math.max(1, Math.sqrt(l)); const F = (f * a) / l, S = (s * a) / l; p.vx += S * cos - F * sin; p.vz += F * cos + S * sin; };
    if (p.water && !p.flying) {
        const w = flow(get, bx, Math.floor(p.y + 0.3), bz);
        p.vx += w[0] * 0.014;
        p.vz += w[1] * 0.014;
    }
    if (i.jump) {
        if (p.flying)
            p.vy += 0.15;
        else if (p.water || p.lava)
            p.vy += 0.04;
        else if (p.ground) {
            p.vy = 0.42 + i.leap * 0.1;
            if (p.sprint) {
                p.vx -= sin * 0.2;
                p.vz += cos * 0.2;
            }
            p.ground = false;
        }
    }
    if (p.flying && i.sneak)
        p.vy -= 0.15;
    const go = () => {
        let dx = p.vx, dz = p.vz;
        const y0 = p.y, free = p.ghost;
        if (free) {
            p.x += dx;
            p.y += p.vy;
            p.z += dz;
            return;
        }
        if (p.sneak && p.ground && p.vy <= 0) {
            const safe = (a, b) => blocked(get, p.x + a, p.y - 0.6, p.z + b, p.w, 0.59, 0.001);
            while (dx && !safe(dx, 0))
                dx = Math.abs(dx) < 0.05 ? 0 : dx - Math.sign(dx) * 0.05;
            while (dz && !safe(0, dz))
                dz = Math.abs(dz) < 0.05 ? 0 : dz - Math.sign(dz) * 0.05;
            while (dx && dz && !safe(dx, dz)) {
                dx = Math.abs(dx) < 0.05 ? 0 : dx - Math.sign(dx) * 0.05;
                dz = Math.abs(dz) < 0.05 ? 0 : dz - Math.sign(dz) * 0.05;
            }
        }
        move(get, p, dx, p.vy, dz, 0.6);
        if (p.hitX)
            p.vx = 0;
        if (p.hitZ)
            p.vz = 0;
        if (p.hitY)
            p.vy = 0;
        const dy = p.y - y0;
        if (p.ground || p.water || p.climb || p.flying || p.gliding) { /* the caller reads fall before it is cleared */ }
        else if (dy < 0)
            p.fall -= dy;
    };
    if (p.flying) {
        const y = p.vy;
        push(0.05 * (p.sprint ? 2 : 1));
        go();
        p.vy = y * 0.6;
        p.vx *= 0.91;
        p.vz *= 0.91;
        p.fall = 0;
        if (p.ground && i.sneak)
            p.flying = false;
    }
    else if (p.water) {
        const y = p.y, d = i.sea / 3;
        push(0.02 + (p.ground ? d * 0.08 : d * 0.04));
        go();
        const q = 0.8 - d * 0.25 * (p.ground ? 1 : 0.5) * 0;
        p.vx *= q + d * 0.1;
        p.vz *= q + d * 0.1;
        p.vy = p.vy * 0.8 - 0.02;
        if ((p.hitX || p.hitZ) && !blocked(get, p.x, p.y + 0.6 + y - p.y, p.z, p.w, p.h))
            p.vy = 0.3;
        p.fall = 0;
    }
    else if (p.lava) {
        push(0.02);
        go();
        p.vx *= 0.5;
        p.vz *= 0.5;
        p.vy = p.vy * 0.5 - 0.02;
        if (p.hitX || p.hitZ)
            p.vy = 0.3;
        p.fall *= 0.5;
    }
    else if (p.gliding) {
        const lp = Math.cos(p.pitch), lx = -sin * lp, lz = cos * lp, ly = -Math.sin(p.pitch), h = Math.sqrt(lx * lx + lz * lz), v = Math.sqrt(p.vx * p.vx + p.vz * p.vz), k = lp * lp;
        p.vy += -0.08 + k * 0.06;
        if (p.vy < 0 && h > 0) {
            const q = p.vy * -0.1 * k;
            p.vy += q;
            p.vx += (lx * q) / h;
            p.vz += (lz * q) / h;
        }
        if (ly > 0 && h > 0) {
            const q = v * ly * 0.04;
            p.vy += q * 3.2;
            p.vx -= (lx * q) / h;
            p.vz -= (lz * q) / h;
        }
        if (h > 0) {
            p.vx += ((lx / h) * v - p.vx) * 0.1;
            p.vz += ((lz / h) * v - p.vz) * 0.1;
        }
        p.vx *= 0.99;
        p.vy *= 0.98;
        p.vz *= 0.99;
        go();
        if (p.vy > -0.5)
            p.fall = 1;
        if (p.ground)
            p.gliding = false;
    }
    else {
        const slip = p.ground ? bdef(get(bx, Math.floor(p.y - 0.5), bz)).slip * 0.91 : 0.91, sp = 0.1 * i.speed * (p.sprint ? 1.3 : 1);
        push(p.ground ? (sp * 0.16277136) / (slip * slip * slip) : p.sprint ? 0.026 : 0.02);
        if (p.climb) {
            p.vx = Math.max(-0.15, Math.min(0.15, p.vx));
            p.vz = Math.max(-0.15, Math.min(0.15, p.vz));
            p.vy = Math.max(p.vy, -0.15);
            if (p.sneak && p.vy < 0)
                p.vy = 0;
        }
        go();
        if ((p.hitX || p.hitZ || i.jump) && p.climb)
            p.vy = 0.2;
        p.vy = (p.vy - 0.08) * 0.98;
        p.vx *= slip;
        p.vz *= slip;
        if (p.climb)
            p.fall = 0;
    }
}
export const FX = [0, 0, 0, 0, -1, 1], FY = [-1, 1, 0, 0, 0, 0], FZ = [0, 0, -1, 1, 0, 0];
function rayBox(ox, oy, oz, dx, dy, dz, b, bx, by, bz) {
    let t0 = -1e9, t1 = 1e9, f = 0;
    const o = [ox - bx, oy - by, oz - bz], d = [dx, dy, dz];
    for (let a = 0; a < 3; a++) {
        if (Math.abs(d[a]) < 1e-9) {
            if (o[a] < b[a] || o[a] > b[a + 3])
                return null;
            continue;
        }
        let n = (b[a] - o[a]) / d[a], m = (b[a + 3] - o[a]) / d[a], fn = a === 0 ? 4 : a === 1 ? 0 : 2;
        if (n > m) {
            const q = n;
            n = m;
            m = q;
            fn += 1;
        }
        if (n > t0) {
            t0 = n;
            f = fn;
        }
        if (m < t1)
            t1 = m;
        if (t0 > t1)
            return null;
    }
    return t1 < 0 ? null : [Math.max(0, t0), f];
}
export const rayAabb = (ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) => rayBox(ox, oy, oz, dx, dy, dz, [x0, y0, z0, x1, y1, z1], 0, 0, 0);
/** First block a line of sight touches. `mode`: select = anything you can click, solid = only what stops movement, liquid = also still water. */
export function raycast(get, ox, oy, oz, dx, dy, dz, max, mode = "select") {
    let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
    const sx = Math.sign(dx), sy = Math.sign(dy), sz = Math.sign(dz), ax = Math.abs(1 / dx), ay = Math.abs(1 / dy), az = Math.abs(1 / dz);
    let tx = dx ? (dx > 0 ? x + 1 - ox : ox - x) * ax : 1e9, ty = dy ? (dy > 0 ? y + 1 - oy : oy - y) * ay : 1e9, tz = dz ? (dz > 0 ? z + 1 - oz : oz - z) * az : 1e9;
    for (let n = 0; n < 400; n++) {
        const v = get(x, y, z);
        if (v) {
            const d = bdef(v);
            if (mode === "liquid" && d.shape === "liquid" && (v & 15) === 0)
                return { x, y, z, face: 1, px: 0.5, py: 0.9, pz: 0.5, v, t: 0 };
            let best = null;
            for (const b of boxes(v, d.shape === "fence" || d.shape === "pane" ? (k) => get(x + DIRX[k], y, z + DIRZ[k]) : undefined, mode !== "solid")) {
                const h = rayBox(ox, oy, oz, dx, dy, dz, b, x, y, z);
                if (h && h[0] <= max && (!best || h[0] < best[0]))
                    best = h;
            }
            if (best)
                return { x, y, z, face: best[1], px: ox + dx * best[0] - x, py: oy + dy * best[0] - y, pz: oz + dz * best[0] - z, v, t: best[0] };
        }
        if (tx < ty && tx < tz) {
            if (tx > max)
                return null;
            x += sx;
            tx += ax;
        }
        else if (ty < tz) {
            if (ty > max)
                return null;
            y += sy;
            ty += ay;
        }
        else {
            if (tz > max)
                return null;
            z += sz;
            tz += az;
        }
    }
    return null;
}
export const lookDir = (yaw, pitch) => { const c = Math.cos(pitch); return [-Math.sin(yaw) * c, -Math.sin(pitch), Math.cos(yaw) * c]; };
