// Made from src/loam/core/blocks.ts by scripts/loam/sync-core.mjs. Change that file, not this one.
/** Every block. A block in the world is one 16-bit number: id * 16 + state. New blocks go at the END so saved worlds stay correct. */
export const CS = 16, WH = 160, SEA = 62;
export const BLOCKS = [];
const byName = new Map();
const title = (s) => s.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
function def(name, o = {}, label = title(name)) {
    const t = o.tex ?? name, a = Array.isArray(t) ? t : [t, t, t, t], shape = o.shape ?? "cube", cube = shape === "cube";
    const solid = o.solid ?? !["air", "cross", "liquid", "torch", "crop", "portal"].includes(shape);
    const d = {
        id: BLOCKS.length, name, label, shape, tex: [a[0], a[1] ?? a[0], a[2] ?? a[0], a[3] ?? a[2] ?? a[0]],
        hard: o.hard ?? 1, tool: o.tool ?? "", tier: o.tier ?? 0, need: o.need ?? false, mat: o.mat ?? "stone", light: o.light ?? 0, blast: o.blast ?? (o.hard ?? 1) * 1.6,
        solid, opaque: o.opaque ?? cube, see: o.see ?? false, replace: o.replace ?? false, gravity: o.gravity ?? false, tint: o.tint ?? 0,
        drop: o.drop === undefined ? [{ item: name }] : o.drop, xp: o.xp ?? [0, 0], cat: o.cat ?? "building", hidden: o.hidden ?? false, slip: o.slip ?? 0.6, sup: o.sup ?? "",
        axis: o.axis ?? false, face: o.face ?? false, burn: o.burn ?? 0, climb: o.climb ?? false, filter: o.filter ?? (cube && !o.see ? 15 : 0),
    };
    BLOCKS.push(d);
    byName.set(name, d);
    return d;
}
const stone = (h = 1.5, tier = 0) => ({ hard: h, tool: "pickaxe", need: true, tier, mat: "stone", blast: h * 4 });
const wood = (h = 2) => ({ hard: h, tool: "axe", mat: "wood", burn: 300 });
const dirt = (h = 0.5) => ({ hard: h, tool: "shovel", mat: "dirt" });
const plant = { shape: "cross", hard: 0, mat: "leaf", opaque: false, cat: "nature", sup: "soil" };
const none = [];
def("air", { shape: "air", hidden: true, replace: true, opaque: false, drop: none });
def("stone", { ...stone(), drop: [{ item: "cobblestone" }] });
def("grass", { ...dirt(0.6), tex: ["grass_top", "dirt", "grass_side"], mat: "grass", tint: 1, drop: [{ item: "dirt" }], cat: "nature" }, "Grass");
def("dirt", { ...dirt(), cat: "nature" });
def("coarse_dirt", { ...dirt(), cat: "nature" });
def("podzol", { ...dirt(), tex: ["podzol_top", "dirt", "podzol_side"], drop: [{ item: "dirt" }], cat: "nature" }, "Forest Floor");
def("bedrock", { hard: -1, blast: 1e9, drop: none, cat: "nature" });
def("water", { shape: "liquid", hidden: true, replace: true, opaque: false, hard: -1, blast: 500, mat: "water", tint: 3, drop: none, filter: 2 });
def("lava", { shape: "liquid", hidden: true, replace: true, opaque: false, hard: -1, blast: 500, mat: "water", light: 15, drop: none });
def("sand", { hard: 0.5, tool: "shovel", mat: "sand", gravity: true, cat: "nature" });
def("red_sand", { hard: 0.5, tool: "shovel", mat: "sand", gravity: true, cat: "nature" });
def("gravel", { hard: 0.6, tool: "shovel", mat: "gravel", gravity: true, cat: "nature", drop: [{ item: "flint", chance: 0.1 }, { item: "gravel" }] });
def("clay", { hard: 0.6, tool: "shovel", mat: "dirt", cat: "nature", drop: [{ item: "clay_ball", min: 4, max: 4 }] });
def("snow_block", { hard: 0.2, tool: "shovel", mat: "snow", tex: "snow", cat: "nature" });
def("snow_layer", { shape: "layer", hard: 0.1, tool: "shovel", mat: "snow", tex: "snow", opaque: false, replace: true, solid: false, cat: "nature", sup: "solid", drop: [{ item: "snowball" }] }, "Snow");
def("ice", { hard: 0.5, tool: "pickaxe", mat: "glass", opaque: false, see: true, slip: 0.98, cat: "nature", drop: none, filter: 1 });
def("packed_ice", { hard: 0.5, tool: "pickaxe", mat: "glass", slip: 0.98, cat: "nature" });
def("cobblestone", stone(2));
def("mossy_cobblestone", stone(2));
for (const n of ["granite", "diorite", "andesite"]) {
    def(n, stone());
    def("polished_" + n, stone());
}
def("smooth_stone", stone(2));
def("stone_bricks", stone());
def("mossy_stone_bricks", stone());
def("cracked_stone_bricks", stone());
def("carved_stone_bricks", stone());
def("sandstone", { ...stone(0.8), tex: ["sandstone_top", "sandstone_top", "sandstone"] });
def("cut_sandstone", { ...stone(0.8), tex: ["sandstone_top", "sandstone_top", "cut_sandstone"] });
def("carved_sandstone", { ...stone(0.8), tex: ["sandstone_top", "sandstone_top", "carved_sandstone"] });
def("red_sandstone", { ...stone(0.8), tex: ["red_sandstone_top", "red_sandstone_top", "red_sandstone"] });
def("bricks", stone(2));
def("obsidian", { ...stone(50, 3), blast: 6000 });
def("terracotta", stone(1.25));
const ore = (t, drop, xp) => ({ ...stone(3, t), drop, xp, cat: "nature" });
def("coal_ore", ore(0, [{ item: "coal" }], [0, 2]));
def("iron_ore", { ...ore(1, [], [0, 0]), drop: undefined });
def("gold_ore", { ...ore(2, [], [0, 0]), drop: undefined });
def("diamond_ore", ore(2, [{ item: "diamond" }], [3, 7]));
def("emerald_ore", ore(2, [{ item: "emerald" }], [3, 7]));
def("lapis_ore", ore(1, [{ item: "lapis", min: 4, max: 8 }], [2, 5]));
def("spark_ore", { ...ore(2, [{ item: "spark_dust", min: 4, max: 5 }], [1, 5]), light: 3 }, "Sparkstone Ore");
for (const [n, t] of [["coal", 0], ["iron", 1], ["gold", 2], ["diamond", 2], ["emerald", 2], ["lapis", 1]])
    def(n + "_block", { ...stone(5, t), mat: n === "coal" || n === "lapis" ? "stone" : "metal", burn: n === "coal" ? 16000 : 0 }, "Block of " + title(n));
