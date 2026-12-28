import { PASS } from '@engine/action/hook/action-hook';
import type { itemInteractionActionHandler } from '@engine/action/pipe/item-interaction.action';
import type { ItemOnNpcAction } from '@engine/action/pipe/item-on-npc.action';
import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Npc } from '@engine/world/actor/npc';
import type { Player } from '@engine/world/actor/player/player';
import type { Item } from '@engine/world/items/item';
import { type Area, areaContains } from '@engine/world/map/area';
import { Position } from '@engine/world/position';
import { schedule } from '@engine/world/task';
import { hitpointsOf, isDying } from '@plugins/combat/core/combat-state';
import { dealDamage } from '@plugins/combat/core/hits';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { showStage } from '@plugins/objects/staged-object';
import { Mood } from '@plugins/quests/mesanim';
import { CHEESE, DOOR_KEY, GLOVES, MAGNET, MOUSE, QUEST_ID, Stage, goesFrom, isUnderWay, owns, stageOf } from './stages';

/**
 * Into the house, down to the magnet, and out by the mouse's door: quest_ball.rs2. The words are in a later game's transcript too. UNVERIFIED (CQ-114): the
 * ticks, movements and sounds, Lost City's alone.
 */
export const PLANT = 2867;
export const FRONT_DOOR = 2861;
export const BACK_DOOR = 2862;
export const GATES = { left: 2865, right: 2866 } as const;
export const CUPBOARD = { shut: 2868, open: 2869 } as const;
export const MOUSE_HOLE = 2870;

const LEAF = 1532;
const GATE_LEAVES: Record<number, { leaf: number; mirrored: boolean }> = {
    [GATES.left]: { leaf: 1562, mirrored: true },
    [GATES.right]: { leaf: 1563, mirrored: false },
};
const STANDS_OPEN_FOR = 500;

export const looksUnderPlant = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (player.inventory.has(DOOR_KEY)) {
        player.sendMessage("You don't find anything interesting.");
        return;
    }
    giveOrDrop(player, { itemId: gameId(DOOR_KEY), amount: 1 });
    await dialogue([player], [text => `You find a key hidden under the flower pot.`]);
};

/** In with the key and for the boy's ball alone; out at any time. */
export const opensFrontDoor = async ({ player, object }: ObjectInteractionAction | ItemOnObjectAction): Promise<void> => {
    // On the 435 map it stands on the tile outside; on Lost City's on the one within, so that its script asks the other way round
    const isOutside = onDoorAxis(player, object);
    if (isOutside && !player.inventory.has(DOOR_KEY)) {
        player.sendMessage('The door is locked.');
        return;
    }
    if (isOutside && !isUnderWay(player)) {
        await dialogue([player], [player => [Mood.neutral, `It would be rude to break into this house.`]]);
        return;
    }
    await walkThroughDoor(player, object, LEAF, isOutside);
};

export const opensGate = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (!player.isItemEquipped(GLOVES)) {
        const damage = Math.floor(hitpointsOf(player) / 10) + 1;
        await dialogue([player], [text => `As your bare hands touch the gate you feel a shock.`]);
        // Behind the box in the script's own line, however that is shut: a blow would shut it
        if (player.inWorld && !isDying(player)) {
            dealDamage(player, { damage, unowned: true });
        }
        return;
    }
    const { leaf, mirrored } = GATE_LEAVES[object.objectId];
    await walkThroughDoor(player, object, leaf, onDoorAxis(player, object), { mirrored, sound: 'rs:sound/iron_door_open' });
};

export const opensCupboard = ({ player, object }: ObjectInteractionAction): void =>
    void showStage(player.instance, object, CUPBOARD.open, STANDS_OPEN_FOR);
export const shutsCupboard = ({ player, object }: ObjectInteractionAction): void =>
    void showStage(player.instance, object, CUPBOARD.shut, 0);

export const searchesCupboard = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (owns(player, MAGNET)) {
        player.sendMessage("You don't find anything interesting.");
        return;
    }
    giveOrDrop(player, { itemId: gameId(MAGNET), amount: 1 });
    goesFrom(player, Stage.started, Stage.foundMagnet);
    await dialogue([player], [text => `You find a magnet in the cupboard.`]);
};

/** Read once the back door is open, if only its first page, it keeps the player from being sent back to the beginning. */
export const readsDiary: itemInteractionActionHandler = ({ player }) => {
    goesFrom(player, Stage.unlockedBackDoor, Stage.readDiary);
    if (stageOf(player) > Stage.notStarted) {
        player.getQuest(QUEST_ID).metadata.hasReadDiary = true;
    }
    return PASS;
};

/** The little room behind the kitchen, where the mouse has its hole. */
const PORCH: Area = { x: 2901, y: 3466, w: 3, h: 2 };
const MOUSE_AT = new Position(2903, 3466, 0);
const MOUSE_STAYS = 50;

let mouse: Npc | null = null;
const goes = (): void => {
    if (mouse?.exists) {
        mouse.despawn();
    }
    mouse = null;
};

/** The cheese is gone and the mouse there, a new one if one was there already. */
const luresMouse = async (player: Player, which: 'a' | 'the'): Promise<void> => {
    if (player.removeFirstItem(CHEESE) === -1) {
        return;
    }
    goes();
    const come = await activeWorld.spawnNpc(MOUSE, MOUSE_AT.copy(), 'SOUTH', 0, null, { respawn: false });
    mouse = come;
    void schedule(MOUSE_STAYS).then(() => mouse === come && goes());
    await dialogue([player], [text => `A mouse runs out of ${which} hole.`]);
};

export const cheeseOnHole = ({ player }: ItemOnObjectAction): Promise<void> => luresMouse(player, 'the');

/** Cheese let fall in the porch is the mouse's; anywhere else it is only cheese. */
export const cheeseFalls = (player: Player, { itemId }: Item): boolean => {
    const { position } = player;
    if (itemId !== gameId(CHEESE) || position.level !== 0 || !areaContains(PORCH, position)) {
        return false;
    }
    void luresMouse(player, 'a');
    return true;
};

export const magnetOnMouse = async ({ player, npc }: ItemOnNpcAction): Promise<void> => {
    const stage = stageOf(player);
    if (stage >= Stage.unlockedBackDoor) {
        player.sendMessage('You have already unlocked this door.');
        return;
    }
    if (stage < Stage.foundMagnet) {
        await dialogue([player], [text => `This doesn't seem to be the right magnet to open this door...`]);
        return;
    }
    if (player.removeFirstItem(MAGNET) === -1) {
        return;
    }
    goesFrom(player, Stage.foundMagnet, Stage.unlockedBackDoor);
    if (npc === mouse) {
        goes();
    }
    await dialogue(
        [player],
        [
            text =>
                `You attach the magnet to the mouse's harness. The mouse finishes the cheese and runs back into its hole. You hear some odd noises from inside the walls. There is a strange whirring noise from above the door frame.`,
        ],
    );
};

export const opensBackDoor = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (stageOf(player) < Stage.unlockedBackDoor) {
        await dialogue(
            [player],
            [
                text => `This door is locked.`,
                player => [Mood.confused, `Strange... I can't see any kind of lock or handle to open this door...`],
            ],
        );
        return;
    }
    await walkThroughDoor(player, object, LEAF, onDoorAxis(player, object));
};
