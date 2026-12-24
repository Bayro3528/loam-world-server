// Made from src/loam/core/recipes.ts by scripts/loam/sync-core.mjs. Change that file, not this one.
import { COLOURS, WOODS, FLOWERS } from "./blocks.mjs";
import { ARMOUR, DYES, I, PARTS, TIERS, TIER_MAT, idef, st } from "./items.mjs";
/** Groups that accept several items. */
export const TAGS = {
    "#planks": WOODS.map((w) => w + "_planks"), "#log": WOODS.map((w) => w + "_log"), "#wool": COLOURS.map((c) => c + "_wool"), "#coal": ["coal", "charcoal"], "#cobble": ["cobblestone"],
};
const tagIds = {};
for (const [k, v] of Object.entries(TAGS))
    tagIds[k] = new Set(v.map((n) => I[n]));
export const matches = (want, s) => (want === null ? !s : !!s && (want[0] === "#" ? tagIds[want].has(s.i) : I[want] === s.i));
export const RECIPES = [];
const shaped = (out, n, rows, key) => { const w = rows[0].length; RECIPES.push({ out: st(out, n), w, h: rows.length, cells: rows.flatMap((r) => [...r].map((c) => (c === " " ? null : key[c]))), loose: false, cat: idef(I[out]).cat }); };
const loose = (out, n, ...cells) => RECIPES.push({ out: st(out, n), w: cells.length, h: 1, cells, loose: true, cat: idef(I[out]).cat });
const S = { "/": "stick" };
for (const w of WOODS) {
    const p = { P: w + "_planks", ...S };
    loose(w + "_planks", 4, w + "_log");
    shaped(w + "_slab", 6, ["PPP"], p);
    shaped(w + "_stairs", 4, ["P  ", "PP ", "PPP"], p);
    shaped(w + "_fence", 3, ["P/P", "P/P"], p);
    shaped(w + "_gate", 1, ["/P/", "/P/"], p);
    shaped(w + "_door", 3, ["PP", "PP", "PP"], p);
}
const P = { P: "#planks", ...S };
shaped("stick", 4, ["P", "P"], P);
shaped("workbench", 1, ["PP", "PP"], P);
shaped("chest", 1, ["PPP", "P P", "PPP"], P);
shaped("oak_trapdoor", 2, ["PPP", "PPP"], P);
shaped("ladder", 3, ["/ /", "///", "/ /"], S);
shaped("bowl", 4, ["P P", " P "], P);
shaped("boat", 1, ["P P", "PPP"], P);
shaped("torch", 4, ["C", "/"], { C: "#coal", ...S });
shaped("furnace", 1, ["CCC", "C C", "CCC"], { C: "cobblestone" });
shaped("bed", 1, ["WWW", "PPP"], { W: "#wool", P: "#planks" });
shaped("bookshelf", 1, ["PPP", "BBB", "PPP"], { P: "#planks", B: "book" });
shaped("rune_table", 1, [" B ", "DOD", "OOO"], { B: "book", D: "diamond", O: "obsidian" });
shaped("anvil", 1, ["BBB", " I ", "III"], { B: "iron_block", I: "iron_ingot" });
for (const [t] of Object.entries(TIERS)) {
    const k = { M: t === "wooden" ? "#planks" : TIER_MAT[t], ...S };
    shaped(t + "_sword", 1, ["M", "M", "/"], k);
    shaped(t + "_pickaxe", 1, ["MMM", " / ", " / "], k);
    shaped(t + "_axe", 1, ["MM", "M/", " /"], k);
    shaped(t + "_shovel", 1, ["M", "/", "/"], k);
    shaped(t + "_hoe", 1, ["MM", " /", " /"], k);
}
const am = { leather: "leather", golden: "gold_ingot", iron: "iron_ingot", diamond: "diamond" };
for (const a of Object.keys(ARMOUR))
    if (am[a]) {
        const k = { M: am[a] };
        [["MMM", "M M"], ["M M", "MMM", "MMM"], ["MMM", "M M", "M M"], ["M M", "M M"]].forEach((r, i) => shaped(a + "_" + PARTS[i], 1, r, k));
    }
