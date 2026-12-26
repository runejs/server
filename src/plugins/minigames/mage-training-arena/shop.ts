import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import type { Player } from '@engine/world/actor/player/player';
import { type Kind, type Points, keptOf, lose, pointsOf } from './points';

/**
 * The Rewards Guardian's shop, which takes Pizazz Points: the prices of Jagex's manual, article 2334, 9 December 2006, in the order its window
 * has its things today, whose "(Upgrade)" is written under the second to the fourth place.
 */
export interface Reward {
    item: string;
    /** Telekinetic, Alchemist, Enchantment and Graveyard Points, as the article lists them. */
    price: Points;
    /** What one must have in the pack, and gives for it: "you have to buy the beginner wand first, and then ... upgrading the wand". */
    before?: string;
}

const costs = (telekinetic: number, alchemist: number, enchantment: number, graveyard: number): Points => ({
    telekinetic,
    alchemist,
    enchantment,
    graveyard,
});

const PEACHES = 'rs:bones_to_peaches';
export const REWARDS: Reward[] = [
    { item: 'rs:beginner_wand', price: costs(30, 30, 300, 30) },
    { item: 'rs:apprentice_wand', price: costs(60, 60, 600, 60), before: 'rs:beginner_wand' },
    { item: 'rs:teacher_wand', price: costs(150, 200, 1_500, 150), before: 'rs:apprentice_wand' },
    { item: 'rs:master_wand', price: costs(240, 240, 2_400, 240), before: 'rs:teacher_wand' },
    { item: 'rs:infinity_top', price: costs(400, 450, 4_000, 400) },
    { item: 'rs:infinity_hat', price: costs(350, 400, 3_000, 350) },
    { item: 'rs:infinity_boots', price: costs(120, 120, 1_200, 120) },
    { item: 'rs:infinity_gloves', price: costs(175, 225, 1_500, 175) },
    { item: 'rs:infinity_bottoms', price: costs(450, 500, 5_000, 450) },
    { item: 'rs:mage_s_book', price: costs(500, 550, 6_000, 500) },
    { item: PEACHES, price: costs(200, 300, 2_000, 200) },
    { item: 'rs:mist_rune', price: costs(1, 1, 15, 1) },
    { item: 'rs:dust_rune', price: costs(1, 1, 15, 1) },
    { item: 'rs:mud_rune', price: costs(1, 1, 15, 1) },
    { item: 'rs:smoke_rune', price: costs(1, 1, 15, 1) },
    { item: 'rs:steam_rune', price: costs(1, 1, 15, 1) },
    { item: 'rs:lava_rune', price: costs(1, 1, 15, 1) },
    { item: 'rs:cosmic_rune', price: costs(0, 0, 5, 0) },
    { item: 'rs:chaos_rune', price: costs(0, 1, 5, 1) },
    { item: 'rs:nature_rune', price: costs(0, 1, 0, 1) },
    { item: 'rs:death_rune', price: costs(2, 1, 20, 1) },
    { item: 'rs:law_rune', price: costs(2, 0, 0, 0) },
    { item: 'rs:soul_rune', price: costs(2, 2, 25, 2) },
    { item: 'rs:blood_rune', price: costs(2, 2, 25, 2) },
];

/** What the spellbook asks for before it casts Bones to Peaches (`unlock` in utility-spells.json). */
const PEACHES_KNOWN = 'mta_bones_to_peaches';
const PEACHES_LEVEL = 60;

export const SHOP = { widgetId: 197, containerId: 3 };
const TOTALS: Record<Kind, number> = { telekinetic: 9, enchantment: 10, alchemist: 11, graveyard: 12 };
const KINDS: [Kind, string][] = [
    ['telekinetic', 'Telekinetic'],
    ['alchemist', 'Alchemist'],
    ['enchantment', 'Enchantment'],
    ['graveyard', 'Graveyard'],
];

