import { gameId } from '@engine/config/item-keys';
import type { Smithable } from '@plugins/skills/smithing/forging-types';

/** Anvil 2782, 2783, 4306 and 6150: no option of their own in the 435 cache, a bar is used on them. */
export const anvilIds: number[] = [2782, 2783, 4306, 6150];

/** The anvil's screen in the 435 cache: "What would you like to make?" */
export const ANVIL_WIDGET = 312;

export type Metal = 'bronze' | 'iron' | 'steel' | 'mithril' | 'adamant' | 'rune';
export const metals: Metal[] = ['bronze', 'iron', 'steel', 'mithril', 'adamant', 'rune'];

interface MetalDetails {
    bar: string;
    /** The level the bar is worked from. */
    level: number;
    /** Experience for each bar hammered. */
    xpPerBar: number;
    /** As the product message has it: "You hammer the <name> and make …". */
    name: string;
    /** As the level refusal has it: "an Iron Platebody". */
    title: string;
    /** The 2006 item keys' metal word, which is not always the same for every product. */
    key: string;
    /**
     * Varp 211 for this bar: screen 312's labels are white while it is above the product's offset from the bar
     * (their scripts compare against the bronze levels), so it is the Smithing level shifted by the bar (Lost City
     * 377's `modified_smith`).
     */
    modifiedLevel: (level: number) => number;
}

/** Lost City 377's smithing.struct (bar, name, xp per bar) and its smithing_anvil_interface. */
export const metalDetails: Record<Metal, MetalDetails> = {
    bronze: {
        bar: 'rs:bronze_bar',
        level: 1,
        xpPerBar: 12.5,
        name: 'bronze',
        title: 'Bronze',
        key: 'bronze',
        modifiedLevel: level => level + 1,
    },
    iron: { bar: 'rs:iron_bar', level: 15, xpPerBar: 25, name: 'iron', title: 'Iron', key: 'iron', modifiedLevel: level => level - 14 },
    steel: {
        bar: 'rs:steel_bar',
        level: 30,
        xpPerBar: 37.5,
        name: 'steel',
        title: 'Steel',
        key: 'steel',
        modifiedLevel: level => level - 29,
    },
    mithril: {
        bar: 'rs:mithril_bar',
        level: 50,
        xpPerBar: 50,
        name: 'mithril',
        title: 'Mithril',
        key: 'mithril',
        modifiedLevel: level => level - 49,
    },
    adamant: {
        bar: 'rs:adamantite_bar',
        level: 70,
        xpPerBar: 62.5,
        name: 'adamantite',
        title: 'Adamant',
        key: 'adamant',
        modifiedLevel: level => level - 69,
    },
    // Rune platebody, platelegs and plateskirt are 99 but their labels' offsets go past it, so 99 shows them all
    rune: {
        bar: 'rs:runite_bar',
        level: 85,
        xpPerBar: 75,
        name: 'runite',
        title: 'Rune',
        key: 'rune',
        modifiedLevel: level => (level > 98 ? 19 : level - 84),
    },
};

/** "a"/"an" before a level refusal's title, as Lost City writes them. */
const article = (title: string): string => (/^[AEIOU]/.test(title) ? `an ${title}` : `a ${title}`);

type PerMetal<T> = Partial<Record<Metal, T>>;

interface Product {
    /** The item key per metal. */
    keys: PerMetal<string>;
    /** Smithing level per metal. */
    levels: PerMetal<number>;
    bars: number;
    amount: number;
    /** What the messages call it, per metal where they differ. */
    made?: string | PerMetal<string>;
    levelFailure?: (title: string, name: string) => string;
    gate?: Smithable['gate'];
    /** Experience per make where it is not bars × the bar's experience. */
    experience?: number;
}

const each = (pattern: (key: string) => string): PerMetal<string> =>
    Object.fromEntries(metals.map(metal => [metal, pattern(metalDetails[metal].key)])) as PerMetal<string>;

const levels = (bronze: number, iron: number, steel: number, mithril: number, adamant: number, rune: number): PerMetal<number> => ({
    bronze,
    iron,
    steel,
    mithril,
    adamant,
    rune,
});

