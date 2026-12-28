import { NOTHING_INTERESTING } from '@engine/action/nothing-interesting';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import { type ObjectInteractionAction, arriveDelayFor } from '@engine/action/pipe/object-interaction.action';
import { findItem } from '@engine/config/config-handler';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { standsFor } from '@engine/world/script-length';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { afterTheGesture } from '@plugins/objects/furniture/after-the-gesture';
import { showStage } from '@plugins/objects/staged-object';
import { Mood } from '@plugins/quests/mesanim';
import { takeExactly } from '@plugins/travel/fare';
import { Chemical } from './chemistry';
import { CHEST_KEY, CRACKED_SAMPLE, JAR, ROCK_PICK, TEDDY, TROWEL, carries, isMissed, stateOf, update } from './stages';

/** The cupboards, chests, bushes, sacks and the barrel, in the Exam Centre and on the site: area_exam_centre.rs2 and area_digsite.rs2. */
const gives = (player: Player, key: string): void => giveOrDrop(player, { itemId: gameId(key), amount: 1 });
const shows = async (player: Player, key: string, says: string): Promise<void> => {
    await dialogue([player], [item => [key, says]]);
};

const [OPENS, SHUTS] = [536, 535];
const STANDS_OPEN_FOR = standsFor(300);

// --- The Exam Centre ---

export const Cupboard = {
    rockPick: { shut: 17300, open: 17301, has: ROCK_PICK, says: 'You find a rock pick.' },
    jar: { shut: 17302, open: 17303, has: JAR, says: 'You find a specimen jar.' },
} as const;
const cupboardOf = (objectId: number) => Object.values(Cupboard).find(({ shut, open }) => objectId === shut || objectId === open)!;

/** The line comes as one is there, and the hand a tick after the last step (OSRS 3231, t4561, t4574 and t4685). */
export const opensCupboard = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    player.sendMessage('You open the cupboard.');
    await arriveDelayFor(player)();
    await afterTheGesture(
        player,
        { animation: OPENS, sound: 'rs:sound/cupboard_open' },
        () => void showStage(player.instance, object, cupboardOf(object.objectId).open, STANDS_OPEN_FOR),
    );
};
export const shutsCupboard = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    afterTheGesture(
        player,
        { animation: SHUTS, sound: 'rs:sound/cupboard_close' },
        () => void showStage(player.instance, object, cupboardOf(object.objectId).shut, STANDS_OPEN_FOR),
    );
export const searchesCupboard = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    const { has, says } = cupboardOf(object.objectId);
    if (carries(player, has)) {
        player.sendMessage('You find nothing of interest.');
        return;
    }
    gives(player, has);
    await shows(player, has, says);
};

/** A chest with a rock in it, that opens with a cupboard's sound, once, and is a chest like any other after (OSRS 3231, t4951 to t5000). */
export const ROCK_CHEST = 2380;
const PLAIN_CHEST_OPEN = 378;
export const searchesRockChest = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage("Perhaps I'd better open it!");
};
export const opensRockChest = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    let isOpen = false;
    await afterTheGesture(player, { animation: OPENS, sound: 'rs:sound/cupboard_open' }, () => {
        void player.instance.replaceGameObject(PLAIN_CHEST_OPEN, object, STANDS_OPEN_FOR);
        isOpen = true;
    });
    if (isOpen) {
        gives(player, CRACKED_SAMPLE);
        await shows(player, CRACKED_SAMPLE, 'You find a rock sample.');
    }
};

/** Where Lost City's map has its digbookcase; the others there have been emptied by the students (furniture.plugin.ts). */
export const BOOKCASE = 17319;
const BOOK = 'rs:book_on_chemicals';
export const searchesBookcase = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (!carries(player, BOOK)) {
        gives(player, BOOK);
    }
    await shows(player, BOOK, 'You find a book on chemicals.');
};

// --- On the site ---

export const BUSHES = { plain: 2357, teddys: 2358 };
/** human_pickuptable. */
const REACHES = 832;
export const findsNothingInBush = ({ player }: ObjectInteractionAction): void => {
    player.playAnimation(REACHES);
    player.sendMessage('You search the bush...You find nothing of interest.');
};
export const searchesTeddysBush = async (action: ObjectInteractionAction): Promise<void> => {
    const { player } = action;
    if (!isMissed(player, 'purple')) {
        findsNothingInBush(action);
        return;
    }
    player.playAnimation(REACHES);
    if (await dialogue([player], [player => [Mood.happy, `Hey, something has been dropped here...`]])) {
        if (isMissed(player, 'purple')) {
            gives(player, TEDDY);
            await shows(player, TEDDY, 'You find... something');
        }
    }
};

