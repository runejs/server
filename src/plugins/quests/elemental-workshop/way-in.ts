import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { onDoorAxis, walkThroughDoubleDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import type { LandscapeObject } from '@runejs/filestore';
import { BOWL, KEY, LEATHER, NEEDLE, stateOf, update } from './stages';

/** The odd looking wall in the smithy of Seers' Village, the stairs behind it, and what stands about in the workshop below. */
export const Wall = { left: 3391, right: 3390, leftOpen: 3393, rightOpen: 3392 } as const;
export const STAIRS = { down: 3415, up: 3416 } as const;
const BELOW = new Position(2716, 9888, 0);
const BEHIND_WALL = new Position(2709, 3497, 0);

const LOCKED = 'rs:sound/locked';
const TURNS = 'rs:sound/coffin_open';

const goesThrough = (player: Player, wall: LandscapeObject): Promise<void> =>
    walkThroughDoubleDoor(player, wall, Wall, onDoorAxis(player, wall), TURNS);

const isShut = (player: Player, line: string): void => {
    player.playSound(LOCKED);
    player.sendMessage(line);
};

/** To whoever is inside it opens, whatever they carry. */
export const triesWall = ({ player, object }: ObjectInteractionAction): Promise<void> | void =>
    onDoorAxis(player, object) ? isShut(player, 'You see a small hole in the wall but no way to open it.') : goesThrough(player, object);

export const usesOnWall = ({ player, object, item }: ItemOnObjectAction): Promise<void> | void =>
    item.itemId === gameId(KEY) ? goesThrough(player, object) : isShut(player, "You can't unlock the door with that.");

export const goesDown = async ({ player }: ObjectInteractionAction): Promise<void> => {
    player.teleport(BELOW.copy());
    if (stateOf(player).beenDown) {
        return;
    }
    update(player, { beenDown: true });
    await dialogue(
        [player],
        [player => [Mood.neutral, `Now to explore this area thoroughly, to find what forgotten secrets it contains.`]],
    );
};
export const goesUp = ({ player }: ObjectInteractionAction): void => {
    player.teleport(BEHIND_WALL.copy());
};

// --- What is in the boxes and crates ---

// --- The way further down ---

/** Beside the workbench: the second quest's, which is not built. UNVERIFIED (MF-197): its words, which Old School's transcript alone has. */
export const HATCH = 3413;
export const triesHatch = async ({ player }: ObjectInteractionAction): Promise<void> => {
    await dialogue([player], [text => `You're unable to open the locked hatch.`]);
};
export const usesOnHatch = async ({ player }: ItemOnObjectAction): Promise<void> => {
    await dialogue([player], [text => `You try to stuff the object into the keyhole. It doesn't fit.`]);
};

/** The needle's in the western cave and the leather's in the middle room, by Old School's guide; Lost City has them in others. */
export const BOWL_BOXES = 3397;
export const LEATHER_CRATE = 3394;
export const NEEDLE_CRATE = 3395;
/** Those of our cache that stand there too, three of them for the second quest. */
export const EMPTY_CRATES = [3398, 3399, 3400, 3401, 18506, 18507, 18508];

const finds = (player: Player, key: string, line: string): void => {
    giveOrDrop(player, { itemId: gameId(key), amount: 1 });
    player.sendMessage(line);
};
export const isEmpty = ({ player }: ObjectInteractionAction): void => {
    player.sendMessage("It's empty.");
};

export const searchesBoxes = (action: ObjectInteractionAction): void =>
    action.player.inventory.has(BOWL) ? isEmpty(action) : finds(action.player, BOWL, 'You find a stone bowl.');

export const searchesLeatherCrate = (action: ObjectInteractionAction): void => {
    const { player } = action;
    if (player.inventory.has(LEATHER) || stateOf(player).foundLeather) {
        isEmpty(action);
        return;
    }
    finds(player, LEATHER, 'You find some leather.');
    update(player, { foundLeather: true });
};

export const searchesNeedleCrate = (action: ObjectInteractionAction): void => {
    const { player } = action;
    if (player.inventory.has(NEEDLE) || stateOf(player).foundNeedle) {
        isEmpty(action);
        return;
    }
    finds(player, NEEDLE, 'You find a needle.');
    update(player, { foundNeedle: true });
};
