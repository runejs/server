import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import { standsFor } from '@engine/world/script-length';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { showStage } from '@plugins/objects/staged-object';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { provesIt } from './ceril';
import { CHEST_KEY, CLAUS, POISON, SCROLL, Stage, goesFrom, isDone, isForHazeel, stageOf } from './stages';

/**
 * What the Carnilleans' house hides: quest_hazeelcult.rs2, and the range from claus_the_chef.rs2. The words are in a later game's transcript too, but for
 * two. UNVERIFIED (CQ-118): the ticks and movements, Lost City's alone.
 */
export const CUPBOARD = { shut: 2850, open: 2851 } as const;
export const WALL = 2854;
export const CHEST = { shut: 2856, open: 2857 } as const;
export const CRATE = 2858;
export const RANGE = 2859;

const TURNED_WALL = 2855;
const STANDS_OPEN_FOR = standsFor(300);
const [OPENS, SHUTS] = [536, 535];

type Action = ObjectInteractionAction | ItemOnObjectAction;
const turns = async ({ player, object }: Action, animation: number, sound: string, to: number): Promise<void> => {
    player.playAnimation(animation);
    player.playSound(sound);
    if (await waitsThere(player, 0)) {
        void showStage(player.instance, object, to, STANDS_OPEN_FOR);
    }
};
export const opensCupboard = (action: ObjectInteractionAction): Promise<void> =>
    turns(action, OPENS, 'rs:sound/cupboard_open', CUPBOARD.open);
export const shutsCupboard = (action: ObjectInteractionAction): Promise<void> =>
    turns(action, SHUTS, 'rs:sound/cupboard_close', CUPBOARD.shut);

export const searchesCupboard = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (stageOf(player) === Stage.gaveOrFound && !isForHazeel(player)) {
        await provesIt(player);
        return;
    }
    await dialogue([player], [text => `You search the cupboard thoroughly but find nothing of interest.`]);
};

/** The wall that turns, for whoever looks for the scroll; "You can hear there is a hollow behind this wall." is of RuneScape 3. */
export const knocksAtWall = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (stageOf(player) < Stage.didTask || isDone(player) || !isForHazeel(player)) {
        player.sendMessage('You can hear there is a hollow behind this wall.');
        return;
    }
    player.sendMessage('There is something odd about the wall here.');
    player.sendMessage('You find a secret passageway.');
    await walkThroughDoor(player, object, TURNED_WALL, onDoorAxis(player, object));
};

export const triesChest = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage('This chest is locked shut.');
};
export const unlocksChest = async (action: ItemOnObjectAction): Promise<void> => {
    action.player.sendMessage('You unlock the chest.');
    await turns(action, OPENS, 'rs:sound/chest_open', CHEST.open);
};
export const shutsChest = (action: ObjectInteractionAction): Promise<void> => turns(action, SHUTS, 'rs:sound/chest_close', CHEST.shut);

export const searchesChest = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (player.inventory.has(SCROLL)) {
        player.sendMessage('The chest is empty.');
        return;
    }
    if (await dialogue([player], [text => `Inside the chest you find the Scroll of Hazeel.`])) {
        giveOrDrop(player, { itemId: gameId(SCROLL), amount: 1 });
        if (isForHazeel(player)) {
            goesFrom(player, Stage.didTask, Stage.gaveOrFound);
        }
    }
};

export const searchesCrate = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (player.inventory.has(CHEST_KEY)) {
        player.sendMessage('You search the crate, but find nothing of interest.');
        return;
    }
    if (await dialogue([player], [text => `You search the crate. Under various food package you find an old rusty key.`])) {
        giveOrDrop(player, { itemId: gameId(CHEST_KEY), amount: 1 });
    }
};

export const usesOnRange = async ({ player, item }: ItemOnObjectAction): Promise<void> => {
    if (item.itemId !== gameId(POISON)) {
        await dialogue(
            [player, { npc: CLAUS, key: 'claus' }],
            [claus => [Mood.angry, `Oi! I don't want people messing around with my range!`]],
        );
        return;
    }
    if (stageOf(player) !== Stage.tookSide || !isForHazeel(player)) {
        await dialogue([player], [text => `Random murder isn't good`]);
        return;
    }
    if (player.removeFirstItem(POISON) !== -1) {
        goesFrom(player, Stage.tookSide, Stage.pouredPoison);
        await dialogue([player], [text => `You pour the poison into the hot pot. The poison dissolves into the soup.`]);
    }
};
