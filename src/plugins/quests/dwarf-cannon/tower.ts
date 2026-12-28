import type { ObjectInteractionAction } from '@engine/action/pipe/object-interaction.action';
import { gameId } from '@engine/config/item-keys';
import { dialogue, execute } from '@engine/world/actor/dialogue';
import { Position } from '@engine/world/position';
import { giveOrDrop } from '@plugins/items/give-or-drop';
import { Mood } from '@plugins/quests/mesanim';
import { waitsThere } from '@plugins/quests/waits-there';
import { REMAINS, Stage, goesFrom, stageOf } from './stages';

/** The watch tower south of the outpost, where Gilob and his son stood guard. */
export const TOP_LADDER = 11;
const CLIMBS = 828;

/** Lost City's words for whoever has not been sent, which the rework had no cause to touch: before the quest there is nothing up there. */
export const climbsToTop = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (stageOf(player) < Stage.checksTower) {
        player.sendMessage('You climb up the ladder...');
        if (await waitsThere(player, 0)) {
            player.sendMessage('but the trap door will not open.');
        }
        return;
    }
    player.playAnimation(CLIMBS);
    if (!(await waitsThere(player, 0))) {
        return;
    }
    const { x, y, level } = player.position;
    player.teleport(new Position(x, y, level + 1));
    goesFrom(player, Stage.checksTower, Stage.hasBeenUp);
};

/** They lie there for as long as the Captain has not had them, and may be taken again by whoever lost them. */
export const REMAINS_OBJECT = 0;
export const takesRemains = async ({ player }: ObjectInteractionAction): Promise<void> => {
    if (stageOf(player) !== Stage.hasBeenUp) {
        return;
    }
    if (player.inventory.has(REMAINS)) {
        await dialogue([player], [player => [Mood.shock, `What? Carrying one set of Dwarf remains is enough...`]]);
        return;
    }
    await dialogue(
        [player],
        [
            player => [Mood.sad, `I had better take these remains.`],
            execute(() => giveOrDrop(player, { itemId: gameId(REMAINS), amount: 1 })),
        ],
    );
};
