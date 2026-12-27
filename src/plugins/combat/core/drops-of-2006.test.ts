import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

const NPCS = join(__dirname, '../../../../data/config/npcs/imported');
interface Drop {
    itemKey?: string;
    table?: string;
    maker?: string;
    frequency: string;
    amount?: number;
    amountMax?: number;
    group?: string;
}
const npcs: Record<string, { drop_table?: Drop[] }> = Object.assign(
    {},
    ...readdirSync(NPCS).map(file => JSON.parse(readFileSync(join(NPCS, file), 'utf8'))),
);

/** Who once left ordinary bones alone, and what the sources of their time have for certain; each is in the drop_source of its config. */
it.each([
    // Its corpse while Tai Bwo Wannai Trio runs
    ['rs:monkey', ['rs:bones_monkey_normal', 'rs:monkey_corpse']],
    ['rs:iban_disciple', ['rs:bones', 'rs:zamorak_robe', 'rs:zamorak_robe:1035']],
    ['rs:dungeon_rat', ['rs:bones', 'rs:raw_rat_meat']],
    ['rs:dungeon_rat:224', ['rs:bones', 'rs:raw_rat_meat']],
    ['rs:blessed_giant_rat', ['rs:bones', 'rs:raw_rat_meat']],
    ['rs:giant_rat:748', ['rs:bones', 'rs:raw_rat_meat']],
    ['rs:ogre_merchant', ['rs:bones_big']],
    ['rs:ogre_shaman', ['rs:bones_big']],
    ['rs:lucien', []],
])('%s leaves what was theirs', (key, leaves) => {
    const certain = (npcs[key].drop_table ?? []).filter(({ frequency }) => frequency === 'always').map(({ itemKey }) => itemKey);
    expect(certain).toEqual(leaves);
});

it.each(['rs:ogre_trader', 'rs:ogre_trader:875', 'rs:ogre_trader:876', 'rs:ogre_merchant'])("%s has the ogre's seeds", key => {
    expect(npcs[key].drop_table).toEqual(npcs['rs:ogre'].drop_table);
});

it("has the guard bandit share the table of his camp's bandit", () => {
    expect(npcs['rs:guard_bandit'].drop_table).toEqual(npcs['rs:bandit'].drop_table);
});

/**
 * Nine whose tables were Old School's after its reworks of 2007 to 2025: how many of each fall, by tip.it's pages of September and October 2006
 * (rune-js-research, plans/server/review/changed-after-our-cache.md). What it writes without a number is one.
 */
const AMOUNTS: Record<string, Record<string, (number | [number, number])[]>> = {
    'rs:skeletal_wyvern': {
        coins: [[22, 250]],
        air_rune: [30],
        water_rune: [30],
        chaos_rune: [10],
        blood_rune: [7],
        law_rune: [[2, 3]],
        'pure_essence:noted': [60],
        lobster: [1],
        defence_potion_3: [1],
        'dragon_dagger:p+': [1],
        black_sword: [1],
        black_axe: [1],
        granite_legs: [1],
    },
    'rs:gargoyle': {
        coins: [11, 44, 132, 220, 440],
        fire_rune: [37, 75],
        chaos_rune: [15],
        death_rune: [5],
        steel_bar: [3],
        mithril_bar: [3],
        thread: [10],
        'pure_essence:noted': [35],
        granite_maul: [1],
        adamant_boots: [1],
        steel_2h_sword: [1],
    },
    'rs:dust_devil': {
        coins: [15, 25, 50, 60, 300],
        fire_rune: [37, 150],
        soul_rune: [2, 5],
        chaos_rune: [5],
        rune_arrow: [12],
        steel_axe: [1],
        'dragon_chainbody:3140': [1],
    },
    'rs:kurask': {
        coins: [[22, 690]],
        nature_rune: [5, 15, 30],
        'flax:noted': [25],
        limpwurt_root: [2],
        pineapple: [2],
        banana: [[1, 2]],
        adamant_platebody: [1],
        kurask_head: [1],
    },
    'rs:nechryael': { death_rune: [5, 10], chaos_rune: [37], thread: [10], rune_boots: [1], mithril_kiteshield: [1], steel_2h_sword: [1] },
    'rs:dark_beast': {
        coins: [64, 95, 152, 220],
        chaos_rune: [10],
        blood_rune: [7],
        death_rune: [[3, 5]],
        air_rune: [47],
        shark: [1, 2],
        adamantite_bar: [1],
        attack_potion_3: [1],
    },
    'rs:fever_spider': { grimy_kwuarm: [1], fever_spider_body: [1] },
    'rs:king_black_dragon': {
        black_dragonhide: [1],
        air_rune: [105],
        fire_rune: [105],
        blood_rune: [15],
        law_rune: [15],
        death_rune: [7],
        iron_arrow: [690],
        runite_bolt: [[2, 12]],
        'yew_logs:noted': [100],
        'coal:noted': [100],
        amulet_of_strength: [1],
        shark: [4],
    },
    'rs:giant_mole': { air_rune: [105], fire_rune: [105], mole_skin: [[1, 3]] },
};
/** What the reworks put in, and none of the pages has. */
const LATER = [
    ...['runite_ore', 'rune_platelegs', 'dust_rune', 'mystic_air_staff', 'battlestaff:noted', 'magic_logs:noted', 'dragon_platelegs'],
    ...['prayer_potion_4', 'papaya_fruit:noted', 'soft_clay:noted', 'red_d_hide_chaps', 'bass', 'amulet_of_power', 'ranarr_seed'],
];

describe('the nine whose tables were reworked after 2006', () => {
    const drops = (key: string): Drop[] => npcs[key].drop_table ?? [];

    it.each(Object.keys(AMOUNTS))('%s leaves as many of each as then, and nothing later', key => {
        const fall = drops(key);
        for (const [item, amounts] of Object.entries(AMOUNTS[key])) {
            const ours = fall
                .filter(({ itemKey }) => itemKey === `rs:${item}`)
                .map(({ amount = 1, amountMax }) => (amountMax === undefined ? amount : [amount, amountMax]))
                .sort((one, other) => Number(one) - Number(other));
            expect([item, ours]).toEqual([item, amounts]);
        }
        expect(fall.filter(({ itemKey }) => LATER.includes(itemKey?.replace('rs:', '') ?? ''))).toEqual([]);
    });

    it.each(Object.keys(AMOUNTS))('%s rolls its list once, and every line of it can come up', key => {
        const rolled = drops(key).filter(({ group }) => group !== undefined);
        expect(new Set(rolled.map(({ group }) => group)).size).toBe(1);
        const shares = rolled.map(({ frequency }) => frequency.split('/').map(Number)).map(([over, under]) => over / under);
        const upTo = shares.slice(0, -1).reduce((sum, share) => sum + share, 0);
        expect(upTo).toBeLessThan(1);
    });

    it.each([
        ['rs:kurask', 'rs:kurask:1609'],
        ['rs:gargoyle', 'rs:gargoyle:1611'],
        ['rs:skeletal_wyvern', 'rs:skeletal_wyvern:3071'],
    ])('%s and %s share theirs', (one, other) => {
        expect(drops(other)).toEqual(drops(one));
    });
});