/*
 * Levels, bars and amounts: Lost City 377's smithing.dbrow for the 2004 products, the OSRS wiki's
 * Template:Smithing/<bar> for those added since (bolts and limbs on 31 Jul 2006, the oil lantern frame, the grapple
 * tip), as the review's checklist (SM-20) has them. The messages are Lost City's `end_message` and
 * `levelfailmessage`; where the OSRS captures of 2024 word a message otherwise (medium helm, kite shield) theirs is used,
 * being the higher source. OSRS reworded these lines by April 2026 ("fifteen arrowtips", "ten crossbow bolts"): where the
 * 2024 captures have Lost City's words, those later ones are not used.
 *
 * UNVERIFIED (SM-3): what limbs and the lantern frame are called when made, and the level refusals of those, bolts and
 * the grapple tip, are Lost City's pattern with the item's own name; a recording of one made or refused would settle it. So is the
 * bullseye lantern's, and its place on the screen: the oil lantern frame's box, whose label the 435 has for that alone.
 */
export const products: Record<string, Product> = {
    dagger: {
        keys: each(key => `rs:${key}_dagger`),
        levels: levels(1, 15, 30, 50, 70, 85),
        bars: 1,
        amount: 1,
        made: 'a dagger',
        levelFailure: title => `${article(title)} Dagger`,
    },
    sword: {
        keys: each(key => `rs:${key}_sword`),
        levels: levels(4, 19, 34, 54, 74, 89),
        bars: 1,
        amount: 1,
        made: 'a sword',
        levelFailure: title => `${article(title)} Sword`,
    },
    scimitar: {
        keys: each(key => `rs:${key}_scimitar`),
        levels: levels(5, 20, 35, 55, 75, 90),
        bars: 2,
        amount: 1,
        made: 'a scimitar',
        levelFailure: title => `${article(title)} Scimitar`,
    },
    longsword: {
        keys: each(key => `rs:${key}_longsword`),
        levels: levels(6, 21, 36, 56, 76, 91),
        bars: 2,
        amount: 1,
        made: 'a longsword',
        levelFailure: title => `${article(title)} Longsword`,
    },
    twoHandedSword: {
        keys: each(key => `rs:${key}_2h_sword`),
        levels: levels(14, 29, 44, 64, 84, 99),
        bars: 3,
        amount: 1,
        made: 'a two handed sword',
        levelFailure: title => `${article(title)} 2h Sword`,
    },
    axe: {
        keys: each(key => `rs:${key}_axe`),
        levels: levels(1, 16, 31, 51, 71, 86),
        bars: 1,
        amount: 1,
        made: 'an axe',
        levelFailure: title => `${article(title)} Axe`,
    },
    mace: {
        keys: each(key => `rs:${key}_mace`),
        levels: levels(2, 17, 32, 52, 72, 87),
        bars: 1,
        amount: 1,
        made: 'a mace',
        levelFailure: title => `${article(title)} Mace`,
    },
    warhammer: {
        keys: each(key => `rs:${key}_warhammer`),
        levels: levels(9, 24, 39, 59, 79, 94),
        bars: 3,
        amount: 1,
        made: 'a warhammer',
        levelFailure: title => `${article(title)} Warhammer`,
    },
    battleaxe: {
        keys: each(key => `rs:${key}_battleaxe`),
        levels: levels(10, 25, 40, 60, 80, 95),
        bars: 3,
        amount: 1,
        made: 'a battleaxe',
        levelFailure: title => `${article(title)} Battleaxe`,
    },
    chainbody: {
        keys: each(key => `rs:${key}_chainbody`),
        levels: levels(11, 26, 41, 61, 81, 96),
        bars: 3,
        amount: 1,
        made: 'a chain mail body',
        levelFailure: title => `${article(title)} Chainbody`,
    },
    platelegs: {
        keys: each(key => `rs:${key}_platelegs`),
        levels: levels(16, 31, 46, 66, 86, 99),
        bars: 3,
        amount: 1,
        made: 'a pair of plate legs',
        levelFailure: title => `a pair of ${title} Platelegs`,
    },
    plateskirt: {
        keys: each(key => `rs:${key}_plateskirt`),
        levels: levels(16, 31, 46, 66, 86, 99),
        bars: 3,
        amount: 1,
        made: 'a plate skirt',
        levelFailure: title => `${article(title)} Plateskirt`,
    },
    platebody: {
        keys: each(key => `rs:${key}_platebody`),
        levels: levels(18, 33, 48, 68, 88, 99),
        bars: 5,
        amount: 1,
        made: 'a plate body',
        levelFailure: title => `${article(title)} Platebody`,
    },
    mediumHelm: {
        keys: each(key => `rs:${key}_med_helm`),
        levels: levels(3, 18, 33, 53, 73, 88),
        bars: 1,
        amount: 1,
        made: 'a medium helm',
        levelFailure: title => `${article(title)} Med Helm`,
    },
    fullHelm: {
        keys: each(key => `rs:${key}_full_helm`),
        levels: levels(7, 22, 37, 57, 77, 92),
        bars: 2,
        amount: 1,
        made: 'a full helm',
        levelFailure: title => `${article(title)} Full Helm`,
    },
    squareShield: {
        keys: each(key => `rs:${key}_sq_shield`),
        levels: levels(8, 23, 38, 58, 78, 93),
        bars: 2,
        amount: 1,
        made: 'a square shield',
        // Lost City: "a Bronze Square Shield", the rest "an Iron Sq Shield" …
        levelFailure: title => (title === 'Bronze' ? 'a Bronze Square Shield' : `${article(title)} Sq Shield`),
    },
    kiteshield: {
        keys: each(key => `rs:${key}_kiteshield`),
        levels: levels(12, 27, 42, 62, 82, 97),
        bars: 3,
        amount: 1,
        made: 'a kite shield',
        levelFailure: title => `${article(title)} Kiteshield`,
    },
    nails: {
        keys: {
            bronze: 'rs:bronze_nails',
            iron: 'rs:iron_nails',
            steel: 'rs:steel_nails',
            mithril: 'rs:mithril_nails',
            adamant: 'rs:adamantite_nails',
            rune: 'rs:rune_nails',
        },
        levels: levels(4, 19, 34, 54, 74, 89),
        bars: 1,
        amount: 15,
        made: {
            bronze: 'fifteen bronze nails',
            iron: 'fifteen iron nails',
            steel: 'fifteen steel nails',
            mithril: 'fifteen mithril nails',
            adamant: 'fifteen adamant nails',
            rune: 'fifteen rune nails',
        },
        levelFailure: title => `${title} Nails`,
    },
    dartTips: {
        keys: each(key => `rs:${key}_dart_tip`),
        levels: levels(4, 19, 34, 54, 74, 89),
        bars: 1,
        amount: 10,
        made: 'ten dart tips',
        levelFailure: title => `${title} Dart Tips`,
        gate: 'darts',
    },
    arrowtips: {
        keys: each(key => `rs:${key}_arrowtips`),
        levels: levels(5, 20, 35, 55, 75, 90),
        bars: 1,
        amount: 15,
        made: 'fifteen arrow heads',
        levelFailure: title => `${title} Arrowheads`,
    },
    knives: {
        keys: each(key => `rs:${key}_knife`),
        levels: levels(7, 22, 37, 57, 77, 92),
        bars: 1,
        amount: 5,
        made: 'five throwing knives',
        levelFailure: title => `${title} Knives`,
    },
    claws: {
        keys: each(key => `rs:${key}_claws`),
        levels: levels(13, 28, 43, 63, 83, 98),
        bars: 2,
        amount: 1,
        made: 'some claws',
        levelFailure: (_title, name) => `some ${name === 'adamantite' ? 'adamant' : name === 'runite' ? 'rune' : name} claws`,
        gate: 'claws',
    },
    wire: {
        keys: { bronze: 'rs:bronze_wire' },
        levels: { bronze: 4 },
        bars: 1,
        amount: 1,
        made: 'a piece of wire',
        levelFailure: () => 'Bronze Wire',
    },
    studs: {
        keys: { steel: 'rs:steel_studs' },
        levels: { steel: 36 },
        bars: 1,
        amount: 1,
        made: 'set of studs',
        levelFailure: () => 'Steel Studs',
    },
    bolts: {
        keys: {
            bronze: 'rs:bronze_bolts_unf',
            iron: 'rs:iron_bolts_unf',
            steel: 'rs:steel_bolts_unf',
            mithril: 'rs:mithril_bolts_unf',
            adamant: 'rs:adamant_bolts_unf',
            rune: 'rs:runite_bolts_unf',
        },
        levels: levels(3, 18, 33, 53, 73, 88),
        bars: 1,
        amount: 10,
        // Steel's and mithril's are recorded, adamant's is on film (vQixsBb7wPQ, 18 August 2007, 0:04). UNVERIFIED (SM-2): the same
        // words for bronze, iron and rune; a recording of one hammered would settle it
        made: {
            bronze: 'bronze crossbow bolts',
            iron: 'iron crossbow bolts',
            steel: 'steel crossbow bolts',
            mithril: 'mithril crossbow bolts',
            adamant: 'adamant crossbow bolts',
            rune: 'rune crossbow bolts',
        },
        levelFailure: title => `${title} Bolts`,
    },
    limbs: {
        keys: {
            bronze: 'rs:bronze_limbs',
            iron: 'rs:iron_limbs',
            steel: 'rs:steel_limbs',
            mithril: 'rs:mithril_limbs',
            adamant: 'rs:adamantite_limbs',
            rune: 'rs:runite_limbs',
        },
        levels: levels(6, 23, 36, 56, 76, 91),
        bars: 1,
        amount: 1,
        made: {
            bronze: 'bronze limbs',
            iron: 'iron limbs',
            steel: 'steel limbs',
            mithril: 'mithril limbs',
            adamant: 'adamantite limbs',
            rune: 'runite limbs',
        },
        levelFailure: title => `${title} Limbs`,
    },
    oilLanternFrame: {
        // Of steel it is a bullseye lantern's, at 49 (Jagex's Knowledge Base, article 1708; the RuneScape wiki, 27 August 2007)
        keys: { iron: 'rs:oil_lantern_frame', steel: 'rs:bullseye_lanterns' },
        levels: { iron: 26, steel: 49 },
        bars: 1,
        amount: 1,
        made: { iron: 'an oil lantern frame', steel: 'a bullseye lantern' },
        levelFailure: title => (title === metalDetails.steel.title ? 'a Bullseye Lantern' : 'an Oil Lantern Frame'),
    },
    grappleTip: {
        keys: { mithril: 'rs:mith_grapple_tip' },
        levels: { mithril: 59 },
        bars: 1,
        amount: 1,
        made: 'a mithril grapple tip',
        levelFailure: title => `a ${title} Grapple Tip`,
    },
};