def("spark_block", { ...stone(5), light: 9 }, "Block of Sparkstone");
export const WOODS = ["oak", "birch", "pine", "kapok", "acacia", "duskwood"];
const ap = { oak: 0.005, duskwood: 0.005 };
for (const w of WOODS) {
    def(w + "_log", { ...wood(), tex: [w + "_log_top", w + "_log_top", w + "_log"], axis: true, cat: "nature" });
    def(w + "_planks", wood());
    def(w + "_leaves", { hard: 0.2, tool: "shears", mat: "leaf", opaque: false, see: true, tint: 2, cat: "nature", filter: 1, burn: 0, drop: [{ item: w + "_sapling", chance: 0.05 }, { item: "stick", chance: 0.02 }, ...(ap[w] ? [{ item: "apple", chance: ap[w] * 3 }] : [])] });
    def(w + "_sapling", { ...plant, burn: 100 });
    def(w + "_slab", { ...wood(), shape: "slab", tex: w + "_planks", opaque: false, burn: 150 });
    def(w + "_stairs", { ...wood(), shape: "stairs", tex: w + "_planks", opaque: false, face: true });
    def(w + "_fence", { ...wood(), shape: "fence", tex: w + "_planks", opaque: false, cat: "decoration" });
    def(w + "_gate", { ...wood(), shape: "gate", tex: w + "_planks", opaque: false, face: true, cat: "decoration" }, title(w) + " Fence Gate");
    def(w + "_door", { ...wood(3), shape: "door", tex: [w + "_door_top", w + "_door", w + "_door", w + "_door"], opaque: false, face: true, cat: "decoration", sup: "solid" });
}
for (const [n, t, h] of [["stone", "smooth_stone", 2], ["cobblestone", "cobblestone", 2], ["brick", "bricks", 2], ["stone_brick", "stone_bricks", 1.5], ["sandstone", "sandstone", 0.8]]) {
    const tex = n === "sandstone" ? ["sandstone_top", "sandstone_top", "sandstone"] : t;
    def(n + "_slab", { ...stone(h), shape: "slab", tex, opaque: false });
    def(n + "_stairs", { ...stone(h), shape: "stairs", tex, opaque: false, face: true });
}
export const COLOURS = ["white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray", "silver", "cyan", "purple", "blue", "brown", "green", "red", "black"];
for (const c of COLOURS)
    def(c + "_wool", { hard: 0.8, tool: "shears", mat: "wool", cat: "colour", burn: 100 });
