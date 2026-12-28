import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { type DialogueTree, dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import { skillDetails } from '@engine/world/actor/skills';
import { giveOrDrop } from '@plugins/items/give-or-drop';

/**
 * What a favour for the Wise Old Man is paid with, by himself or by whoever gets his letter. Both wikis have the shares and amounts (Wise Old Man tasks), and twenty rewards that a player
 * wrote down job by job in June 2009 bear them out, all but one: Prayer 210, 213, 213 and 412, coins 188 to 211 and 991, a gem. The runes were exactly ten
 * sets both times and the herbs exactly three and ten, so the wikis' "up to" is taken as the number itself.
 *
 * Snape grass seeds are in today's lists, and not in our cache.
 *
 * UNVERIFIED (RT-8): that last; the odds among the gems but for the red topaz, 2 in 25 (Ash, 9 October 2023), and among the seeds, of which the wikis say no more than
 * common, uncommon and rare; that three seeds are drawn or thirteen (what the player of 2009 got); and that a letter pays as the easy things do.
 */
type Kind = 'prayer' | 'coins' | 'gem' | 'runes' | 'herbs' | 'seeds';
export interface Reward {
    kind: Kind;
    experience?: number;
    items: [itemKey: string, amount: number][];
}

/** In sixteenths. Below Prayer 3 the blessing's share is coins. */
const SHARES: [Kind, number][] = [
    ['prayer', 7],
    ['coins', 2],
    ['gem', 1],
    ['runes', 2],
    ['herbs', 2],
    ['seeds', 2],
];
const PRAYER_NEEDED = 3;
type Range = [least: number, most: number];
const AMOUNTS: Record<'easy' | 'hard', { prayer: Range; coins: Range; runes: number; herbs: number; seeds: number }> = {
    easy: { prayer: [185, 215], coins: [185, 215], runes: 10, herbs: 3, seeds: 3 },
    hard: { prayer: [370, 430], coins: [990, 1020], runes: 25, herbs: 10, seeds: 13 },
};

const GEMS: [string, number][] = [
    ['rs:uncut_opal', 5],
    ['rs:uncut_jade', 4],
    ['rs:uncut_red_topaz', 2],
    ['rs:uncut_sapphire', 5],
    ['rs:uncut_emerald', 4],
    ['rs:uncut_ruby', 4],
    ['rs:uncut_diamond', 1],
];
/** A set of each: how many there are in one. All are as likely. */
const RUNES: Record<string, number> = {
    'rs:chaos_rune': 1,
    'rs:nature_rune': 1,
    'rs:law_rune': 1,
    'rs:fire_rune': 1,
    'rs:mind_rune': 2,
    'rs:body_rune': 2,
    'rs:earth_rune': 2,
    'rs:water_rune': 2,
    'rs:air_rune': 3,
};
const HERBS = ['guam', 'marrentill', 'tarromin', 'harralander', 'ranarr'].map((herb): [string, number] => [`rs:grimy_${herb}:noted`, 1]);
const weighing =
    (weight: number) =>
    (seed: string): [string, number] => [`rs:${seed}_seed`, weight];
const SEEDS = [
    ...['potato', 'onion', 'tomato', 'cabbage', 'marigold'].map(weighing(20)),
    ...[
        ...['yanillian', 'cactus', 'cadavaberry', 'hammerstone', 'jangerberry', 'barley', 'nasturtium', 'strawberry', 'jute', 'woad'],
        ...['guam', 'marrentill', 'tarromin', 'toadflax', 'harralander', 'watermelon', 'rosemary', 'krandorian', 'redberry'],
        ...['dwellberry', 'asgarnian', 'sweetcorn', 'whiteberry', 'wildblood'],
    ].map(weighing(4)),
    ...['limpwurt'].map(weighing(1)),
];

const drawn = <T>(table: readonly [T, number][]): T => {
    let left = randomBetween(
        1,
        table.reduce((sum, [, weight]) => sum + weight, 0),
    );
    return table.find(([, weight]) => (left -= weight) <= 0)![0];
};
/** So many draws from a table, like with like. */
const heap = (draws: number, draw: () => [itemKey: string, amount: number]): Reward['items'] => {
    const items = new Map<string, number>();
    for (let nth = 0; nth < draws; nth++) {
        const [key, amount] = draw();
        items.set(key, (items.get(key) ?? 0) + amount);
    }
    return [...items];
};

export const drawsReward = (player: Player, isHard: boolean): Reward => {
    const { prayer, coins, runes, herbs, seeds } = AMOUNTS[isHard ? 'hard' : 'easy'];
    const kind = drawn(SHARES);
    switch (kind) {
        case 'prayer':
            return player.skills.prayer.levelForExp >= PRAYER_NEEDED
                ? { kind, experience: randomBetween(...prayer), items: [] }
                : { kind: 'coins', items: [['rs:coins', randomBetween(...coins)]] };
        case 'coins':
            return { kind, items: [['rs:coins', randomBetween(...coins)]] };
        case 'gem':
            return { kind, items: [[drawn(GEMS), 1]] };
        case 'runes':
            return {
                kind,
                items: heap(runes, () => {
                    const rune = drawn(Object.keys(RUNES).map((key): [string, number] => [key, 1]));
                    return [rune, RUNES[rune]];
                }),
            };
        case 'herbs':
            return { kind, items: heap(herbs, () => [drawn(HERBS), 1]) };
        case 'seeds':
            return { kind, items: heap(seeds, () => [drawn(SEEDS), 1]) };
    }
};

/** Who pays, and what they say with each kind of reward: after its box, and before it for the kinds named, as Old School's transcripts have it person by person. */
export interface Payer {
    npc: Npc;
    called: string;
    says: Partial<Record<Kind, DialogueTree>>;
    speaksFirst?: Kind[];
}

const BLUE = '000080';
const boxes: Record<Exclude<Kind, 'prayer' | 'gem'>, (called: string) => DialogueTree> = {
    coins: called => [item => ['rs:coins', `<col=${BLUE}>${called} gives you some coins.</col>`]],
    runes: called => [items => ['rs:nature_rune', 'rs:water_rune', `<col=${BLUE}>${called} gives you some runes.</col>`]],
    herbs: called => [
        item => ['rs:grimy_tarromin', `<col=${BLUE}>${called} gives you some banknotes that can be exchanged for herbs.</col>`],
    ],
    seeds: called => [item => ['rs:potato_seed', `<col=${BLUE}>${called} gives you some seeds.</col>`]],
};
const GEM_NAMES: Record<string, string> = Object.fromEntries(GEMS.map(([key]) => [key, key.replace('rs:uncut_', '').replace(/_/g, ' ')]));

/**
 * The box a skill's new level comes in, with other words: what he blesses with, by a player of June 2009, who was told to click the flashing icon as if he had gained a level.
 * RuneScape took that window from his jobs on 17 March 2014.
 */
export const tellsOfExperience = async (player: Player, skill: 'hitpoints' | 'prayer', what: string): Promise<boolean> => {
    const name = skill === 'prayer' ? 'Prayer' : 'Hitpoints';
    const widgetId = skillDetails.find(details => details?.name === name)!.advancementWidgetId!;
    player.modifyWidget(widgetId, { childId: 0, text: `<col=${BLUE}>${what}</col>` });
    player.modifyWidget(widgetId, { childId: 1, text: `You gain some ${name} xp.` });
    // As a level's own box is opened: so it goes from the client too when it has been read
    player.interfaceState.openWidget(widgetId, { slot: 'chatbox', multi: true });
    return (await player.interfaceState.widgetClosed('chatbox')).data !== undefined;
};

/** wom_bless */
const BLESSING = 1374;

/**
 * Pays for a favour. What was brought is taken and the favour ended by `settles`, in the tick in which the reward is given: whoever walks off in the middle of the
 * thanks has both behind them. It throws where the thing is no longer there, and nothing has happened then.
 */
export const pays = async (
    player: Player,
    { npc, called, says, speaksFirst = [] }: Payer,
    isHard: boolean,
    settles: () => void,
): Promise<boolean> => {
    const { kind, experience = 0, items } = drawsReward(player, isHard);
    settles();
    items.forEach(([key, amount]) => giveOrDrop(player, { itemId: gameId(key), amount }));
    if (experience > 0) {
        player.skills.prayer.addExp(experience);
    }
    const speaks = (tree: DialogueTree = []): Promise<boolean> => dialogue([player, { npc, key: 'giver' }], tree);
    const words = says[kind] ?? [];
    const isFirst = speaksFirst.includes(kind);
    if (kind === 'prayer') {
        if (isFirst && !(await speaks(words))) {
            return false;
        }
        player.playSound(BLESSING);
        return (
            (await tellsOfExperience(player, 'prayer', `${called} blesses you.`)) &&
            (isFirst || words.length === 0 || (await speaks(words)))
        );
    }
    const box: DialogueTree =
        kind === 'gem'
            ? [item => [items[0][0], `<col=${BLUE}>${called} gives you an uncut ${GEM_NAMES[items[0][0]]}!</col>`]]
            : boxes[kind](called);
    return speaks(isFirst ? [...words, ...box] : [...box, ...words]);
};

export const NO_SPACE = "I'd give you a reward, but you don't seem to have any space for it. Come back when you do.";
