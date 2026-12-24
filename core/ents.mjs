// Made from src/loam/core/ents.ts by scripts/loam/sync-core.mjs. Change that file, not this one.
export const SNEAK = 1, SPRINT = 2, FIRE = 4, USING = 8, GLIDE = 16, BABY = 32, SIT = 64, ANGRY = 128;
const S = (o) => ({ dmg: 0, hostile: false, foe: "", xp: 2, drops: [], ...o });
export const MOBS = {
    woolly: S({ label: "Woolly", hp: 8, w: 0.9, h: 1.3, speed: 0.17, eat: ["wheat"], drops: [["raw_mutton", 1, 2]] }),
    moobull: S({ label: "Moobull", hp: 10, w: 0.9, h: 1.4, speed: 0.15, eat: ["wheat"], drops: [["raw_beef", 1, 3], ["leather", 0, 2]] }),
    snorf: S({ label: "Snorf", hp: 10, w: 0.9, h: 0.9, speed: 0.18, eat: ["carrot", "potato", "beetroot"], drops: [["raw_pork", 1, 3]] }),
    clucket: S({ label: "Clucket", hp: 4, w: 0.4, h: 0.7, speed: 0.18, eat: ["wheat_seeds", "beet_seeds"], drops: [["raw_drumstick", 1, 1], ["feather", 0, 2]] }),
    hopkin: S({ label: "Hopkin", hp: 3, w: 0.4, h: 0.5, speed: 0.24, eat: ["carrot", "dandelion"], drops: [["leather", 0, 1], ["rabbit_foot", 1, 1, 0.12]] }),
    fennick: S({ label: "Fennick", hp: 8, w: 0.6, h: 0.75, speed: 0.24, dmg: 4, eat: ["berries"], drops: [] }),
    gloomfin: S({ label: "Gloomfin", hp: 10, w: 0.8, h: 0.8, speed: 0.12, swim: true, drops: [["black_dye", 1, 3], ["raw_fish", 0, 2]] }),
    shambler: S({ label: "Shambler", hp: 20, w: 0.6, h: 1.95, speed: 0.2, dmg: 3, hostile: true, foe: "undead", xp: 5, burns: true, follow: 35, drops: [["spoiled_meat", 0, 2], ["iron_ingot", 1, 1, 0.02], ["carrot", 1, 1, 0.02], ["potato", 1, 1, 0.02]] }),
    rattlebow: S({ label: "Rattlebow", hp: 20, w: 0.6, h: 1.99, speed: 0.21, dmg: 3, hostile: true, foe: "undead", xp: 5, burns: true, follow: 16, drops: [["bone", 0, 2], ["arrow", 0, 2], ["bow", 1, 1, 0.05]] }),
    skitter: S({ label: "Skitter", hp: 16, w: 1.4, h: 0.9, speed: 0.26, dmg: 2, hostile: true, foe: "bug", xp: 5, follow: 16, drops: [["string", 0, 2], ["spider_eye", 1, 1, 0.33]] }),
    fizzwick: S({ label: "Fizzwick", hp: 20, w: 0.6, h: 1.5, speed: 0.21, hostile: true, xp: 5, follow: 16, drops: [["gunpowder", 0, 2]] }),
    blinkling: S({ label: "Blinkling", hp: 40, w: 0.6, h: 2.6, speed: 0.27, dmg: 7, hostile: true, xp: 5, follow: 40, drops: [["blink_pearl", 0, 1]] }),
    ooze: S({ label: "Ooze", hp: 16, w: 2.04, h: 2.04, speed: 0.2, dmg: 4, hostile: true, xp: 4, follow: 16, drops: [["slime_goo", 0, 2]] }),
    emberling: S({ label: "Emberling", hp: 20, w: 0.6, h: 1.8, speed: 0.2, dmg: 6, hostile: true, xp: 10, follow: 40, fly: true, fireproof: true, drops: [["ember_rod", 0, 1]] }),
    ashwalker: S({ label: "Ashwalker", hp: 20, w: 0.6, h: 1.95, speed: 0.22, dmg: 7, hostile: true, foe: "undead", xp: 5, follow: 32, fireproof: true, drops: [["spoiled_meat", 0, 1], ["gold_nugget", 0, 2], ["gold_ingot", 1, 1, 0.03]] }),
    tinker: S({ label: "Tinker", hp: 20, w: 0.6, h: 1.9, speed: 0.14, xp: 0, drops: [] }),
    sovereign: S({ label: "Ember Sovereign", hp: 220, w: 1.8, h: 3.4, speed: 0.24, dmg: 9, hostile: true, xp: 500, follow: 60, fly: true, fireproof: true, kb: 0.9, foe: "undead", drops: [["heartseed", 1, 1], ["ember_crown", 1, 1], ["diamond", 4, 8]] }),
};
export const MOB_IDS = Object.keys(MOBS);