for (const c of COLOURS)
    def(c + "_carpet", { shape: "layer", hard: 0.1, mat: "wool", tex: c + "_wool", opaque: false, cat: "colour", sup: "any" });
for (const c of COLOURS)
    def(c + "_glass", { hard: 0.3, mat: "glass", opaque: false, see: true, drop: none, cat: "colour" });
for (const c of COLOURS)
    def(c + "_plaster", { ...stone(1.8), cat: "colour" });
def("glass", { hard: 0.3, mat: "glass", opaque: false, see: true, drop: none });
def("glass_pane", { shape: "pane", hard: 0.3, mat: "glass", tex: "glass", opaque: false, drop: none, cat: "decoration" });
def("iron_bars", { ...stone(5), shape: "pane", mat: "metal", opaque: false, cat: "decoration" });
def("bookshelf", { ...wood(1.5), tex: ["oak_planks", "oak_planks", "bookshelf"], drop: [{ item: "book", min: 3, max: 3 }] });
def("workbench", { ...wood(2.5), tex: ["workbench_top", "oak_planks", "workbench_side", "workbench_front"], face: true, cat: "tools" });
def("furnace", { ...stone(3.5), tex: ["furnace_top", "furnace_top", "furnace_side", "furnace_front"], face: true, cat: "tools" });
def("furnace_lit", { ...stone(3.5), tex: ["furnace_top", "furnace_top", "furnace_side", "furnace_front_lit"], face: true, light: 13, hidden: true, drop: [{ item: "furnace" }] }, "Furnace");
def("chest", { ...wood(2.5), shape: "chest", tex: ["chest_top", "chest_top", "chest_side", "chest_front"], opaque: false, face: true, cat: "tools" });
def("rune_table", { ...stone(5), shape: "table", tex: ["rune_table_top", "obsidian", "rune_table_side"], opaque: false, light: 7, cat: "tools", blast: 6000 });
def("anvil", { ...stone(5), shape: "anvil", tex: ["anvil_top", "iron_block", "anvil_side"], mat: "metal", opaque: false, gravity: true, face: true, cat: "tools", blast: 6000 });
def("bed", { shape: "bed", hard: 0.2, mat: "wood", tex: ["bed_foot_top", "oak_planks", "bed_side", "bed_head_top"], opaque: false, face: true, cat: "tools", sup: "solid" });
def("torch", { shape: "torch", hard: 0, mat: "wood", light: 14, opaque: false, cat: "decoration", sup: "torch" });
def("ladder", { ...wood(0.4), shape: "ladder", opaque: false, face: true, climb: true, cat: "decoration", sup: "wall", burn: 0 });
for (const w of ["oak", "iron"])
    def(w + "_trapdoor", { ...(w === "oak" ? wood(3) : { ...stone(5), mat: "metal" }), shape: "trapdoor", opaque: false, face: true, cat: "decoration" });
