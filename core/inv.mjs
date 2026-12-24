// Made from src/loam/core/inv.ts by scripts/loam/sync-core.mjs. Change that file, not this one.
/** Inventory windows. The server applies every click, so items can never be copied or invented by a changed client. */
import { idef, same, maxOf } from "./items.mjs";
import { craft, matches, RECIPES, SMELT, fuelOf } from "./recipes.mjs";
/** Slot numbers: 0-8 hotbar, 9-35 bag, 36-39 armour (head to feet), 40 off hand, 41-49 crafting grid, 50 result, 100+ the open container. */
export const HEAD = 36, OFF = 40, GRID = 41, RESULT = 50, BOX = 100;
export const gridSize = (h) => (h.win.kind === "bench" ? 3 : 2);
export const readSlot = (h, s) => (s < 0 ? null : s < 41 ? h.inv[s] ?? null : s < 50 ? h.grid[s - GRID] ?? null : s === RESULT ? result(h) : h.win.items[s - BOX] ?? null);
export function writeSlot(h, s, v) { if (v && v.n <= 0)
    v = null; if (s < 41)
    h.inv[s] = v;
else if (s < 50)
    h.grid[s - GRID] = v;
else if (s >= BOX)
    h.win.items[s - BOX] = v; }
export function result(h) { if (h.win.kind !== "bench" && h.win.kind !== "bag")
    return null; const r = craft(h.grid, 3); if (!r)
    return null; if (h.win.kind === "bag" && h.grid.some((g, i) => g && (i % 3 > 1 || i > 5)))
    return null; return { ...r.out }; }
export function accepts(h, s, v) {
    const d = idef(v.i);
    if (s < 36 || s === OFF)
        return true;
    if (s < 40)
        return d.part === s - HEAD || (s === HEAD && (d.name === "pumpkin" || d.name === "ember_crown"));
    if (s < 50)
        return h.win.kind === "bench" || (h.win.kind === "bag" && (s - GRID) % 3 < 2 && s - GRID < 6);
    if (s === RESULT)
        return false;
    const k = s - BOX;
    if (k >= h.win.items.length)
        return false;
    switch (h.win.kind) {
        case "chest":
        case "bin": return true;
        case "furnace": return k === 0 ? true : k === 1 ? fuelOf(v) > 0 || d.name === "bucket" : false;
        case "runes": return k === 0 ? d.ench > 0 && !v.e : d.name === "lapis";
        case "anvil": return k < 2;
        case "trade": return k < 2;
        default: return false;
    }
}
const room = (h, s) => (s >= HEAD && s < 40 ? 1 : h.win.kind === "runes" && s === BOX ? 1 : 64);
/** Puts as much as fits into a list of slots; returns what is left. */
export function insert(h, v, slots) {
    const left = { ...v };
    if (maxOf(left) > 1)
        for (const s of slots) {
            const o = readSlot(h, s);
            if (o && same(o, left) && accepts(h, s, left)) {
                const k = Math.min(left.n, Math.min(maxOf(o), room(h, s)) - o.n);
                if (k > 0) {
                    writeSlot(h, s, { ...o, n: o.n + k });
                    left.n -= k;
                    if (!left.n)
                        return null;
                }
            }
        }
    for (const s of slots)
        if (!readSlot(h, s) && accepts(h, s, left)) {
            const k = Math.min(left.n, maxOf(left), room(h, s));
            writeSlot(h, s, { ...left, n: k });
            left.n -= k;
            if (!left.n)
                return null;
        }
    return left;
}
const span = (a, b) => Array.from({ length: b - a }, (_, i) => a + i), HOT = span(0, 9), BAG = span(9, 36), ALL = [...HOT, ...BAG];
export const give = (h, v) => insert(h, v, ALL);
export const count = (h, id) => h.inv.slice(0, 41).reduce((n, s) => n + (s && s.i === id ? s.n : 0), 0);
export function take(h, id, n) { if (count(h, id) < n)
    return false; for (let i = 0; i < 41 && n > 0; i++) {
    const s = h.inv[i];
    if (s && s.i === id) {
        const k = Math.min(n, s.n);
        n -= k;
        s.n -= k;
        if (!s.n)
            h.inv[i] = null;
    }
} return true; }
/** Uses up one set of ingredients. */
function eatGrid(h, k) { h.grid = h.grid.map((g) => { if (!g)
    return null; return g.n > 1 ? { ...g, n: g.n - 1 } : null; }); k.changed(); }