shaped("bow", 1, [" /S", "/ S", " /S"], { S: "string", ...S });
shaped("arrow", 4, ["F", "/", "E"], { F: "flint", E: "feather", ...S });
shaped("shield", 1, ["PIP", "PPP", " P "], { P: "#planks", I: "iron_ingot" });
shaped("shears", 1, [" I", "I "], { I: "iron_ingot" });
loose("flint_and_steel", 1, "iron_ingot", "flint");
shaped("bucket", 1, ["I I", " I "], { I: "iron_ingot" });
shaped("fishing_rod", 1, ["  /", " /S", "/ S"], { S: "string", ...S });
shaped("compass", 1, [" I ", "ISI", " I "], { I: "iron_ingot", S: "spark_dust" });
shaped("clock", 1, [" G ", "GSG", " G "], { G: "gold_ingot", S: "spark_dust" });
shaped("whistle", 1, ["BB", " F"], { B: "bone", F: "feather" });
shaped("name_tag", 1, ["SP", " P"], { S: "string", P: "paper" });
for (const [b, i] of [["coal", "coal"], ["iron", "iron_ingot"], ["gold", "gold_ingot"], ["diamond", "diamond"], ["emerald", "emerald"], ["lapis", "lapis"], ["spark", "spark_dust"]]) {
    shaped(b + "_block", 1, ["III", "III", "III"], { I: i });
    loose(i, 9, b + "_block");
}
shaped("gold_ingot", 1, ["NNN", "NNN", "NNN"], { N: "gold_nugget" });
loose("gold_nugget", 9, "gold_ingot");
shaped("iron_bars", 16, ["III", "III"], { I: "iron_ingot" });
shaped("iron_trapdoor", 1, ["II", "II"], { I: "iron_ingot" });
shaped("glass_pane", 16, ["GGG", "GGG"], { G: "glass" });
shaped("glass_flask", 3, ["G G", " G "], { G: "glass" });
shaped("stone_bricks", 4, ["SS", "SS"], { S: "stone" });
shaped("smooth_stone", 4, ["SS", "SS"], { S: "stone_bricks" });
shaped("carved_stone_bricks", 1, ["S", "S"], { S: "stone_brick_slab" });
loose("mossy_stone_bricks", 1, "stone_bricks", "fern");
loose("mossy_cobblestone", 1, "cobblestone", "fern");
shaped("sandstone", 1, ["SS", "SS"], { S: "sand" });
shaped("red_sandstone", 1, ["SS", "SS"], { S: "red_sand" });
shaped("cut_sandstone", 4, ["SS", "SS"], { S: "sandstone" });
shaped("carved_sandstone", 1, ["S", "S"], { S: "sandstone_slab" });
shaped("bricks", 1, ["BB", "BB"], { B: "brick" });
shaped("clay", 1, ["CC", "CC"], { C: "clay_ball" });
for (const [n, m] of [["stone", "stone"], ["cobblestone", "cobblestone"], ["brick", "bricks"], ["stone_brick", "stone_bricks"], ["sandstone", "sandstone"], ["cinder_brick", "cinder_bricks"]]) {
    shaped(n + "_slab", 6, ["MMM"], { M: m });
    shaped(n + "_stairs", 4, ["M  ", "MM ", "MMM"], { M: m });
}
for (const r of ["granite", "diorite", "andesite"])
    shaped("polished_" + r, 4, ["SS", "SS"], { S: r });