def("boomkeg", { hard: 0, mat: "leaf", tex: ["boomkeg_top", "boomkeg_top", "boomkeg"], blast: 0, cat: "tools" });
def("spawner", { ...stone(5), shape: "spawner", mat: "metal", opaque: false, drop: none, xp: [15, 40], hidden: true });
def("tall_grass", { ...plant, tint: 1, replace: true, drop: [{ item: "wheat_seeds", chance: 0.125 }] });
def("fern", { ...plant, tint: 1, replace: true, drop: [{ item: "wheat_seeds", chance: 0.125 }] });
def("dead_bush", { ...plant, replace: true, sup: "sand", drop: [{ item: "stick", min: 0, max: 2 }] });
export const FLOWERS = ["dandelion", "poppy", "bluebell", "daisy", "tulip", "allium", "moonpetal", "cornflower"];
for (const f of FLOWERS)
    def(f, f === "moonpetal" ? { ...plant, light: 4 } : plant);
def("brown_mushroom", { ...plant, light: 1, sup: "solid" });
def("red_mushroom", { ...plant, sup: "solid" });
def("sugar_cane", { ...plant, sup: "cane" });
def("lily_pad", { shape: "lily", hard: 0, mat: "leaf", opaque: false, solid: true, cat: "nature", sup: "water", tint: 0 });
def("cactus", { shape: "cactus", hard: 0.4, mat: "wool", tex: ["cactus_top", "cactus_top", "cactus_side"], opaque: false, cat: "nature", sup: "cactus" });
def("pumpkin", { ...wood(1), tex: ["pumpkin_top", "pumpkin_top", "pumpkin_side"], burn: 0, cat: "nature" });
def("lantern_pumpkin", { ...wood(1), tex: ["pumpkin_top", "pumpkin_top", "pumpkin_side", "pumpkin_face"], face: true, light: 15, burn: 0, cat: "decoration" }, "Pumpkin Lantern");
def("melon", { ...wood(1), tex: ["melon_top", "melon_top", "melon_side"], burn: 0, cat: "nature", drop: [{ item: "melon_slice", min: 3, max: 7 }] });
def("hay_bale", { hard: 0.5, mat: "grass", tex: ["hay_top", "hay_top", "hay_side"], axis: true, cat: "decoration" });
def("farmland", { shape: "farmland", hard: 0.6, tool: "shovel", mat: "dirt", tex: ["farmland", "dirt", "dirt"], opaque: false, hidden: true, drop: [{ item: "dirt" }] });
def("dirt_path", { shape: "path", hard: 0.65, tool: "shovel", mat: "grass", tex: ["path_top", "dirt", "path_side"], opaque: false, drop: [{ item: "dirt" }], cat: "nature" });
const crop = (o) => ({ shape: "crop", hard: 0, mat: "leaf", opaque: false, hidden: true, sup: "farmland", ...o });
def("wheat", crop({ drop: [{ item: "wheat_seeds" }] }));
def("carrots", crop({ drop: [{ item: "carrot" }] }));
def("potatoes", crop({ drop: [{ item: "potato" }] }));
def("beetroots", crop({ drop: [{ item: "beet_seeds" }] }));
def("berry_bush", { ...plant, tex: "berry_bush", drop: [{ item: "berries", min: 1, max: 2 }] });
def("glowrock", { hard: 0.3, mat: "glass", light: 15, cat: "decoration", drop: [{ item: "glow_dust", min: 2, max: 4 }] });
def("moonlamp", { hard: 0.3, mat: "glass", light: 15, cat: "decoration" });
def("cinderstone", { ...stone(0.4), cat: "nature" });
def("ember_sand", { hard: 0.5, tool: "shovel", mat: "sand", cat: "nature" });
def("cinder_bricks", stone(2));
def("cinder_brick_slab", { ...stone(2), shape: "slab", tex: "cinder_bricks", opaque: false });
def("cinder_brick_stairs", { ...stone(2), shape: "stairs", tex: "cinder_bricks", opaque: false, face: true });
def("cinder_brick_fence", { ...stone(2), shape: "fence", tex: "cinder_bricks", opaque: false, cat: "decoration" });
def("quartz_ore", ore(0, [{ item: "quartz" }], [2, 5]));
def("quartz_block", stone(0.8));
def("quartz_pillar", { ...stone(0.8), tex: ["quartz_block", "quartz_block", "quartz_pillar"], axis: true });
def("magma_rock", { ...stone(0.5), light: 3, cat: "nature" });
def("ember_wart", { ...plant, sup: "ember", light: 5 });
def("gateway", { shape: "portal", hard: -1, light: 11, opaque: false, hidden: true, drop: none, mat: "glass" });
def("sponge", { hard: 0.6, mat: "wool", cat: "decoration" });
def("bone_block", { ...stone(2), tex: ["bone_top", "bone_top", "bone_side"], axis: true });
def("arena_wall", { hard: -1, blast: 1e9, tex: "stone_bricks", hidden: true, drop: none }, "Arena Wall");
def("arena_barrier", { hard: -1, blast: 1e9, tex: "glass", opaque: false, see: true, hidden: true, drop: none }, "Arena Barrier");
def("crown_altar", { hard: -1, blast: 1e9, shape: "table", tex: ["altar_top", "obsidian", "altar_side"], light: 10, opaque: false, hidden: true, drop: none }, "Ember Altar");
export const B = Object.fromEntries(BLOCKS.map((b) => [b.name, b.id]));
export const bdef = (v) => BLOCKS[v >> 4] ?? BLOCKS[0];
export const blockByName = (n) => byName.get(n);
export const bv = (name, meta = 0) => { const d = byName.get(name); if (!d)
    throw new Error("No block " + name); return (d.id << 4) | meta; };