const showTotals = (player: Player): void => {
    const points = pointsOf(player);
    for (const [kind] of KINDS) {
        player.outgoingPackets.updateWidgetString(SHOP.widgetId, TOTALS[kind], points[kind].toLocaleString('en-US'));
    }
};

export const openRewards = (player: Player): void => {
    player.interfaceState.openWidget(SHOP.widgetId, { slot: 'screen' });
    player.outgoingPackets.sendUpdateAllWidgetItemsById(
        SHOP,
        REWARDS.map(({ item }) => gameId(item)),
    );
    showTotals(player);
};

const nameOf = (item: string): string => findItem(item)?.name ?? '';

/** A price as it is said: "120 Telekinetic, 120 Alchemist, 1,200 Enchantment and 120 Graveyard Pizazz Points". */
export const inWords = (price: Points): string => {
    const parts = KINDS.filter(([kind]) => price[kind] > 0).map(([kind, word]) => `${price[kind].toLocaleString('en-US')} ${word}`);
    const sum = [parts.slice(0, -1).join(', '), ...parts.slice(-1)].filter(part => part !== '').join(' and ');
    return `${sum} Pizazz Points`;
};

const rewardAt = (player: Player, slot: number, itemId: number): Reward | undefined => {
    const reward = REWARDS[slot];
    return reward && gameId(reward.item) === itemId && player.interfaceState.widgetOpen('screen', SHOP.widgetId) ? reward : undefined;
};

/**
 * What is said to one who asks for the price, and to one who cannot have the thing.
 *
 * UNVERIFIED (MTA-16): the words, all of them ours but "You have purchased:", which is recorded. A film of 2006-07 of the shop would settle
 * them.
 */
export const tellPrice = (player: Player, slot: number, itemId: number): void => {
    const reward = rewardAt(player, slot, itemId);
    if (reward) {
        player.sendMessage(`${nameOf(reward.item)}: currently costs ${inWords(reward.price)}.`);
    }
};

const refusal = (player: Player, { item, price, before }: Reward): string | null => {
    if (item === PEACHES) {
        if (player.savedMetadata[PEACHES_KNOWN]) {
            return 'You already know that spell.';
        }
        if (player.skills.getLevelForExp(player.skills.get('magic').exp) < PEACHES_LEVEL) {
            return `You need a Magic level of ${PEACHES_LEVEL} to learn that spell.`;
        }
    }
    if (before && !player.inventory.has(before)) {
        return `You need ${/^[AEIOU]/.test(nameOf(before)) ? 'an' : 'a'} ${nameOf(before)} to upgrade.`;
    }
    const points = pointsOf(player);
    if (KINDS.some(([kind]) => points[kind] < price[kind])) {
        return "You don't have enough Pizazz Points to buy that.";
    }
    return null;
};

/** Hands a reward over for its points, both in the one turn, and so in the one save: nothing is paid for and not had, or had twice. */
export const buyReward = (player: Player, slot: number, itemId: number): void => {
    const reward = rewardAt(player, slot, itemId);
    if (!reward) {
        return;
    }
    const refused = refusal(player, reward);
    if (refused) {
        player.sendMessage(refused);
        return;
    }
    const { item, price, before } = reward;
    if (item === PEACHES) {
        player.savedMetadata[PEACHES_KNOWN] = true;
    } else if (before) {
        // The new wand where the old one was
        player.inventory.set(player.inventory.findIndex(before), { itemId: gameId(item), amount: 1 });
    } else if (!player.giveItem(item)) {
        player.sendMessage("You don't have enough inventory space.");
        return;
    }
    KINDS.forEach(([kind]) => lose(player, kind, price[kind]));
    player.sendMessage(`You have purchased: ${nameOf(item)} x 1`);
    showTotals(player);
};

/** Whether the Entrance Guardian has sent them. */
export const isKnown = (player: Player): boolean => keptOf(player).known === true;
