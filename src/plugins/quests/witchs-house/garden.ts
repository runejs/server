import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { areaContains } from '@engine/world/map/area';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import type { PickupRule } from '@plugins/items/item-rules';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { clearsShed, guardsBall } from './experiment';
import { BALL, SHED, SHED_KEY, Stage, isDone, knowsDiary, owns, stageOf } from './stages';

/** The fountain, the shed and the ball in it: quest_ball.rs2. UNVERIFIED (CQ-114). */
export const FOUNTAIN = 2864;
export const SHED_DOOR = 2863;
const LEAF = 1532;
const HEARD_WITHIN = 11;

/**
 * UNVERIFIED (CQ-114): that nobody finds the key before the diary, as tip.it (9 October 2006, "You must have read the whole diary to find the key")
 * and the RuneScape wiki (12 September 2007) have it against Lost City's writer (ruled 27 December 2026); that opening it is enough, and that the
 * others are told there is nothing, is ours.
 */
export const searchesFountain = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (owns(player, SHED_KEY) || !knowsDiary(player)) {
        player.sendMessage('There is nothing in the fountain.');
        return;
    }
    giveOrDrop(player, { itemId: gameId(SHED_KEY), amount: 1 });
    await dialogue(
        [player],
        [text => `You search for the secret compartment mentioned in the diary. Inside it you find a small key. You take the key.`],
    );
};

const isInShed = ({ position }: Player): boolean => position.level === 0 && areaContains(SHED, position);

export const triesShedDoor = async ({ player, object }: ObjectInteractionAction): Promise<void> => {
    if (stageOf(player) < Stage.beatExperiment) {
        player.sendMessage('The shed door is locked.');
        return;
    }
    await walkThroughDoor(player, object, LEAF, onDoorAxis(player, object));
};

/** One at a time, and whoever goes in finds nothing left of what was there before. */
export const unlocksShed = async ({ player, object }: ItemOnObjectAction): Promise<void> => {
    if (!isInShed(player)) {
        const isTaken = activeWorld
            .findNearbyPlayers(player.position, HEARD_WITHIN, player.instance.instanceId)
            .some(other => other !== player && isInShed(other));
        if (isTaken) {
            await dialogue([player], [player => [Mood.neutral, `I'd better not go in there yet... I think I can hear someone inside!`]]);
            return;
        }
        clearsShed();
    }
    await walkThroughDoor(player, object, LEAF, onDoorAxis(player, object));
};

/** The ball is for whoever has killed what guards it, one at a time. */
export const guardsTheBall: PickupRule = (player, itemId) => {
    if (itemId !== gameId(BALL)) {
        return undefined;
    }
    if (isDone(player)) {
        return ['Another ball! The witch must have found another one. You decide to leave this one', 'here.'];
    }
    if (stageOf(player) < Stage.beatExperiment) {
        void guardsBall(player);
        return [];
    }
    return player.inventory.has(BALL) ? ['You already have the boys ball...'] : undefined;
};