loose("diorite", 2, "cobblestone", "quartz");
loose("andesite", 2, "diorite", "cobblestone");
loose("granite", 1, "diorite", "quartz");
shaped("cinder_bricks", 1, ["BB", "BB"], { B: "cinder_brick" });
shaped("cinder_brick_fence", 6, ["BBB", "BBB"], { B: "cinder_bricks" });
shaped("quartz_block", 1, ["QQ", "QQ"], { Q: "quartz" });
shaped("quartz_pillar", 2, ["Q", "Q"], { Q: "quartz_block" });
shaped("glowrock", 1, ["GG", "GG"], { G: "glow_dust" });
shaped("moonlamp", 1, ["QGQ", "GLG", "QGQ"], { Q: "quartz", G: "glow_dust", L: "lapis" });
shaped("lantern_pumpkin", 1, ["P", "T"], { P: "pumpkin", T: "torch" });
shaped("snow_block", 1, ["SS", "SS"], { S: "snowball" });
shaped("snow_layer", 6, ["SSS"], { S: "snow_block" });
shaped("packed_ice", 1, ["II", "II"], { I: "ice" });
shaped("boomkeg", 1, ["GSG", "SGS", "GSG"], { G: "gunpowder", S: "sand" });
shaped("white_wool", 1, ["SS", "SS"], { S: "string" });
shaped("hay_bale", 1, ["WWW", "WWW", "WWW"], { W: "wheat" });
loose("wheat", 9, "hay_bale");
shaped("melon", 1, ["MMM", "MMM", "MMM"], { M: "melon_slice" });
shaped("bone_block", 1, ["BBB", "BBB", "BBB"], { B: "bone_meal" });
shaped("coarse_dirt", 4, ["DG", "GD"], { D: "dirt", G: "gravel" });
for (const c of COLOURS) {
    if (c !== "white")
        loose(c + "_wool", 1, "white_wool", DYES[c]);
    shaped(c + "_carpet", 3, ["WW"], { W: c + "_wool" });
    shaped(c + "_glass", 8, ["GGG", "GDG", "GGG"], { G: "glass", D: DYES[c] });
    shaped(c + "_plaster", 8, ["GSG", "SDS", "GSG"], { G: "gravel", S: "sand", D: DYES[c] });
}
for (const [f, d, n] of [["dandelion", "yellow_dye", 1], ["poppy", "red_dye", 1], ["bluebell", "blue", 1], ["daisy", "silver_dye", 1], ["tulip", "orange_dye", 1], ["allium", "magenta_dye", 1], ["moonpetal", "light_blue_dye", 2], ["beetroot", "red_dye", 1]])
    loose(d === "blue" ? "lapis" : d, n, f);
loose("lapis", 1, "cornflower");
loose("bone_meal", 3, "bone");
loose("orange_dye", 2, "yellow_dye", "red_dye");
loose("lime_dye", 2, "green_dye", "bone_meal");
loose("pink_dye", 2, "red_dye", "bone_meal");
loose("gray_dye", 2, "black_dye", "bone_meal");
loose("silver_dye", 2, "gray_dye", "bone_meal");
loose("cyan_dye", 2, "lapis", "green_dye");
loose("purple_dye", 2, "lapis", "red_dye");
loose("magenta_dye", 2, "purple_dye", "pink_dye");
loose("light_blue_dye", 2, "lapis", "bone_meal");
loose("black_dye", 1, "coal", "coal");
loose("brown_dye", 2, "orange_dye", "black_dye");
shaped("paper", 3, ["CCC"], { C: "sugar_cane" });
loose("book", 1, "paper", "paper", "paper", "leather");
loose("sugar", 1, "sugar_cane");
shaped("bread", 1, ["WWW"], { W: "wheat" });
shaped("cookie", 8, ["WBW"], { W: "wheat", B: "berries" });
loose("pumpkin_pie", 1, "pumpkin", "sugar", "egg");
loose("mushroom_stew", 1, "red_mushroom", "brown_mushroom", "bowl");
loose("beet_soup", 1, "beetroot", "beetroot", "beetroot", "beetroot", "bowl");
shaped("golden_apple", 1, ["GGG", "GAG", "GGG"], { G: "gold_ingot", A: "apple" });
shaped("golden_carrot", 1, ["NNN", "NCN", "NNN"], { N: "gold_nugget", C: "carrot" });
loose("ember_powder", 2, "ember_rod");
shaped("wings", 1, ["LEL", "LPL", "F F"], { L: "leather", E: "heartseed", P: "blink_pearl", F: "feather" });
for (const [b, a] of [["speed", "sugar"], ["strength", "ember_powder"], ["healing", "melon_slice"], ["fire_ward", "slime_goo"], ["leaping", "rabbit_foot"], ["night_eye", "golden_carrot"], ["water_lungs", "raw_fish"]])
    loose(b + "_brew", 1, "glass_flask", "ember_wart", a);
