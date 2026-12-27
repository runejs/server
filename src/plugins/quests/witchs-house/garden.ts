import type { ItemOnObjectAction } from '@engine/action/pipe/item-on-object.action';
import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import type { SpawnedItemInteractionAction } from '@engine/action/pipe/spawned-item-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { activeWorld } from '@engine/world';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { areaContains } from '@engine/world/map/area';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { handler as picksUp } from '@plugins/items/pickup-item.plugin';
import { onDoorAxis, walkThroughDoor } from '@plugins/objects/doors/walk-through-door';
import { Mood } from '@plugins/quests/mesanim';
import { clearsShed, guardsBall } from './experiment';
import { BALL, SHED, SHED_KEY, Stage, isDone, owns, stageOf } from './stages';

/** The fountain, the shed and the ball in it: quest_ball.rs2. UNVERIFIED (CQ-114). */
export const FOUNTAIN = 2864;
export const SHED_DOOR = 2863;
const LEAF = 1532;
const HEARD_WITHIN = 11;

/** Whoever has read the diary or not: Lost City's writer says so, against tip.it's "You must have read the whole diary" (ruled 25 December 2026). */
export const searchesFountain = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (owns(player, SHED_KEY)) {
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

export const reachesForBall = async (action: SpawnedItemInteractionAction): Promise<void> => {
    const { player } = action;
    if (isDone(player)) {
        player.sendMessage('Another ball! The witch must have found another one. You decide to leave this one');
        player.sendMessage('here.');
    } else if (stageOf(player) < Stage.beatExperiment) {
        await guardsBall(player);
    } else if (player.inventory.has(BALL)) {
        player.sendMessage('You already have the boys ball...');
    } else {
        await picksUp(action);
    }
};