/** Fast lookups for the hot loops. */
export const OPAQUE = Uint8Array.from(BLOCKS, (b) => (b.opaque ? 1 : 0)), SOLID = Uint8Array.from(BLOCKS, (b) => (b.solid ? 1 : 0)), LIGHT = Uint8Array.from(BLOCKS, (b) => b.light), FILTER = Uint8Array.from(BLOCKS, (b) => b.filter);
export const AIR = 0, WATER = B.water, LAVA = B.lava;
export const isLiquid = (v) => v >> 4 === WATER || v >> 4 === LAVA;
/** Facing 0 south(+z) 1 west(-x) 2 north(-z) 3 east(+x). */
export const DIRX = [0, -1, 0, 1], DIRZ = [1, 0, -1, 0];
export const yawFacing = (yaw) => ((Math.floor((yaw / (Math.PI * 2)) * 4 + 0.5) % 4) + 4) % 4;
const FULL = [[0, 0, 0, 1, 1, 1]], NONE = [];
const cen = (w, h) => [0.5 - w / 2, 0, 0.5 - w / 2, 0.5 + w / 2, h, 0.5 + w / 2];
const side = (f, t) => (f === 0 ? [0, 0, 1 - t, 1, 1, 1] : f === 1 ? [0, 0, 0, t, 1, 1] : f === 2 ? [0, 0, 0, 1, 1, t] : [1 - t, 0, 0, 1, 1, 1]);
export const connects = (shape, o, dir) => { const d = bdef(o); if (d.shape === shape && (shape !== "fence" || (d.mat === "wood") === true || true))
    return true; if (shape === "fence" && d.shape === "gate")
    return (o & 1) !== (dir & 1); return d.opaque || (shape === "pane" && d.see && d.mat === "glass"); };
