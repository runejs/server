import type { areaEnterActionHandler } from '@engine/action/pipe/area-enter.action';
import { activeWorld } from '@engine/world';
import type { Player } from '@engine/world/actor/player/player';
import type { Area } from '@engine/world/map/area';
import { startDelrithEncounter } from './set-pieces/api';
import { QUEST_ID, SILVERLIGHT, Stage, stageOf } from './stages';

/**
 * The stone circle south of Varrock, where a player with Silverlight walks into Delrith's summoning: 2009scape's
 * DSCutsceneTrigger (its area 3222-3234 x 3364-3375, Silverlight carried or wielded, at the Silverlight stage). The
 * summoning, the fight and the incantation are the set piece's; banished, Delrith is beaten and the quest complete.
 * Dying or walking off ends the fight; walking in again starts it anew, without the summoning once that has been seen.
 */
export const STONE_CIRCLE: Area = { x: 3222, y: 3364, w: 13, h: 12, level: 0 };

/** Players whose summoning or fight is on: the fight's own arena is a copy of the circle, entered again on the way in. */
const summoning = new WeakSet<Player>();

export const mayFaceDelrith = (player: Player): boolean =>
    stageOf(player) === Stage.silverlight && (player.inventory.has(SILVERLIGHT) || player.isItemEquipped(SILVERLIGHT));

const faceDelrith = async (player: Player): Promise<void> => {
    summoning.add(player);
    try {
        if ((await startDelrithEncounter(player)) === 'won' && stageOf(player) === Stage.silverlight) {
            player.setQuestProgress(QUEST_ID, 'complete');
        }
    } finally {
        summoning.delete(player);
    }
};

/** Not waited on: the step's other area hooks (the music's) go on while the summoning plays. */
export const enterStoneCircle: areaEnterActionHandler = ({ player }) => {
    if (summoning.has(player) || player.instance.instanceId !== activeWorld.globalInstance.instanceId || !mayFaceDelrith(player)) {
        return;
    }
    void faceDelrith(player);
};
