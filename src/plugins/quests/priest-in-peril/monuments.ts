import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { objectInteractionActionHandler } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { randomBetween } from '@engine/util/rng';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { dealDamage } from '@plugins/combat/core/hits';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { takeItems } from '@plugins/travel/fare';
import { GOLDEN_KEY, IRON_KEY, Stage, nothingInteresting, stageOf, stateOf } from './stages';

/**
 * The seven monuments round the well: Lost City 377's monuments.rs2. Each holds a gift, golden but for one iron key, which can be had
 * only by leaving the thing it is made after in its place; a verse says what it stands for. Which holds which differs from player to
 * player: on films of 2013 the same monument has another gift.
 */
interface Gift {
    /** What lies there, and what is swapped for it. */
    item: string;
    plain: string;
    /** What it is called when somebody tries to take it. */
    word: string;
    verse: string[];
}

const GIFTS: Gift[] = [
    {
        item: 'rs:golden_needle',
        plain: 'rs:needle',
        word: 'needle',
        verse: ['Saradomin is the', 'needle that binds', 'our lives', 'together.'],
    },
    {
        item: 'rs:golden_feather',
        plain: 'rs:feather',
        word: 'feather',
        verse: ['Saradomin is the', 'delicate touch', 'that brushes us', 'with love.'],
    },
    { item: IRON_KEY, plain: GOLDEN_KEY, word: 'key', verse: ['Saradomin is the', 'key that unlocks', 'the mysteries', 'of life.'] },
    { item: 'rs:golden_pot', plain: 'rs:pot', word: 'pot', verse: ['Saradomin is the', 'vessel that', 'keeps us safe', 'from harm.'] },
    {
        item: 'rs:golden_tinderbox',
        plain: 'rs:tinderbox',
        word: 'tinderbox',
        verse: ['Saradomin is the', 'spark that lights', 'the fire in', 'our hearts.'],
    },
    {
        item: 'rs:golden_hammer',
        plain: 'rs:hammer',
        word: 'hammer',
        verse: ['Saradomin is the', 'hammer that', 'crushes evil', 'everywhere.'],
    },
    // "throughout" as GBVtthRFDoQ (5 March 2013, 6:14) has it; Lost City has a slip there
    {
        item: 'rs:golden_candle',
        plain: 'rs:candle',
        word: 'candle',
        verse: ['Saradomin is the', 'light that shines', 'throughout', 'our lives.'],
    },
];

/** The monuments' numbers, 3493 to 3499 (priestperil_grave_base1 to 7). */
const FIRST_MONUMENT = 3493;
export const MONUMENTS = GIFTS.map((_, index) => `rs:object/${FIRST_MONUMENT + index}`);
/** Everything that means something to a monument. */
export const MONUMENT_THINGS = GIFTS.flatMap(gift => [gift.item, gift.plain]);

const SCREEN = { id: 272, gift: 93, verse: 94 };
/** Lost City's if_setobject scale, which is the size on GBVtthRFDoQ too. */
const GIFT_ZOOM = 250;

/**
 * UNVERIFIED (CQ-75): both movements' numbers. The films show a quick bend over the monument when something is taken from it
 * (Tdac7gIa-kA, 5:55), which human_pickuptable is; Lost City has human_opencupboard for a swap and nothing for the taking, and no film
 * read shows a swap from near. A recording of the quest would settle both.
 */
const REACH_OVER = 832;
const SWAP = 538;

/**
 * Taken from, a monument hurts a tick later: 2 on all three films that show it (Tdac7gIa-kA 5:55, Cc2zeJUWrKc 11:30, rS1LxF6nUdA
 * 2:48). Lost City draws 1 to 5, in the same tick.
 */
const HOLY_POWER = { damage: 2, delay: 1 };

/** How far apart Lost City sets the gifts of two neighbouring monuments: 17 places, of seven. */
const PLACES_APART = 17;

/**
 * UNVERIFIED (CQ-76): how the draw is made. That it differs by player is on film; that it only turns the round of gifts, seven ways in
 * all, is Lost City's. Two players' whole rounds on film would settle it.
 */