/** Solid boxes of a block. `nb` gives the block one step away in direction 0-3 (only fences and panes look at it). */
export function boxes(v, nb, forSelect = false) {
    const d = BLOCKS[v >> 4], m = v & 15;
    if (!d)
        return NONE;
    if (!forSelect && !d.solid)
        return NONE;
    switch (d.shape) {
        case "air":
        case "liquid":
        case "portal": return NONE;
        case "cube":
        case "spawner": return FULL;
        case "slab": return m & 1 ? FULL : [m & 8 ? [0, 0.5, 0, 1, 1, 1] : [0, 0, 0, 1, 0.5, 1]];
        case "stairs": {
            const up = m & 4, f = m & 3, b = f === 0 ? [0, 0, 0.5, 1, 1, 1] : f === 1 ? [0, 0, 0, 0.5, 1, 1] : f === 2 ? [0, 0, 0, 1, 1, 0.5] : [0.5, 0, 0, 1, 1, 1];
            return [up ? [0, 0.5, 0, 1, 1, 1] : [0, 0, 0, 1, 0.5, 1], [b[0], up ? 0 : 0.5, b[2], b[3], up ? 0.5 : 1, b[5]]];
        }
        case "fence": {
            const h = forSelect ? 1 : 1.5, r = [[0.375, 0, 0.375, 0.625, h, 0.625]];
            if (nb)
                for (let i = 0; i < 4; i++)
                    if (connects("fence", nb(i), i))
                        r.push(i === 0 ? [0.375, 0, 0.5, 0.625, h, 1] : i === 1 ? [0, 0, 0.375, 0.5, h, 0.625] : i === 2 ? [0.375, 0, 0, 0.625, h, 0.5] : [0.5, 0, 0.375, 1, h, 0.625]);
            return r;
        }
        case "pane": {
            const r = [];
            if (nb)
                for (let i = 0; i < 4; i++)
                    if (connects("pane", nb(i), i))
                        r.push(i === 0 ? [0.4375, 0, 0.4375, 0.5625, 1, 1] : i === 1 ? [0, 0, 0.4375, 0.5625, 1, 0.5625] : i === 2 ? [0.4375, 0, 0, 0.5625, 1, 0.5625] : [0.4375, 0, 0.4375, 1, 1, 0.5625]);
            return r.length ? r : [[0.4375, 0, 0, 0.5625, 1, 1], [0, 0, 0.4375, 1, 1, 0.5625]];
        }
        case "gate": {
            if (m & 4 && !forSelect)
                return NONE;
            const h = forSelect ? 1 : 1.5;
            return [m & 1 ? [0.375, 0, 0, 0.625, h, 1] : [0, 0, 0.375, 1, h, 0.625]];
        }
        case "door": {
            const f = m & 3, open = m & 4;
            return [side(open ? (f + 1) & 3 : (f + 2) & 3, 0.1875)];
        }
        case "trapdoor": return m & 4 ? [side(m & 3, 0.1875)] : [m & 8 ? [0, 0.8125, 0, 1, 1, 1] : [0, 0, 0, 1, 0.1875, 1]];
        case "ladder": return [side((m + 2) & 3, 0.1875)];
        case "torch": {
            const w = m & 7;
            if (!w)
                return [[0.4, 0, 0.4, 0.6, 0.6, 0.6]];
            const f = w - 1;
            return [[0.5 - DIRX[f] * 0.35 - 0.15, 0.2, 0.5 - DIRZ[f] * 0.35 - 0.15, 0.5 - DIRX[f] * 0.35 + 0.15, 0.8, 0.5 - DIRZ[f] * 0.35 + 0.15]];
        }
        case "layer": return [[0, 0, 0, 1, d.name === "snow_layer" ? 0.125 * ((m & 7) + 1) : 0.0625, 1]];
        case "bed": return [[0, 0, 0, 1, 0.5625, 1]];
        case "chest": return [[0.0625, 0, 0.0625, 0.9375, 0.875, 0.9375]];
        case "cactus": return [cen(0.875, 0.9375)];
        case "farmland":
        case "path": return [[0, 0, 0, 1, 0.9375, 1]];
        case "lily": return [[0.0625, 0, 0.0625, 0.9375, 0.09375, 0.9375]];
        case "table": return [[0, 0, 0, 1, 0.75, 1]];
        case "anvil": return [m & 1 ? [0, 0, 0.125, 1, 1, 0.875] : [0.125, 0, 0, 0.875, 1, 1]];
        case "crop": return [[0, 0, 0, 1, 0.125 + (m & 7) * 0.11, 1]];
        case "cross": return [cen(0.7, 0.8)];
    }
    return FULL;
}
