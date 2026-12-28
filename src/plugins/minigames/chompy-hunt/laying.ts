import { gameId } from '@engine/config/item-keys';
import { dialogue } from '@engine/world/actor/dialogue';
import type { Player } from '@engine/world/actor/player/player';
import { type Area, areaContains } from '@engine/world/map/area';
import type { DropRule } from '@plugins/items/item-rules';
import { Stage, goesFrom, isDone, stageOf } from '@plugins/quests/big-chompy-bird-hunting/stages';
import { waitsThere } from '@plugins/quests/waits-there';
import { stepOffTheLogs } from '@plugins/skills/firemaking/light-fire';
import { laysToad, toadAt } from './hunt';

/** A blown-up toad laid out as bait, by dropping it: Lost City 377's bloated_toad.rs2. */
export const TOAD_ITEM = 'rs:bloated_toad';
const BENDS_DOWN = 827;

/** Where Rantz can shoot from where he stands, and wants nobody else to hunt afterwards. */
export const CLEARING: Area = { x: 2631, y: 2962, w: 9, h: 10, level: 0 };
/** The ogres' land south of Gu'Tanoth, three squares of the map: birds come nowhere else. */
const OGRE_LAND: Area = { x: 2496, y: 2944, w: 192, h: 64, level: 0 };

/** Why it cannot be laid here, if it cannot. */
const refusalAt = (player: Player): string[] => {
    const isInClearing = areaContains(CLEARING, player.position);
    if (!isDone(player)) {
        return isInClearing ? [] : ['This is too far away for Rantz to shoot the chompy bird.'];
    }
    if (isInClearing) {
        return [`Rantz doesn't like it when you chompy hunt on his turf.`, 'But you can hunt for chompys in the rest of the ogre area.'];
    }
    return areaContains(OGRE_LAND, player.position) ? [] : [`You won't attract a chompy bird this far away from the ogre area.`];
};

const lays = async (player: Player, slot: number): Promise<void> => {
    if (stageOf(player) < Stage.knowsClearing) {
        await dialogue(
            [player],
            [
                item => [
                    TOAD_ITEM,
                    `You're not sure where Rantz told you to place the bloated toad. You decide to wait and ask him where to place it.`,
                ],
            ],
        );
        return;
    }
    const refusal = refusalAt(player);
    if (refusal.length) {
        refusal.forEach(line => player.sendMessage(line));
        return;
    }
    if (toadAt(player, player.position)) {
        player.sendMessage('There is a bloated toad already placed at this location.');
        return;
    }
    if (player.inventory.items[slot]?.itemId !== gameId(TOAD_ITEM)) {
        return;
    }
    player.playAnimation(BENDS_DOWN);
    player.inventory.remove(slot);
    goesFrom(player, Stage.knowsClearing, Stage.laidToad);
    await laysToad(player);
    player.sendMessage('You carefully place the bloated toad bait.');
    if (await waitsThere(player, 0)) {
        stepOffTheLogs(player);
    }
};

/** A blown-up toad never falls to the ground as other things do. */
export const laysInstead: DropRule = (player, { itemId }, slot) => {
    if (itemId !== gameId(TOAD_ITEM)) {
        return false;
    }
    void lays(player, slot);
    return true;
};