/** Finds what a crafting grid makes. */
export function craft(grid, size) {
    let x0 = size, y0 = size, x1 = -1, y1 = -1, count = 0;
    grid.forEach((s, i) => { if (!s)
        return; count++; const x = i % size, y = (i / size) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); });
    if (!count)
        return null;
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    for (const r of RECIPES) {
        if (r.loose) {
            if (r.cells.length !== count)
                continue;
            const left = r.cells.slice();
            let ok = true;
            for (const s of grid) {
                if (!s)
                    continue;
                const k = left.findIndex((c) => matches(c, s));
                if (k < 0) {
                    ok = false;
                    break;
                }
                left.splice(k, 1);
            }
            if (ok)
                return r;
            continue;
        }
        if (r.w !== w || r.h !== h)
            continue;
        for (const flip of [false, true]) {
            let ok = true;
            for (let y = 0; ok && y < h; y++)
                for (let x = 0; x < w; x++)
                    if (!matches(r.cells[y * w + (flip ? w - 1 - x : x)], grid[(y0 + y) * size + x0 + x])) {
                        ok = false;
                        break;
                    }
            if (ok)
                return r;
        }
    }
    // Two worn tools of the same kind make one better one.
    if (count === 2) {
        const [a, b] = grid.filter(Boolean);
        const d = idef(a.i);
        if (a.i === b.i && d.dur) {
            const left = d.dur - (a.d ?? 0) + d.dur - (b.d ?? 0) + Math.floor(d.dur * 0.05);
            const out = { i: a.i, n: 1 };
            if (left < d.dur)
                out.d = d.dur - left;
            return { out, w: 2, h: 1, cells: [], loose: true, cat: "" };
        }
    }
    return null;
}
/** Furnace recipes: input -> [output, experience]. */
export const SMELT = {};
const sm = (a, b, xp) => { SMELT[I[a]] = [I[b], xp]; };
sm("iron_ore", "iron_ingot", 0.7);
sm("gold_ore", "gold_ingot", 1);
sm("coal_ore", "coal", 0.1);
sm("diamond_ore", "diamond", 1);
sm("emerald_ore", "emerald", 1);
sm("lapis_ore", "lapis", 0.2);
sm("spark_ore", "spark_dust", 0.7);
sm("quartz_ore", "quartz", 0.2);
sm("cobblestone", "stone", 0.1);
sm("stone", "smooth_stone", 0.1);
sm("sand", "glass", 0.1);
sm("red_sand", "glass", 0.1);
sm("clay_ball", "brick", 0.3);
sm("clay", "terracotta", 0.35);
sm("cinderstone", "cinder_brick", 0.1);
sm("stone_bricks", "cracked_stone_bricks", 0.1);
sm("cactus", "green_dye", 0.2);
sm("sponge", "sponge", 0);
for (const w of WOODS)
    sm(w + "_log", "charcoal", 0.15);
sm("raw_beef", "steak", 0.35);
sm("raw_pork", "cooked_pork", 0.35);
sm("raw_mutton", "cooked_mutton", 0.35);
sm("raw_drumstick", "cooked_drumstick", 0.35);
sm("raw_fish", "cooked_fish", 0.35);
sm("potato", "baked_potato", 0.35);
delete SMELT[I.sponge];
export const fuelOf = (s) => (s ? idef(s.i).burn : 0);
export { FLOWERS };