const giftOf = (player: Player, monument: number): number => {
    const state = stateOf(player);
    state.layout ??= randomBetween(0, GIFTS.length - 1);
    return (state.layout + (monument + 1) * PLACES_APART) % GIFTS.length;
};

const isTaken = (player: Player, gift: number): boolean => stateOf(player).taken?.includes(gift) ?? false;

const nameOf = (item: string): string => findItem(item)?.name ?? '';

/** From the day the river's trouble is known the monuments are left in peace. */
const inPeace = (player: Player): boolean => stageOf(player) >= Stage.meetBelow;

export const studyMonument: objectInteractionActionHandler = ({ player, object }) => {
    if (inPeace(player)) {
        player.sendMessage('A monument dedicated to the fallen.');
        return;
    }
    const index = giftOf(player, object.objectId - FIRST_MONUMENT);
    const gift = GIFTS[index];
    const lies = isTaken(player, index) ? gift.plain : gift.item;
    player.outgoingPackets.setItemOnWidget(SCREEN.id, SCREEN.gift, gameId(lies), GIFT_ZOOM);
    player.modifyWidget(SCREEN.id, { childId: SCREEN.verse, text: gift.verse.join('\\n') });
    player.interfaceState.openWidget(SCREEN.id, { slot: 'screen', multi: false });
};

export const takeFromMonument: objectInteractionActionHandler = ({ player, object }) => {
    if (inPeace(player)) {
        player.sendMessage('It would be wrong to dishonour this monument.');
        return;
    }
    const index = giftOf(player, object.objectId - FIRST_MONUMENT);
    const gift = GIFTS[index];
    const word = isTaken(player, index) ? nameOf(gift.plain).toLowerCase() : gift.word;
    player.sendMessage(`You try and take the ${word} from the monument...`);
    player.sendMessage('A holy power prevents you stealing from the monument!');
    player.playAnimation(REACH_OVER);
    dealDamage(player, HOLY_POWER);
};

export const useOnMonument = async ({ player, object, item }: ItemOnObjectAction): Promise<void> => {
    if (inPeace(player)) {
        player.sendMessage('It would be wrong to dishonour this monument.');
        return;
    }
    const index = giftOf(player, object.objectId - FIRST_MONUMENT);
    const gift = GIFTS[index];
    const used = (key: string): boolean => item.itemId === gameId(key);
    const isTheKeys = gift.item === IRON_KEY;

    if (isTheKeys && used(IRON_KEY)) {
        await dialogue([player], [player => [Mood.quiz, `I think this key is more useful to me right now than the Golden key is.`]]);
    } else if (isTheKeys && used(GOLDEN_KEY) && (player.inventory.has(IRON_KEY) || player.bank.has(IRON_KEY))) {
        player.sendMessage('You have already swapped the golden key for the iron key.');
    } else if (used(gift.plain) && (isTheKeys || !isTaken(player, index))) {
        // The key can be had again, by another of the monks' golden ones
        player.sendMessage(`You swap the ${nameOf(gift.plain)} for the ${nameOf(gift.item)}.`);
        player.playAnimation(SWAP);
        swap(player, gift);
        const state = stateOf(player);
        state.taken = [...new Set([...(state.taken ?? []), index])];
    } else if (used(gift.item) && isTaken(player, index)) {
        await dialogue([player], [player => [Mood.confused, `You know... I think I'd rather keep the valuable solid gold ${gift.word}.`]]);
    } else if (used(gift.plain)) {
        await dialogue([player], [text => `You have already taken the ${nameOf(gift.item)}.`]);
    } else {
        nothingInteresting(player);
    }
};

/** One plain thing out of the pack and the gift into it: a stack of feathers gives one, and may leave no room. */
const swap = (player: Player, gift: Gift): void => {
    takeItems(player, gameId(gift.plain), 1);
    giveOrDrop(player, { itemId: gameId(gift.item), amount: 1 });
};
