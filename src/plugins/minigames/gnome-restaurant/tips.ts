import type { Customer } from './customers';

/**
 * What a customer tips. An easy one a small sum. A hard one, of 128: 23 for the customer's own sort, 5 for a nest, and ten each for
 * ten things, which is how the OSRS wiki's 3,258 deliveries fall (23/384, 23/512 and 23/640 are thirds, quarters and fifths
 * of those 23) and Jagex have said of them ("Wingstone gives a mint cake or 5 seed pods, each with a 1/4 chance", 21 May
 * 2015). The words of a tip are the customers' transcripts', and the film's of 14 July 2007.
 */
// UNVERIFIED (MT-49): how the bolts of the customers with no sort of their own share the three fifths, and the wizards' runes and
// essence theirs, for which the wiki has "common" to "rare" alone. A log of their tips would settle it.
export interface Tip {
    item: string;
    /** The least and the most of it. */
    amount: [number, number];
    /** 'You are given ... as a tip.' */
    given: string;
    /** What the customer says with it, where it is not the usual line. */
    says?: string;
}
type Table = [weight: number, tip: Tip][];

const tip = (item: string, amount: [number, number] | number, given: string, says?: string): Tip => ({
    item: `rs:${item}`,
    amount: typeof amount === 'number' ? [amount, amount] : amount,
    given,
    says,
});

const KEY_HALVES: Table = [
    [0.5, tip('half_of_a_key', 1, 'half a key')],
    [0.5, tip('half_of_a_key:987', 1, 'half a key')],
];
const PODS = tip('grand_seed_pod', 5, 'some seed pods', `Here, take these Grand Seed pods. Very useful in emergencies!`);
const MINT_CAKE = tip('mint_cake', 1, 'some mintcake', `Now that I have some proper food, I won't need this any more.`);
const TRADED = `Here have this, I traded for it with some of the dwarves.`;

/** The third of an explorer's own four. */
const FOUND: Record<string, Tip> = {
    'rs:brambickle': tip('goutweed:4182', 1, 'some goutweed', `I found this odd herb, maybe you can do something with it.`),
    'rs:penwie': tip(
        'raw_oomlie',
        1,
        'some raw oomlie bird meat',
        `I traded with some of the locals for this - maybe you'll find it useful.`,
    ),
    'rs:wingstone': tip('snake_charm', 1, 'a snake flute', `I was given this odd device, maybe you can do something with it.`),
};

const OWN: Record<NonNullable<Customer['tips']> | 'other', Table> = {
    pilot: [
        [1, tip('gnome_goggles', 1, `a pair of pilot's goggles`, `I have some spare goggles, you might as well have them.`)],
        [1, tip('gnome_scarf', 1, `a gnome pilot's scarf`, `Here you go, have a dashing pilot's scarf.`)],
        ...KEY_HALVES,
    ],
    explorer: [[1, MINT_CAKE], [1, PODS], ...KEY_HALVES],
    inventor: [
        [1, PODS],
        [1, tip('gold_ore:noted', [6, 11], 'some gold ore', TRADED)],
        [1, tip('coal:noted', [12, 22], 'some coal', TRADED)],
        ...KEY_HALVES,
    ],
    wizard: [
        [2, tip('law_rune', [7, 18], 'some law runes')],
        [2, tip('nature_rune', [9, 15], 'some nature runes')],
        [2, tip('chaos_rune', [15, 27], 'some chaos runes')],
        [2, tip('cosmic_rune', [10, 19], 'some cosmic runes')],
        [1, tip('death_rune', [7, 13], 'some death runes')],
        [1, tip('blood_rune', [6, 10], 'some blood runes')],
        [1, tip('soul_rune', [5, 11], 'some soul runes')],
        [1, tip('pure_essence:noted', [51, 97], 'some pure essence')],
        ...KEY_HALVES,
    ],
    other: [
        [1, tip('half_of_a_key', 1, 'half a key')],
        [1, tip('half_of_a_key:987', 1, 'half a key')],
        [1.2, tip('mithril_bolt', [16, 35], 'some mithril bolts')],
        [1.2, tip('adamant_bolt', [12, 26], 'some adamantite bolts')],
        [0.6, tip('runite_bolt', [7, 15], 'some runite bolts')],
    ],
};

/** Anybody's, beside their own: ten of 128 each. */
const SHARED: Tip[] = [
    tip('gnomeball', 1, 'a gnomeball'),
    tip('toadflax', 3, 'some toadflax'),
    tip('snapdragon', 1, 'some snapdragon'),
    tip('uncut_sapphire:noted', [6, 16], 'some uncut sapphires'),
    tip('uncut_emerald:noted', [3, 5], 'some uncut emeralds'),
    tip('uncut_ruby:noted', [2, 4], 'some uncut rubies'),
    tip('uncut_diamond', 1, 'an uncut diamond'),
    tip('uncut_jade:noted', [2, 3], 'some uncut jade'),
    tip('uncut_opal:noted', 3, 'some uncut opals'),
    tip('uncut_red_topaz', 1, 'some uncut topaz'),
];
/** The nest is given with the wrong words, until 22 September 2021. */
const NEST = tip('birds_nest_seeds', 1, 'nothing');

export const COINS = tip('coins', [2, 500], 'some coins');

const total = (table: Table): number => table.reduce((sum, [weight]) => sum + weight, 0);
const scaled = (table: Table, to: number): Table => table.map(([weight, each]) => [(weight * to) / total(table), each]);

/** A hard customer's whole table, its weights of 128. */
export const tipsOf = ({ npc, tips }: Pick<Customer, 'npc' | 'tips'>): Table => {
    const own = tips === 'explorer' ? [...OWN.explorer, [1, FOUND[npc]] as Table[number]] : OWN[tips ?? 'other'];
    return [...scaled(own, 23), [5, NEST], ...SHARED.map((each): Table[number] => [10, each])];
};

/** The tip that `roll`, from 0 to 1, falls on. */
export const tipFor = (customer: Pick<Customer, 'npc' | 'tips'>, roll: number): Tip => {
    const table = tipsOf(customer);
    let left = roll * total(table);
    for (const [weight, each] of table) {
        left -= weight;
        if (left < 0) {
            return each;
        }
    }
    return table[table.length - 1][1];
};