/** One product for one metal, as the screen and the make links use it. */
export const smithable = (product: string, metal: Metal): Smithable | null => {
    const row = products[product];
    const key = row?.keys[metal];
    const level = row?.levels[metal];
    if (!row || !key || level === undefined) {
        return null;
    }
    const details = metalDetails[metal];
    return {
        item: { itemId: gameId(key), amount: row.amount },
        level,
        experience: row.experience ?? row.bars * details.xpPerBar,
        ingredient: { itemId: gameId(details.bar), amount: row.bars },
        metal: details.name,
        made: typeof row.made === 'string' ? row.made : row.made?.[metal],
        levelFailure: row.levelFailure?.(details.title, details.name),
        gate: row.gate,
    };
};

/** Every product of every metal, keyed by the product's item id. */
export const smithables: Map<number, Smithable> = new Map(
    Object.keys(products).flatMap(product =>
        metals.map(metal => smithable(product, metal)).flatMap(each => (each ? [[each.item.itemId, each] as [number, Smithable]] : [])),
    ),
);

/**
 * Screen 312's item containers in the 435 cache, each the products shown in its slots: five columns of five (the
 * second and third have four, claws sitting in a box of their own below the second), bolts and limbs in the
 * right-hand box, and one-item boxes for claws, the oil lantern frame and the grapple tip. The fifth column's fourth
 * slot is labelled "other" (wire), its fifth "Studs".
 */