export function click(h, s, button, mode, k) {
    const cur = h.cur, cont = h.win.items.length ? span(BOX, BOX + h.win.items.length) : [], isOut = s === RESULT || (h.win.kind === "furnace" && s === BOX + 2) || (h.win.kind === "anvil" && s === BOX + 2) || (h.win.kind === "trade" && s === BOX + 2);
    if (s === -1) {
        if (cur && mode !== 5) {
            if (button === 0) {
                k.toss(cur);
                h.cur = null;
            }
            else {
                k.toss({ ...cur, n: 1 });
                h.cur = cur.n > 1 ? { ...cur, n: cur.n - 1 } : null;
            }
        }
        return;
    }
    const at = readSlot(h, s);
    if (isOut) {
        if (!at)
            return;
        if (mode === 1) {
            for (let g = 0; g < 64; g++) {
                const o = readSlot(h, s);
                if (!o || o.i !== at.i || !same(o, at))
                    break;
                const probe = { ...h, inv: h.inv.map((x) => (x ? { ...x } : null)) };
                if (insert(probe, o, [...HOT, ...BAG].reverse()))
                    break;
                if (!k.tookOutput(s, o))
                    break;
                insert(h, o, [...ALL].reverse());
                if (s === RESULT) {
                    k.crafted(o);
                    eatGrid(h, k);
                }
                else if (h.win.kind === "furnace") {
                    writeSlot(h, s, null);
                    break;
                }
                k.changed();
            }
            return;
        }
        if (mode === 2) {
            const t = button === 40 ? OFF : button;
            if (t < 0 || (t > 8 && t !== OFF) || h.inv[t])
                return;
            if (!k.tookOutput(s, at))
                return;
            h.inv[t] = at;
            if (s === RESULT) {
                k.crafted(at);
                eatGrid(h, k);
            }
            else if (h.win.kind === "furnace")
                writeSlot(h, s, null);
            return;
        }
        if (mode !== 0 && mode !== 6 && mode !== 4)
            return;
        if (cur && (!same(cur, at) || cur.n + at.n > maxOf(cur)))
            return;
        if (!k.tookOutput(s, at))
            return;
        h.cur = cur ? { ...cur, n: cur.n + at.n } : { ...at };
        if (s === RESULT) {
            k.crafted(at);
            eatGrid(h, k);
        }
        else if (h.win.kind === "furnace")
            writeSlot(h, s, null);
        k.changed();
        return;
    }
    if (s >= BOX && s - BOX >= h.win.items.length)
        return;
    if (s > 40 && s < 50 && h.win.kind !== "bench" && h.win.kind !== "bag")
        return;
    if (s > 50 && s < BOX)
        return;
    switch (mode) {
        case 0: {
            if (!cur) {
                if (!at)
                    return;
                const n = button === 0 ? at.n : Math.ceil(at.n / 2);
                h.cur = { ...at, n };
                writeSlot(h, s, at.n > n ? { ...at, n: at.n - n } : null);
            }
            else if (!at) {
                if (!accepts(h, s, cur))
                    return;
                const n = Math.min(button === 0 ? cur.n : 1, room(h, s), maxOf(cur));
                writeSlot(h, s, { ...cur, n });
                h.cur = cur.n > n ? { ...cur, n: cur.n - n } : null;
            }
            else if (same(cur, at) && accepts(h, s, cur)) {
                const n = Math.min(button === 0 ? cur.n : 1, Math.min(maxOf(at), room(h, s)) - at.n);
                if (n <= 0)
                    return;
                writeSlot(h, s, { ...at, n: at.n + n });
                h.cur = cur.n > n ? { ...cur, n: cur.n - n } : null;
            }
            else if (accepts(h, s, cur) && cur.n <= room(h, s)) {
                writeSlot(h, s, cur);
                h.cur = at;
            }
            break;
        }
        case 1: {
            if (!at)
                return;
            let to;
            const d = idef(at.i);
            if (s >= BOX || (s >= GRID && s < 50) || (s >= HEAD && s <= 40))
                to = [...BAG, ...HOT];
            else if (h.win.kind === "chest")
                to = cont;
            else if (h.win.kind === "furnace")
                to = SMELT[at.i] ? [BOX] : fuelOf(at) ? [BOX + 1] : s < 9 ? BAG : HOT;
            else if (h.win.kind === "runes")
                to = d.name === "lapis" ? [BOX + 1] : d.ench && !at.e ? [BOX] : s < 9 ? BAG : HOT;
            else if (h.win.kind === "anvil")
                to = [BOX, BOX + 1];
            else if (h.win.kind === "trade")
                to = [BOX, BOX + 1];
            else if (d.part >= 0 && !h.inv[HEAD + d.part])
                to = [HEAD + d.part];
            else if (d.name === "shield" && !h.inv[OFF])
                to = [OFF];
            else
                to = s < 9 ? BAG : HOT;
            const l = insert(h, at, to);
            writeSlot(h, s, l);
            break;
        }
        case 2: {
            const t = button === 40 ? OFF : button;
            if (t < 0 || (t > 8 && t !== OFF) || t === s)
                return;
            const o = h.inv[t];
            if (o && !accepts(h, s, o))
                return;
            if (o && o.n > room(h, s))
                return;
            h.inv[t] = at;
            writeSlot(h, s, o);
            break;
        }
        case 3:
            if (h.creative && at && !cur)
                h.cur = { ...at, n: maxOf(at) };
            break;
        case 4:
            if (!at || cur)
                return;
            k.toss({ ...at, n: button === 1 ? at.n : 1 });
            writeSlot(h, s, button === 1 || at.n < 2 ? null : { ...at, n: at.n - 1 });
            break;
        case 6: {
            if (!cur)
                return;
            const c = { ...cur };
            for (const want of [false, true])
                for (const q of [...cont, ...ALL, ...span(GRID, 50)]) {
                    if (c.n >= maxOf(c))
                        break;
                    const o = readSlot(h, q);
                    if (!o || !same(o, c) || (o.n === maxOf(o)) !== want)
                        continue;
                    if (q >= BOX && h.win.kind !== "chest")
                        continue;
                    const n = Math.min(o.n, maxOf(c) - c.n);
                    c.n += n;
                    writeSlot(h, q, o.n > n ? { ...o, n: o.n - n } : null);
                }
            h.cur = c;
            break;
        }
    }
    k.changed();
}
/** Dragging a held stack over several slots: button 0 shares it out, 1 puts one in each. */
export function drag(h, slots, button, k) {
    const cur = h.cur;
    if (!cur)
        return;
    const list = [...new Set(slots)].slice(0, 80).filter((s) => s >= 0 && s !== RESULT && (s <= 50 || s - BOX < h.win.items.length) && accepts(h, s, cur) && (!readSlot(h, s) || same(readSlot(h, s), cur))).slice(0, cur.n);
    if (!list.length)
        return;
    const each = button === 1 ? 1 : Math.floor(cur.n / list.length);
    let left = cur.n;
    for (const s of list) {
        const o = readSlot(h, s), n = Math.min(each, Math.min(maxOf(cur), room(h, s)) - (o?.n ?? 0), left);
        if (n <= 0)
            continue;
        writeSlot(h, s, { ...cur, n: (o?.n ?? 0) + n });
        left -= n;
    }
    h.cur = left > 0 ? { ...cur, n: left } : null;
    k.changed();
}
/** The recipe book: moves the ingredients of recipe `r` from the bag into the grid. */
export function fillRecipe(h, r, all, k) {
    const rec = RECIPES[r], size = gridSize(h);
    if (!rec || (h.win.kind !== "bench" && h.win.kind !== "bag"))
        return;
    if (rec.loose ? rec.cells.length > size * size : rec.w > size || rec.h > size)
        return;
    for (let i = 0; i < 9; i++)
        if (h.grid[i]) {
            const l = give(h, h.grid[i]);
            if (l)
                return;
            h.grid[i] = null;
        }
    for (let round = 0; round < (all ? 64 : 1); round++) {
        const plan = [], used = new Map();
        let ok = true;
        rec.cells.forEach((c, i) => { if (!ok || c === null)
            return; const cell = rec.loose ? Math.floor(i / size) * 3 + (i % size) : Math.floor(i / rec.w) * 3 + (i % rec.w), have = h.grid[cell]; const f = ALL.find((q) => { const o = h.inv[q]; return matches(c, o) && o.n > (used.get(q) ?? 0) && (!have || (same(have, o) && have.n < maxOf(have))); }); if (f === undefined) {
            ok = false;
            return;
        } used.set(f, (used.get(f) ?? 0) + 1); plan.push([f, cell]); });
        if (!ok)
            break;
        for (const [f, cell] of plan) {
            const o = h.inv[f];
            h.grid[cell] = h.grid[cell] ? { ...h.grid[cell], n: h.grid[cell].n + 1 } : { ...o, n: 1 };
            h.inv[f] = o.n > 1 ? { ...o, n: o.n - 1 } : null;
        }
    }
    k.changed();
}
/** A short fingerprint of everything a player can see in their windows, so the browser can tell when its guess was wrong. */
export function slotSum(h) { let a = 7; const add = (t) => { for (let i = 0; i < t.length; i++)
    a = (Math.imul(a, 31) + t.charCodeAt(i)) | 0; }; const one = (s) => add(s ? `${s.i},${s.n},${s.d || 0},${s.nm || ""},${s.w || 0},${s.e ? Object.keys(s.e).sort().map((k) => k + s.e[k]).join() : ""};` : "-"); for (let k = 0; k < 41; k++)
    one(h.inv[k] ?? null); for (let k = 0; k < 9; k++)
    one(h.grid[k] ?? null); h.win.items.forEach(one); one(h.cur); return a; }