export const SACKS = { plain: [2354, 2355], jars: 2356 };
export const SKELETON = 651;
export const findsNothingIn =
    (what: string) =>
    ({ player }: ObjectInteractionAction): void => {
        player.sendMessage(`You search the ${what}...`);
        player.sendMessage('You find nothing of interest.');
    };
export const searchesJarSacks = async (action: ObjectInteractionAction): Promise<void> => {
    const { player } = action;
    if (carries(player, JAR)) {
        findsNothingIn('sacks')(action);
        return;
    }
    if (await dialogue([player], [player => [Mood.neutral, `Hey there's something under here.`]])) {
        gives(player, JAR);
        await shows(player, JAR, 'You find a specimen jar!');
    }
};

export const Chest = { shut: 2361, open: 2360 };
export const isLocked = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage('The chest is locked.');
    player.playSound('rs:sound/locked');
};
/** UNVERIFIED (MF-200): that it is heard, and as any other chest: nobody has recorded it, and Lost City has no sound for it, as for none here. A film with sound would settle it. */
export const unlocksChest = async ({ player, object }: ItemOnObjectAction): Promise<void> => {
    player.sendMessage('You use the key in the chest.');
    takeExactly(player, [CHEST_KEY, 1]);
    await afterTheGesture(
        player,
        { animation: OPENS, sound: 'rs:sound/chest_open' },
        () => void showStage(player.instance, object, Chest.open, STANDS_OPEN_FOR),
    );
};
export const shutsChest = ({ player, object }: ObjectInteractionAction): Promise<void> =>
    afterTheGesture(
        player,
        { animation: SHUTS, sound: 'rs:sound/chest_close' },
        () => void showStage(player.instance, object, Chest.shut, STANDS_OPEN_FOR),
    );
export const searchesChest = async ({ player }: ObjectInteractionAction): Promise<void> => {
    gives(player, Chemical.powder);
    await shows(player, Chemical.powder, 'You find some unusual powder inside...');
};

/** 17296 with its lid on and 17297 without, by varbit 2547: everybody's own. */
export const BARREL = 2359;
const VIAL = 'rs:vial';
export const triesLid = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await dialogue([player], [player => [Mood.quiz, `Mmmm... The lid is shut tight; I'll have to find something to lever it off.`]]);
};
export const searchesBarrel = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (!stateOf(player).barrelIsOpen) {
        await dialogue([player], [player => [Mood.quiz, `It's closed tight.`]]);
        return;
    }
    player.sendMessage('You search the barrel...');
    player.sendMessage('The barrel has a foul-smelling liquid inside.');
    await dialogue(
        [player],
        [
            player => [
                Mood.quiz,
                `I can't pick this up with my bare hands! I'll need something to put it in. It looks and smells rather dangerous though, so it'll need to be something small and capable of containing dangerous chemicals.`,
            ],
        ],
    );
};
export const ON_BARREL = [TROWEL, VIAL];
export const usesOnBarrel = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    const { barrelIsOpen } = stateOf(player);
    if (findItem(item.itemId)?.key === TROWEL) {
        if (barrelIsOpen) {
            player.sendMessage(NOTHING_INTERESTING);
            return;
        }
        update(player, { barrelIsOpen: true });
        await dialogue([player], [player => [Mood.happy, `Great! It's opened it.`]]);
        return;
    }
    if (!barrelIsOpen) {
        await dialogue([player], [player => [Mood.quiz, `It's not open!`]]);
        return;
    }
    // Both games' pages have the lid put back on; Lost City leaves it off
    takeExactly(player, [VIAL, 1]);
    gives(player, Chemical.liquid);
    update(player, { barrelIsOpen: false });
    player.sendMessage("You put the lid back on the barrel just in case it's dangerous.");
    await dialogue(
        [player],
        [
            item => [Chemical.liquid, `You fill the vial with the liquid.`],
            player => [
                Mood.neutral,
                `I'm not sure what this stuff is. I had better be VERY careful with it; I had better not drop it either...`,
            ],
        ],
    );
};