export const screenContainers: { containerId: number; size: number; slots: (string | null)[] }[] = [
    { containerId: 146, size: 5, slots: ['dagger', 'sword', 'scimitar', 'longsword', 'twoHandedSword'] },
    { containerId: 147, size: 5, slots: ['axe', 'mace', 'warhammer', 'battleaxe', null] },
    { containerId: 148, size: 5, slots: ['chainbody', 'platelegs', 'plateskirt', 'platebody', null] },
    { containerId: 149, size: 5, slots: ['mediumHelm', 'fullHelm', 'squareShield', 'kiteshield', 'nails'] },
    { containerId: 150, size: 5, slots: ['dartTips', 'arrowtips', 'knives', 'wire', 'studs'] },
    { containerId: 151, size: 2, slots: ['bolts', 'limbs'] },
    { containerId: 166, size: 1, slots: ['claws'] },
    { containerId: 170, size: 1, slots: ['oilLanternFrame'] },
    { containerId: 180, size: 1, slots: ['grappleTip'] },
];

/** Screen 312's layers that hold a product only some bars make, by that product. */
export const screenLayers: { layerId: number; product: string }[] = [
    { layerId: 124, product: 'wire' },
    { layerId: 161, product: 'studs' },
    { layerId: 167, product: 'claws' },
    { layerId: 168, product: 'oilLanternFrame' },
    { layerId: 179, product: 'grappleTip' },
];

/** Bars that work on an anvil, by item id, with their metal. */
export const barMetals: Map<number, Metal> = new Map(metals.map(metal => [gameId(metalDetails[metal].bar), metal]));

/** Bars that work on an anvil and the level each is worked from. */
export const bars: Map<number, number> = new Map(metals.map(metal => [gameId(metalDetails[metal].bar), metalDetails[metal].level]));

/** Bars that are for a furnace, not an anvil. */
export const furnaceBars: string[] = ['rs:silver_bar', 'rs:gold_bar', 'rs:perfect_gold_bar'];
